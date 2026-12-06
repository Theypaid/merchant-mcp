import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const tempParent = resolve(tmpdir());
const temp = mkdtempSync(join(tempParent, 'theypaid-mcp-smoke-'));
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run this smoke test through npm run test:package');

const assetId = '22222222-2222-4222-8222-222222222222';
const api = createServer((request, response) => {
  response.setHeader('content-type', 'application/json');
  if (request.url === '/store/assets' && request.headers.apikey === 'smoke-key') {
    response.end(JSON.stringify([{ assetId, symbol: 'USDT', network: 'tron' }]));
    return;
  }
  response.statusCode = 404;
  response.end(JSON.stringify({ reason: 'NOT_FOUND', description: 'Unknown path' }));
});

let client;
try {
  const packed = JSON.parse(execFileSync(process.execPath, [npmCli, 'pack', '--ignore-scripts', '--json', '--pack-destination', temp], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  }));
  const files = new Set(packed[0].files.map((file) => file.path));
  for (const required of ['dist/index.js', 'dist/lib.js', 'dist/lib.d.ts', 'server.json', 'README.md', 'LICENSE']) {
    assert(files.has(required), `Package is missing ${required}`);
  }
  const archive = join(temp, packed[0].filename);
  execFileSync(process.execPath, [npmCli, 'install', '--prefix', temp, '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', archive], {
    cwd: root, stdio: 'inherit',
  });
  const installed = join(temp, 'node_modules', 'theypaid-merchant-mcp');
  const library = await import(pathToFileURL(join(installed, 'dist', 'lib.js')).href);
  assert.equal(typeof library.createMerchantServer, 'function');

  await new Promise((resolveListen) => api.listen(0, '127.0.0.1', resolveListen));
  const address = api.address();
  assert(address && typeof address !== 'string');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(installed, 'dist', 'index.js')],
    env: { ...process.env, THEYPAID_API_KEY: 'smoke-key', THEYPAID_BASE_URL: `http://127.0.0.1:${address.port}` },
  });
  client = new Client({ name: 'package-smoke', version: '1.0.0' });
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 5);
  const result = await client.callTool({ name: 'list_store_assets', arguments: {} });
  assert.equal(result.isError, undefined);
  assert.deepEqual(JSON.parse(result.content[0].text), [{ assetId, symbol: 'USDT', network: 'tron' }]);
  console.log('Packed CLI, library import, and MCP request passed.');
} finally {
  await client?.close();
  api.closeAllConnections();
  await new Promise((resolveClose) => api.close(resolveClose));
  // Only remove the directory created directly under the system temp root.
  if (dirname(resolve(temp)) !== tempParent || !basename(temp).startsWith('theypaid-mcp-smoke-')) {
    throw new Error('Refusing to remove an unexpected temporary path');
  }
  rmSync(temp, { recursive: true, force: true });
}
