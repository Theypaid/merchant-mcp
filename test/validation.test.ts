import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';

import { MerchantClient, type FetchLike } from '../src/client.js';
import { loadConfig } from '../src/config.js';
import { SERVER_INSTRUCTIONS } from '../src/server.js';
import { registerMerchantTools } from '../src/tools.js';

const apiKey = 'tp_live_secret_key';
const assetId = '22222222-2222-4222-8222-222222222222';

type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

function setup() {
  const bodies: unknown[] = [];
  const fetchImpl: FetchLike = async (_input, init) => {
    bodies.push(typeof init?.body === 'string' ? JSON.parse(init.body) : undefined);
    return new Response(JSON.stringify({
      id: '11111111-1111-4111-8111-111111111111',
      status: 'PENDING', amount: '10', address: 'TExample', paymentLink: 'https://pay.example/invoice',
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const tools = registerMerchantTools(
    new McpServer({ name: 'test', version: '0.0.0' }),
    new MerchantClient(
      { apiKey, baseUrl: 'https://merchant.theypaid.io', timeoutMs: 1000 },
      fetchImpl,
    ),
    apiKey,
  );
  return { tools, bodies };
}

function callTool(tool: RegisteredTool, args: Record<string, unknown>): Promise<ToolResult> {
  return (tool.handler as (args: Record<string, unknown>) => Promise<ToolResult>)(args);
}

describe('create_invoice amounts', () => {
  it('rejects a tolerance as large as the amount without calling the API', async () => {
    const { tools, bodies } = setup();
    const result = await callTool(tools.create_invoice, {
      assetId,
      amountInTether: 10,
      acceptToleranceInTether: 10,
    });

    expect(bodies).toHaveLength(0);
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      reason: 'VALIDATION_FAILED',
      details: { acceptToleranceInTether: ['must be less than amountInTether after normalization'] },
    });
  });

  it('removes float noise before sending', async () => {
    const { tools, bodies } = setup();
    await callTool(tools.create_invoice, {
      assetId,
      amountInTether: 0.1 + 0.2,
      acceptToleranceInTether: 0,
    });

    expect(bodies[0]).toMatchObject({ amountInTether: 0.3, acceptToleranceInTether: 0 });
  });

  it('rejects equal amounts after normalization', async () => {
    const { tools, bodies } = setup();
    const result = await callTool(tools.create_invoice, {
      assetId,
      amountInTether: 0.1 + 0.2,
      acceptToleranceInTether: 0.3,
    });
    expect(result.isError).toBe(true);
    expect(bodies).toHaveLength(0);
  });

  it('preserves a large decimal string only when the API number is exact', async () => {
    const { tools, bodies } = setup();
    await callTool(tools.create_invoice, {
      assetId, amountInTether: '1000000.000001', acceptToleranceInTether: '0',
    });
    expect(bodies[0]).toMatchObject({ amountInTether: 1000000.000001 });

    const rejected = await callTool(tools.create_invoice, {
      assetId, amountInTether: '8999999999.000001', acceptToleranceInTether: '0',
    });
    expect(rejected.isError).toBe(true);
    expect(bodies).toHaveLength(1);
  });
});

describe('tool annotations', () => {
  it('marks reads as read-only and writes as destructive and not idempotent', () => {
    const { tools } = setup();
    for (const name of ['list_store_assets', 'get_invoice', 'list_store_invoices']) {
      expect(tools[name].annotations).toMatchObject({ readOnlyHint: true });
    }
    for (const name of ['create_invoice', 'recheck_invoice']) {
      expect(tools[name].annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      });
    }
  });
});

describe('server instructions', () => {
  it('do not contradict the PENDING status that create_invoice returns', () => {
    expect(SERVER_INSTRUCTIONS).toContain('create_invoice returns PENDING');
    expect(SERVER_INSTRUCTIONS).not.toMatch(/^Status is only/m);
  });
});

describe('loadConfig checks', () => {
  const key = { THEYPAID_API_KEY: apiKey };

  it.each([
    ['merchant.theypaid.io', /full URL/],
    ['ftp://merchant.theypaid.io', /must use https/],
    ['http://merchant.theypaid.io', /must use https/],
    ['https://merchant.theypaid.io?x=1', /query string/],
    ['https://user:pass@merchant.theypaid.io', /credentials/],
  ])('rejects THEYPAID_BASE_URL=%s', (value, message) => {
    expect(() => loadConfig({ ...key, THEYPAID_BASE_URL: value })).toThrow(message);
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:8080', 'http://[::1]:8080'])(
    'allows plain http for %s',
    (value) => {
      expect(loadConfig({ ...key, THEYPAID_BASE_URL: value }).baseUrl).toBe(value);
    },
  );

  it('strips every trailing slash', () => {
    expect(
      loadConfig({ ...key, THEYPAID_BASE_URL: 'https://merchant.example/api//' }).baseUrl,
    ).toBe('https://merchant.example/api');
  });

  it.each(['0', '-5', 'abc', '3000000000'])('rejects THEYPAID_TIMEOUT_MS=%s', (value) => {
    expect(() => loadConfig({ ...key, THEYPAID_TIMEOUT_MS: value })).toThrow(
      /THEYPAID_TIMEOUT_MS/,
    );
  });
});
