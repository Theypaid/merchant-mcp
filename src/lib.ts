// Library entry. Importing this file has no side effects: it does not read
// the environment, start a server, or exit the process. The CLI is
// src/index.ts (the package "bin").
export { main } from './cli.js';
export {
  MerchantClient,
  type CreateInvoiceBody,
  type FetchLike,
  type RequestOptions,
  type Sleep,
} from './client.js';
export { loadConfig, type MerchantConfig } from './config.js';
export {
  MerchantApiError,
  MerchantCancelledError,
  MerchantResponseError,
  MerchantTimeoutError,
} from './errors.js';
export {
  SERVER_INSTRUCTIONS,
  SERVER_NAME,
  SERVER_VERSION,
  createMerchantServer,
} from './server.js';
export { registerMerchantTools } from './tools.js';
