import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, describe, expect, it } from 'vitest';

import { MerchantClient, type FetchLike } from '../src/client.js';
import { registerMerchantTools } from '../src/tools.js';

const apiKey = 'tp_live_secret_key';
const invoiceId = '33333333-3333-4333-8333-333333333333';
const createArgs = {
  assetId: '22222222-2222-4222-8222-222222222222',
  amountInTether: 12.5,
  acceptToleranceInTether: 0,
};

type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

function callTool(
  tool: RegisteredTool,
  args: Record<string, unknown> = {},
  extra?: { signal?: AbortSignal },
): Promise<ToolResult> {
  const handler = tool.handler as (
    args: Record<string, unknown>,
    extra?: { signal?: AbortSignal },
  ) => Promise<ToolResult>;
  return handler(args, extra);
}

function toolsWith(
  fetchImpl: FetchLike,
  options: { sleep?: (ms: number) => Promise<void>; timeoutMs?: number; baseUrl?: string } = {},
) {
  const client = new MerchantClient(
    {
      apiKey,
      baseUrl: options.baseUrl ?? 'https://merchant.theypaid.io',
      timeoutMs: options.timeoutMs ?? 1000,
    },
    fetchImpl,
    options.sleep ?? (async () => undefined),
  );
  return registerMerchantTools(
    new McpServer({ name: 'test', version: '0.0.0' }),
    client,
    apiKey,
  );
}

function counting(respond: (attempt: number, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { method: string }[] = [];
  const fetchImpl: FetchLike = async (_input, init) => {
    calls.push({ method: init?.method ?? 'GET' });
    return respond(calls.length, init);
  };
  return { fetchImpl, calls };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function networkError(code: string): TypeError {
  return new TypeError('fetch failed', { cause: { code, message: `connect ${code}` } });
}

function payload(result: ToolResult): Record<string, unknown> {
  return JSON.parse(result.content[0].text) as Record<string, unknown>;
}

describe('requests that change state are sent once', () => {
  it('does not retry create_invoice after a 502', async () => {
    const { fetchImpl, calls } = counting(
      () => new Response('<html>502 Bad Gateway</html>', { status: 502 }),
    );
    const result = await callTool(toolsWith(fetchImpl).create_invoice, createArgs);

    expect(calls).toHaveLength(1);
    expect(result.isError).toBe(true);
    expect(payload(result)).toMatchObject({ statusCode: 502, reason: 'HTTP_ERROR' });
  });

  it('does not retry create_invoice after a dropped connection, and says it may have gone through', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      throw networkError('ECONNRESET');
    };
    const result = await callTool(toolsWith(fetchImpl).create_invoice, createArgs);

    expect(attempts).toBe(1);
    expect(payload(result).reason).toBe('REQUEST_FAILED');
    expect(payload(result).description).toContain('ECONNRESET');
    expect(payload(result).description).toContain('list_store_invoices');
  });

  it('does not retry recheck_invoice after a 503', async () => {
    const { fetchImpl, calls } = counting(() => new Response('', { status: 503 }));
    await callTool(toolsWith(fetchImpl).recheck_invoice, { invoiceId });

    expect(calls).toHaveLength(1);
  });

  it('does retry a POST refused with 429, because the API did not run it', async () => {
    const { fetchImpl, calls } = counting((attempt) =>
      attempt === 1 ? json(429, { reason: 'TOO_MANY_REQUESTS' }) : json(200, {
        id: invoiceId, status: 'PENDING', amount: '12.5', address: 'TExample',
        paymentLink: `https://pay.example/invoice/${invoiceId}`,
      }),
    );
    const result = await callTool(toolsWith(fetchImpl).create_invoice, createArgs);

    expect(calls).toHaveLength(2);
    expect(result.isError).toBeUndefined();
  });
});

describe('reads', () => {
  it('retries a GET after a network error and reports the cause when it gives up', async () => {
    let attempts = 0;
    const fetchImpl: FetchLike = async () => {
      attempts += 1;
      throw networkError('ECONNREFUSED');
    };
    const result = await callTool(toolsWith(fetchImpl).list_store_assets);

    expect(attempts).toBe(3);
    expect(payload(result)).toEqual({
      reason: 'REQUEST_FAILED',
      description: 'fetch failed: ECONNREFUSED connect ECONNREFUSED',
    });
  });

  it('waits for Retry-After in seconds, capped at 5 seconds', async () => {
    const waits: number[] = [];
    const { fetchImpl, calls } = counting((attempt) =>
      json(429, {}, { 'Retry-After': attempt === 1 ? '2' : '60' }),
    );
    await callTool(
      toolsWith(fetchImpl, { sleep: async (ms) => void waits.push(ms) }).list_store_assets,
    );

    expect(calls).toHaveLength(3);
    expect(waits).toEqual([2000, 5000]);
  });

  it('waits for Retry-After given as a date', async () => {
    const waits: number[] = [];
    const { fetchImpl } = counting(() =>
      json(429, {}, { 'Retry-After': new Date(Date.now() + 3000).toUTCString() }),
    );
    await callTool(
      toolsWith(fetchImpl, { sleep: async (ms) => void waits.push(ms) }).list_store_assets,
    );

    expect(waits).toHaveLength(2);
    for (const ms of waits) {
      expect(ms).toBeGreaterThan(1000);
      expect(ms).toBeLessThanOrEqual(3000);
    }
  });

  it('treats a 200 that is not JSON as an error', async () => {
    const { fetchImpl } = counting(
      () => new Response('<html>Sign in to the captive portal</html>', { status: 200 }),
    );
    const result = await callTool(toolsWith(fetchImpl).list_store_assets);

    expect(result.isError).toBe(true);
    expect(payload(result)).toMatchObject({ statusCode: 200, reason: 'INVALID_RESPONSE' });
  });

  it('rejects a malformed paid invoice instead of reporting success', async () => {
    const { fetchImpl } = counting(() => json(200, { status: 'PAID' }));
    const result = await callTool(toolsWith(fetchImpl).get_invoice, { invoiceId });
    expect(result.isError).toBe(true);
    expect(payload(result)).toMatchObject({ statusCode: 200, reason: 'INVALID_RESPONSE' });
  });

  it('rejects an invoice response for another invoice id', async () => {
    const { fetchImpl } = counting(() => json(200, {
      id: '44444444-4444-4444-8444-444444444444', status: 'PAID',
    }));
    const result = await callTool(toolsWith(fetchImpl).get_invoice, { invoiceId });
    expect(payload(result)).toMatchObject({ statusCode: 200, reason: 'INVALID_RESPONSE' });
  });

  it('does not retry a create response with missing payment instructions', async () => {
    const { fetchImpl, calls } = counting(() => json(200, { id: invoiceId, status: 'PENDING' }));
    const result = await callTool(toolsWith(fetchImpl).create_invoice, createArgs);
    expect(calls).toHaveLength(1);
    expect(payload(result)).toMatchObject({ statusCode: 200, reason: 'INVALID_RESPONSE' });
    expect(String(payload(result).description)).toContain('may have succeeded');
  });

  it('shortens a long non-JSON error body', async () => {
    const { fetchImpl } = counting(
      () => new Response(`<html>${'x'.repeat(5000)}</html>`, { status: 404 }),
    );
    const result = await callTool(toolsWith(fetchImpl).get_invoice, { invoiceId });
    const description = String(payload(result).description);

    expect(description.length).toBeLessThan(600);
    expect(description).toContain('more characters');
  });
});

describe('the API key never reaches tool output', () => {
  it('removes the key from description and details', async () => {
    const { fetchImpl } = counting(() =>
      json(400, {
        statusCode: 400,
        reason: 'VALIDATION_FAILED',
        description: `Rejected key ${apiKey}`,
        details: { apiKey: [`received ${apiKey}`], nested: { again: apiKey } },
      }),
    );
    const result = await callTool(toolsWith(fetchImpl).list_store_assets);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).not.toContain(apiKey);
    expect(payload(result).details).toEqual({
      apiKey: ['received [redacted]'],
      nested: { again: '[redacted]' },
    });
  });

  it('removes the key from a successful result', async () => {
    const { fetchImpl } = counting(() => json(200, [{
      assetId: invoiceId, symbol: 'USDT', network: 'tron', echo: apiKey,
    }]));
    const result = await callTool(toolsWith(fetchImpl).list_store_assets);

    expect(result.content[0].text).not.toContain(apiKey);
  });
});

describe('cancellation', () => {
  it('stops the request when the MCP client cancels, and does not retry', async () => {
    const controller = new AbortController();
    let attempts = 0;
    const fetchImpl: FetchLike = (_input, init) => {
      attempts += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('This operation was aborted', 'AbortError')),
        );
      });
    };
    const pending = callTool(
      toolsWith(fetchImpl).get_invoice,
      { invoiceId },
      { signal: controller.signal },
    );
    controller.abort();
    const result = await pending;

    expect(attempts).toBe(1);
    expect(payload(result).reason).toBe('CANCELLED');
  });
});

describe('against a real HTTP server', () => {
  let server: Server | undefined;

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  });

  async function serve(handler: Parameters<typeof createServer>[1]): Promise<string> {
    server = createServer(handler);
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it('times out when the body stalls after the headers', async () => {
    let requests = 0;
    const baseUrl = await serve((_req, res) => {
      requests += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('[{"assetId":"partial');
    });
    const started = Date.now();
    const result = await callTool(
      toolsWith(fetch, { baseUrl, timeoutMs: 300 }).list_store_assets,
    );

    expect(Date.now() - started).toBeLessThan(3000);
    expect(requests).toBe(1);
    expect(payload(result)).toEqual({
      reason: 'TIMEOUT',
      description: 'Request timed out after 300ms',
    });
  });

  it('sends create_invoice once when the connection drops after the request arrived', async () => {
    let posts = 0;
    const baseUrl = await serve((req, res) => {
      posts += 1;
      req.resume();
      req.on('end', () => res.socket?.destroy());
    });
    const result = await callTool(
      toolsWith(fetch, { baseUrl }).create_invoice,
      createArgs,
    );

    expect(posts).toBe(1);
    expect(payload(result).reason).toBe('REQUEST_FAILED');
    expect(payload(result).description).toContain('may have reached TheyPaid');
  });
});
