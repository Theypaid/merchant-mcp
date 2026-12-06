# Tool reference

The server exposes five tools. The store API key selects the store. No tool accepts `storeId`.

`list_store_assets`, `get_invoice`, and `list_store_invoices` are annotated `readOnlyHint: true`. `create_invoice` and `recheck_invoice` are annotated `destructiveHint: true` and `idempotentHint: false`, because each call spends store credit.

Amounts you send are USDT numbers or decimal strings with at most 6 decimal places. Use strings at or above 1,000,000 USDT so the intended digits are preserved. The server converts them to API JSON numbers only if that conversion leaves the amount unchanged. Amounts you read back are decimal strings. Quote them as returned. Dates are ISO-8601 strings.

`asset.symbol` on an invoice is the asset display name. `symbol` on `list_store_assets` is the asset symbol. Match a symbol from `list_store_assets`, then pass that row's `assetId`.

## list_store_assets

List assets this store can accept. Call this before `create_invoice`.

Input: none.

Output: array of assets.

| Field | Type | Meaning |
| --- | --- | --- |
| `assetId` | UUID | Pass this to `create_invoice` |
| `symbol` | string | Asset symbol. The same symbol can exist on more than one `network` |
| `network` | string | Chain name, such as `bitcoin` or `tron` |
| `type` | string | Asset type, such as `coin` or `token` |
| `supportsMemo` | boolean | The asset can require a memo |
| `receiveMode` | `derive`, `memo`, or `amount_lock` | What the customer must send. Optional |
| `priceUsdt` | string | Asset price in USDT. Optional |
| `addressOrPubkey` | string | Store receive material. This is not the customer's payment address |
| `logo` | object | Optional. `original`, `small`, and sometimes `medium` and `large`, each `{ "url": string }` |

`receiveMode` tells the customer what to do:

- `derive`: pay the unique invoice `address`.
- `memo`: pay `address` and include the invoice `tag`.
- `amount_lock`: send the exact crypto `amount` on the invoice. A different amount does not match.

```json
[
  {
    "assetId": "6f1c0e3a-8b2d-4c7e-9a10-2b3c4d5e6f70",
    "symbol": "USDT",
    "network": "tron",
    "type": "token",
    "supportsMemo": false,
    "receiveMode": "derive",
    "priceUsdt": "1.00",
    "addressOrPubkey": "TXYZstoreReceiveMaterial",
    "logo": {
      "original": { "url": "https://img.theypaid.io/usdt.png" },
      "small": { "url": "https://img.theypaid.io/usdt-small.png" }
    }
  }
]
```

## create_invoice

Create one invoice. Same body as `POST /invoice`. Each call creates a new invoice and spends store credit. A timeout is not a reason to call it again.

| Field | Required | Type | Limits |
| --- | --- | --- | --- |
| `assetId` | yes | UUID | From `list_store_assets` |
| `amountInTether` | yes | number or decimal string | Greater than 0, at most 9,000,000,000, at most 6 decimal places. Use a string at or above 1,000,000 |
| `acceptToleranceInTether` | yes | number or decimal string | Minimum 0 and less than `amountInTether` after normalization, at most 6 decimal places. `0` means an exact USDT total |
| `requiredConfirmations` | no | integer | 0–100. Omit to use the asset default |
| `description` | no | string | Max 255. Use it for an order id |
| `callbackUrl` | no | URL | https on a public host name, max 2048. Only when the user supplied it |
| `redirectUrl` | no | URL | https on a public host name, max 2048. Only when the user supplied it |

The server does not send `expiresMins` or `storeId`. A public host name means no IP address, no `localhost`, and no `.local`, `.localhost`, `.internal`, `.lan`, or `.home.arpa` name. Float noise such as `0.1 + 0.2` is normalized to 6 decimals before comparison and sending. A large value that cannot be represented unchanged as an API JSON number is rejected.

`create_invoice` is sent once. If it fails with `TIMEOUT`, `REQUEST_FAILED`, `INVALID_RESPONSE`, or a 5xx, the invoice may still have been created. Check `list_store_invoices` before calling it again.

```json
{
  "assetId": "6f1c0e3a-8b2d-4c7e-9a10-2b3c4d5e6f70",
  "amountInTether": 49.99,
  "acceptToleranceInTether": 0,
  "description": "order-1001"
}
```

Output:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | UUID | Invoice id for `get_invoice` |
| `asset` | object | Network, display name in `symbol`, confirmations, price, optional logo |
| `amount` | string | Crypto amount the customer sends |
| `expiresMin` | number | Lifetime in minutes |
| `expiresAt` | string | Pay-by time |
| `address` | string | Where the customer sends crypto |
| `tag` | string | Memo. Present when the customer must include it |
| `status` | `PENDING` | Create status. This is not paid. Read the invoice for `WAITING` |
| `paymentLink` | string | Hosted checkout |

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "asset": {
    "id": "6f1c0e3a-8b2d-4c7e-9a10-2b3c4d5e6f70",
    "network": "tron",
    "symbol": "Tether",
    "type": "token",
    "supportsMemo": false,
    "requiredConfirmations": 20,
    "minimumConfirmations": 1,
    "maximumConfirmations": 100,
    "priceInTether": "1.00",
    "priceUpdatedAt": 1763400000
  },
  "amount": "49.99",
  "expiresMin": 60,
  "expiresAt": "2026-11-17T20:00:00.000Z",
  "address": "TCustomerPayAddress",
  "status": "PENDING",
  "paymentLink": "https://pay.theypaid.io/invoice/11111111-1111-4111-8111-111111111111"
}
```

Give the customer `paymentLink`, `address`, the crypto `amount`, and `tag` when `tag` is set.

## get_invoice

Read one invoice. `GET /invoice/{invoiceId}`.

| Field | Required | Type |
| --- | --- | --- |
| `invoiceId` | yes | UUID |

Output:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | UUID | Invoice id |
| `asset` | object | Same asset shape as create |
| `store` | object | `id`, `name`, optional `logo` |
| `address` | string | Customer payment address |
| `tag` | string | Memo, when required |
| `amount` | string | Crypto amount due |
| `amountInTether` | string | USDT invoice total |
| `paidAmount` | string | Crypto received |
| `txs` | array | `{ txid, status, amount, confirmations }` |
| `requiredConfirmations` | number | Confirmations required before `PAID` |
| `status` | enum | `WAITING`, `PAID`, `INSUFFICIENT`, or `EXPIRED` |
| `description` | string | Optional note |
| `createdAt` | string | Created time |
| `expiredAt` | string | Pay-by time. The field name is `expiredAt` |
| `paidAt` | string | Set when paid |
| `paymentLink` | string | Hosted checkout |
| `redirectUrl` | string | Present when one was stored |

This object has no `paymentDetected` field. A tx with status `CONFIRMING` or `PENDING` while the invoice is `WAITING` means the payment is still confirming. `PAID` is the only status that means the order can be fulfilled.

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "asset": {
    "id": "6f1c0e3a-8b2d-4c7e-9a10-2b3c4d5e6f70",
    "network": "tron",
    "symbol": "Tether",
    "type": "token",
    "supportsMemo": false,
    "requiredConfirmations": 20,
    "minimumConfirmations": 1,
    "maximumConfirmations": 100,
    "priceInTether": "1.00",
    "priceUpdatedAt": 1763400000
  },
  "store": {
    "id": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    "name": "Example Store"
  },
  "address": "TCustomerPayAddress",
  "amount": "49.99",
  "amountInTether": "49.99",
  "paidAmount": "49.99",
  "txs": [
    {
      "txid": "abc123txid",
      "status": "CONFIRMED",
      "amount": "49.99",
      "confirmations": 20
    }
  ],
  "requiredConfirmations": 20,
  "status": "PAID",
  "description": "order-1001",
  "createdAt": "2026-11-17T19:00:00.000Z",
  "expiredAt": "2026-11-17T20:00:00.000Z",
  "paidAt": "2026-11-17T19:10:00.000Z",
  "paymentLink": "https://pay.theypaid.io/invoice/11111111-1111-4111-8111-111111111111"
}
```

## list_store_invoices

List invoices for this store. `GET /store/invoices`.

| Field | Required | Type | Default |
| --- | --- | --- | --- |
| `offset` | no | integer, minimum 0 | 0 |
| `limit` | no | integer, 1–100 | 10 |

The API does not return a total. A full page means call again with `offset + limit`.

Each item is a report:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | UUID | Invoice id |
| `address` | string | Payment address |
| `tag` | string | Optional memo |
| `amount` | string | Crypto due |
| `amountInTether` | string | USDT total |
| `paidAmount` | string | Crypto received |
| `paidAmountInTether` | string | USDT value received |
| `status` | enum | `WAITING`, `PAID`, `INSUFFICIENT`, or `EXPIRED` |
| `paymentDetected` | boolean | True while a matched payment is still confirming and status is `WAITING` or `INSUFFICIENT` |
| `description` | string | Optional |
| `createdAt` | string | Created time |
| `expiresAt` | string | Pay-by time |
| `paidAt` | string | Optional |
| `store` | object | `id`, `name`, `createdAt`, optional `logo` |
| `asset` | object | Same asset shape as create |
| `paymentLink` | string | Hosted checkout |

`paymentDetected: true` does not mean `PAID`. `expiresAt` in the past does not mean `EXPIRED` while `paymentDetected` is true.

## recheck_invoice

Reopen an expired invoice. `POST /invoice/{invoiceId}/recheck`.

| Field | Required | Type |
| --- | --- | --- |
| `invoiceId` | yes | UUID |

Call it only after `get_invoice` shows `EXPIRED`. It spends credit for another pay window. It does not move funds. Then call `get_invoice`.

Success:

```json
{ "ok": true }
```

`INVOICE_NOT_EXPIRED` means the invoice was not `EXPIRED`. `INVOICE_ALREADY_RETRIED_3_TIMES` means recheck is used up and a new invoice is required.
