# theypaid-merchant-mcp

MCP server for the [TheyPaid](https://theypaid.io) merchant API. One store API key. An agent can list the assets that store accepts, create a USDT-priced invoice, read it, list invoices, and reopen an expired invoice.

Customers pay the invoice address directly. The server cannot cancel, refund, or move funds.

| | |
| --- | --- |
| Runtime | Node.js 18+ |
| Transport | stdio |
| API | `https://merchant.theypaid.io` |
| Registry name | `io.github.theypaid/merchant` |
| Package | `theypaid-merchant-mcp` (npm publication pending) |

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
2. Create a store API key under Store → API Keys. The key selects the store. Tools do not take a store id.
3. Put the key in `THEYPAID_API_KEY` in the MCP client config. It is not a tool argument.
4. Keep the key out of git and out of the chat.

Every merchant request sends header `apiKey`. A missing or revoked key fails startup or returns `UNAUTHORIZED`.

| Variable | Required | Default |
| --- | --- | --- |
| `THEYPAID_API_KEY` | yes | |
| `THEYPAID_BASE_URL` | no | `https://merchant.theypaid.io` |
| `THEYPAID_TIMEOUT_MS` | no | `10000` |

`THEYPAID_BASE_URL` must be https. Plain http is allowed only for `localhost`, because the key is sent on every request. `THEYPAID_TIMEOUT_MS` is 1 to 600000 and covers the whole response. A bad value stops the server at startup.

## Install

The package has not been published to npm yet. To run it now from this source checkout:

```bash
npm ci
npm run build
```

Configure your MCP client to run `node` with the absolute path to `dist/index.js` as its sole argument. For example:

```json
{
  "mcpServers": {
    "theypaid-merchant": {
      "command": "node",
      "args": ["/absolute/path/to/merchant-mcp/dist/index.js"],
      "env": { "THEYPAID_API_KEY": "store-api-key" }
    }
  }
}
```

On Windows, use an absolute path such as `C:\\projects\\merchant-mcp\\dist\\index.js`. The process speaks MCP over stdin and stdout; do not run it in a browser. Restart your MCP client after changing its configuration, then ask it to list the store assets to verify the connection.

After npm publication, `npx -y theypaid-merchant-mcp` and these ready-made client configs will work:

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

The example configs under `examples/` use the npm package and are intended for after publication. Until then, replace `npx` and its arguments with the local `node` command shown above.

## Use it with an AI assistant

Once the server is connected, try these requests in your MCP client:

- "List the payment assets available to my TheyPaid store. Include each network."
- "Create a 49.99 USDT invoice for order 1001 using USDT on Tron, with zero underpayment tolerance."
- "Check invoice `<invoice-id>` and tell me whether it is paid."
- "If invoice `<invoice-id>` is expired, recheck it and read its new status."

The assistant should ask which network to use when a symbol has more than one matching asset. It should never ask for your API key in chat, create another invoice after an ambiguous error, or treat `PENDING` or `WAITING` as paid. Full agent instructions are in [docs/agent.md](docs/agent.md), and the server sends the essential rules to MCP clients automatically. The HTTP contract is described in the [TheyPaid Merchant API documentation](https://theypaid.io/docs).

## Tools

| Tool | Merchant API |
| --- | --- |
| `list_store_assets` | `GET /store/assets` |
| `create_invoice` | `POST /invoice` |
| `get_invoice` | `GET /invoice/{invoiceId}` |
| `list_store_invoices` | `GET /store/invoices` |
| `recheck_invoice` | `POST /invoice/{invoiceId}/recheck` |

The three read tools are marked `readOnlyHint`. `create_invoice` and `recheck_invoice` are marked `destructiveHint` and not idempotent, so MCP clients can ask before running them.

`create_invoice` sends `assetId`, `amountInTether`, `acceptToleranceInTether`, and optional `requiredConfirmations`, `description`, `callbackUrl`, and `redirectUrl`. Field tables and sample responses are in [docs/tools.md](docs/tools.md). A worked session is in [examples/create-invoice.md](examples/create-invoice.md).

Amounts are USDT with at most 6 decimal places. Tool inputs can be numbers or decimal strings; use strings for values of 1,000,000 USDT or more. Values that would change when converted to the API's JSON number format are rejected. `amountInTether` must be greater than 0, and `acceptToleranceInTether` must be less than it after normalization. `callbackUrl` and `redirectUrl` must be https on a public host name.

Fulfill an order only when `get_invoice` returns `PAID`. `recheck_invoice` succeeds only when the invoice is `EXPIRED`.

Tool errors return `statusCode`, `reason`, `description`, and `details` on validation failures, with `isError: true`. Unexpected successful API response shapes also return `INVALID_RESPONSE`. Reads are retried after HTTP 429, 5xx, or a network error. `create_invoice` and `recheck_invoice` are retried only after 429, because after a 5xx or a dropped connection the first attempt may already have gone through. The full list is [docs/errors.md](docs/errors.md).

## Develop

```bash
npm ci
npm test
npm run lint
npm run build
npm run test:package
```

Development tests use Node.js 22 or newer. The built MCP server supports Node.js 18 or newer. `npm run test:package` packs and installs the package in a temporary directory, starts its CLI, and calls it through a real MCP client against a local mock API. With a store key, `npm run test:live` performs read-only checks against TheyPaid; see [CONTRIBUTING.md](CONTRIBUTING.md) for optional write tests.

`npm run build` writes `dist/index.js`, the CLI, and `dist/lib.js`, the library entry. Importing the package has no side effects:

```js
import { createMerchantServer, loadConfig, MerchantClient } from 'theypaid-merchant-mcp';
```

`npm pack` and `npm publish` build first. Publishing steps are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
