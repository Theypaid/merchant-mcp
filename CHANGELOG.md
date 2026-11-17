# Changelog

## 1.0.0

- Stdio MCP server for one TheyPaid store.
- Tools: `list_store_assets`, `create_invoice`, `get_invoice`, `list_store_invoices`, `recheck_invoice`.
- Auth with `THEYPAID_API_KEY`. Optional `THEYPAID_BASE_URL` and `THEYPAID_TIMEOUT_MS`.
- Tool errors return the merchant API `reason` and `description`.
