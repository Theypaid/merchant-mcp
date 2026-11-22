import { defineConfig } from 'tsup';

export default defineConfig({
  // index is the CLI (keeps its #!/usr/bin/env node line). lib is the
  // side-effect-free library entry that "main" and "exports" point to.
  entry: ['src/index.ts', 'src/lib.ts'],
  format: ['esm'],
  dts: { entry: 'src/lib.ts' },
  splitting: false,
  clean: true,
});
