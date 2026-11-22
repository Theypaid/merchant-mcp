# Errors

A failed tool call returns `isError: true` and a JSON text body. Show `reason` and `description` to the user.

```json
{
  "statusCode": 404,
  "reason": "INVOICE_NOT_FOUND",
  "description": "The requested invoice does not exist."
}
```

Validation failures add `details`, a map of field names to messages:

```json
{
  "statusCode": 400,
  "reason": "VALIDATION_FAILED",
  "description": "The request failed validation.",
  "details": {
    "assetId": ["assetId must be a UUID"]
  }
}
```

Retries, up to two extra attempts:

- `list_store_assets`, `get_invoice`, and `list_store_invoices` retry after HTTP 429, 5xx, or a network error.
- `create_invoice` and `recheck_invoice` retry only after HTTP 429. After a 5xx, a timeout, or a dropped connection the first attempt may already have created or reopened the invoice, so the error says so and the agent must read before trying again.
- A 429 waits for `Retry-After` when the API sends it, up to 5 seconds. Other waits are 200 ms, then 400 ms.
- 400, 401, 403, 404, and 409 are never retried.

The API key is removed from all tool output, including `details`.

Input that breaks a tool's schema, such as a bad UUID or an `http` callback URL, is rejected before any API call. The MCP client gets an `Input validation error` message instead of this JSON body.

| `reason` | What to do |
| --- | --- |
| `UNAUTHORIZED` | The key is missing or revoked. Set `THEYPAID_API_KEY` outside the chat. |
| `USER_DEACTIVATED` | The account is deactivated in the dashboard. |
| `STORE_NOT_AVAILABLE` | The store is inactive or deleted. |
| `STORE_NOT_FOUND` | The key does not resolve to a store. |
| `INSUFFICIENT_BALANCE` | Store credit cannot cover the invoice fee. Top up in the dashboard, then create or recheck again. |
| `ASSET_NOT_FOUND` | List assets again and pick a current `assetId`. |
| `ASSET_NOT_AVAILABLE_FOR_STORE` | That asset is not enabled on this store. |
| `INVALID_REQUIRED_CONFIRMATIONS` | The value is outside 0–100 or outside that asset's range. Omit the field. |
| `INVOICE_NOT_FOUND` | Unknown id, or an invoice from another store. |
| `INVOICE_ASSET_NOT_FOUND` | The asset on that invoice is gone. |
| `VALIDATION_FAILED` | Fix the fields in `details`. Do not resend the same body. The server also returns this, without `statusCode`, when `acceptToleranceInTether` is not less than `amountInTether`. |
| `AMOUNT_LOCK_EXHAUSTED` | No unique exact amount is free. Create again or pick another asset. |
| `AMOUNT_LOCK_TAKEN` | That exact amount is already reserved. Create again or pick another asset. |
| `AMOUNT_LOCK_QUOTE_INVALID` | The amount cannot be locked for this asset. |
| `MEMO_TAG_RANGE_EXHAUSTED` | No free memo on that asset. Try later or another asset. |
| `DERIVATION_ADDRESS_EXHAUSTED` | No free receive address on that asset. Try later or another asset. |
| `INVOICE_NOT_EXPIRED` | Recheck was called before status was `EXPIRED`. |
| `INVOICE_ALREADY_RETRIED_3_TIMES` | Recheck is used up. Create a new invoice. |
| `TIMEOUT` | The merchant API did not answer within `THEYPAID_TIMEOUT_MS`, headers and body included. Read with `get_invoice` or `list_store_invoices` before creating again. |
| `REQUEST_FAILED` | The network call failed. `description` has the cause, such as `ECONNREFUSED`. Reads were retried first. For a create or recheck, read before trying again. |
| `HTTP_ERROR` | The API returned a body this server could not read as the usual error shape. `description` has the response text, cut to 500 characters. |
| `INVALID_RESPONSE` | The API answered 2xx with a body that is not JSON, often a proxy or captive-portal page. For a create or recheck, read before trying again. |
| `CANCELLED` | The MCP client cancelled the tool call. The request was stopped and not retried. |

Startup without `THEYPAID_API_KEY` prints `THEYPAID_API_KEY is required` and exits. A `THEYPAID_BASE_URL` that is not https (except `localhost`), or a `THEYPAID_TIMEOUT_MS` outside 1 to 600000, also stops startup with a message. That happens before any tool call.
