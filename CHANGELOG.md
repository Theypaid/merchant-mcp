# Changelog

## Unreleased

- `create_invoice` and `recheck_invoice` are no longer retried after a 5xx or a network error. One tool call could create two invoices. They still retry after 429.
- The timeout covers the response body. A response that stalled after its headers used to hang forever.
- 429 retries wait for `Retry-After`, up to 5 seconds.
- New error reasons: `INVALID_RESPONSE` for a 2xx body that is not JSON, and `CANCELLED` when the MCP client cancels. Network errors keep their cause.
- The API key is removed from error `details` and from successful results.
- `create_invoice` checks amounts (greater than 0, at most 6 decimals, tolerance less than amount) and requires https `callbackUrl` and `redirectUrl` on a public host name.
- `THEYPAID_BASE_URL` must be https (http only for localhost). `THEYPAID_TIMEOUT_MS` must be 1 to 600000. Both are checked at startup.
- Tools carry `readOnlyHint` and `destructiveHint` annotations.
- Tool calls stop when the MCP client cancels them.
- Importing the package no longer starts the server. `main` and `exports` point at `dist/lib.js`; the `bin` is still `dist/index.js`.
- `npm pack` and `npm publish` build first.
- CI runs on Node 18, 20, and 22 and checks the package contents.

## 1.0.0

- Stdio MCP server for one TheyPaid store.
- Tools: `list_store_assets`, `create_invoice`, `get_invoice`, `list_store_invoices`, `recheck_invoice`.
- Auth with `THEYPAID_API_KEY`. Optional `THEYPAID_BASE_URL` and `THEYPAID_TIMEOUT_MS`.
- Tool errors return the merchant API `reason` and `description`.
