import { describe, it, expect, vi, beforeEach } from 'vitest';

// --- mocks -----------------------------------------------------------------

const showMessageBox = vi.fn();
const openExternal = vi.fn().mockResolvedValue(undefined);
const ipcHandle = vi.fn();

vi.mock('electron', () => ({
  app: {
    getVersion: () => '0.2.0',
    isInApplicationsFolder: () => true
  },
  dialog: { showMessageBox: (...args: unknown[]) => showMessageBox(...args) },
  shell: { openExternal: (...args: unknown[]) => openExternal(...args) },
  ipcMain: { handle: (...args: unknown[]) => ipcHandle(...args) }
}));

const updater = {
  autoDownload: true,
  autoInstallOnAppQuit: false,
  allowPrerelease: true,
  logger: null as unknown,
  requestHeaders: null as Record<string, string> | null,
  on: vi.fn(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn()
};
vi.mock('electron-updater', () => ({ autoUpdater: updater }));

const settings = {
  autoCheckForUpdates: true,
  skippedUpdateVersion: undefined as string | undefined
};
const updateSettings = vi.fn().mockResolvedValue(undefined);
vi.mock('../store', () => ({
  getSettings: () => Promise.resolve(settings),
  updateSettings: (...args: unknown[]) => updateSettings(...args)
}));

const hasUnsaved = vi.fn().mockResolvedValue(false);
const confirmQuit = vi.fn();
vi.mock('../quitGuard', () => ({
  rendererHasUnsavedChanges: (...args: unknown[]) => hasUnsaved(...args),
  confirmQuit: () => confirmQuit()
}));

import {
  checkForUpdates,
  initUpdater,
  releaseNotesExcerpt,
  resetUpdaterForTests
} from '../updater';

// --- helpers ---------------------------------------------------------------

const send = vi.fn();
const setProgressBar = vi.fn();
const win = {
  isDestroyed: () => false,
  webContents: { send },
  setProgressBar
} as unknown as Electron.BrowserWindow;

function enable(): void {
  initUpdater({ getWindow: () => win, enabled: true });
}

/** Queue dialog responses (button indexes) in order. */
function respond(...responses: number[]): void {
  for (const r of responses) showMessageBox.mockResolvedValueOnce({ response: r });
}

function updateAvailable(version = '0.3.0', releaseNotes?: string): void {
  updater.checkForUpdates.mockResolvedValue({
    isUpdateAvailable: true,
    updateInfo: { version, releaseNotes, files: [], path: '', sha512: '', releaseDate: '' }
  });
}

const messages = (): string[] =>
  showMessageBox.mock.calls.map((c) => (c[c.length - 1] as { message: string }).message);

beforeEach(() => {
  vi.useFakeTimers();
  resetUpdaterForTests();
  vi.clearAllMocks();
  settings.autoCheckForUpdates = true;
  settings.skippedUpdateVersion = undefined;
  updater.downloadUpdate.mockResolvedValue(['/tmp/update.zip']);
  hasUnsaved.mockResolvedValue(false);
});

// --- tests -----------------------------------------------------------------

describe('updater', () => {
  it('only explains itself when disabled (dev builds), without touching the network', async () => {
    initUpdater({ getWindow: () => win, enabled: false });
    await checkForUpdates(false);
    expect(showMessageBox).not.toHaveBeenCalled();

    respond(0);
    await checkForUpdates(true);
    expect(messages()).toEqual([
      'Updates are only available in installed builds of Phosphor Notes.'
    ]);
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('registers the IPC handler and schedules background checks only when enabled', () => {
    enable();
    expect(ipcHandle).toHaveBeenCalledWith('updates:check', expect.any(Function));
    expect(vi.getTimerCount()).toBe(2);
  });

  it('configures electron-updater to ask before downloading', async () => {
    enable();
    updater.checkForUpdates.mockResolvedValue({ isUpdateAvailable: false, updateInfo: {} });
    await checkForUpdates(false);
    expect(updater.autoDownload).toBe(false);
    expect(updater.autoInstallOnAppQuit).toBe(true);
    expect(updater.allowPrerelease).toBe(false);
    // No per-install identifier on update requests.
    expect(updater.requestHeaders).toEqual({
      'x-user-staging-id': '00000000-0000-0000-0000-000000000000'
    });
  });

  it('reports "up to date" only for interactive checks', async () => {
    enable();
    updater.checkForUpdates.mockResolvedValue({ isUpdateAvailable: false, updateInfo: {} });
    await checkForUpdates(false);
    expect(showMessageBox).not.toHaveBeenCalled();

    respond(0);
    await checkForUpdates(true);
    expect(messages()).toEqual(["You're up to date."]);
  });

  it('skips automatic checks when turned off in settings', async () => {
    enable();
    settings.autoCheckForUpdates = false;
    await checkForUpdates(false);
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('downloads, then restarts to install, after the unsaved-changes check', async () => {
    enable();
    updateAvailable('0.3.0');
    respond(0, 0); // Download and Install, then Restart Now
    await checkForUpdates(false);

    expect(messages()).toEqual([
      'Phosphor Notes 0.3.0 is available',
      'Phosphor Notes 0.3.0 is ready to install'
    ]);
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(setProgressBar).toHaveBeenLastCalledWith(-1);
    expect(hasUnsaved).toHaveBeenCalled();
    expect(confirmQuit).toHaveBeenCalled();
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
  });

  it('does not restart when the renderer reports unsaved changes', async () => {
    enable();
    updateAvailable();
    hasUnsaved.mockResolvedValue(true);
    respond(0, 0, 0);
    await checkForUpdates(true);
    expect(messages()[2]).toBe('Save your changes before restarting.');
    expect(confirmQuit).not.toHaveBeenCalled();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
  });

  it('"Later" after downloading re-offers the restart on the next manual check', async () => {
    enable();
    updateAvailable('0.3.0');
    respond(0, 1); // download, then Later
    await checkForUpdates(true);
    expect(updater.quitAndInstall).not.toHaveBeenCalled();

    respond(1);
    await checkForUpdates(true);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1); // no second network check
    expect(messages()[2]).toBe('Phosphor Notes 0.3.0 is ready to install');
  });

  it('"Skip This Version" silences automatic checks for that version only', async () => {
    enable();
    updateAvailable('0.3.0');
    respond(3);
    await checkForUpdates(false);
    expect(updateSettings).toHaveBeenCalledWith({ skippedUpdateVersion: '0.3.0' });

    settings.skippedUpdateVersion = '0.3.0';
    showMessageBox.mockClear();
    await checkForUpdates(false);
    expect(showMessageBox).not.toHaveBeenCalled();

    // A manual check still offers it...
    respond(2);
    await checkForUpdates(true);
    expect(messages()).toEqual(['Phosphor Notes 0.3.0 is available']);

    // ...and a newer version is offered automatically again.
    showMessageBox.mockClear();
    updateAvailable('0.4.0');
    respond(2);
    await checkForUpdates(false);
    expect(messages()).toEqual(['Phosphor Notes 0.4.0 is available']);
  });

  it('"Release Notes" opens the release page and asks again', async () => {
    enable();
    updateAvailable('0.3.0');
    respond(1, 2); // Release Notes, then Later
    await checkForUpdates(true);
    expect(openExternal).toHaveBeenCalledWith(
      'https://github.com/adcaudill/phosphor-notes/releases/tag/v0.3.0'
    );
    expect(showMessageBox).toHaveBeenCalledTimes(2);
    expect(updater.downloadUpdate).not.toHaveBeenCalled();
  });

  it('keeps background check errors quiet but reports interactive ones', async () => {
    enable();
    updater.checkForUpdates.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED\nmore'));
    await checkForUpdates(false);
    expect(showMessageBox).not.toHaveBeenCalled();

    respond(0);
    await checkForUpdates(true);
    const opts = showMessageBox.mock.calls[0][1] as { message: string; detail: string };
    expect(opts.message).toBe("Couldn't check for updates.");
    expect(opts.detail).toBe('net::ERR_INTERNET_DISCONNECTED');
  });

  it('reports download failures and allows trying again', async () => {
    enable();
    updateAvailable('0.3.0');
    updater.downloadUpdate.mockRejectedValueOnce(new Error('connection reset'));
    respond(0, 0);
    await checkForUpdates(true);
    expect(messages()[1]).toBe("The update couldn't be downloaded.");
    expect(setProgressBar).toHaveBeenLastCalledWith(-1);

    // Back to idle: a new check goes to the network again.
    respond(2);
    await checkForUpdates(true);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it('shows download progress in the status bar and taskbar', async () => {
    enable();
    updateAvailable('0.3.0');
    updater.downloadUpdate.mockImplementation(async () => {
      const onProgress = updater.on.mock.calls.find((c) => c[0] === 'download-progress')?.[1];
      onProgress({ percent: 42.5, total: 100, transferred: 42, delta: 1, bytesPerSecond: 1 });
      return [];
    });
    respond(0, 1);
    await checkForUpdates(true);
    expect(setProgressBar).toHaveBeenCalledWith(0.425);
    expect(send).toHaveBeenCalledWith('phosphor:status', {
      type: 'update-downloading',
      message: 'Downloading update… 42%'
    });
    expect(send).toHaveBeenCalledWith('phosphor:status', {
      type: 'update-ready',
      message: 'Phosphor Notes 0.3.0 is ready to install'
    });
  });
});

describe('releaseNotesExcerpt', () => {
  it('turns GitHub HTML into readable text', () => {
    const html =
      '<h2>Changes</h2><ul><li>Fix &amp; improve <code>sync</code></li><li>New icon</li></ul>';
    expect(releaseNotesExcerpt(html)).toBe('Changes\n• Fix & improve sync\n• New icon');
  });

  it('removes nested tag fragments completely', () => {
    expect(releaseNotesExcerpt('a<scr<b>ipt>alert(1)</scr</b>ipt>b')).toBe('aalert(1)b');
    expect(releaseNotesExcerpt('<<script>script>x')).toBe('x');
    expect(releaseNotesExcerpt('x<sc<i>ript src=y>')).not.toMatch(/<script/i);
  });

  it('decodes entities once (no double decoding)', () => {
    expect(releaseNotesExcerpt('&amp;lt;b&amp;gt;')).toBe('&lt;b&gt;');
    expect(releaseNotesExcerpt('a &lt; b &amp;&amp; c')).toBe('a < b && c');
  });

  it('handles lists of notes, empty values, and truncates', () => {
    expect(releaseNotesExcerpt(null)).toBe('');
    expect(
      releaseNotesExcerpt([
        { version: '1', note: 'a' },
        { version: '2', note: 'b' }
      ])
    ).toBe('a\n\nb');
    expect(releaseNotesExcerpt('x'.repeat(20), 10)).toBe('x'.repeat(10) + '…');
  });
});
