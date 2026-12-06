// These tests go through a real MCP client and server over an in-memory
// transport, so input schemas, defaults, annotations, instructions and
// cancellation are exercised the way an MCP host sees them.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MerchantClient, type FetchLike } from '../src/client.js';
import { SERVER_INSTRUCTIONS, createMerchantServer } from '../src/server.js';

const apiKey = 'tp_live_secret_key';
const assetId = '22222222-2222-4222-8222-222222222222';
const invoiceId = '33333333-3333-4333-8333-333333333333';

type Call = { method: string; url: string; body?: unknown; signal?: AbortSignal };
type TextResult = { content: { type: string; text: string }[]; isError?: boolean };

let client: Client | undefined;

afterEach(async () => {
  await client?.close();
  client = undefined;
});

async function connect(
  respond: (call: Call) => Response | Promise<Response> = () =>
    new Response('{"ok":true}', { status: 200 }),
) {
  const calls: Call[] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    const call: Call = {
      method: init?.method ?? 'GET',
      url: String(input),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init?.signal ?? undefined,
    };
    calls.push(call);
    return respond(call);
  };
  const server = createMerchantServer(
    new MerchantClient(
      { apiKey, baseUrl: 'https://merchant.theypaid.io', timeoutMs: 5000 },
      fetchImpl,
    ),
    apiKey,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientSide);
  return { client, calls };
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<TextResult> {
  return (await client!.callTool({ name, arguments: args })) as TextResult;
}

describe('what an MCP host sees', () => {
  it('lists five tools with titles and annotations', async () => {
    await connect();
    const { tools } = await client!.listTools();
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));

    expect(Object.keys(byName).sort()).toEqual([
      'create_invoice',
      'get_invoice',
      'list_store_assets',
      'list_store_invoices',
      'recheck_invoice',
    ]);
    for (const tool of tools) {
      expect(tool.title).toBeTruthy();
      expect(tool.annotations).toBeDefined();
      expect(JSON.stringify(tool.inputSchema)).not.toContain('storeId');
    }
    expect(byName.get_invoice.annotations?.readOnlyHint).toBe(true);
    expect(byName.create_invoice.annotations).toMatchObject({
      destructiveHint: true,
      idempotentHint: false,
    });
    expect(byName.create_invoice.inputSchema.required).toEqual([
      'assetId',
      'amountInTether',
      'acceptToleranceInTether',
    ]);
  });

  it('sends the server instructions', async () => {
    await connect();
    expect(client!.getInstructions()).toBe(SERVER_INSTRUCTIONS);
  });

  it('applies list_store_invoices defaults when no arguments are given', async () => {
    const { calls } = await connect(() => new Response('[]', { status: 200 }));
    await call('list_store_invoices');

    expect(calls[0].url).toBe(
      'https://merchant.theypaid.io/store/invoices?offset=0&limit=10',
    );
  });

  it('creates an invoice with the rounded body', async () => {
    const { calls } = await connect(
      () => new Response(JSON.stringify({
        id: invoiceId, status: 'PENDING', amount: '0.3', address: 'TExample',
        paymentLink: `https://pay.example/invoice/${invoiceId}`,
      }), { status: 200 }),
    );
    const result = await call('create_invoice', {
      assetId,
      amountInTether: 0.1 + 0.2,
      acceptToleranceInTether: 0,
      callbackUrl: 'https://shop.example/theypaid',
    });

    expect(result.isError).toBeFalsy();
    expect(calls[0]).toMatchObject({
      method: 'POST',
      body: {
        assetId,
        amountInTether: 0.3,
        acceptToleranceInTether: 0,
        callbackUrl: 'https://shop.example/theypaid',
      },
    });
  });

  it('accepts a precise decimal string and sends a JSON number to TheyPaid', async () => {
    const { calls } = await connect(() => new Response(JSON.stringify({
      id: invoiceId, status: 'PENDING', amount: '1000000.000001', address: 'TExample',
      paymentLink: `https://pay.example/invoice/${invoiceId}`,
    }), { status: 200 }));
    const result = await call('create_invoice', {
      assetId, amountInTether: '1000000.000001', acceptToleranceInTether: '0',
    });
    expect(result.isError).toBeFalsy();
    expect(calls[0].body).toMatchObject({ amountInTether: 1000000.000001 });
  });
});

describe('input the schema rejects before any API call', () => {
  const good = { assetId, amountInTether: 10, acceptToleranceInTether: 0 };

  it.each([
    ['get_invoice', { invoiceId: 'not-a-uuid' }, 'invoiceId'],
    ['create_invoice', { ...good, amountInTether: 0 }, 'amountInTether'],
    ['create_invoice', { ...good, amountInTether: -5 }, 'amountInTether'],
    ['create_invoice', { ...good, amountInTether: 1e300 }, 'amountInTether'],
    ['create_invoice', { ...good, amountInTether: 1.1234567 }, 'amountInTether'],
    ['create_invoice', { ...good, amountInTether: '10.0000001' }, 'amountInTether'],
    ['create_invoice', { ...good, acceptToleranceInTether: -1 }, 'acceptToleranceInTether'],
    ['create_invoice', { ...good, callbackUrl: 'http://shop.example/cb' }, 'callbackUrl'],
    ['create_invoice', { ...good, callbackUrl: 'https://169.254.169.254/latest' }, 'callbackUrl'],
    ['create_invoice', { ...good, callbackUrl: 'https://localhost/cb' }, 'callbackUrl'],
    ['create_invoice', { ...good, callbackUrl: 'https://printer.local/cb' }, 'callbackUrl'],
    ['create_invoice', { ...good, redirectUrl: 'javascript:alert(1)' }, 'redirectUrl'],
    ['create_invoice', { ...good, description: 'x'.repeat(256) }, 'description'],
    ['create_invoice', { ...good, requiredConfirmations: 101 }, 'requiredConfirmations'],
    ['list_store_invoices', { limit: 101 }, 'limit'],
    ['list_store_invoices', { offset: -1 }, 'offset'],
  ])('%s rejects %j', async (name, args, field) => {
    const { calls } = await connect();
    const result = await call(name, args);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(field);
    expect(calls).toHaveLength(0);
  });

  it('rejects a tolerance as large as the amount', async () => {
    const { calls } = await connect();
    const result = await call('create_invoice', { ...good, acceptToleranceInTether: 10 });

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text).reason).toBe('VALIDATION_FAILED');
    expect(calls).toHaveLength(0);
  });
});

describe('cancellation from the MCP host', () => {
  it('aborts the HTTP request when the host cancels the tool call', async () => {
    let seen: AbortSignal | undefined;
    const { calls } = await connect(
      (requestCall) =>
        new Promise<Response>((_resolve, reject) => {
          seen = requestCall.signal;
          requestCall.signal?.addEventListener('abort', () =>
            reject(new DOMException('This operation was aborted', 'AbortError')),
          );
        }),
    );
    const controller = new AbortController();
    const pending = client!.callTool(
      { name: 'get_invoice', arguments: { invoiceId } },
      undefined,
      { signal: controller.signal },
    );
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    controller.abort();

    await expect(pending).rejects.toThrow();
    await vi.waitFor(() => expect(seen?.aborted).toBe(true));
    expect(calls).toHaveLength(1);
  });
});
