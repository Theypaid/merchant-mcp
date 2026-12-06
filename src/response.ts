import { z } from 'zod';

import { MerchantResponseError } from './errors.js';

export type ResponseKind = 'assets' | 'created' | 'invoice' | 'invoices' | 'rechecked';

const invoiceStatus = z.enum(['WAITING', 'PAID', 'INSUFFICIENT', 'EXPIRED']);
const schemas = {
  assets: z.array(z.object({ assetId: z.uuid(), symbol: z.string(), network: z.string() })),
  created: z.object({
    id: z.uuid(),
    status: z.literal('PENDING'),
    amount: z.string(),
    address: z.string(),
    paymentLink: z.string(),
  }),
  invoice: z.object({ id: z.uuid(), status: invoiceStatus }),
  invoices: z.array(z.object({ id: z.uuid(), status: invoiceStatus })),
  rechecked: z.object({ ok: z.literal(true) }),
} as const;

/** Fail closed when a successful HTTP response is unusable by an MCP client. */
export function validateResponse(
  kind: ResponseKind,
  value: unknown,
  status: number,
  isPost: boolean,
  expectedInvoiceId?: string,
): unknown {
  if (
    schemas[kind].safeParse(value).success &&
    (expectedInvoiceId === undefined || (value as { id: string }).id.toLowerCase() === expectedInvoiceId.toLowerCase())
  ) return value;
  const mayHaveChanged = isPost
    ? ' The request may have succeeded. Check list_store_invoices or get_invoice before trying again.'
    : '';
  throw new MerchantResponseError(
    `TheyPaid answered HTTP ${status} with an unexpected ${kind} response.${mayHaveChanged}`,
    status,
  );
}
