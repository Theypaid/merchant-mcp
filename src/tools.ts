import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { MerchantClient } from './client.js';
import { errorPayload, toolFailure, toolSuccess } from './tool-result.js';

export function registerMerchantTools(
  server: McpServer,
  client: MerchantClient,
  apiKey: string,
): Record<string, RegisteredTool> {
  return {
    list_store_assets: server.registerTool(
      'list_store_assets',
      {
        title: 'List store assets',
        description:
          'List crypto assets this store can accept. Pick assetId by symbol and network together. If the user names only a symbol and more than one row matches, ask which network. receiveMode tells the customer what to send: derive is a unique address, memo requires the invoice tag, amount_lock requires the exact crypto amount on the invoice. priceUsdt is the asset price. addressOrPubkey is the store receive material, not the customer payment address. Use an assetId from this list when creating an invoice. The store is fixed by the API key.',
      },
      async (extra) =>
        runTool(apiKey, () => client.listAssets({ signal: extra?.signal })),
    ),

    create_invoice: server.registerTool(
      'create_invoice',
      {
        title: 'Create invoice',
        description:
          'Create a USDT-denominated invoice for this store, same as POST /invoice. amountInTether is the price in USDT. acceptToleranceInTether is required (minimum 0); pass 0 when the USDT total must match exactly. Omit requiredConfirmations unless the user set it. Set callbackUrl and redirectUrl only when the user gave those URLs. Put an order id in description when the user has one (max 255). This call is not idempotent: each call creates a new invoice and spends store credit. A timeout is not a reason to call it again. These tools cannot cancel, refund, or edit the invoice. The result includes address, crypto amount, optional tag, and paymentLink. paymentLink is the hosted checkout. If tag is set, the customer must include that memo. The create status is PENDING until get_invoice returns WAITING, PAID, INSUFFICIENT, or EXPIRED.',
        inputSchema: {
          assetId: z
            .uuid()
            .describe(
              'Asset UUID from list_store_assets. Match symbol and network.',
            ),
          amountInTether: z.number().min(0).describe('Invoice amount in USDT'),
          acceptToleranceInTether: z
            .number()
            .min(0)
            .describe(
              'Underpayment in USDT still accepted as paid. Use 0 for an exact USDT total.',
            ),
          requiredConfirmations: z
            .number()
            .int()
            .min(0)
            .max(100)
            .optional()
            .describe(
              'Required on-chain confirmations (0-100). Omit to use the asset default.',
            ),
          description: z
            .string()
            .max(255)
            .optional()
            .describe('Optional note stored on the invoice, such as an order id'),
          callbackUrl: z
            .url()
            .max(2048)
            .optional()
            .describe(
              'Callback URL the user already operates. Set only when the user supplied it.',
            ),
          redirectUrl: z
            .url()
            .max(2048)
            .optional()
            .describe(
              'Browser redirect after payment. Set only when the user supplied it.',
            ),
        },
      },
      async ({
        assetId,
        amountInTether,
        acceptToleranceInTether,
        requiredConfirmations,
        description,
        callbackUrl,
        redirectUrl,
      }, extra) =>
        runTool(apiKey, () =>
          client.createInvoice({
            assetId,
            amountInTether,
            acceptToleranceInTether,
            ...(requiredConfirmations !== undefined
              ? { requiredConfirmations }
              : {}),
            ...(description !== undefined ? { description } : {}),
            ...(callbackUrl !== undefined ? { callbackUrl } : {}),
            ...(redirectUrl !== undefined ? { redirectUrl } : {}),
          }, { signal: extra?.signal }),
        ),
    ),

    get_invoice: server.registerTool(
      'get_invoice',
      {
        title: 'Get invoice',
        description:
          'Get one invoice for this store by UUID. Quote amount fields as decimal strings. amount and paidAmount are crypto. amountInTether is the USDT invoice total. Status is only WAITING, PAID, INSUFFICIENT, or EXPIRED. A transaction in CONFIRMING or PENDING while status is WAITING means the payment is still confirming. expiredAt is the pay-by time and does not mean EXPIRED while a payment is confirming. This result has no paymentDetected field; that flag is on list_store_invoices. PAID is the only status that means the order can be fulfilled. INSUFFICIENT is finished short; fulfilling it is wrong, and collecting the rest needs a new invoice. EXPIRED means the pay window closed. Do not invent a status.',
        inputSchema: {
          invoiceId: z.uuid().describe('Invoice UUID'),
        },
      },
      async ({ invoiceId }, extra) =>
        runTool(apiKey, () =>
          client.getInvoice(invoiceId, { signal: extra?.signal }),
        ),
    ),

    list_store_invoices: server.registerTool(
      'list_store_invoices',
      {
        title: 'List store invoices',
        description:
          'List invoices for this store. The store is fixed by the API key. offset defaults to 0 and limit defaults to 10, maximum 100. The API does not return a total. A full page means call again with offset plus limit.',
        inputSchema: {
          offset: z
            .number()
            .int()
            .min(0)
            .default(0)
            .describe('Number of invoices to skip'),
          limit: z
            .number()
            .int()
            .min(1)
            .max(100)
            .default(10)
            .describe('Page size (max 100)'),
        },
      },
      async ({ offset, limit }, extra) =>
        runTool(apiKey, () =>
          client.listInvoices(offset ?? 0, limit ?? 10, { signal: extra?.signal }),
        ),
    ),

    recheck_invoice: server.registerTool(
      'recheck_invoice',
      {
        title: 'Recheck expired invoice',
        description:
          'Recheck an invoice only after get_invoice shows EXPIRED. It reopens that invoice for another pay window when the store still has credit. It does not move funds. Then call get_invoice. INVOICE_NOT_EXPIRED means it was the wrong invoice state. INVOICE_ALREADY_RETRIED_3_TIMES means stop and create a new invoice.',
        inputSchema: {
          invoiceId: z.uuid().describe('Invoice UUID'),
        },
      },
      async ({ invoiceId }, extra) =>
        runTool(apiKey, () =>
          client.recheckInvoice(invoiceId, { signal: extra?.signal }),
        ),
    ),
  };
}

async function runTool(apiKey: string, fn: () => Promise<unknown>) {
  try {
    return toolSuccess(await fn(), apiKey);
  } catch (error) {
    return toolFailure(errorPayload(error, apiKey), apiKey);
  }
}
