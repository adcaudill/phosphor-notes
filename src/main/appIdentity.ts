import { app } from 'electron';
import { join } from 'path';
import { initFileLog, writeLogLine } from './fileLog';

/**
 * App identity, data/log paths and the log file - set up before anything else
 * in the main process runs.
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

// Logs live with the rest of the app's data (and follow --user-data-dir, so a
// UI probe run never writes into the real log). Started here, before any other
// module loads, so their import-time output is captured too.
app.setAppLogsPath(join(app.getPath('userData'), 'logs'));
initFileLog({
  dir: app.getPath('logs'),
  header:
    `=== Phosphor Notes ${app.getVersion()} starting` +
    ` (${process.platform} ${process.arch}, Electron ${process.versions.electron},` +
    ` ${app.isPackaged ? 'packaged' : 'dev'}) ===`
});

// Record fatal main-process errors without changing how they're handled
// (the monitor variant doesn't suppress Electron's default crash behaviour).
process.on('uncaughtExceptionMonitor', (err, origin) => {
  writeLogLine('fatal', `${origin}: ${err?.stack ?? String(err)}`);
});
