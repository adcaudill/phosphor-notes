/**
 * Build-time generator for THIRD_PARTY_NOTICES.txt - the license notices for
 * every third-party package that ends up inside the packaged app.
 *
 * Two sources, unioned:
 *  1. Packages bundled into the main/preload/renderer/worker output. Collected
 *     from the bundler's module graph, so only code that's actually built in
 *     is listed (renderer libraries live in devDependencies precisely because
 *     Vite bundles them).
 *  2. The production `dependencies` closure, which electron-builder copies
 *     into app.asar as node_modules (packages the main process loads at
 *     runtime instead of bundling).
 *
 * Electron and Chromium are not npm-bundled code; their notices ship as
 * LICENSE.electron.txt / LICENSES.chromium.html (see electron-builder.yml).
 */
import fs from 'fs';
import path from 'path';
import type { Plugin } from 'vite';

export const NOTICES_FILE_NAME = 'THIRD_PARTY_NOTICES.txt';

export interface PackageNotice {
  name: string;
  version: string;
  license: string;
  homepage?: string;
  /** Contents of LICENSE/COPYING/NOTICE files, keyed by file name. */
  files: Array<{ name: string; text: string }>;
}

const LICENSE_FILE_RE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

/**
 * Maps a bundler module id to the root directory of the npm package it came
 * from, or null for first-party/virtual modules. Uses the *last*
 * node_modules segment so nested copies resolve to the right package.
 */
export function packageDirFromId(id: string): string | null {
  const clean = id.replace(/^\0+/, '').split('?')[0].replace(/\\/g, '/');
  const marker = '/node_modules/';
  const idx = clean.lastIndexOf(marker);
  if (idx === -1) return null;
  const rest = clean.slice(idx + marker.length).split('/');
  const nameParts = rest[0]?.startsWith('@') ? rest.slice(0, 2) : rest.slice(0, 1);
  if (nameParts.length === 0 || nameParts.some((p) => !p)) return null;
  return clean.slice(0, idx + marker.length) + nameParts.join('/');
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Node-style lookup of `name`'s package directory starting from `fromDir`. */
function resolvePackageDir(name: string, fromDir: string): string | null {
  let dir = fromDir;
  for (;;) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * All package directories reachable from rootDir's `dependencies` (and
 * `optionalDependencies`) - what electron-builder ships in node_modules.
 */
export function productionDependencyDirs(rootDir: string): string[] {
  const seen = new Set<string>();
  const visit = (pkgDir: string): void => {
    const pkg = readJson(path.join(pkgDir, 'package.json'));
    if (!pkg) return;
    const deps = {
      ...((pkg.dependencies as Record<string, string>) ?? {}),
      ...((pkg.optionalDependencies as Record<string, string>) ?? {})
    };
    for (const name of Object.keys(deps)) {
      const dir = resolvePackageDir(name, pkgDir);
      if (!dir) continue; // uninstalled optional dependency
      const real = fs.realpathSync(dir);
      if (seen.has(real)) continue;
      seen.add(real);
      visit(real);
    }
  };
  visit(rootDir);
  return [...seen];
}

function licenseString(pkg: Record<string, unknown>): string {
  const l = pkg.license;
  if (typeof l === 'string') return l;
  if (l && typeof l === 'object' && 'type' in l) return String((l as { type: unknown }).type);
  if (Array.isArray(pkg.licenses)) {
    return pkg.licenses
      .map((x) => (typeof x === 'string' ? x : (x as { type?: string })?.type))
      .filter(Boolean)
      .join(' OR ');
  }
  return 'UNKNOWN';
}

function homepageOf(pkg: Record<string, unknown>): string | undefined {
  if (typeof pkg.homepage === 'string') return pkg.homepage;
  const repo = pkg.repository;
  if (typeof repo === 'string') return repo;
  if (repo && typeof repo === 'object' && 'url' in repo) return String(repo.url);
  return undefined;
}

export function readPackageNotice(pkgDir: string): PackageNotice | null {
  const pkg = readJson(path.join(pkgDir, 'package.json'));
  if (!pkg || typeof pkg.name !== 'string') return null;
  let files: PackageNotice['files'] = [];
  try {
    files = fs
      .readdirSync(pkgDir, { withFileTypes: true })
      .filter((e) => e.isFile() && LICENSE_FILE_RE.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({
        name: e.name,
        text: fs.readFileSync(path.join(pkgDir, e.name), 'utf8').trim()
      }));
  } catch {
    // unreadable directory: fall back to the declared license only
  }
  const declared = licenseString(pkg);
  return {
    name: pkg.name,
    version: typeof pkg.version === 'string' ? pkg.version : '0.0.0',
    // Some packages misspell or omit the field but do ship a license file.
    license: declared === 'UNKNOWN' && files.length > 0 ? 'see license text' : declared,
    homepage: homepageOf(pkg),
    files
  };
}

export function renderNotices(appName: string, notices: PackageNotice[]): string {
  const sorted = [...notices].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version)
  );
  const rule = '-'.repeat(78);
  const out: string[] = [
    `${appName} - Third-Party Notices`,
    '='.repeat(78),
    '',
    `${appName} includes the third-party software listed below. Each package is`,
    'distributed under its own license, reproduced in full where the package',
    'provides one.',
    '',
    'Electron and Chromium are distributed under their own licenses, included',
    'with the application as LICENSE.electron.txt and LICENSES.chromium.html.',
    '',
    `Packages (${sorted.length}):`,
    ...sorted.map((n) => `  - ${n.name}@${n.version} (${n.license})`),
    ''
  ];
  for (const n of sorted) {
    out.push(rule, `${n.name}@${n.version}`, `License: ${n.license}`);
    if (n.homepage) out.push(`Homepage: ${n.homepage}`);
    out.push('');
    if (n.files.length === 0) {
      out.push(`(No license file is included in this package; it declares: ${n.license}.)`, '');
    }
    for (const f of n.files) {
      if (n.files.length > 1) out.push(`[${f.name}]`);
      out.push(f.text, '');
    }
  }
  return out.join('\n');
}

// Shared across every build electron-vite runs in this process (main,
// preload, renderer, renderer workers), so the last one to finish writes the
// complete list.
const bundledPackageDirs = new Set<string>();

export interface ThirdPartyNoticesOptions {
  /** Project root (where package.json lives). */
  rootDir: string;
  /** Where to write THIRD_PARTY_NOTICES.txt. */
  outFile: string;
  appName: string;
}

/**
 * Vite plugin: add to every build that produces shipped code. Skipped in
 * watch/dev mode, where the output is never packaged.
 */
export function thirdPartyNotices(options: ThirdPartyNoticesOptions): Plugin {
  let watching = false;
  return {
    name: 'phosphor:third-party-notices',
    apply: 'build',
    buildStart() {
      watching = Boolean(this.meta.watchMode);
    },
    generateBundle(_opts, bundle) {
      if (watching) return;
      const ids = new Set<string>();
      const ctx = this as unknown as { getModuleIds?: () => Iterable<string> };
      for (const id of ctx.getModuleIds?.() ?? []) ids.add(id);
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue;
        const chunk = item as typeof item & { moduleIds?: string[] };
        for (const id of chunk.moduleIds ?? Object.keys(chunk.modules ?? {})) ids.add(id);
      }
      for (const id of ids) {
        const dir = packageDirFromId(id);
        if (dir) bundledPackageDirs.add(dir);
      }
    },
    closeBundle() {
      if (watching) return;
      const rootReal = fs.realpathSync(options.rootDir);
      const dirs = new Set<string>();
      for (const d of [...bundledPackageDirs, ...productionDependencyDirs(options.rootDir)]) {
        try {
          const real = fs.realpathSync(d);
          if (real !== rootReal) dirs.add(real);
        } catch {
          // module id pointed at something that no longer exists
        }
      }
      // One entry per name@version, even if installed in several places.
      const byKey = new Map<string, PackageNotice>();
      for (const d of dirs) {
        const n = readPackageNotice(d);
        if (n) byKey.set(`${n.name}@${n.version}`, n);
      }
      fs.mkdirSync(path.dirname(options.outFile), { recursive: true });
      fs.writeFileSync(options.outFile, renderNotices(options.appName, [...byKey.values()]));
    }
  };
}
