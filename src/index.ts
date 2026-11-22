#!/usr/bin/env node
// CLI entry (the package "bin"). Starts the stdio server. For the library
// API, import the package itself, which resolves to src/lib.ts.
import { main } from './cli.js';

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exit(1);
});
