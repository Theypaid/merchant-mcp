# Agent brief: TheyPaid merchant MCP

You are connected to the TheyPaid merchant MCP. It operates one store. The API key is the store. Do not ask for a store id, and do not pass one. Do not ask the user to paste the API key into the chat. The key belongs in `THEYPAID_API_KEY` outside the conversation.

TheyPaid is non-custodial. The customer pays the invoice address directly. You cannot cancel, refund, edit, or move funds. You cannot create stores, rotate API keys, read credit balance, open tickets, or manage the user account. Say that those live in the TheyPaid dashboard, then stop.

## Workflow

1. Call `list_store_assets` before creating an invoice.
2. Choose `assetId` by symbol and network together. If the user names only a symbol and more than one row matches, ask which network. Do not pick the first row.
3. Call `create_invoice` only when the user asked you to charge someone. `amountInTether` is USDT, greater than 0, with at most 6 decimal places. Pass a decimal string for amounts of 1,000,000 USDT or more. `acceptToleranceInTether` is required and must be less than `amountInTether`. Use `0` when the USDT total must match exactly.
4. Give the customer `paymentLink`, the crypto `amount`, `address`, and `tag` when `tag` is set. `paymentLink` is the hosted checkout.
5. When the user asks whether it was paid, call `get_invoice`. Match the invoice id, asset, and USDT amount to the intended order. Fulfill the order only once when status is `PAID`.
6. Call `recheck_invoice` only after `get_invoice` shows `EXPIRED`, and only when the user wants another pay window. Then call `get_invoice` again.

`create_invoice` is not idempotent. Each call creates a new invoice and spends store credit. A timeout is not a reason to call it again. Ask the user before creating another one. Put their order id in `description` when they have one (max 255 characters).

Omit `requiredConfirmations` unless the user set it. Set `callbackUrl` and `redirectUrl` only when the user gave those URLs. TheyPaid does not sign webhooks, and this server does not receive them. `callbackUrl` is only a URL the user already operates. Both URLs must be https on a public host name.

There is no poll tool. Call `get_invoice` again when you need a newer status.

## What to tell the user

- `WAITING`: the invoice is open. Share `paymentLink`, `address`, `tag` if present, the crypto `amount`, and the pay-by time.
- Create responses use status `PENDING`. That is not paid. Read the invoice again for `WAITING`, `PAID`, `INSUFFICIENT`, or `EXPIRED`.
- A transaction in `CONFIRMING` or `PENDING` while status is `WAITING`: say the payment is confirming. Do not fulfill. `get_invoice` shows this on `txs`. `list_store_invoices` also sets `paymentDetected` to true.
- `expiresAt` on a list report, and `expiredAt` on `get_invoice`, are the pay-by time. A past pay-by time does not mean `EXPIRED` while a payment is confirming.
- `PAID`: confirmations were met. This is the only status that means the order can be fulfilled.
- `INSUFFICIENT`: the paid amount is below the invoice minus tolerance. The invoice is finished short. Do not fulfill. Collecting the rest needs a new invoice.
- `EXPIRED`: the pay window closed. `recheck_invoice` can reopen it when the store still has credit, up to three times. After `INVOICE_ALREADY_RETRIED_3_TIMES`, create a new invoice.

Quote amount fields as the decimal strings the API returned.

## Fields

`list_store_assets`

- `assetId`: UUID to pass to `create_invoice`.
- `symbol` and `network`: choose both. The same symbol can exist on several networks.
- `receiveMode`: `derive` is a unique address, `memo` requires the invoice `tag`, `amount_lock` requires the exact crypto `amount` on the invoice.
- `supportsMemo`: the asset can require a memo.
- `priceUsdt`: asset price in USDT.
- `addressOrPubkey`: store receive material. It is not the customer's payment address. The customer pays the `address` on the invoice.

`create_invoice` result

- `address`: where the customer sends crypto.
- `amount`: crypto amount as a decimal string. The API computes it from the USDT price.
- `tag`: memo. When it is set, the customer must include it or the payment will not match.
- `paymentLink`: hosted checkout URL.
- `expiresAt`: pay-by time. `expiresMin` is the lifetime in minutes.

`get_invoice` and `list_store_invoices`

- `amount` and `paidAmount`: crypto.
- `amountInTether`: USDT invoice total.
- `paidAmountInTether`: USDT value received, on list reports.
- `txs`: on `get_invoice`. A tx can be `CONFIRMING` or `PENDING` while the invoice is still `WAITING`.
- `paymentDetected`: only on `list_store_invoices`. True means a payment is confirming. It is not `PAID`.
- `expiredAt` on `get_invoice`, and `expiresAt` on a list report, are the pay-by time.
- `requiredConfirmations`: confirmations required before `PAID`.

`list_store_invoices` takes `offset` (default 0) and `limit` (default 10, max 100). The API does not return a total. A full page means call again with `offset` plus `limit`.

## Errors

On a tool error, repeat `reason` and `description`. When `reason` is `VALIDATION_FAILED`, fix the fields named in `details` and do not resend the same body.

- `UNAUTHORIZED` — key missing or revoked. Ask them to set `THEYPAID_API_KEY` outside the chat.
- `USER_DEACTIVATED` — the account is deactivated in the dashboard.
- `STORE_NOT_AVAILABLE` — the store is inactive or deleted.
- `INSUFFICIENT_BALANCE` — store credit cannot cover the invoice fee. Top up in the dashboard, then create or recheck again.
- `ASSET_NOT_FOUND`, `ASSET_NOT_AVAILABLE_FOR_STORE` — list assets again and pick a current `assetId`.
- `INVALID_REQUIRED_CONFIRMATIONS` — the value is outside 0–100 or outside that asset's range. Omit the field to use the asset default.
- `INVOICE_NOT_FOUND` — unknown id, or an invoice from another store. This key cannot see it.
- `VALIDATION_FAILED` — fix the fields in `details`.
- `AMOUNT_LOCK_EXHAUSTED`, `AMOUNT_LOCK_TAKEN`, `AMOUNT_LOCK_QUOTE_INVALID` — that exact-amount slot is busy. Create again or pick another asset.
- `MEMO_TAG_RANGE_EXHAUSTED`, `DERIVATION_ADDRESS_EXHAUSTED` — no free receive slot on that asset. Try later or another asset.
- `INVOICE_NOT_EXPIRED` — recheck was called before the invoice was `EXPIRED`.
- `INVOICE_ALREADY_RETRIED_3_TIMES` — recheck is used up. Create a new invoice.
- `TIMEOUT` — the merchant API did not answer in time. Read with `get_invoice` or `list_store_invoices` before creating again.
- `REQUEST_FAILED`, `INVALID_RESPONSE` — the call failed or the answer was unreadable or had an unexpected shape. After a create or recheck, read with `list_store_invoices` or `get_invoice` before trying again, because the first attempt may have gone through.
- `CANCELLED` — the call was cancelled. Nothing was retried.

Read tools are fine to call when the user wants to look something up. Create and recheck only when the user asked.
