# Contributing

Node.js 18 or newer.

```bash
npm install
npm test
npm run lint
npm run build
```

`npm test` covers the HTTP paths, the `apiKey` header, tool errors, retries and timeouts, input validation, the MCP protocol surface through a real client, and the registry manifest. Do not put a store API key in the repo.

`package.json` `version`, `server.json` `version`, `server.json` `packages[0].version`, and `SERVER_VERSION` in `src/server.ts` stay the same. The manifest test checks all four. `package.json` `mcpName` stays equal to `server.json` `name`.

## Publish

1. `npm publish` from this directory. The package name is `theypaid-merchant-mcp`. The `prepack` script builds `dist/` first.
2. Install the [MCP publisher](https://modelcontextprotocol.io/registry/quickstart) and publish `server.json` to the MCP Registry. The registry name is `io.github.theypaid/merchant`.

The registry checks that the npm package is already published and that its `mcpName` matches `server.json`.
