import React, { useState, useEffect, useRef, useMemo } from 'react';
// Only the outlined style is used; the package's index.css would also bundle
// the rounded and sharp fonts (~8.6 MB).
import 'material-symbols/outlined.css';
import { Editor, type EditorHandle } from './components/Editor';
import EditorHeader from './components/EditorHeader';
import { Sidebar } from './components/Sidebar';
import StatusBar from './components/StatusBar';
import { InformationPanel } from './components/InformationPanel';
import { CommandPalette } from './components/CommandPalette';
import { SettingsModal } from './components/SettingsModal';
import { FrontmatterModal } from './components/FrontmatterModal';
import { GraphStatsModal } from './components/GraphStatsModal';
import DailyNav from './components/DailyNav';
import Holiday from './components/Holiday';
import { DailyTaskRollup } from './components/DailyTaskRollup';
import { dueNow } from '../../shared/taskQuery';
import { TasksView } from './components/TasksView';
import { EncryptionModal } from './components/EncryptionModal';
import { AboutModal } from './components/AboutModal';
import { GraphView } from './components/GraphView';
import Konami from './components/Konami';
import { SettingsProvider } from './contexts/SettingsContext';
import { useSettings } from './hooks/useSettings';
import { extractFrontmatter, generateDefaultFrontmatter } from './utils/frontmatterUtils';
import type { PredictionModelSnapshot } from '../../shared/predictionModel';
import type { Task } from '../../shared/tasks';
import {
  formatTaskLine,
  serializeTaskLine,
  toggleTaskLine,
  TASK_LINE_RE
} from '../../shared/tasks';
import { formatAppend, detectNoteMode } from '../../shared/noteFormat';
import type { TaskMetadataValue } from './components/TaskMetadataPopover';
import { startTaskRecordsSync, useTaskRecords } from './tasks/taskRecordsStore';
import { localDate } from '../../shared/taskRecord';
import { TaskCapture } from './components/TaskCapture';
import { TaskManager } from './components/TaskManager';
import { TaskConversionDialog } from './components/TaskConversionDialog';
import type { ConversionResult } from '../../shared/taskViews';

/**
 * Extract title from markdown frontmatter, or fallback to filename
 */
function getTitleFromContent(content: string, filename: string | null): string {
  if (!filename) return 'No file selected';

  // Try to extract title from frontmatter
  const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
  if (frontmatterMatch) {
    const frontmatter = frontmatterMatch[1];
    const titleMatch = frontmatter.match(/title:\s*["']?([^"'\n]+)["']?/);
    if (titleMatch) {
      return titleMatch[1].trim();
    }
  }

  // Fallback to filename without extension
  return filename.replace(/\.md$/, '');
}

const KONAMI_SEQUENCE = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a'
];

// macOS draws the window's traffic-light buttons over the top-left corner
// (titleBarStyle 'hiddenInset'), so layouts without the sidebar must leave room.
const IS_MAC = navigator.userAgent.includes('Mac');

function AppContent(): React.JSX.Element {
  const { settings, updateSetting } = useSettings();
  const [content, setContent] = useState('');
  const [vaultName, setVaultName] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<string | null>(null);
  const [fileHistory, setFileHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [filesVersion, setFilesVersion] = useState<number>(0);
  const debounceTimer = useRef<number | null>(null);
  const [graph, setGraph] = useState<Record<string, string[]>>({});
  const [backlinks, setBacklinks] = useState<Record<string, string[]>>({});
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const skipSaveRef = useRef<boolean>(false);
  const [status, setStatus] = useState<{ type: string; message: string } | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  // Converting inline checkbox tasks to task files: the notes (undefined = whole vault), or null when closed
  const [conversion, setConversion] = useState<{ notes?: string[] } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false); // Toggle for about modal
  const [conflict, setConflict] = useState<string | null>(null); // Filename that has a conflict
  const [isDirty, setIsDirty] = useState(false); // Whether current file has unsaved changes
  const [viewMode, setViewMode] = useState<'editor' | 'tasks' | 'graph'>('editor'); // Switch between editor, tasks, and graph views
  const [showInformationSidebar, setShowInformationSidebar] = useState(false); // Toggle for information sidebar
  const [frontmatterModalOpen, setFrontmatterModalOpen] = useState(false); // Toggle for frontmatter modal
  const [focusMode, setFocusMode] = useState(false); // Toggle for focus/zen mode
  // View › Toggle Sidebar (persisted). The menu listener is registered once, so
  // it reads the current value through a ref.
  const sidebarHidden = settings.sidebarHidden ?? false;
  const sidebarHiddenRef = useRef(sidebarHidden);
  const updateSettingRef = useRef(updateSetting);
  useEffect(() => {
    sidebarHiddenRef.current = sidebarHidden;
    updateSettingRef.current = updateSetting;
  });
  const [paragraphDimming, setParagraphDimming] = useState(settings.enableParagraphDimming); // Toggle for paragraph dimming
  const [titleEditMode, setTitleEditMode] = useState(false); // Toggle for editing title
  const [editingTitle, setEditingTitle] = useState(''); // The title being edited
  const [encryptionModalOpen, setEncryptionModalOpen] = useState(false); // Encryption modal visibility
  const [encryptionMode, setEncryptionMode] = useState<'unlock' | 'create'>('unlock'); // Whether we're unlocking or creating
  const [encryptionError, setEncryptionError] = useState<string | null>(null); // Error message for encryption
  const [encryptionLoading, setEncryptionLoading] = useState(false); // Loading state for encryption operations
  const [isVaultEncrypted, setIsVaultEncrypted] = useState(false); // Whether current vault is encrypted
  const [isVaultUnlocked, setIsVaultUnlocked] = useState(false); // Whether vault is unlocked (only relevant if encrypted)
  const [graphStatsModalOpen, setGraphStatsModalOpen] = useState(false); // Toggle for graph stats modal
  const [predictionModel, setPredictionModel] = useState<PredictionModelSnapshot | null>(null);
  const [konamisCodeOpen, setKonamiCodeOpen] = useState(false); // Toggle for Konami code easter egg
  const konamiSequenceRef = useRef<string[]>([]); // Track Konami code sequence
  const editorRef = useRef<EditorHandle>(null);
  const wikiPageSuggestions = useMemo(() => {
    const unique = new Set<string>();
    Object.keys(graph).forEach((filename) => {
      unique.add(filename.replace(/\.md$/, ''));
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [graph]);
  // Overdue and due-today task files, for the Tasks badge in the sidebar.
  const { tasks: taskRecords } = useTaskRecords();
  const taskAlertCount = useMemo(() => dueNow(taskRecords, localDate()).length, [taskRecords]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const model = await window.phosphor.getPredictionModel?.();
        if (!cancelled && model) setPredictionModel(model);
      } catch (err) {
        console.debug('Failed to load prediction model snapshot', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Konami code detection
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      const key =
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
          ? e.key
          : e.key.toLowerCase();
      konamiSequenceRef.current.push(key);

      // Keep only the last 10 keys
      if (konamiSequenceRef.current.length > KONAMI_SEQUENCE.length) {
        konamiSequenceRef.current.shift();
      }

      // Check if the sequence matches
      if (konamiSequenceRef.current.length === KONAMI_SEQUENCE.length) {
        if (konamiSequenceRef.current.every((k, i) => k === KONAMI_SEQUENCE[i])) {
          setKonamiCodeOpen(true);
          konamiSequenceRef.current = [];
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Keep the renderer's copy of the task-file index current (task links, Tasks tab)
  useEffect(() => startTaskRecordsSync(), []);

  // Apply color palette and theme to the document
  useEffect(() => {
    const html = document.documentElement;
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    // Resolve 'system' to the OS's current light/dark mode
    const apply = (): void => {
      const effectiveTheme =
        settings.theme === 'system' ? (darkQuery.matches ? 'dark' : 'light') : settings.theme;
      html.setAttribute('data-color-palette', settings.colorPalette);
      html.setAttribute('data-theme-mode', effectiveTheme);
    };
    apply();

    // In 'system' mode, follow the OS when it switches while the app is open.
    if (settings.theme !== 'system') return;
    darkQuery.addEventListener('change', apply);
    return () => darkQuery.removeEventListener('change', apply);
  }, [settings.theme, settings.colorPalette]);

  // Apply the editor font size and line height (read by .cm-content in main.css)
  useEffect(() => {
    const style = document.documentElement.style;
    if (Number.isFinite(settings.editorFontSize) && settings.editorFontSize > 0) {
      style.setProperty('--editor-font-size', `${settings.editorFontSize}px`);
    } else {
      style.removeProperty('--editor-font-size');
    }
    if (Number.isFinite(settings.lineHeight) && settings.lineHeight > 0) {
      style.setProperty('--editor-line-height', String(settings.lineHeight));
    } else {
      style.removeProperty('--editor-line-height');
    }
  }, [settings.editorFontSize, settings.lineHeight]);

  // Sync feature toggles with settings. Adjusted during render rather than in an
  // effect, to avoid an extra render pass:
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [syncedDimmingSetting, setSyncedDimmingSetting] = useState(settings.enableParagraphDimming);
  if (settings.enableParagraphDimming !== syncedDimmingSetting) {
    setSyncedDimmingSetting(settings.enableParagraphDimming);
    setParagraphDimming(settings.enableParagraphDimming);
  }

  /**
   * Load vault content (daily note, files, graph)
   */
  const loadVaultContent = async (): Promise<void> => {
    try {
      const dailyNoteFilename = await window.phosphor.getDailyNoteFilename();
      setCurrentFile(dailyNoteFilename);
      let noteContent = await window.phosphor.readNote(dailyNoteFilename);

      // Ensure frontmatter exists and capture mode/content
      let { frontmatter, content: contentOnly } = extractFrontmatter(noteContent);
      if (!frontmatter) {
        const defaultFrontmatter = generateDefaultFrontmatter(
          dailyNoteFilename,
          settings.defaultJournalMode
        );
        noteContent = defaultFrontmatter + '\n' + noteContent;
        await window.phosphor.saveNote(dailyNoteFilename, noteContent);

        const parts = extractFrontmatter(noteContent);
        frontmatter = parts.frontmatter;
        contentOnly = parts.content;
      }

      const isOutliner = frontmatter?.content?.mode === 'outliner';

      // Seed empty outliner daily notes with a single bullet
      if (isOutliner && contentOnly.trim() === '') {
        noteContent = `${frontmatter?.raw ?? ''}\n- `;
        await window.phosphor.saveNote(dailyNoteFilename, noteContent);
      }

      setContent(noteContent);
      try {
        await window.phosphor.updateMRU(dailyNoteFilename);
      } catch (err) {
        console.debug('Failed to update MRU:', err);
      }
      // Initialize navigation history with the daily note on first load
      setFileHistory((prev) => {
        if (prev.length === 0 || historyIndex === -1) {
          setHistoryIndex(0);
          return [dailyNoteFilename];
        }
        return prev;
      });
    } catch (err) {
      console.error('Failed to load vault content:', err);
    }
  };

  // The mount effect below subscribes its IPC and menu handlers once. Those
  // handlers run later, so they read current values through this ref; reading
  // state directly would see only the first render's values (for example,
  // currentFile === null, so menu:save and the file watcher handlers did nothing).
  const latestRef = useRef({
    content,
    currentFile,
    isDirty,
    settings,
    updateSetting,
    loadVaultContent
  });
  useEffect(() => {
    latestRef.current = {
      content,
      currentFile,
      isDirty,
      settings,
      updateSetting,
      loadVaultContent
    };
  });

  useEffect(() => {
    const init = async (): Promise<void> => {
      // If main already opened a vault (auto-open), prefer that over prompting
      const current = await window.phosphor.getCurrentVault?.();
      let selectedVault = current;
      if (!selectedVault) {
        selectedVault = await window.phosphor.selectVault();
      }

      if (selectedVault) {
        setVaultName(selectedVault);

        // Check if vault is encrypted
        try {
          const isEncrypted = await window.phosphor.isEncryptionEnabled?.();
          setIsVaultEncrypted(!!isEncrypted);

          if (isEncrypted) {
            // Check if already unlocked
            const isUnlocked = await window.phosphor.isVaultUnlocked?.();
            setIsVaultUnlocked(!!isUnlocked);

            if (!isUnlocked) {
              // Show unlock modal
              setEncryptionMode('unlock');
              setEncryptionModalOpen(true);
              return; // Don't load content yet
            }
          }
        } catch (err) {
          console.warn('Failed to check encryption status:', err);
        }

        // Load the vault content
        await latestRef.current.loadVaultContent();
      } else {
        console.log('No vault selected');
      }

      // Load cached graph (in case main sent it before renderer subscribed)
      try {
        const cached = await window.phosphor.getCachedGraph?.();
        console.debug('Cached graph loaded (raw):', cached ? Object.keys(cached).length : 0);
        if (cached) {
          setGraph(cached);
          const bl: Record<string, string[]> = {};
          Object.entries(cached).forEach(([source, links]) => {
            links.forEach((target) => {
              if (!bl[target]) bl[target] = [];
              bl[target].push(source);
            });
          });
          setBacklinks(bl);
          console.debug('Backlinks computed from cached graph, keys:', Object.keys(bl).length);
        }
      } catch (e) {
        console.warn('Failed to load cached graph', e);
      }

      // Load cached tasks (fast path before the background reindex completes)
      try {
        const cachedTasks = await window.phosphor.getCachedTasks?.();
        if (cachedTasks) {
          setTasks(cachedTasks);
          setTasksLoaded(true);
        }
      } catch (e) {
        console.warn('Failed to load cached tasks', e);
      }
    };
    init();

    // subscribe to graph updates
    const unsubscribe = window.phosphor.onGraphUpdate((graphData) => {
      console.debug('Received graph update, raw keys:', Object.keys(graphData).length, graphData);
      setGraph(graphData);
      const bl: Record<string, string[]> = {};
      Object.entries(graphData).forEach(([source, links]) => {
        links.forEach((target) => {
          if (!bl[target]) bl[target] = [];
          bl[target].push(source);
        });
      });
      setBacklinks(bl);
      console.debug('Backlinks keys:', Object.keys(bl).slice(0, 50));
    });

    // subscribe to task updates (full reindex or per-file incremental)
    const unsubscribeTasks = window.phosphor.onTasksUpdate((taskData) => {
      setTasks(taskData);
      setTasksLoaded(true);
    });

    // subscribe to status updates
    const unsubscribeStatus = window.phosphor.onStatusUpdate((s) => {
      setStatus(s);
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = window.setTimeout(() => setStatus(null), 4000) as unknown as number;
    });

    const unsubscribePrediction = window.phosphor.onPredictionModel?.((model) => {
      setPredictionModel(model);
    });

    const unsubscribeVaultOpened = window.phosphor.onVaultOpened?.(async (vaultName: string) => {
      if (vaultName) setVaultName(vaultName);
      try {
        const isEncrypted = await window.phosphor.isEncryptionEnabled?.();
        setIsVaultEncrypted(!!isEncrypted);

        if (isEncrypted) {
          const isUnlocked = await window.phosphor.isVaultUnlocked?.();
          setIsVaultUnlocked(!!isUnlocked);
          if (!isUnlocked) {
            setEncryptionMode('unlock');
            setEncryptionModalOpen(true);
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to check encryption status:', err);
      }

      // Load the vault content now that main opened it
      try {
        await latestRef.current.loadVaultContent();
        // Refresh sidebar MRU/favorites
        setFilesVersion((v) => v + 1);
      } catch (err) {
        console.error('Failed to reload vault after switch:', err);
      }
    });

    // Handle Cmd/Ctrl+K to open command palette, Cmd/Ctrl+, to open settings
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // New Task (Mod-Shift-T): at the cursor when the editor has focus, else quick capture
    const unsubscribeNewTask = window.phosphor.onMenuEvent?.('menu:new-task', () => {
      const inEditor = Boolean(
        (document.activeElement as HTMLElement | null)?.closest('.cm-editor')
      );
      if (inEditor && editorRef.current?.openTaskCapture()) return;
      setQuickCaptureOpen(true);
    });

    // Menu event listeners
    const unsubscribeNewNote = window.phosphor.onMenuEvent?.('menu:new-note', async () => {
      const timestamp = new Date().toISOString().split('T')[0];
      let index = 1;
      let filename = `Untitled ${timestamp}.md`;

      // Try numbered names if file exists
      while (true) {
        try {
          await window.phosphor.readNote(filename);
          index++;
          filename = `Untitled ${timestamp} ${index}.md`;
        } catch {
          // File doesn't exist, use this name
          break;
        }
      }

      // Prefer generating a default frontmatter (includes title) so new notes
      // created from the menu have a sensible `title` value.
      const newContent =
        generateDefaultFrontmatter(filename, latestRef.current.settings.defaultJournalMode) +
        '\n\n';

      await window.phosphor.saveNote(filename, newContent);

      setCurrentFile(filename);
      setContent(newContent);
      skipSaveRef.current = false;
      setFilesVersion((v) => v + 1);
    });

    const unsubscribeSave = window.phosphor.onMenuEvent?.('menu:save', () => {
      const { currentFile, content } = latestRef.current;
      if (currentFile) {
        window.phosphor.saveNote(currentFile, content);
      }
    });

    const unsubscribeSearch = window.phosphor.onMenuEvent?.('menu:search', () => {
      setCommandPaletteOpen(true);
    });

    const unsubscribeToggleSidebar = window.phosphor.onMenuEvent?.('menu:toggle-sidebar', () => {
      const next = !sidebarHiddenRef.current;
      sidebarHiddenRef.current = next; // a quick second press toggles back, not again
      void updateSettingRef.current('sidebarHidden', next);
    });

    const unsubscribeFocusMode = window.phosphor.onMenuEvent?.('menu:focus-mode', () => {
      setFocusMode((prev) => !prev);
    });

    const unsubscribeDimming = window.phosphor.onMenuEvent?.('menu:paragraph-dimming', () => {
      setParagraphDimming((prev) => {
        const newValue = !prev;
        latestRef.current.updateSetting('enableParagraphDimming', newValue);
        return newValue;
      });
    });

    const unsubscribePreferences = window.phosphor.onMenuEvent?.('menu:preferences', () => {
      setSettingsOpen(true);
    });

    const unsubscribeAbout = window.phosphor.onMenuEvent?.('menu:about', () => {
      setAboutModalOpen(true);
    });

    const unsubscribeEnableEncryption = window.phosphor.onMenuEvent?.(
      'menu:enable-encryption',
      () => {
        setEncryptionMode('create');
        setEncryptionModalOpen(true);
      }
    );

    const unsubscribeLockVault = window.phosphor.onMenuEvent?.('menu:lock-vault', async () => {
      try {
        await window.phosphor.lockVault?.();
        setIsVaultUnlocked(false);
        // Show unlock modal again on next use
        setEncryptionMode('unlock');
        setEncryptionModalOpen(true);
      } catch (err) {
        console.error('Failed to lock vault:', err);
      }
    });

    const unsubscribeImportLogseq = window.phosphor.onMenuEvent?.(
      'menu:import-logseq',
      async () => {
        try {
          const result = await window.phosphor.importLogseq?.();
          if (result && typeof result === 'object' && 'success' in result && result.success) {
            // Import succeeded, vault will be re-indexed automatically
            console.log('Logseq import completed');
          }
        } catch (err) {
          console.error('Failed to import Logseq vault:', err);
        }
      }
    );

    const unsubscribeReplaceSelection = window.phosphor.onMenuEvent?.(
      'menu:replace-selection',
      (...args: unknown[]) => {
        try {
          const text = args[0];
          if (typeof text !== 'string') return;
          if (editorRef.current && typeof editorRef.current.replaceSelection === 'function') {
            editorRef.current.replaceSelection(text);
          }
        } catch (err) {
          console.error('Failed to apply synonym replacement:', err);
        }
      }
    );

    const unsubscribeGraphStats = window.phosphor.onMenuEvent?.('menu:graph-stats', () => {
      setGraphStatsModalOpen(true);
    });

    const unsubscribeTasksView = window.phosphor.onMenuEvent?.('menu:tasks', () => {
      setViewMode('tasks');
    });

    // File change watchers - external file modifications
    const unsubscribeFileChanged = window.phosphor.onFileChanged?.((filename: string) => {
      console.debug('[FileWatcher] File changed externally:', filename);

      // Check if this is the currently open file
      const { currentFile, isDirty } = latestRef.current;
      if (filename === currentFile) {
        if (isDirty) {
          // User has unsaved changes - show conflict banner
          console.warn('[FileWatcher] Conflict detected for:', filename);
          setConflict(filename);
        } else {
          // Safe to reload - just update content silently
          console.debug('[FileWatcher] Reloading content for:', filename);
          window.phosphor.readNote(filename).then((newContent) => {
            skipSaveRef.current = true;
            setContent(newContent);
            setTimeout(() => {
              skipSaveRef.current = false;
            }, 100);
          });
        }
      }
      // If it's a different file, refresh sidebar to show updated state
      setFilesVersion((v) => v + 1);
    });

    const unsubscribeFileDeleted = window.phosphor.onFileDeleted?.((filename: string) => {
      console.debug('[FileWatcher] File deleted externally:', filename);

      // If currently open file was deleted, clear it
      if (filename === latestRef.current.currentFile) {
        setContent('');
        setCurrentFile(null);
        setConflict(null);
        setStatus({ type: 'warning', message: `File deleted: ${filename}` });
      }

      // Refresh sidebar
      setFilesVersion((v) => v + 1);
    });

    const unsubscribeFileAdded = window.phosphor.onFileAdded?.((filename: string) => {
      console.debug('[FileWatcher] File added externally:', filename);
      // Refresh sidebar to show new file
      setFilesVersion((v) => v + 1);
    });

    // A note was renamed or moved (by the app itself or an AI app). If it's the
    // open note, follow it to its new path rather than treating it as deleted.
    const unsubscribeFileRenamed = window.phosphor.onFileRenamed?.((from: string, to: string) => {
      if (latestRef.current.currentFile === from) {
        // Update the ref now too: a change event for the same note (e.g. its own
        // links rewritten) can arrive before the next render refreshes it.
        latestRef.current = { ...latestRef.current, currentFile: to };
        setCurrentFile(to);
      }
      setFileHistory((prev) => prev.map((f) => (f === from ? to : f)));
      setFilesVersion((v) => v + 1);
    });

    // Listen for app quit check and respond with unsaved status.
    // This deliberately always reports "no unsaved changes", which is what the
    // original handler effectively did (it captured the first render's isDirty,
    // always false). Reporting the real value would make main cancel the quit,
    // but nothing in the renderer shows an unsaved-changes dialog yet, so the
    // app could not be quit while an autosave was pending.
    // TODO: flush the pending autosave (or show a dialog) before allowing quit.
    const unsubscribeCheckUnsaved = window.phosphor.onCheckUnsavedChanges?.(() => {
      return false;
    });

    // Before an AI (MCP) write, main asks whether the target note is open here
    // with unsaved edits, and refuses the write if so rather than racing our
    // autosave. Paths are compared slash- and case-insensitively, erring
    // toward "dirty" (a refused write the AI can retry) over a lost edit.
    const normalizeNotePath = (p: string): string => p.replace(/\\/g, '/').toLowerCase();
    const unsubscribeDirtyQuery = window.phosphor.onQueryNoteDirty?.((relPath) => {
      const { currentFile, isDirty } = latestRef.current;
      return (
        isDirty &&
        currentFile !== null &&
        normalizeNotePath(currentFile) === normalizeNotePath(relPath)
      );
    });

    return () => {
      if (unsubscribeDirtyQuery) unsubscribeDirtyQuery();
      window.removeEventListener('keydown', handleKeyDown);
      if (unsubscribe) unsubscribe();
      if (unsubscribeTasks) unsubscribeTasks();
      if (unsubscribeStatus) unsubscribeStatus();
      if (unsubscribePrediction) unsubscribePrediction();
      if (unsubscribeVaultOpened) unsubscribeVaultOpened();
      if (unsubscribeNewNote) unsubscribeNewNote();
      if (unsubscribeNewTask) unsubscribeNewTask();
      if (unsubscribeSave) unsubscribeSave();
      if (unsubscribeSearch) unsubscribeSearch();
      if (unsubscribeToggleSidebar) unsubscribeToggleSidebar();
      if (unsubscribeFocusMode) unsubscribeFocusMode();
      if (unsubscribeDimming) unsubscribeDimming();
      if (unsubscribeFileChanged) unsubscribeFileChanged();
      if (unsubscribeFileDeleted) unsubscribeFileDeleted();
      if (unsubscribeFileAdded) unsubscribeFileAdded();
      if (unsubscribeFileRenamed) unsubscribeFileRenamed();
      if (unsubscribeCheckUnsaved) unsubscribeCheckUnsaved();
      if (unsubscribePreferences) unsubscribePreferences();
      if (unsubscribeAbout) unsubscribeAbout();
      if (unsubscribeEnableEncryption) unsubscribeEnableEncryption();
      if (unsubscribeLockVault) unsubscribeLockVault();
      if (unsubscribeImportLogseq) unsubscribeImportLogseq();
      if (unsubscribeReplaceSelection) unsubscribeReplaceSelection();
      if (unsubscribeGraphStats) unsubscribeGraphStats();
      if (unsubscribeTasksView) unsubscribeTasksView();
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const handleContentChange = (newContent: string): void => {
    setContent(newContent); // keep UI (word count, status) aligned with editor text

    if (skipSaveRef.current) return; // skip saving when content is being programmatically loaded

    setIsDirty(true); // Mark as having unsaved changes
    if (currentFile) {
      if (debounceTimer.current) {
        window.clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = window.setTimeout(async () => {
        if (!currentFile) return;
        try {
          await window.phosphor.saveNote(currentFile, newContent);
          setIsDirty(false); // Mark as saved
        } catch (err) {
          console.error('Failed to save note:', err);
        }
      }, 500) as unknown as number;
    }
  };

  /**
   * Update graph and tasks for the current file before switching away from it.
   * This is the single centralized place where we ensure the graph is updated
   * whenever the user leaves a file, regardless of how they navigate.
   */
  const updateCurrentFileBeforeSwitching = async (): Promise<void> => {
    if (!currentFile) return;
    try {
      // Update graph for the file we're about to leave
      await window.phosphor.updateGraphForFile(currentFile);
      // Update tasks for the file we're about to leave
      await window.phosphor.updateTasksForFile(currentFile);
    } catch (err) {
      console.error('Failed to update graph/tasks before switching files:', err);
    }
  };

  /**
   * Load a file by filename with options
   */
  interface LoadFileOptions {
    /** Normalize frontmatter if missing (default: true) */
    ensureFrontmatter?: boolean;
    /** Add to history; false = just switch without history (default: true) */
    addToHistory?: boolean;
    /** Specific history index to jump to; overrides addToHistory (default: undefined) */
    historyIndex?: number;
    /** Skip sending save notifications during load (default: true) */
    skipSave?: boolean;
  }

  const loadFile = async (filename: string, options: LoadFileOptions = {}): Promise<void> => {
    const {
      ensureFrontmatter = true,
      addToHistory = true,
      historyIndex: targetHistoryIndex = undefined,
      skipSave = true
    } = options;

    // Update graph and tasks for the file we're leaving before switching
    await updateCurrentFileBeforeSwitching();

    let noteContent = await window.phosphor.readNote(filename);

    // Optionally ensure frontmatter exists and seed outliner mode
    if (ensureFrontmatter) {
      let { frontmatter, content: contentOnly } = extractFrontmatter(noteContent);
      if (!frontmatter) {
        const defaultFrontmatter = generateDefaultFrontmatter(
          filename,
          settings.defaultJournalMode
        );
        noteContent = defaultFrontmatter + '\n' + noteContent;
        await window.phosphor.saveNote(filename, noteContent);

        // Re-extract after adding frontmatter
        const parts = extractFrontmatter(noteContent);
        frontmatter = parts.frontmatter;
        contentOnly = parts.content;
      }

      const isOutliner = frontmatter?.content?.mode === 'outliner';

      // If outliner mode and content is empty, seed with a bullet
      if (isOutliner && contentOnly.trim() === '') {
        noteContent = `${frontmatter?.raw ?? ''}\n- `;
        await window.phosphor.saveNote(filename, noteContent);
      }
    }

    // Prevent the programmatic content load from triggering a save
    if (skipSave) {
      skipSaveRef.current = true;
    }

    // Update state
    setContent(noteContent);
    setCurrentFile(filename);
    setConflict(null); // Clear conflict if switching files
    setIsDirty(false); // New file is not dirty

    // Update navigation history
    if (targetHistoryIndex !== undefined) {
      // Jump to specific history index (used by history navigation)
      setHistoryIndex(targetHistoryIndex);
    } else if (addToHistory) {
      // Add to history, avoiding duplicate consecutive entries
      setFileHistory((prev) => {
        const last = prev[historyIndex] ?? null;
        if (last === filename) return prev;
        const newHist = prev.slice(0, historyIndex + 1).concat(filename);
        setHistoryIndex(newHist.length - 1);
        return newHist;
      });
    }

    // Update MRU for the opened file
    try {
      await window.phosphor.updateMRU(filename);
    } catch (err) {
      console.debug('Failed to update MRU:', err);
    }

    // Bump filesVersion so Sidebar re-fetches MRU and state
    setFilesVersion((v) => v + 1);

    // Allow saves after the debounce window
    if (skipSave) {
      setTimeout(() => {
        skipSaveRef.current = false;
      }, 600);
    }
  };

  const handleFileSelect = async (filename: string): Promise<void> => {
    try {
      console.debug('handleFileSelect invoked for', filename);
      await loadFile(filename, { ensureFrontmatter: true, addToHistory: true });
    } catch (err) {
      console.error('Failed to read note', filename, err);
    }
  };

  /**
   * Writes one or more replacement lines for a task via the targeted
   * IPC path (not the live editor buffer) - the Tasks view (and the daily
   * note rollup, for tasks in a file other than the one currently open)
   * always go through this, since there's no live CodeMirror buffer to
   * splice into for a file that isn't the open editor. The main process
   * reindexes the file afterward and pushes a fresh `tasks` update, so
   * there's no need to optimistically patch local state here.
   */
  const writeTaskLines = async (task: Task, newLines: string[]): Promise<void> => {
    try {
      const result = await window.phosphor.updateTaskLine(
        task.file,
        task.line,
        task.rawText,
        newLines
      );
      if (!result.ok) {
        setStatus({ type: 'error', message: `Couldn't update task: ${result.error}` });
      }
    } catch (err) {
      console.error('Failed to update task line:', err);
      setStatus({ type: 'error', message: 'Failed to update task.' });
    }
  };

  // Prefer the live editor buffer when the task's file is the one currently
  // open - writing straight to disk instead would be based on possibly-stale
  // on-disk content and wouldn't touch the live buffer, so a subsequent
  // autosave of in-progress edits could silently clobber the change (or
  // vice versa). Only tasks in some other file (or when the Tasks view is
  // open and the editor itself is unmounted) go through the disk write.
  const handleTaskToggleStatus = (task: Task): void => {
    if (task.file === currentFile && editorRef.current?.toggleTaskAtLine(task.line)) {
      return;
    }
    writeTaskLines(task, toggleTaskLine(task.rawText));
  };

  const handleTaskUpdateMetadata = (task: Task, value: TaskMetadataValue): void => {
    if (
      task.file === currentFile &&
      editorRef.current?.updateTaskMetadataAtLine(task.line, value)
    ) {
      return;
    }
    const match = TASK_LINE_RE.exec(task.rawText);
    if (!match) return;
    const newLine = serializeTaskLine(match[1], task.status, task.text, {
      due: value.due,
      recurrence: value.recurrence,
      priority: value.priority,
      completedAt: task.completedAt
    });
    writeTaskLines(task, [newLine]);
  };

  /**
   * Quick-capture from the Tasks view: appends a new task to the given
   * file (today's daily note by default, auto-created with default
   * frontmatter if it doesn't exist yet - same convention `loadFile` uses
   * for opening a not-yet-created daily note). Reuses the same
   * `formatAppend` the MCP write tools use, so freeform vs. outliner
   * notes are formatted identically regardless of which surface wrote to
   * them.
   */
  const handleQuickAddTask = async (text: string, targetFile?: string): Promise<void> => {
    const trimmed = text.trim();
    if (!trimmed) return;

    try {
      const target = targetFile ?? (await window.phosphor.getDailyNoteFilename());
      let noteContent = await window.phosphor.readNote(target);

      const hasFrontmatter = extractFrontmatter(noteContent).frontmatter !== null;
      if (!hasFrontmatter) {
        noteContent =
          generateDefaultFrontmatter(target, settings.defaultJournalMode) + '\n' + noteContent;
      }

      const mode = detectNoteMode(noteContent);
      const taskLine = formatTaskLine({ text: trimmed });
      const { doc: newDoc } = formatAppend(noteContent, taskLine, mode);

      await window.phosphor.saveNote(target, newDoc);
      if (target === currentFile) {
        skipSaveRef.current = true;
        setContent(newDoc);
        setTimeout(() => {
          skipSaveRef.current = false;
        }, 100);
      }
      await window.phosphor.updateTasksForFile(target);
    } catch (err) {
      console.error('Failed to quick-add task:', err);
      setStatus({ type: 'error', message: 'Failed to add task.' });
    }
  };

  /** Load a file from history index without mutating the history stack */
  const loadFileAtHistoryIndex = async (idx: number): Promise<void> => {
    if (idx < 0 || idx >= fileHistory.length) return;
    const filename = fileHistory[idx];
    try {
      await loadFile(filename, {
        ensureFrontmatter: false,
        addToHistory: false,
        historyIndex: idx
      });
    } catch (err) {
      console.error('Failed to load history file', filename, err);
    }
  };

  const navigateBack = async (): Promise<void> => {
    if (historyIndex > 0) {
      await loadFileAtHistoryIndex(historyIndex - 1);
    }
  };

  const navigateForward = async (): Promise<void> => {
    if (historyIndex < fileHistory.length - 1) {
      await loadFileAtHistoryIndex(historyIndex + 1);
    }
  };

  /**
   * Handle header mouse down for window dragging
   * (Double-click is handled via onDoubleClick on the title element)
   */
  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>): void => {
    // Don't interfere with interactive elements
    const target = e.target as HTMLElement;
    if (
      target.closest('button') ||
      target.closest('input') ||
      target.closest('.editor-header-actions')
    ) {
      return;
    }
  };

  /**
   * Handle double-click on title to enable edit mode
   */
  const handleTitleDoubleClick = (e: React.MouseEvent<HTMLHeadingElement>): void => {
    e.preventDefault();
    e.stopPropagation();
    if (viewMode === 'editor' && currentFile) {
      const currentTitle = getTitleFromContent(content, currentFile);
      setEditingTitle(currentTitle);
      setTitleEditMode(true);
    }
  };

  /**
   * Save the edited title to frontmatter and update the file
   */
  const handleTitleSave = async (newTitle: string): Promise<void> => {
    if (!currentFile || !newTitle.trim()) {
      setTitleEditMode(false);
      return;
    }

    const trimmedTitle = newTitle.trim();

    // Update frontmatter with new title
    const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
    let updatedContent = content;

    if (frontmatterMatch) {
      let frontmatter = frontmatterMatch[1];
      // Replace existing title or add new one
      if (frontmatter.includes('title:')) {
        frontmatter = frontmatter.replace(
          /title:\s*["']?[^"'\n]+["']?/,
          `title: "${trimmedTitle}"`
        );
      } else {
        frontmatter = `title: "${trimmedTitle}"\n${frontmatter}`;
      }
      updatedContent = `---\n${frontmatter}\n---${content.slice(frontmatterMatch[0].length)}`;
    }

    // Save the updated content
    try {
      await window.phosphor.saveNote(currentFile, updatedContent);
      setContent(updatedContent);
      setIsDirty(false);
    } catch (err) {
      console.error('Failed to save title:', err);
    }

    setTitleEditMode(false);
  };

  /**
   * Handle keyboard events in title input
   */
  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleTitleSave(editingTitle);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setTitleEditMode(false);
    }
  };

  /**
   * Handle encryption modal submission (unlock or create)
   */
  const handleEncryptionSubmit = async (password: string): Promise<void> => {
    setEncryptionLoading(true);
    setEncryptionError(null);

    try {
      if (encryptionMode === 'unlock') {
        // Try to unlock the vault
        const success = await window.phosphor.unlockVault?.(password);
        if (success) {
          setIsVaultUnlocked(true);
          setEncryptionModalOpen(false);
          // Load content after unlocking
          await loadVaultContent();
        } else {
          setEncryptionError('Invalid password');
        }
      } else {
        // Create encryption for the vault
        const success = await window.phosphor.createEncryption?.(password);
        if (success) {
          setIsVaultEncrypted(true);
          setIsVaultUnlocked(true);
          setEncryptionModalOpen(false);
          // Load content after creating encryption
          await loadVaultContent();
        } else {
          setEncryptionError('Failed to create encryption');
        }
      }
    } catch (err) {
      console.error('Encryption operation failed:', err);
      setEncryptionError(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setEncryptionLoading(false);
    }
  };

  /**
   * Handle encryption modal cancel
   */
  const handleEncryptionCancel = (): void => {
    // If vault is encrypted and not unlocked, user can't proceed
    if (isVaultEncrypted && !isVaultUnlocked) {
      // Don't allow closing the modal - force unlock or exit
      return;
    }
    setEncryptionModalOpen(false);
    setEncryptionError(null);
  };

  useEffect(() => {
    console.debug('Current file changed ->', currentFile);
    if (currentFile) {
      const list = backlinks[currentFile] || [];
      console.debug(`Backlinks for ${currentFile}:`, list.length, list);
    }
  }, [currentFile, backlinks]);

  useEffect(() => {
    console.debug('Backlinks changed ->', backlinks);
  }, [backlinks]);

  // If user leaves the editor view (switches to tasks or graph)
  // and the information sidebar is open, close it automatically. Adjusted during
  // render rather than in an effect, to avoid an extra render pass.
  if (viewMode !== 'editor' && showInformationSidebar) {
    setShowInformationSidebar(false);
  }

  const handleLinkClick = async (linkText: string): Promise<void> => {
    const filename = linkText.endsWith('.md') ? linkText : `${linkText}.md`;
    // Load file, ensuring it has default frontmatter if newly created, and add to history
    await loadFile(filename, { ensureFrontmatter: true, addToHistory: true });
  };

  /**
   * Handle header click from Information Panel to scroll to that line
   */
  const handleHeaderClick = (lineNumber: number): void => {
    if (editorRef.current?.scrollToLine) {
      editorRef.current.scrollToLine(lineNumber);
    }
  };

  /** Saves the open note now if it has unsaved edits (before something else rewrites it on disk). */
  const flushPendingSave = async (): Promise<void> => {
    if (debounceTimer.current) {
      window.clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    const { currentFile: file, content: text, isDirty: dirty } = latestRef.current;
    if (file && dirty) {
      await window.phosphor.saveNote(file, text);
      setIsDirty(false);
    }
  };

  /** Converts inline checkbox tasks (in `notes`, or the whole vault) and reloads the open note if it changed. */
  const runConversion = async (notes?: string[]): Promise<ConversionResult> => {
    await flushPendingSave();
    const result = await window.phosphor.taskRecords.convert(notes);
    const file = latestRef.current.currentFile;
    if (file && result.notesChanged.includes(file)) {
      const fresh = await window.phosphor.readNote(file);
      skipSaveRef.current = true;
      setContent(fresh);
      setTimeout(() => {
        skipSaveRef.current = false;
      }, 100);
    }
    return result;
  };

  // /convert-tasks in the editor: convert this note's inline tasks
  useEffect(() => {
    const onConvertNote = (): void => {
      const file = latestRef.current.currentFile;
      if (file) setConversion({ notes: [file] });
    };
    document.addEventListener('phosphor-convert-note-tasks', onConvertNote);
    return () => document.removeEventListener('phosphor-convert-note-tasks', onConvertNote);
  }, []);

  /** Opens a note in the editor and scrolls to a line (e.g. a task's "mentioned in" links). */
  const openNoteAtLine = (note: string, line: number): void => {
    setViewMode('editor');
    if (note === currentFile) {
      editorRef.current?.scrollToLine(line);
      return;
    }
    void handleFileSelect(note).then(() => {
      setTimeout(() => editorRef.current?.scrollToLine(line), 100);
    });
  };
  const openNoteAtLineRef = useRef(openNoteAtLine);
  useEffect(() => {
    openNoteAtLineRef.current = openNoteAtLine;
  });
  useEffect(() => {
    const onOpen = (e: Event): void => {
      const { note, line } = (e as CustomEvent<{ note: string; line: number }>).detail ?? {};
      if (note) openNoteAtLineRef.current(note, line ?? 1);
    };
    document.addEventListener('phosphor-open-note-line', onOpen);
    return () => document.removeEventListener('phosphor-open-note-line', onOpen);
  }, []);

  return (
    <div className="app-container">
      {vaultName ? (
        <>
          <div
            className={[
              'main-layout',
              focusMode ? 'focus-mode' : '',
              sidebarHidden ? 'sidebar-hidden' : '',
              IS_MAC ? 'platform-mac' : ''
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <div className="content-wrap">
              <Sidebar
                onFileSelect={handleFileSelect}
                onTasksClick={() => setViewMode('tasks')}
                onEditorClick={() => setViewMode('editor')}
                onGraphClick={() => setViewMode('graph')}
                activeFile={currentFile}
                isDirty={isDirty}
                refreshSignal={filesVersion}
                viewMode={viewMode}
                taskAlertCount={taskAlertCount}
              />
              <main className="main-content">
                <EditorHeader
                  handleHeaderMouseDown={handleHeaderMouseDown}
                  viewMode={viewMode}
                  titleEditMode={titleEditMode}
                  editingTitle={editingTitle}
                  onEditingTitleChange={setEditingTitle}
                  onTitleSave={handleTitleSave}
                  onTitleKeyDown={handleTitleKeyDown}
                  onTitleDoubleClick={handleTitleDoubleClick}
                  onOpenFrontmatter={() => setFrontmatterModalOpen(true)}
                  onToggleInformationSidebar={() =>
                    setShowInformationSidebar(!showInformationSidebar)
                  }
                  currentTitle={
                    viewMode === 'tasks'
                      ? 'Tasks'
                      : viewMode === 'graph'
                        ? 'Graph'
                        : getTitleFromContent(content, currentFile)
                  }
                  onNavigateBack={navigateBack}
                  onNavigateForward={navigateForward}
                  canGoBack={historyIndex > 0}
                  canGoForward={historyIndex < fileHistory.length - 1}
                  onOpenFile={handleFileSelect}
                  currentFile={currentFile}
                />
                {viewMode === 'editor' && (
                  <DailyNav
                    currentFile={currentFile}
                    content={content}
                    onOpenFile={handleFileSelect}
                  />
                )}
                {viewMode === 'editor' && <Holiday currentFile={currentFile} content={content} />}
                {viewMode === 'editor' && (
                  <DailyTaskRollup
                    // Remounts (resetting any dismissal) each time a
                    // different file is loaded - dismissing it is only
                    // meant to last until the next time this file is opened.
                    key={currentFile}
                    currentFile={currentFile}
                    onTitleChanged={(id, title) =>
                      editorRef.current?.updateTaskLinkTitles(id, title)
                    }
                    onNavigate={openNoteAtLine}
                  />
                )}
                {conflict && (
                  <div className="conflict-banner">
                    ⚠️ File changed on disk. You have unsaved changes.
                    <div>
                      <button
                        onClick={() => {
                          // Load disk version (discard local changes)
                          window.phosphor.readNote(conflict).then((diskContent) => {
                            skipSaveRef.current = true;
                            setContent(diskContent);
                            setConflict(null);
                            setIsDirty(false);
                            setTimeout(() => {
                              skipSaveRef.current = false;
                            }, 100);
                          });
                        }}
                      >
                        Load Disk Version (Discard My Changes)
                      </button>
                      <button
                        onClick={() => {
                          // Save local version (overwrite disk)
                          if (currentFile) {
                            window.phosphor.saveNote(currentFile, content);
                            setConflict(null);
                            setIsDirty(false);
                          }
                        }}
                      >
                        Overwrite Disk (Keep My Changes)
                      </button>
                    </div>
                  </div>
                )}
                {viewMode === 'editor' ? (
                  <>
                    <Editor
                      ref={editorRef}
                      initialDoc={content}
                      onChange={handleContentChange}
                      onLinkClick={handleLinkClick}
                      enableDimming={paragraphDimming}
                      currentFile={currentFile}
                      wikiPageSuggestions={wikiPageSuggestions}
                      predictionModel={predictionModel}
                    />
                  </>
                ) : (
                  <>
                    {viewMode === 'tasks' ? (
                      <TaskManager
                        onNavigate={openNoteAtLine}
                        checklistCount={tasks.filter((t) => t.status !== 'done').length}
                        convertibleCount={
                          tasks.filter(
                            (t) => t.dueDate || t.recurrence || t.priority || t.completedAt
                          ).length
                        }
                        onConvert={() => setConversion({})}
                        checklistView={
                          <TasksView
                            tasks={tasks}
                            tasksLoaded={tasksLoaded}
                            onToggleStatus={handleTaskToggleStatus}
                            onUpdateMetadata={handleTaskUpdateMetadata}
                            onQuickAdd={(text) => handleQuickAddTask(text)}
                            onNavigateToDate={(dateStr) => {
                              setViewMode('editor');
                              handleFileSelect(`${dateStr}.md`);
                            }}
                            onTaskClick={(filename, lineNumber) => {
                              // Switch to editor view and open the file, then scroll to
                              // the task's exact line once it's loaded - editorRef only
                              // becomes available once the Editor (re)mounts for this
                              // file, hence the brief delay.
                              setViewMode('editor');
                              handleFileSelect(filename).then(() => {
                                setTimeout(() => {
                                  editorRef.current?.scrollToLine(lineNumber);
                                }, 100);
                              });
                            }}
                          />
                        }
                      />
                    ) : (
                      <GraphView
                        graph={graph}
                        onFileSelect={(filename) => {
                          setViewMode('editor');
                          handleFileSelect(filename);
                        }}
                      />
                    )}
                  </>
                )}
              </main>
            </div>

            {showInformationSidebar && (
              <InformationPanel
                key={currentFile ?? 'no-file'}
                currentFile={currentFile}
                content={content}
                graph={graph}
                backlinks={backlinks}
                onFileSelect={handleFileSelect}
                onHeaderClick={handleHeaderClick}
              />
            )}
          </div>

          <div className="app-footer">
            <StatusBar
              status={status}
              content={viewMode === 'editor' ? content : undefined}
              isVaultEncrypted={isVaultEncrypted}
              isVaultUnlocked={isVaultUnlocked}
            />
          </div>

          <CommandPalette
            isOpen={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            onSelect={handleFileSelect}
            onCommand={(commandId) => {
              if (commandId === 'open-graph') {
                setViewMode('graph');
                return;
              }
              // 'open-tasks' and 'new-task' both land in the Tasks view;
              // 'new-task' additionally focuses its quick-add input.
              setViewMode('tasks');
              if (commandId === 'new-task') {
                setTimeout(() => {
                  document.querySelector<HTMLInputElement>('.tasks-quick-add input')?.focus();
                }, 50);
              }
            }}
          />

          <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
          <FrontmatterModal
            isOpen={frontmatterModalOpen}
            onClose={() => setFrontmatterModalOpen(false)}
            currentFile={currentFile}
            content={content}
            onSave={(updatedContent) => {
              setContent(updatedContent);
              if (currentFile) {
                window.phosphor.saveNote(currentFile, updatedContent);
              }
            }}
            onDelete={(filename) => {
              window.phosphor.deleteNote(filename);
              setCurrentFile(null);
              setContent('');
              setFilesVersion((v) => v + 1);
            }}
            onMove={async (newFilename: string) => {
              try {
                const newContent = await window.phosphor.readNote(newFilename);
                setCurrentFile(newFilename);
                setContent(newContent);
                setFilesVersion((v) => v + 1);
              } catch (err) {
                console.error('Failed to open moved file:', err);
              }
            }}
            onRename={async (newFilename: string) => {
              try {
                const newContent = await window.phosphor.readNote(newFilename);
                setCurrentFile(newFilename);
                setContent(newContent);
                setFilesVersion((v) => v + 1);
              } catch (err) {
                console.error('Failed to open renamed file:', err);
              }
            }}
          />

          <EncryptionModal
            isOpen={encryptionModalOpen}
            mode={encryptionMode}
            onSubmit={handleEncryptionSubmit}
            onCancel={handleEncryptionCancel}
            isLoading={encryptionLoading}
            error={encryptionError || undefined}
          />

          <AboutModal isOpen={aboutModalOpen} onClose={() => setAboutModalOpen(false)} />

          <GraphStatsModal
            isOpen={graphStatsModalOpen}
            onClose={() => setGraphStatsModalOpen(false)}
          />

          <Konami isOpen={konamisCodeOpen} onClose={() => setKonamiCodeOpen(false)} />

          {conversion && (
            <TaskConversionDialog
              notes={conversion.notes}
              onConvert={runConversion}
              onClose={() => setConversion(null)}
            />
          )}

          {quickCaptureOpen && (
            <TaskCapture
              heading="New task"
              onSubmit={async (input) => {
                const created = await window.phosphor.taskRecords.create(input);
                setQuickCaptureOpen(false);
                setStatus({ type: 'success', message: `Task created: ${created.title}` });
              }}
              onCancel={() => setQuickCaptureOpen(false)}
            />
          )}
        </>
      ) : (
        <div className="welcome-screen">
          <h1>Select a Phosphor Vault to begin.</h1>
        </div>
      )}
    </div>
  );
}

export default function App(): React.JSX.Element {
  return (
    <SettingsProvider>
      <AppContent />
    </SettingsProvider>
  );
}
