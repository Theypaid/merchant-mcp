import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';

import { main } from '../src/cli.js';
import { MerchantClient, type FetchLike } from '../src/client.js';
import { loadConfig } from '../src/config.js';
import { SERVER_INSTRUCTIONS, createMerchantServer } from '../src/server.js';
import { registerMerchantTools } from '../src/tools.js';

const apiKey = 'tp_live_secret_key';

type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

type Captured = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
};

function schemaKeys(tool: RegisteredTool): string[] {
  const schema = tool.inputSchema as
    | { shape?: Record<string, unknown> }
    | undefined;
  if (!schema?.shape) {
    return [];
  }
  return Object.keys(schema.shape);
}

function callTool(
  tool: RegisteredTool,
  args: Record<string, unknown> = {},
): Promise<ToolResult> {
  const handler = tool.handler as (
    args: Record<string, unknown>,
  ) => Promise<ToolResult>;
  return handler(args);
}

function headerRecord(headers: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  new Headers(headers).forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

function mockFetch(
  responseFor: (call: Captured) => Response,
): { fetchImpl: FetchLike; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    const captured: Captured = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: headerRecord(init?.headers),
      body: typeof init?.body === 'string' ? init.body : undefined,
    };
    calls.push(captured);
    return responseFor(captured);
  };
  return { fetchImpl, calls };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function clientWith(fetchImpl: FetchLike, sleep?: (ms: number) => Promise<void>) {
  return new MerchantClient(
    {
      apiKey,
      baseUrl: 'https://merchant.theypaid.io',
      timeoutMs: 1000,
    },
    fetchImpl,
    sleep,
  );
}

describe('loadConfig', () => {
  it('fails when THEYPAID_API_KEY is missing', () => {
    expect(() => loadConfig({})).toThrow(/THEYPAID_API_KEY is required/);
  });

  it('strips a trailing slash from the base URL', () => {
    const config = loadConfig({
      THEYPAID_API_KEY: apiKey,
      THEYPAID_BASE_URL: 'https://merchant.example/',
      THEYPAID_TIMEOUT_MS: '2500',
    });
    expect(config).toEqual({
      apiKey,
      baseUrl: 'https://merchant.example',
      timeoutMs: 2500,
    });
  });
});

describe('startup', () => {
  it('fails before connecting when the API key is missing', async () => {
    await expect(main({})).rejects.toThrow(/THEYPAID_API_KEY is required/);
  });
});

describe('merchant tools', () => {
  it('does not accept a store id argument', () => {
    const { fetchImpl } = mockFetch(() => jsonResponse(200, {}));
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl),
      apiKey,
    );
    for (const tool of Object.values(tools)) {
      expect(schemaKeys(tool)).not.toContain('storeId');
    }
  });

  it('lists assets with the apiKey header', async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse(200, [{ assetId: '22222222-2222-4222-8222-222222222222', symbol: 'USDT', network: 'tron' }]),
    );
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl),
      apiKey,
    );

    const result = await callTool(tools.list_store_assets);

    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toBe('https://merchant.theypaid.io/store/assets');
    expect(calls[0].headers.apikey).toBe(apiKey);
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toEqual([
      { assetId: '22222222-2222-4222-8222-222222222222', symbol: 'USDT', network: 'tron' },
    ]);
    expect(result.content[0].text).not.toContain(apiKey);
  });

  it('creates an invoice with the request fields and no store id', async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse(200, {
        id: '11111111-1111-4111-8111-111111111111',
        paymentLink: 'https://pay.example/inv-1',
        status: 'PENDING',
        amount: '12.5',
        address: 'TExample',
      }),
    );
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl),
      apiKey,
    );

    await callTool(tools.create_invoice, {
      assetId: '22222222-2222-4222-8222-222222222222',
      amountInTether: 12.5,
      acceptToleranceInTether: 0.5,
      requiredConfirmations: 2,
      description: 'order 1',
      callbackUrl: 'https://merchant.example/cb',
      redirectUrl: 'https://merchant.example/ok',
    });

    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe('https://merchant.theypaid.io/invoice');
    expect(calls[0].headers.apikey).toBe(apiKey);
    expect(JSON.parse(calls[0].body ?? '{}')).toEqual({
      assetId: '22222222-2222-4222-8222-222222222222',
      amountInTether: 12.5,
      acceptToleranceInTether: 0.5,
      requiredConfirmations: 2,
      description: 'order 1',
      callbackUrl: 'https://merchant.example/cb',
      redirectUrl: 'https://merchant.example/ok',
    });
    expect(calls[0].body).not.toContain('storeId');
    expect(calls[0].body).not.toContain('expiresMins');
  });

  it('reads, lists, and rechecks invoices', async () => {
    const { fetchImpl, calls } = mockFetch((call) => {
      if (call.url.includes('/recheck')) {
        return jsonResponse(200, { ok: true });
      }
      if (call.url.includes('/store/invoices')) {
        return jsonResponse(200, []);
      }
      return jsonResponse(200, { id: '33333333-3333-4333-8333-333333333333', status: 'PAID' });
    });
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl),
      apiKey,
    );
    const invoiceId = '33333333-3333-4333-8333-333333333333';

    await callTool(tools.get_invoice, { invoiceId });
    await callTool(tools.recheck_invoice, { invoiceId });
    await callTool(tools.list_store_invoices, {});
    await callTool(tools.list_store_invoices, { offset: 20, limit: 5 });

    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET https://merchant.theypaid.io/invoice/${invoiceId}`,
      `POST https://merchant.theypaid.io/invoice/${invoiceId}/recheck`,
      'GET https://merchant.theypaid.io/store/invoices?offset=0&limit=10',
      'GET https://merchant.theypaid.io/store/invoices?offset=20&limit=5',
    ]);
    for (const call of calls) {
      expect(call.headers.apikey).toBe(apiKey);
    }
  });

  it('returns a 404 body as a tool error and does not retry it', async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse(404, {
        statusCode: 404,
        reason: 'INVOICE_NOT_FOUND',
        description: 'The requested invoice does not exist.',
      }),
    );
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl),
      apiKey,
    );

    const result = await callTool(tools.get_invoice, {
      invoiceId: '44444444-4444-4444-8444-444444444444',
    });

    expect(calls).toHaveLength(1);
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toEqual({
      statusCode: 404,
      reason: 'INVOICE_NOT_FOUND',
      description: 'The requested invoice does not exist.',
    });
    expect(result.content[0].text).not.toContain(apiKey);
  });

  it('retries HTTP 500 and then returns the success body', async () => {
    let attempts = 0;
    const { fetchImpl, calls } = mockFetch(() => {
      attempts += 1;
      if (attempts === 1) {
        return jsonResponse(500, {
          statusCode: 500,
          reason: 'INTERNAL_SERVER_ERROR',
          description: 'An unexpected error occurred.',
        });
      }
      return jsonResponse(200, []);
    });
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl, async () => undefined),
      apiKey,
    );

    const result = await callTool(tools.list_store_assets);

    expect(calls).toHaveLength(2);
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0].text)).toEqual([]);
  });

  it('describes the constraint that stops the common mistake', () => {
    const { fetchImpl } = mockFetch(() => jsonResponse(200, {}));
    const tools = registerMerchantTools(
      new McpServer({ name: 'test', version: '0.0.0' }),
      clientWith(fetchImpl),
      apiKey,
    );

    expect(tools.list_store_assets.description).toMatch(/symbol/i);
    expect(tools.list_store_assets.description).toMatch(/network/i);
    expect(tools.create_invoice.description).toMatch(/not idempotent/i);
    expect(tools.get_invoice.description).toContain('WAITING');
    expect(tools.get_invoice.description).toContain('PAID');
    expect(tools.get_invoice.description).toContain('INSUFFICIENT');
    expect(tools.get_invoice.description).toContain('EXPIRED');
    expect(tools.list_store_invoices.description).toMatch(/full page/i);
    expect(tools.recheck_invoice.description).toContain('EXPIRED');
  });
});

describe('server instructions', () => {
  it('passes the agent instructions to the MCP server', () => {
    const { fetchImpl } = mockFetch(() => jsonResponse(200, {}));
    const server = createMerchantServer(clientWith(fetchImpl), apiKey);
    const inner = server.server as unknown as { _instructions?: string };
    expect(inner._instructions).toBe(SERVER_INSTRUCTIONS);
    expect(SERVER_INSTRUCTIONS).toContain('Fulfill only on PAID');
    expect(SERVER_INSTRUCTIONS).toContain('not idempotent');
  });
});
