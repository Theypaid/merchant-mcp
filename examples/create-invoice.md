# Example: charge 49.99 USDT on Tron

This is a full session against `https://merchant.theypaid.io`. Identifiers below are illustrative. Use the ids your store returns.

## 1. Connect

Create a store API key at [dashboard.theypaid.io](https://dashboard.theypaid.io). Put it in the environment of the MCP client. See [cursor.mcp.json](cursor.mcp.json), [claude_desktop_config.json](claude_desktop_config.json), or [vscode.mcp.json](vscode.mcp.json).

The key never goes in a tool argument.

## 2. List assets

Tool: `list_store_assets`.

One row the agent can choose:

```json
{
  "assetId": "6f1c0e3a-8b2d-4c7e-9a10-2b3c4d5e6f70",
  "symbol": "USDT",
  "network": "tron",
  "receiveMode": "derive",
  "priceUsdt": "1.00"
}
```

If `USDT` also appears on another network, ask which network before creating.

## 3. Create the invoice

Tool: `create_invoice`.

```json
{
  "assetId": "6f1c0e3a-8b2d-4c7e-9a10-2b3c4d5e6f70",
  "amountInTether": 49.99,
  "acceptToleranceInTether": 0,
  "description": "order-1001"
}
```

Response the customer needs:

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "amount": "49.99",
  "address": "TCustomerPayAddress",
  "status": "PENDING",
  "expiresAt": "2026-11-17T20:00:00.000Z",
  "paymentLink": "https://pay.theypaid.io/invoice/11111111-1111-4111-8111-111111111111"
}
```

Send the customer the `paymentLink`. `PENDING` means the invoice was created. It does not mean the customer paid. If `tag` is present, the memo is required. `receiveMode: amount_lock` means the crypto `amount` must match exactly.

Calling `create_invoice` again creates a second invoice and spends credit again.

## 4. Read it back

Tool: `get_invoice`.

```json
{ "invoiceId": "11111111-1111-4111-8111-111111111111" }
```

While the customer has not paid:

```json
{
  "status": "WAITING",
  "paidAmount": "0",
  "txs": [],
  "expiredAt": "2026-11-17T20:00:00.000Z"
}
```

While a payment is confirming, `status` stays `WAITING` and a tx looks like this:

```json
{
  "txid": "abc123txid",
  "status": "CONFIRMING",
  "amount": "49.99",
  "confirmations": 3
}
```

Fulfill the order only when `get_invoice` returns `"status": "PAID"`.

## 5. List and recheck

Tool: `list_store_invoices` with `{ "offset": 0, "limit": 10 }`. A report can include `"paymentDetected": true` while status is still `WAITING`.

If status is `EXPIRED` and the user wants another pay window:

```json
{ "invoiceId": "11111111-1111-4111-8111-111111111111" }
```

Tool: `recheck_invoice`. Success is `{ "ok": true }`. Then call `get_invoice` again.
