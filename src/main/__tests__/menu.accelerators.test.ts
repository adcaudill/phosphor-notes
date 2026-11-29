import { describe, it, vi, beforeEach, afterEach, expect } from 'vitest';
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron';

type Item = MenuItemConstructorOptions;

/** Builds the menu as `platform` and returns the template passed to Menu.buildFromTemplate. */
async function buildTemplate(platform: NodeJS.Platform): Promise<Item[]> {
  vi.resetModules();
  Object.defineProperty(process, 'platform', { value: platform });
  const buildFromTemplate = vi.fn().mockReturnValue({});
  vi.doMock('electron', () => ({
    app: { name: 'Phosphor', getPath: () => '/tmp' },
    Menu: { buildFromTemplate, setApplicationMenu: vi.fn() },
    shell: { openExternal: vi.fn(), openPath: vi.fn() }
  }));
  vi.doMock('../menuHelpers', () => ({ openVaultFromMenu: vi.fn() }));
  vi.doMock('../updater', () => ({ checkForUpdates: vi.fn() }));
  const { createMenu } = await import('../menu');
  createMenu({ webContents: { send: vi.fn() } } as unknown as BrowserWindow);
  return buildFromTemplate.mock.calls[0][0] as Item[];
}

function allItems(items: Item[]): Item[] {
  return items.flatMap((item) => [
    item,
    ...(Array.isArray(item.submenu) ? allItems(item.submenu as Item[]) : [])
  ]);
}

const byLabel = (items: Item[], label: string): Item[] =>
  allItems(items).filter((i) => i.label === label);

describe('menu accelerators', () => {
  const realPlatform = process.platform;

  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: realPlatform });
  });

  for (const platform of ['win32', 'linux'] as const) {
    it(`uses no bare Cmd accelerators on ${platform} (Electron ignores Cmd there)`, async () => {
      const accelerators = allItems(await buildTemplate(platform))
        .map((i) => i.accelerator)
        .filter((a): a is string => typeof a === 'string');

      expect(accelerators.length).toBeGreaterThan(10);
      for (const accel of accelerators) {
        expect(accel, accel).not.toMatch(/(^|\+)(Cmd|Command|Option)(\+|$)/);
      }
    });

    it(`offers Preferences with Ctrl+, in the File menu on ${platform}`, async () => {
      const template = await buildTemplate(platform);
      const file = template.find((m) => m.label === 'File');
      const prefs = byLabel((file?.submenu as Item[]) ?? [], 'Preferences');
      expect(prefs).toHaveLength(1);
      expect(prefs[0].accelerator).toBe('CmdOrCtrl+,');
    });
  }

  it('maps the main shortcuts to CmdOrCtrl', async () => {
    const template = await buildTemplate('win32');
    const accel = (label: string): unknown => byLabel(template, label)[0]?.accelerator;
    expect(accel('New Note')).toBe('CmdOrCtrl+N');
    expect(accel('New Task…')).toBe('CmdOrCtrl+Shift+T');
    expect(accel('Lock Vault')).toBe('CmdOrCtrl+L');
    expect(accel('Toggle Sidebar')).toBe('CmdOrCtrl+\\');
    expect(accel('Focus Mode')).toBe('CmdOrCtrl+D');
    expect(accel('Paragraph Dimming')).toBe('CmdOrCtrl+Alt+F');
    expect(accel('Tasks View')).toBe('CmdOrCtrl+T');
    expect(accel('Toggle Developer Tools')).toBe('Ctrl+Shift+I');
  });

  it('keeps macOS conventions on darwin', async () => {
    const template = await buildTemplate('darwin');
    // Preferences only in the app menu, not duplicated in File
    expect(byLabel(template, 'Preferences')).toHaveLength(1);
    expect(template[0].label).toBe('Phosphor');
    expect(byLabel(template, 'Toggle Developer Tools')[0].accelerator).toBe('Alt+Cmd+I');
  });
});
