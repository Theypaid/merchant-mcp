import type { MerchantConfig } from './config.js';
import { MerchantApiError, MerchantTimeoutError } from './errors.js';

export interface CreateInvoiceBody {
  assetId: string;
  amountInTether: number;
  acceptToleranceInTether: number;
  requiredConfirmations?: number;
  description?: string;
  callbackUrl?: string;
  redirectUrl?: string;
}

const RETRIES = 2;
const RETRY_DELAY_MS = 200;

export type FetchLike = typeof fetch;
export type Sleep = (ms: number) => Promise<void>;

const defaultSleep: Sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function shouldRetry(status: number): boolean {
  return status === 429 || status >= 500;
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export class MerchantClient {
  constructor(
    private readonly cfg: MerchantConfig,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly sleep: Sleep = defaultSleep,
  ) {}

  listAssets(): Promise<unknown> {
    return this.request('GET', '/store/assets');
  }

  createInvoice(body: CreateInvoiceBody): Promise<unknown> {
    return this.request('POST', '/invoice', { body });
  }

  getInvoice(invoiceId: string): Promise<unknown> {
    return this.request('GET', `/invoice/${encodeURIComponent(invoiceId)}`);
  }

  listInvoices(offset: number, limit: number): Promise<unknown> {
    return this.request('GET', '/store/invoices', {
      query: { offset, limit },
    });
  }

  recheckInvoice(invoiceId: string): Promise<unknown> {
    return this.request(
      'POST',
      `/invoice/${encodeURIComponent(invoiceId)}/recheck`,
    );
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    options?: {
      body?: CreateInvoiceBody;
      query?: Record<string, string | number | undefined>;
    },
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

    let lastError: Error | undefined;
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.cfg.timeoutMs);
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
        clearTimeout(timer);
        const body = await parseBody(response);
        if (response.ok) {
          return body;
        }
        if (shouldRetry(response.status) && attempt < RETRIES) {
          await this.sleep(RETRY_DELAY_MS * 2 ** attempt);
          continue;
        }
        throw new MerchantApiError(
          `TheyPaid merchant API error: ${response.status}`,
          response.status,
          body,
        );
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof MerchantApiError) {
          throw err;
        }
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.message.includes('aborted'));
        if (isAbort) {
          throw new MerchantTimeoutError(
            `Request timed out after ${this.cfg.timeoutMs}ms`,
          );
        }
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < RETRIES) {
          await this.sleep(RETRY_DELAY_MS * 2 ** attempt);
          continue;
        }
        throw lastError;
      }
    }
    throw lastError ?? new Error('Request failed');
  }
}
