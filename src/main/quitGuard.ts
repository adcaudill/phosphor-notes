import { ipcMain, type BrowserWindow } from 'electron';

/**
 * Shared "is it safe to quit?" handshake with the renderer, used by the
 * before-quit handler and by restart-to-update (which must not skip it).
 *
 * Main asks with 'app:check-unsaved-changes'; the renderer answers on
 * 'app:unsaved-changes-result'. No answer within the timeout counts as "safe"
 * (a hung or crashed renderer must not make the app impossible to quit).
 */

let quitConfirmed = false;

/** True once a quit has been confirmed; before-quit then lets it through. */
export function isQuitConfirmed(): boolean {
  return quitConfirmed;
}

export function confirmQuit(): void {
  quitConfirmed = true;
}

/** Resolves true if the renderer reports unsaved changes. */
export function rendererHasUnsavedChanges(
  win: BrowserWindow | null,
  timeoutMs = 2000
): Promise<boolean> {
  if (!win || win.isDestroyed()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const listener = (_event: unknown, hasUnsaved: boolean): void => {
      clearTimeout(timer);
      resolve(Boolean(hasUnsaved));
    };
    const timer = setTimeout(() => {
      ipcMain.removeListener('app:unsaved-changes-result', listener);
      resolve(false);
    }, timeoutMs);
    ipcMain.once('app:unsaved-changes-result', listener);
    win.webContents.send('app:check-unsaved-changes');
  });
}
