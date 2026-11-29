import { app } from 'electron';
import { join } from 'path';

/**
 * App identity, applied before anything else in the main process runs.
 *
 * This module must be the first import in src/main/index.ts: other modules
 * (ipc.ts, store.ts) resolve `app.getPath('userData')` at import time, so the
 * override has to land before they are evaluated.
 */

/** Must match `appId` in electron-builder.yml. */
export const APP_ID = 'com.adamcaudill.phosphor-notes';

// Electron derives userData from the app name, which is the package.json
// `name` in dev ("phosphor-notes") but the electron-builder `productName` in a
// packaged build ("Phosphor Notes"). Pin it so settings, the saved vault path
// and the MCP config live in the same place however the app is launched. An
// explicit --user-data-dir (used by the UI probe) still takes precedence.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), 'phosphor-notes'));
}
