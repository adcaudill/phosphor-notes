import { app, Menu, BrowserWindow, shell } from 'electron';
import { openVaultFromMenu } from './menuHelpers';
import { checkForUpdates } from './updater';

// Accelerators use `CmdOrCtrl` (Command on macOS, Control elsewhere): Electron
// ignores a bare `Cmd` on Windows and Linux, so those shortcuts never fired there.
// Keep in sync with the Keybindings list in SettingsModal.tsx.
export function createMenu(mainWindow: BrowserWindow | null): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [];

  // App menu (macOS only)
  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        {
          label: 'Preferences',
          accelerator: 'CmdOrCtrl+,',
          click: () => {
            mainWindow?.webContents.send('menu:preferences');
          }
        },
        {
          label: 'Check for Updates…',
          click: () => {
            void checkForUpdates(true);
          }
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    });
  }

  template.push({
    label: 'File',
    submenu: [
      {
        label: 'New Note',
        accelerator: 'CmdOrCtrl+N',
        click: () => {
          mainWindow?.webContents.send('menu:new-note');
        }
      },
      {
        // In the editor: a task at the cursor (or converts the checkbox line
        // the cursor is on). Elsewhere: the quick-capture dialog.
        label: 'New Task…',
        accelerator: 'CmdOrCtrl+Shift+T',
        click: () => {
          mainWindow?.webContents.send('menu:new-task');
        }
      },
      {
        label: 'Save',
        accelerator: 'CmdOrCtrl+S',
        click: () => {
          mainWindow?.webContents.send('menu:save');
        }
      },
      { type: 'separator' },
      {
        label: 'Open Vault...',
        accelerator: 'CmdOrCtrl+O',
        click: () => {
          if (mainWindow) {
            openVaultFromMenu(mainWindow).catch((e) => console.error(e));
          }
        }
      },
      {
        label: 'Enable Encryption...',
        click: () => {
          mainWindow?.webContents.send('menu:enable-encryption');
        }
      },
      {
        label: 'Lock Vault',
        accelerator: 'CmdOrCtrl+L',
        click: () => {
          mainWindow?.webContents.send('menu:lock-vault');
        }
      },
      {
        label: 'Import Logseq Vault...',
        click: () => {
          mainWindow?.webContents.send('menu:import-logseq');
        }
      },
      // macOS has Preferences in the app menu; elsewhere it lives here.
      ...(isMac
        ? []
        : ([
            { type: 'separator' },
            {
              label: 'Preferences',
              accelerator: 'CmdOrCtrl+,',
              click: () => {
                mainWindow?.webContents.send('menu:preferences');
              }
            }
          ] satisfies Electron.MenuItemConstructorOptions[])),
      { type: 'separator' },
      {
        label: 'Search',
        accelerator: 'CmdOrCtrl+K',
        click: () => {
          mainWindow?.webContents.send('menu:search');
        }
      },
      { type: 'separator' },
      {
        label: 'Close Window',
        accelerator: 'CmdOrCtrl+W',
        role: 'close'
      },
      {
        label: 'Exit',
        accelerator: 'CmdOrCtrl+Q',
        role: 'quit'
      }
    ]
  });

  // Standard Edit menu
  template.push({ role: 'editMenu' });

  template.push({
    label: 'View',
    submenu: [
      {
        label: 'Toggle Sidebar',
        accelerator: 'CmdOrCtrl+\\',
        click: () => {
          mainWindow?.webContents.send('menu:toggle-sidebar');
        }
      },
      {
        label: 'Focus Mode',
        accelerator: 'CmdOrCtrl+D',
        click: () => {
          mainWindow?.webContents.send('menu:focus-mode');
        }
      },
      {
        label: 'Paragraph Dimming',
        accelerator: 'CmdOrCtrl+Alt+F',
        click: () => {
          mainWindow?.webContents.send('menu:paragraph-dimming');
        }
      },
      { type: 'separator' },
      {
        label: 'Tasks View',
        accelerator: 'CmdOrCtrl+T',
        click: () => {
          mainWindow?.webContents.send('menu:tasks');
        }
      },
      {
        label: 'Graph Information',
        click: () => {
          mainWindow?.webContents.send('menu:graph-stats');
        }
      },
      { type: 'separator' },
      {
        label: 'Toggle Developer Tools',
        accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I',
        role: 'toggleDevTools'
      }
    ]
  });

  // Standard Window menu
  template.push({ role: 'windowMenu' });

  // Help menu
  template.push({
    role: 'help',
    submenu: [
      {
        label: 'Learn More',
        click: async () => {
          await shell.openExternal('https://github.com/adcaudill/phosphor-notes');
        }
      },
      {
        // For bug reports: the main-process log (see fileLog.ts).
        label: 'Open Logs Folder',
        click: async () => {
          await shell.openPath(app.getPath('logs'));
        }
      },
      { type: 'separator' },
      // macOS has this in the app menu instead (platform convention).
      ...(isMac
        ? []
        : [
            {
              label: 'Check for Updates…',
              click: () => {
                void checkForUpdates(true);
              }
            }
          ]),
      {
        label: 'About Phosphor Notes',
        click: () => {
          mainWindow?.webContents.send('menu:about');
        }
      }
    ]
  });

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
