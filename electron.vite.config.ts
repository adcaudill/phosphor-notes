import { resolve } from 'path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        // The worker_threads entry points are loaded by path at runtime
        // (out/main/worker/*.js), so they must be emitted as their own entries -
        // nothing imports them, so they'd never be bundled otherwise. Without
        // these, a packaged app has no indexer (graph, backlinks, search, tasks)
        // and no Logseq importer.
        input: {
          index: resolve('src/main/index.ts'),
          'worker/indexer': resolve('src/main/worker/indexer.ts'),
          'worker/importer': resolve('src/main/worker/importer.ts')
        },
        external: ['esbuild']
      }
    }
  },
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()],
    worker: {
      // Use ESM workers to avoid iife-only limitation during code splitting
      format: 'es'
    }
  }
});
