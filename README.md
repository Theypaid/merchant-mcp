# theypaid-merchant-mcp

MCP server for the [TheyPaid](https://theypaid.io) merchant API. One store API key. An agent can list the assets that store accepts, create a USDT-priced invoice, read it, list invoices, and reopen an expired invoice.

Customers pay the invoice address directly. The server cannot cancel, refund, or move funds.

| | |
| --- | --- |
| Runtime | Node.js 18+ |
| Transport | stdio |
| API | `https://merchant.theypaid.io` |
| Registry name | `io.github.theypaid/merchant` |
| Package | [`theypaid-merchant-mcp`](https://www.npmjs.com/package/theypaid-merchant-mcp) |

| Document | What it is |
| --- | --- |
| [docs/tools.md](docs/tools.md) | Inputs, outputs, and JSON examples for every tool |
| [docs/errors.md](docs/errors.md) | Error `reason` values and retries |
| [docs/agent.md](docs/agent.md) | Prompt for an agent that has this server connected |
| [examples/create-invoice.md](examples/create-invoice.md) | One charge, from asset list to `PAID` |
| [server.json](server.json) | MCP Registry manifest |

The server also sends a short copy of the agent rules as MCP instructions.

## Authentication

1. Open [dashboard.theypaid.io](https://dashboard.theypaid.io) and select the store.
2. Create a store API key. The key is the store. Tools do not take a store id.
3. Put the key in `THEYPAID_API_KEY` in the MCP client config. It is not a tool argument.
4. Keep the key out of git and out of the chat.

Every merchant request sends header `apiKey`. A missing or revoked key fails startup or returns `UNAUTHORIZED`.

| Variable | Required | Default |
| --- | --- | --- |
| `THEYPAID_API_KEY` | yes | |
| `THEYPAID_BASE_URL` | no | `https://merchant.theypaid.io` |
| `THEYPAID_TIMEOUT_MS` | no | `10000` |

## Install

```bash
npx -y theypaid-merchant-mcp
```

The process speaks MCP over stdin and stdout. Copy one of the client files and replace the key:

- Cursor: [examples/cursor.mcp.json](examples/cursor.mcp.json)
- Claude Desktop: [examples/claude_desktop_config.json](examples/claude_desktop_config.json). On macOS the file is `~/Library/Application Support/Claude/claude_desktop_config.json`. On Windows it is `%APPDATA%\Claude\claude_desktop_config.json`.
- VS Code: [examples/vscode.mcp.json](examples/vscode.mcp.json) as `.vscode/mcp.json`. The sample prompts for the key instead of storing it.

Cursor snippet:

```json
{
  "mcpServers": {
    "theypaid-merchant": {
      "command": "npx",
      "args": ["-y", "theypaid-merchant-mcp"],
      "env": { "THEYPAID_API_KEY": "store-api-key" }
    }
  }
}
```

From a checkout, `npm install` then `npm run build`, and point `command` at `node` with `args` `["dist/index.js"]`.

## Tools

| Tool | Merchant API |
| --- | --- |
| `list_store_assets` | `GET /store/assets` |
| `create_invoice` | `POST /invoice` |
| `get_invoice` | `GET /invoice/{invoiceId}` |
| `list_store_invoices` | `GET /store/invoices` |
| `recheck_invoice` | `POST /invoice/{invoiceId}/recheck` |

`create_invoice` sends `assetId`, `amountInTether`, `acceptToleranceInTether`, and optional `requiredConfirmations`, `description`, `callbackUrl`, and `redirectUrl`. Field tables and sample responses are in [docs/tools.md](docs/tools.md). A worked session is in [examples/create-invoice.md](examples/create-invoice.md).

Fulfill an order only when `get_invoice` returns `PAID`. `recheck_invoice` succeeds only when the invoice is `EXPIRED`.

Tool errors return `statusCode`, `reason`, `description`, and `details` on validation failures, with `isError: true`. The client retries HTTP 429 and 5xx. It does not retry 400, 401, 403, or 404. The full list is [docs/errors.md](docs/errors.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run build
```

`npm run build` writes `dist/index.js`. Publishing steps are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
