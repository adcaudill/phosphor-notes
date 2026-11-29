// electron-builder `afterPack` hook: keep only the native prebuild each build
// actually loads. Loaded via import() and run by Node's built-in TypeScript
// type stripping (Node 24+), like scripts/notarize-dmg.mts.
//
// sodium-native ships N-API prebuilds for 15 platforms (~24 MB unpacked,
// including Android, iOS and musl Linux), but at runtime require-addon only
// loads prebuilds/<process.platform>-<process.arch> (+ "-musl" on Alpine, which
// Electron doesn't support). Everything else is dead weight in every installer.
//
// Why a hook rather than `files` patterns: electron-builder's `${platform}`
// macro is the *host* platform (a Windows build made on a Mac would keep the
// macOS binary), and platform-level `files` can exclude node_modules files but
// not re-include them. Here the target comes straight from electron-builder.
//
// Runs after packing and before fuses/signing. The removed folders stay listed
// in the asar header (as unpacked entries) but nothing ever opens them.
import fs from 'node:fs';
import path from 'node:path';

/** electron-builder's Arch enum values (builder-util). */
const ARCH_NAMES: Record<number, string> = {
  0: 'ia32',
  1: 'x64',
  2: 'armv7l',
  3: 'arm64',
  4: 'universal'
};

const NATIVE_MODULES = ['sodium-native'];

/** The prebuild folder names a build for `platform`/`arch` needs to keep. */
export function prebuildsToKeep(platform: string, arch: string): string[] {
  if (arch === 'universal') return [`${platform}-x64`, `${platform}-arm64`];
  return [`${platform}-${arch}`];
}

interface AfterPackContext {
  appOutDir: string;
  electronPlatformName: string;
  arch: number;
  packager: { getResourcesDir(appOutDir: string): string };
}

/**
 * Removes the prebuild folders `keep` doesn't name from `prebuildsDir`.
 * Throws if any folder in `keep` is missing - shipping without the binary the
 * app needs would break encryption at runtime, so fail the build instead.
 */
export function trimPrebuilds(prebuildsDir: string, keep: string[]): string[] {
  const present = fs.readdirSync(prebuildsDir);
  const missing = keep.filter((k) => !present.includes(k));
  if (missing.length > 0) {
    throw new Error(
      `trim-native-prebuilds: ${prebuildsDir} has no ${missing.join(', ')} (found: ${present.join(', ')})`
    );
  }
  const removed = present.filter((name) => !keep.includes(name));
  for (const name of removed) {
    fs.rmSync(path.join(prebuildsDir, name), { recursive: true, force: true });
  }
  return removed;
}

export default async function trimNativePrebuilds(context: AfterPackContext): Promise<void> {
  const arch = ARCH_NAMES[context.arch];
  if (!arch) throw new Error(`trim-native-prebuilds: unknown arch ${context.arch}`);
  const keep = prebuildsToKeep(context.electronPlatformName, arch);
  const unpacked = path.join(
    context.packager.getResourcesDir(context.appOutDir),
    'app.asar.unpacked',
    'node_modules'
  );

  for (const mod of NATIVE_MODULES) {
    const dir = path.join(unpacked, mod, 'prebuilds');
    if (!fs.existsSync(dir)) {
      throw new Error(`trim-native-prebuilds: ${dir} not found (is ${mod} still unpacked?)`);
    }
    const removed = trimPrebuilds(dir, keep);
    console.log(
      `  • trimmed native prebuilds  module=${mod} kept=${keep.join(',')} removed=${removed.length}`
    );
  }
}
