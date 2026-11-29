import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import type { AppUpdater, ProgressInfo, UpdateInfo } from 'electron-updater';
import { getSettings, updateSettings } from './store';
import { confirmQuit, rendererHasUnsavedChanges } from './quitGuard';

/**
 * Auto-update via GitHub Releases (electron-updater + the latest*.yml files
 * electron-builder publishes with each release).
 *
 * Nothing is downloaded without asking: a check that finds a new version
 * prompts (Download / Release Notes / Later / Skip This Version), and a
 * finished download prompts to restart - or installs on the next quit.
 *
 * Automatic checks run shortly after launch and then every few hours, only in
 * packaged builds and only while Preferences > Updates allows it. They stay
 * silent unless there's an update; "Check for Updates…" (menu or
 * Preferences) also reports "up to date" and errors.
 */

export const RELEASES_URL = 'https://github.com/adcaudill/phosphor-notes/releases';
export const FIRST_CHECK_DELAY_MS = 15_000;
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const ANONYMOUS_STAGING_ID = '00000000-0000-0000-0000-000000000000';

type Phase = 'idle' | 'checking' | 'downloading' | 'downloaded';

interface UpdaterState {
  enabled: boolean;
  phase: Phase;
  downloadedVersion: string | null;
  getWindow: () => BrowserWindow | null;
  timers: Array<ReturnType<typeof setTimeout>>;
  updater: Promise<AppUpdater> | null;
  lastProgressStep: number;
}

const state: UpdaterState = {
  enabled: false,
  phase: 'idle',
  downloadedVersion: null,
  getWindow: () => null,
  timers: [],
  updater: null,
  lastProgressStep: -1
};

const log = (...args: unknown[]): void => console.log('[Updater]', ...args);

function getUpdater(): Promise<AppUpdater> {
  if (!state.updater) {
    state.updater = import('electron-updater').then((mod) => {
      // CJS module: named export, or under default depending on interop.
      const updater =
        mod.autoUpdater ?? (mod as unknown as { default: typeof mod }).default.autoUpdater;
      updater.autoDownload = false; // always ask first
      updater.autoInstallOnAppQuit = true; // "Later" still installs on next quit
      updater.allowPrerelease = false;
      // electron-updater sends a random but *persistent* per-install ID
      // (userData/.updaterId) as x-user-staging-id on every request, which
      // would let the server tell installs apart. Staged rollouts are decided
      // locally and aren't used here, so send the same value from every
      // install instead.
      updater.requestHeaders = { 'x-user-staging-id': ANONYMOUS_STAGING_ID };
      updater.logger = {
        info: (m?: unknown) => log(m),
        warn: (m?: unknown) => console.warn('[Updater]', m),
        error: (m?: unknown) => console.error('[Updater]', m),
        debug: () => {}
      };
      updater.on('download-progress', onDownloadProgress);
      return updater;
    });
  }
  return state.updater;
}

// ---------------------------------------------------------------------------
// UI helpers

function activeWindow(): BrowserWindow | null {
  const win = state.getWindow();
  return win && !win.isDestroyed() ? win : null;
}

async function showDialog(options: Electron.MessageBoxOptions): Promise<number> {
  const win = activeWindow();
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  return response;
}

function sendStatus(type: string, message: string): void {
  activeWindow()?.webContents.send('phosphor:status', { type, message });
}

function setProgress(fraction: number): void {
  activeWindow()?.setProgressBar(fraction);
}

function onDownloadProgress(progress: ProgressInfo): void {
  const percent = Math.max(0, Math.min(100, progress.percent));
  setProgress(percent / 100);
  // Status bar: every 5%, not on every chunk.
  const step = Math.floor(percent / 5);
  if (step !== state.lastProgressStep) {
    state.lastProgressStep = step;
    sendStatus('update-downloading', `Downloading update… ${Math.floor(percent)}%`);
  }
}

const HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  amp: '&'
};

/** Removes tags until none are left, so nested fragments like `<scr<b>ipt>` can't survive. */
function stripTags(html: string): string {
  let previous: string;
  let current = html;
  do {
    previous = current;
    current = current.replace(/<[^<>]*>/g, '');
  } while (current !== previous);
  return current;
}

/**
 * Release notes arrive as HTML (GitHub) or a list; returns a short excerpt as
 * PLAIN TEXT, for native dialogs only. This is not an HTML sanitizer: the
 * result can legitimately contain `<` (from `&lt;`) and must never be
 * inserted into a page as HTML.
 */
export function releaseNotesExcerpt(notes: UpdateInfo['releaseNotes'], maxLength = 600): string {
  if (!notes) return '';
  const raw = Array.isArray(notes) ? notes.map((n) => n.note ?? '').join('\n\n') : notes;
  const withBreaks = raw
    .replace(/<\s*(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<li\b[^<>]*>/gi, '• ');
  const text = stripTags(withBreaks)
    // Single pass, so an escaped entity (`&amp;lt;`) decodes to `&lt;`, not `<`.
    .replace(/&(nbsp|lt|gt|quot|#39|amp);/g, (_m, name: string) => HTML_ENTITIES[name])
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
  return text.length > maxLength ? text.slice(0, maxLength).trimEnd() + '…' : text;
}

function errorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  // electron-updater errors can include whole HTTP responses; keep it readable.
  return msg.split('\n')[0].slice(0, 300);
}

function macInstallHint(): string {
  if (process.platform !== 'darwin') return '';
  try {
    if (app.isInApplicationsFolder()) return '';
  } catch {
    return '';
  }
  return '\n\nmacOS can only update Phosphor Notes when it is in your Applications folder. Move it there and try again.';
}

// ---------------------------------------------------------------------------
// Flow

type AvailableChoice = 'download' | 'later' | 'skip';

async function promptUpdateAvailable(info: UpdateInfo): Promise<AvailableChoice> {
  const notes = releaseNotesExcerpt(info.releaseNotes);
  for (;;) {
    const response = await showDialog({
      type: 'info',
      title: 'Update Available',
      message: `Phosphor Notes ${info.version} is available`,
      detail:
        `You have version ${app.getVersion()}.` +
        (notes ? `\n\n${notes}` : '') +
        '\n\nThe update downloads in the background; you choose when to restart.',
      buttons: ['Download and Install', 'Release Notes', 'Later', 'Skip This Version'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    });
    if (response === 1) {
      await shell.openExternal(`${RELEASES_URL}/tag/v${info.version}`);
      continue; // re-show the prompt after opening the notes
    }
    if (response === 0) return 'download';
    if (response === 3) return 'skip';
    return 'later';
  }
}

async function downloadUpdate(info: UpdateInfo): Promise<void> {
  state.phase = 'downloading';
  state.lastProgressStep = -1;
  sendStatus('update-downloading', `Downloading Phosphor Notes ${info.version}…`);
  try {
    const updater = await getUpdater();
    await updater.downloadUpdate();
  } catch (err) {
    state.phase = 'idle';
    setProgress(-1);
    console.error('[Updater] Download failed:', err);
    sendStatus('error', 'Update download failed');
    await showDialog({
      type: 'error',
      title: 'Update Failed',
      message: "The update couldn't be downloaded.",
      detail: errorMessage(err) + macInstallHint(),
      buttons: ['OK']
    });
    return;
  }
  setProgress(-1);
  state.phase = 'downloaded';
  state.downloadedVersion = info.version;
  sendStatus('update-ready', `Phosphor Notes ${info.version} is ready to install`);
  await promptRestart(info.version);
}

async function promptRestart(version: string): Promise<void> {
  const response = await showDialog({
    type: 'info',
    title: 'Update Ready',
    message: `Phosphor Notes ${version} is ready to install`,
    detail:
      'Restart now to finish updating, or it will be installed the next time you quit Phosphor Notes.',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  });
  if (response === 0) await restartToUpdate();
}

async function restartToUpdate(): Promise<void> {
  // Same unsaved-changes check as a normal quit (see quitGuard.ts).
  if (await rendererHasUnsavedChanges(activeWindow())) {
    await showDialog({
      type: 'warning',
      title: 'Unsaved Changes',
      message: 'Save your changes before restarting.',
      detail: 'The update will be installed when you quit Phosphor Notes.',
      buttons: ['OK']
    });
    return;
  }
  confirmQuit();
  const updater = await getUpdater();
  log('Restarting to install', state.downloadedVersion);
  // Silent + relaunch: the Windows installer is the assisted (non one-click)
  // NSIS type, which would otherwise reopen its wizard. Ignored on macOS.
  updater.quitAndInstall(true, true);
}

/**
 * Checks for an update. `interactive` = the user asked (menu/Preferences):
 * report "up to date" and errors, and ignore "Skip This Version". Automatic
 * checks stay silent unless there's an update worth prompting about.
 */
export async function checkForUpdates(interactive: boolean): Promise<void> {
  if (!state.enabled) {
    if (interactive) {
      await showDialog({
        type: 'info',
        title: 'Check for Updates',
        message: 'Updates are only available in installed builds of Phosphor Notes.',
        buttons: ['OK']
      });
    }
    return;
  }

  if (!interactive) {
    const settings = await getSettings();
    if (!settings.autoCheckForUpdates) return;
  }

  if (state.phase === 'downloaded' && state.downloadedVersion) {
    if (interactive) await promptRestart(state.downloadedVersion);
    return;
  }
  if (state.phase !== 'idle') {
    if (interactive) {
      await showDialog({
        type: 'info',
        title: 'Check for Updates',
        message:
          state.phase === 'downloading'
            ? 'An update is already downloading.'
            : 'Already checking for updates.',
        buttons: ['OK']
      });
    }
    return;
  }

  state.phase = 'checking';
  let info: UpdateInfo | null;
  try {
    const updater = await getUpdater();
    const result = await updater.checkForUpdates();
    info = result?.isUpdateAvailable ? result.updateInfo : null;
  } catch (err) {
    state.phase = 'idle';
    console.error('[Updater] Check failed:', err);
    if (interactive) {
      await showDialog({
        type: 'error',
        title: 'Check for Updates',
        message: "Couldn't check for updates.",
        detail: errorMessage(err),
        buttons: ['OK']
      });
    }
    return;
  }
  state.phase = 'idle';

  if (!info) {
    log('No update available');
    if (interactive) {
      await showDialog({
        type: 'info',
        title: 'Check for Updates',
        message: "You're up to date.",
        detail: `Phosphor Notes ${app.getVersion()} is the latest version.`,
        buttons: ['OK']
      });
    }
    return;
  }

  log('Update available:', info.version);
  if (!interactive) {
    const settings = await getSettings();
    if (settings.skippedUpdateVersion === info.version) {
      log('Skipping', info.version, '(user chose to skip this version)');
      return;
    }
  }

  const choice = await promptUpdateAvailable(info);
  if (choice === 'download') {
    await downloadUpdate(info);
  } else if (choice === 'skip') {
    await updateSettings({ skippedUpdateVersion: info.version });
  }
}

export interface InitUpdaterOptions {
  getWindow: () => BrowserWindow | null;
  /** False in dev, the UI probe, or with PHOSPHOR_DISABLE_UPDATES=1. */
  enabled: boolean;
}

export function initUpdater(options: InitUpdaterOptions): void {
  state.getWindow = options.getWindow;
  state.enabled = options.enabled;

  ipcMain.handle('updates:check', () => checkForUpdates(true));

  if (!state.enabled) {
    log('Disabled (not a packaged build, or turned off by environment)');
    return;
  }
  state.timers.push(setTimeout(() => void checkForUpdates(false), FIRST_CHECK_DELAY_MS));
  state.timers.push(setInterval(() => void checkForUpdates(false), CHECK_INTERVAL_MS));
}

/** Resets all state (for tests). */
export function resetUpdaterForTests(): void {
  for (const t of state.timers) clearTimeout(t);
  state.timers = [];
  state.enabled = false;
  state.phase = 'idle';
  state.downloadedVersion = null;
  state.getWindow = () => null;
  state.updater = null;
  state.lastProgressStep = -1;
}
