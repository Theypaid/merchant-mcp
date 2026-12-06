import type { MerchantConfig } from './config.js';
import {
  MerchantApiError,
  MerchantCancelledError,
  MerchantResponseError,
  MerchantTimeoutError,
} from './errors.js';
import { validateResponse, type ResponseKind } from './response.js';

export interface CreateInvoiceBody {
  assetId: string;
  amountInTether: number;
  acceptToleranceInTether: number;
  requiredConfirmations?: number;
  description?: string;
  callbackUrl?: string;
  redirectUrl?: string;
}

export interface RequestOptions {
  /** Aborts the request when the MCP client cancels the tool call. */
  signal?: AbortSignal;
}

const RETRIES = 2;
const RETRY_DELAY_MS = 200;
const MAX_RETRY_AFTER_MS = 5_000;
const MAX_BODY_IN_ERROR = 500;

// Added to errors from requests that change state. The first attempt may
// already have created the invoice or reopened it, so the agent must read
// before it sends the same request again.
const MAY_HAVE_REACHED_API =
  'The request may have reached TheyPaid. Check list_store_invoices or get_invoice before sending it again.';

export type FetchLike = typeof fetch;
export type Sleep = (ms: number) => Promise<void>;

const defaultSleep: Sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

type Method = 'GET' | 'POST';

// Only GET is safe to repeat after an ambiguous failure. A POST that got a
// 5xx may already have created an invoice or spent credit. A 429 means the
// API refused the request before running it, so either method may retry.
function shouldRetry(method: Method, status: number): boolean {
  if (status === 429) {
    return true;
  }
  return method === 'GET' && status >= 500;
}

function retryDelayMs(response: Response | undefined, attempt: number): number {
  const header = response?.headers.get('retry-after')?.trim();
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
    }
    const date = Date.parse(header);
    if (Number.isFinite(date)) {
      return Math.min(Math.max(date - Date.now(), 0), MAX_RETRY_AFTER_MS);
    }
  }
  return RETRY_DELAY_MS * 2 ** attempt;
}

// Node's fetch reports every network failure as "fetch failed" and keeps the
// useful part (ECONNREFUSED, ENOTFOUND, ...) on err.cause.
function describeNetworkError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const cause = err instanceof Error ? (err as { cause?: unknown }).cause : undefined;
  if (cause && typeof cause === 'object') {
    const { code, message: causeMessage } = cause as {
      code?: unknown;
      message?: unknown;
    };
    const detail = [code, causeMessage]
      .filter((part): part is string => typeof part === 'string' && part !== '')
      .join(' ');
    if (detail) {
      return `${message}: ${detail}`;
    }
  }
  return message;
}

function truncate(text: string): string {
  return text.length > MAX_BODY_IN_ERROR
    ? `${text.slice(0, MAX_BODY_IN_ERROR)}... (${text.length - MAX_BODY_IN_ERROR} more characters)`
    : text;
}

function withPostNote(method: Method, message: string): string {
  return method === 'POST' ? `${message}. ${MAY_HAVE_REACHED_API}` : message;
}

async function readBody(response: Response): Promise<{ text: string; json: unknown; isJson: boolean }> {
  const text = await response.text();
  if (!text) {
    return { text, json: null, isJson: true };
  }
  try {
    return { text, json: JSON.parse(text) as unknown, isJson: true };
  } catch {
    return { text, json: text, isJson: false };
  }
}

function cancellableSleep(sleep: Sleep, ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return sleep(ms);
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new MerchantCancelledError('The request was cancelled'));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    sleep(ms).then(
      () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      },
      (err: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

export class MerchantClient {
  constructor(
    private readonly cfg: MerchantConfig,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly sleep: Sleep = defaultSleep,
  ) {}

  listAssets(options?: RequestOptions): Promise<unknown> {
    return this.request('GET', '/store/assets', 'assets', options);
  }

  createInvoice(body: CreateInvoiceBody, options?: RequestOptions): Promise<unknown> {
    return this.request('POST', '/invoice', 'created', { ...options, body });
  }

  getInvoice(invoiceId: string, options?: RequestOptions): Promise<unknown> {
    return this.request('GET', `/invoice/${encodeURIComponent(invoiceId)}`, 'invoice', options, invoiceId);
  }

  listInvoices(offset: number, limit: number, options?: RequestOptions): Promise<unknown> {
    return this.request('GET', '/store/invoices', 'invoices', {
      ...options,
      query: { offset, limit },
    });
  }

  recheckInvoice(invoiceId: string, options?: RequestOptions): Promise<unknown> {
    return this.request(
      'POST',
      `/invoice/${encodeURIComponent(invoiceId)}/recheck`,
      'rechecked',
      options,
    );
  }

  private async request(
    method: Method,
    path: string,
    responseKind: ResponseKind,
    options?: RequestOptions & {
      body?: CreateInvoiceBody;
      query?: Record<string, string | number | undefined>;
    },
    expectedInvoiceId?: string,
  ): Promise<unknown> {
    let url = `${this.cfg.baseUrl}${path}`;
    if (options?.query) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined) {
          params.set(key, String(value));
        }
      }
      const query = params.toString();
      if (query) {
        url += `?${query}`;
      }
    }

    const outer = options?.signal;
    for (let attempt = 0; ; attempt++) {
      if (outer?.aborted) {
        throw new MerchantCancelledError('The request was cancelled');
      }
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.cfg.timeoutMs);
      const onCancel = () => controller.abort();
      outer?.addEventListener('abort', onCancel, { once: true });

      let retryInMs: number;
      try {
        const headers: Record<string, string> = {
          apiKey: this.cfg.apiKey,
        };
        if (options?.body !== undefined) {
          headers['Content-Type'] = 'application/json';
        }
        const response = await this.fetchImpl(url, {
          method,
          headers,
          body:
            options?.body !== undefined
              ? JSON.stringify(options.body)
              : undefined,
          signal: controller.signal,
        });
        // The timer stays armed until the body has been read, so a server
        // that sends headers and then stalls still hits the timeout.
        const body = await readBody(response);
        if (response.ok) {
          if (!body.isJson) {
            throw new MerchantResponseError(
              withPostNote(
                method,
                `TheyPaid answered HTTP ${response.status} with a body that is not JSON: ${truncate(body.text)}`,
              ),
              response.status,
            );
          }
          return validateResponse(responseKind, body.json, response.status, method === 'POST', expectedInvoiceId);
        }
        if (!shouldRetry(method, response.status) || attempt >= RETRIES) {
          throw new MerchantApiError(
            `TheyPaid merchant API error: ${response.status}`,
            response.status,
            body.isJson ? body.json : truncate(body.text),
          );
        }
        retryInMs = retryDelayMs(response, attempt);
      } catch (err) {
        if (err instanceof MerchantApiError || err instanceof MerchantResponseError) {
          throw err;
        }
        if (timedOut) {
          throw new MerchantTimeoutError(
            withPostNote(method, `Request timed out after ${this.cfg.timeoutMs}ms`),
          );
        }
        if (outer?.aborted) {
          throw new MerchantCancelledError(
            withPostNote(method, 'The request was cancelled'),
          );
        }
        const message = describeNetworkError(err);
        if (method !== 'GET') {
          throw new Error(withPostNote(method, message));
        }
        if (attempt >= RETRIES) {
          throw new Error(message);
        }
        retryInMs = retryDelayMs(undefined, attempt);
      } finally {
        clearTimeout(timer);
        outer?.removeEventListener('abort', onCancel);
      }
      await cancellableSleep(this.sleep, retryInMs, outer);
    }
  }
}
