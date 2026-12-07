import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import type { MerchantClient } from './client.js';
import { registerMerchantTools } from './tools.js';

export const SERVER_NAME = 'theypaid-merchant-mcp';
export const SERVER_VERSION = '1.0.1';

export const SERVER_INSTRUCTIONS = [
  'One TheyPaid store. The API key is the store. Do not pass a store id.',
  'Non-custodial. Customers pay address plus tag when tag is set, for the crypto amount. Also give them paymentLink.',
  'Amounts you send are USDT. Call list_store_assets and match symbol and network before create_invoice.',
  'Use a decimal string for invoice amounts of 1,000,000 USDT or more. Check the returned invoice id, asset, and amount against the order before fulfillment.',
  'get_invoice and list_store_invoices return only WAITING, PAID, INSUFFICIENT, or EXPIRED. create_invoice returns PENDING, which only means it was created. Fulfill only on PAID. A detected or confirming payment stays WAITING.',
  'create_invoice spends credit and is not idempotent. After TIMEOUT or REQUEST_FAILED from create_invoice or recheck_invoice, read with list_store_invoices or get_invoice before trying again. These tools cannot cancel, refund, edit, top up credit, or manage the store.',
  'recheck_invoice is only for EXPIRED, then get_invoice.',
  'On a tool error, repeat reason and description. INVALID_RESPONSE on a write may mean the write succeeded; read before trying again. Read tools are fine. Create and recheck only when the user asked.',
].join('\n');

export function createMerchantServer(
  client: MerchantClient,
  apiKey: string,
): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerMerchantTools(server, client, apiKey);
  return server;
}
