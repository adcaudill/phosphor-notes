// Renders the screenshots used on phosphornotes.org from a fictional demo
// vault (vault.mts), using the UI probe. Writes docs/images/app/<scene>-<theme>.webp.
//
//   npx electron-vite build                         # the probe runs the built app
//   node scripts/site-screenshots/capture.mts       # every scene
//   node scripts/site-screenshots/capture.mts tasks graph-dark   # just some
//
// Needs `cwebp` (brew install webp) for the WebP conversion; without it the
// PNGs are left in .ui-probe/site/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchProbe, type Probe } from '../ui-probe/lib.mts';
import { dailyNote, notes, tasks } from './vault.mts';

const REPO = process.cwd();
const PNG_DIR = path.join(REPO, '.ui-probe', 'site');
const WEBP_DIR = path.join(REPO, 'docs', 'images', 'app');
fs.mkdirSync(PNG_DIR, { recursive: true });

const tasksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phosphor-site-tasks-'));
for (const [id, body] of Object.entries(tasks))
  fs.writeFileSync(path.join(tasksDir, `${id}.md`), body);

let hasCwebp = true;
try {
  execFileSync('cwebp', ['-version'], { stdio: 'ignore' });
} catch {
  hasCwebp = false;
  console.warn('cwebp not found - leaving PNGs in', PNG_DIR);
}

const only = process.argv.slice(2);

/** Open a note through the Cmd+K palette. */
async function open(probe: Probe, query: string): Promise<void> {
  await probe.press('k', ['Meta']);
  await probe.settle(400);
  await probe.type(query);
  await probe.settle(700);
  await probe.press('Enter');
  await probe.settle(1200);
}

/** Click the first leaf element whose text is exactly `text`. */
async function clickText(probe: Probe, text: string): Promise<void> {
  const at = await probe.evaluate<{ x: number; y: number } | null>(`(() => {
    const el = Array.from(document.querySelectorAll('*'))
      .find((e) => e.childElementCount === 0 && e.textContent.trim() === ${JSON.stringify(text)});
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  })()`);
  if (!at) throw new Error(`No element with text "${text}"`);
  await probe.click(at);
  await probe.settle(1200);
}

async function scene(
  name: string,
  opts: {
    theme: 'dark' | 'light';
    palette?: 'snow' | 'amber' | 'green';
    settings?: Record<string, unknown>;
  },
  run: (p: Probe) => Promise<void>
): Promise<void> {
  const file = `${name}-${opts.theme}${opts.palette && opts.palette !== 'snow' ? '-' + opts.palette : ''}`;
  if (only.length && !only.includes(name) && !only.includes(file)) return;
  const probe = await launchProbe({
    repo: REPO,
    note: dailyNote,
    otherNotes: notes,
    assetsDir: path.join(tasksDir, 'no-assets'),
    tasksDir,
    width: 1440,
    height: 900,
    scale: 2,
    settings: {
      theme: opts.theme,
      colorPalette: opts.palette ?? 'snow',
      holidayCountry: '',
      ...opts.settings
    }
  });
  try {
    await probe.settle(2500); // first index
    await run(probe);
    await probe.settle(4500); // let status toasts clear
    const png = path.join(PNG_DIR, `${file}.png`);
    await probe.screenshot(png, 'window');
    if (hasCwebp) {
      execFileSync('cwebp', [
        '-quiet',
        '-q',
        '80',
        '-resize',
        '2000',
        '0',
        png,
        '-o',
        path.join(WEBP_DIR, `${file}.webp`)
      ]);
    }
    console.log('saved', file);
  } catch (err) {
    console.error(`${file} failed:`, err, '\n', probe.log().slice(-1500));
    process.exitCode = 1;
  } finally {
    await probe.close();
  }
}

for (const theme of ['dark', 'light'] as const) {
  await scene('editor', { theme }, async (p) => {
    await open(p, 'Lighthouse Keeper');
  });
  await scene('links', { theme }, async (p) => {
    await open(p, 'Lighthouse Keeper');
    await p.click('[title="Toggle information panel"]');
    await p.settle(1200);
  });
  await scene('daily', { theme }, async () => {});
  await scene('tasks', { theme }, async (p) => {
    await p.click('[title^="Tasks view"]');
    await p.settle(1500);
    await clickText(p, 'Upcoming');
    await clickText(p, 'Send chapter two to Jun for notes');
  });
  await scene('graph', { theme }, async (p) => {
    await p.click('[title^="Graph view"]');
    await p.settle(5000); // let the force layout settle
  });
  await scene('focus', { theme, settings: { enableParagraphDimming: true } }, async (p) => {
    await open(p, 'Chapter 2');
    // Focus mode is toggled from the app menu, which the probe can't reach;
    // this applies the same class the menu toggles.
    await p.evaluate("document.querySelector('.main-layout')?.classList.add('focus-mode'), true");
    await p.settle(800);
    await p.placeCursorOnLine(7);
  });
}
for (const palette of ['amber', 'green'] as const) {
  await scene('editor', { theme: 'dark', palette }, async (p) => {
    await open(p, 'Lighthouse Keeper');
  });
}

fs.rmSync(tasksDir, { recursive: true, force: true });
