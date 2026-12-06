import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const create = args.includes('--create');
const recheckId = option('--recheck');
const write = create || Boolean(recheckId);

if (!process.env.THEYPAID_API_KEY?.trim()) {
  throw new Error('Set THEYPAID_API_KEY in the environment before running the live test.');
}
if (create && recheckId) throw new Error('Choose either --create or --recheck.');
if (write && !args.includes('--yes')) {
  throw new Error('Writes spend store credit. Add --yes to confirm this live test.');
}
if (create && (!option('--asset') || !option('--amount'))) {
  throw new Error('Creation requires --asset <assetId> and --amount <USDT amount>.');
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, 'dist', 'index.js')],
  env: process.env,
});
const client = new Client({ name: 'theypaid-live-test', version: '1.0.0' });

async function call(name, arguments_) {
  const result = await client.callTool({ name, arguments: arguments_ });
  const body = JSON.parse(result.content[0].text);
  if (result.isError) throw new Error(`${name}: ${body.reason}: ${body.description}`);
  return body;
}

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'create_invoice', 'get_invoice', 'list_store_assets', 'list_store_invoices', 'recheck_invoice',
  ]);
  console.log('Connected to current build; five MCP tools are available.');

  const assets = await call('list_store_assets', {});
  assert(Array.isArray(assets));
  console.log(`Store assets: ${assets.length}`);
  const invoices = await call('list_store_invoices', { offset: 0, limit: 10 });
  assert(Array.isArray(invoices));
  console.log(`Invoice list: ${invoices.length} row(s) on the first page.`);
  if (invoices[0]) {
    const invoice = await call('get_invoice', { invoiceId: invoices[0].id });
    assert.equal(invoice.id, invoices[0].id);
    console.log(`Latest invoice: ${invoice.id}, ${invoice.status}`);
  }

  if (create) {
    const assetId = option('--asset');
    assert(assets.some((asset) => asset.assetId === assetId), 'Asset ID is not in this store');
    const invoice = await call('create_invoice', {
      assetId,
      amountInTether: option('--amount'),
      acceptToleranceInTether: '0',
      description: `MCP live test ${new Date().toISOString()}`,
    });
    console.log(`Created invoice ${invoice.id}, status ${invoice.status}, payment link ${invoice.paymentLink}`);
    const current = await call('get_invoice', { invoiceId: invoice.id });
    console.log(`Read-after-create status: ${current.status}`);
  }

  if (recheckId) {
    const before = await call('get_invoice', { invoiceId: recheckId });
    assert.equal(before.status, 'EXPIRED', 'Recheck requires an expired invoice');
    await call('recheck_invoice', { invoiceId: recheckId });
    const after = await call('get_invoice', { invoiceId: recheckId });
    console.log(`Rechecked invoice ${recheckId}; current status ${after.status}`);
  }
  console.log('Live test passed.');
} finally {
  await client.close();
}
