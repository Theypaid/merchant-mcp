# Security

The store API key is a secret. Set it in the MCP client environment. Do not commit it, and do not paste it into a chat.

TheyPaid callbacks are not signed. This server does not receive them. Treat a callback body as untrusted until `get_invoice` for that id shows `PAID`.

Report a vulnerability through [GitHub security advisories](https://github.com/Theypaid/merchant-mcp/security) for this repository. Include the version from `package.json` and the steps that show the problem. Leave out live API keys and customer payment data.
