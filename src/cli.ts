import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { MerchantClient } from './client.js';
import { loadConfig } from './config.js';
import { createMerchantServer } from './server.js';

export async function main(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const config = loadConfig(env);
  const client = new MerchantClient(config);
  const server = createMerchantServer(client, config.apiKey);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
