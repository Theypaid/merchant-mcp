import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { SERVER_VERSION } from '../src/server.js';

function fromRoot(path: string): URL {
  return new URL(`../${path}`, import.meta.url);
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(fromRoot(path), 'utf8'));
}

describe('publish files', () => {
  it('keeps the CLI and the library entry apart', () => {
    const pkg = readJson('package.json') as {
      bin: Record<string, string>;
      main: string;
      types: string;
      exports: Record<string, unknown>;
      scripts: Record<string, string>;
    };
    expect(pkg.bin['theypaid-merchant-mcp']).toBe('./dist/index.js');
    expect(pkg.main).toBe('./dist/lib.js');
    expect(pkg.types).toBe('./dist/lib.d.ts');
    expect(pkg.exports['.']).toEqual({
      types: './dist/lib.d.ts',
      import: './dist/lib.js',
    });
    expect(pkg.scripts.prepack).toBe('npm run build');
    expect(readFileSync(fromRoot('src/index.ts'), 'utf8')).toMatch(
      /^#!\/usr\/bin\/env node\r?\n/,
    );
  });

  it('keeps server.json aligned with package.json', () => {
    const pkg = readJson('package.json') as {
      name: string;
      version: string;
      mcpName: string;
    };
    const server = readJson('server.json') as {
      name: string;
      description: string;
      version: string;
      packages: {
        registryType: string;
        identifier: string;
        version: string;
        transport: { type: string };
        environmentVariables: {
          name: string;
          isRequired?: boolean;
          isSecret?: boolean;
        }[];
      }[];
    };

    expect(server.name).toBe(pkg.mcpName);
    expect(server.name).toMatch(/^io\.github\.[A-Za-z0-9.-]+\/[a-z0-9._-]+$/);
    expect(server.description.length).toBeGreaterThan(0);
    expect(server.description.length).toBeLessThanOrEqual(100);
    expect(server.version).toBe(pkg.version);
    expect(server.packages[0].registryType).toBe('npm');
    expect(server.packages[0].identifier).toBe(pkg.name);
    expect(server.packages[0].version).toBe(pkg.version);
    expect(server.packages[0].transport.type).toBe('stdio');
    expect(SERVER_VERSION).toBe(pkg.version);

    const apiKey = server.packages[0].environmentVariables.find(
      (item) => item.name === 'THEYPAID_API_KEY',
    );
    expect(apiKey?.isRequired).toBe(true);
    expect(apiKey?.isSecret).toBe(true);
  });

  it('ships a tool reference, an example, and client configs', () => {
    const tools = readFileSync(fromRoot('docs/tools.md'), 'utf8');
    for (const name of [
      'list_store_assets',
      'create_invoice',
      'get_invoice',
      'list_store_invoices',
      'recheck_invoice',
    ]) {
      expect(tools).toContain(name);
    }
    expect(tools).toContain('"paymentLink"');
    expect(readFileSync(fromRoot('docs/errors.md'), 'utf8')).toContain(
      'INVOICE_NOT_FOUND',
    );
    expect(readFileSync(fromRoot('examples/create-invoice.md'), 'utf8')).toContain(
      'order-1001',
    );

    for (const file of [
      'examples/cursor.mcp.json',
      'examples/claude_desktop_config.json',
      'examples/vscode.mcp.json',
    ]) {
      const config = JSON.stringify(readJson(file));
      expect(config).toContain('theypaid-merchant-mcp');
      expect(config).toContain('THEYPAID_API_KEY');
    }
  });
});
