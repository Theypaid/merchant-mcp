# Contributing

The packaged MCP server supports Node.js 18 or newer. Development tests use Node.js 22 or newer.

```bash
npm install
npm test
npm run lint
npm run build
npm run test:package
```

`npm test` covers the HTTP paths, the `apiKey` header, tool errors, retries and timeouts, input and response validation, the MCP protocol surface through a real client, and the registry manifest. `npm run test:package` tests the packed CLI and library from a temporary install. Do not put a store API key in the repo.

For a live read-only check, set `THEYPAID_API_KEY` in your terminal environment and run `npm run test:live`. The script starts the current build, lists tools and assets, lists invoices, and reads the newest invoice if one exists. It does not write a report containing customer data. To create one real invoice, run `npm run test:live -- --create --asset <assetId> --amount <USDT amount> --yes`. To recheck an expired invoice, run `npm run test:live -- --recheck <invoiceId> --yes`. These optional calls spend store credit.

`package.json` `version`, `server.json` `version`, `server.json` `packages[0].version`, and `SERVER_VERSION` in `src/server.ts` stay the same. The manifest test checks all four. `package.json` `mcpName` stays equal to `server.json` `name`.

## Publish

1. Verify `npm test`, `npm run lint`, `npm run test:package`, and `npm audit --audit-level=low`. Run a live read-only check with a valid store key.
2. For a new release, bump the version in `package.json`, `package-lock.json`, both version fields in `server.json`, and `src/server.ts` together, then publish `theypaid-merchant-mcp` to npm. The `prepack` script builds `dist/` first.
3. Publish the updated `server.json` with the [MCP publisher](https://modelcontextprotocol.io/registry/quickstart). The existing registry name is `io.github.Theypaid/merchant`.

The registry checks that the npm package is already published and that its `mcpName` matches `server.json`.
