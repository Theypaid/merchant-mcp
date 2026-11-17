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

The client retries HTTP 429 and 5xx, up to two extra attempts. It does not retry 400, 401, 403, 404, or 409. The API key is removed from error text.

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
| `VALIDATION_FAILED` | Fix the fields in `details`. Do not resend the same body. |
| `AMOUNT_LOCK_EXHAUSTED` | No unique exact amount is free. Create again or pick another asset. |
| `AMOUNT_LOCK_TAKEN` | That exact amount is already reserved. Create again or pick another asset. |
| `AMOUNT_LOCK_QUOTE_INVALID` | The amount cannot be locked for this asset. |
| `MEMO_TAG_RANGE_EXHAUSTED` | No free memo on that asset. Try later or another asset. |
| `DERIVATION_ADDRESS_EXHAUSTED` | No free receive address on that asset. Try later or another asset. |
| `INVOICE_NOT_EXPIRED` | Recheck was called before status was `EXPIRED`. |
| `INVOICE_ALREADY_RETRIED_3_TIMES` | Recheck is used up. Create a new invoice. |
| `TIMEOUT` | The merchant API did not answer in time. Read with `get_invoice` or `list_store_invoices` before creating again. |
| `REQUEST_FAILED` | The network call failed after retries. |
| `HTTP_ERROR` | The API returned a body this server could not read as the usual error shape. `description` has the response text. |

Startup without `THEYPAID_API_KEY` prints `THEYPAID_API_KEY is required` and exits. That happens before any tool call.
