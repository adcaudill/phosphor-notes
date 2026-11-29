import { resolve } from 'path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { thirdPartyNotices, NOTICES_FILE_NAME } from './scripts/thirdPartyNotices';

// Every build that produces shipped code contributes to THIRD_PARTY_NOTICES.txt
// (read by the About dialog via out/main -> ../THIRD_PARTY_NOTICES.txt).
const notices = (): ReturnType<typeof thirdPartyNotices> =>
  thirdPartyNotices({
    rootDir: resolve('.'),
    outFile: resolve('out', NOTICES_FILE_NAME),
    appName: 'Phosphor Notes'
  });

export default defineConfig({
  main: {
    plugins: [notices()],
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
  preload: {
    plugins: [notices()]
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), notices()],
    worker: {
      // Use ESM workers to avoid iife-only limitation during code splitting
      format: 'es',
      plugins: () => [notices()]
    }
  }
});
