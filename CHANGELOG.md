# Changelog

## 1.0.1

- The MCP Registry name is now `io.github.Theypaid/merchant`, matching the GitHub organization's capitalization. The registry compares namespaces case-sensitively and refused the lowercase name.

## Unreleased

- Invoice amounts are normalized to exact micro-USDT before tolerance checks. Decimal strings are accepted for large amounts, and values that would change on the JSON number wire format are rejected.
- Successful API responses are checked for the expected shape. `get_invoice` also checks that the returned id matches the requested invoice.
- The live test uses the current build, and a package smoke test installs the npm tarball and calls the CLI through an MCP client.
- Dependency updates resolve the reported npm audit findings. The development test runner now uses Node 22 or newer; the published runtime still supports Node 18 or newer.
- CI covers Windows and Linux with Node 18, 20, 22, and 24, including a packaged CLI smoke test and dependency audit.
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

## 1.0.0

- Stdio MCP server for one TheyPaid store.
- Tools: `list_store_assets`, `create_invoice`, `get_invoice`, `list_store_invoices`, `recheck_invoice`.
- Auth with `THEYPAID_API_KEY`. Optional `THEYPAID_BASE_URL` and `THEYPAID_TIMEOUT_MS`.
- Tool errors return the merchant API `reason` and `description`.
