import { promises as fsp } from 'fs';
import { join } from 'path';
import { isEncryptionEnabled } from './vaultState';

// Logging that ignores EPIPE errors during shutdown (as in indexer.ts).
const safeLog = (msg: string): void => {
  try {
    console.debug(msg);
  } catch {
    // ignore
  }
};
const safeError = (msg: string, err?: unknown): void => {
  try {
    console.error(msg, err);
  } catch {
    // ignore
  }
};

/**
 * On-disk index caches in `<vault>/.phosphor/` (the link graph and the inline
 * task index). They're a fast-path for the first paint after opening a vault,
 * derived from note contents and disposable - the next full reindex rebuilds
 * them.
 *
 * They are plain JSON, so they are NEVER written or read for an encrypted
 * vault: they hold note names, link structure and task text, which would
 * otherwise sit on disk unencrypted next to the encrypted notes. Encrypted
 * vaults can't be indexed until they're unlocked anyway, so the fast-path buys
 * little there; the in-memory index is used instead.
 */
export type IndexCacheName = 'graph.json' | 'tasks.json';

export const INDEX_CACHE_NAMES: readonly IndexCacheName[] = ['graph.json', 'tasks.json'];

function cacheDir(vaultPath: string): string {
  return join(vaultPath, '.phosphor');
}

async function unlinkQuietly(p: string): Promise<void> {
  try {
    await fsp.unlink(p);
  } catch {
    // already gone, or not removable - nothing useful to do
  }
}

/**
 * Atomically writes a cache file (tmp-write-then-rename), unless the vault is
 * encrypted. If encryption is switched on while the write is in flight, the
 * freshly written file is removed again. Never throws.
 */
export async function writeIndexCache(
  vaultPath: string,
  name: IndexCacheName,
  json: string
): Promise<void> {
  if (!vaultPath) return;
  try {
    if (await isEncryptionEnabled(vaultPath)) {
      await unlinkQuietly(join(cacheDir(vaultPath), name));
      return;
    }
    const dir = cacheDir(vaultPath);
    await fsp.mkdir(dir, { recursive: true });
    const outPath = join(dir, name);
    const tmpPath = join(dir, `${name}.tmp.${Date.now()}.${Math.random().toString(36).slice(2)}`);
    await fsp.writeFile(tmpPath, json, 'utf-8');
    try {
      await fsp.rename(tmpPath, outPath);
    } catch (renameErr) {
      await unlinkQuietly(tmpPath);
      throw renameErr;
    }
    // Encryption may have been enabled (and the caches purged) mid-write.
    if (await isEncryptionEnabled(vaultPath)) {
      await unlinkQuietly(outPath);
      return;
    }
    safeLog(`Index cache saved: ${name}`);
  } catch (err) {
    safeError(`Failed to persist index cache ${name}:`, err);
  }
}

/** Reads a cache file's raw JSON text; null if absent, unreadable, or the vault is encrypted. */
export async function readIndexCache(
  vaultPath: string,
  name: IndexCacheName
): Promise<string | null> {
  if (!vaultPath) return null;
  try {
    if (await isEncryptionEnabled(vaultPath)) return null;
    return await fsp.readFile(join(cacheDir(vaultPath), name), 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Deletes the index caches and any leftover temp files from interrupted
 * writes. Called for encrypted vaults (on open, and when encryption is turned
 * on) to remove plaintext caches written by earlier versions. Never throws.
 */
export async function purgeIndexCaches(vaultPath: string): Promise<void> {
  if (!vaultPath) return;
  const dir = cacheDir(vaultPath);
  let entries: string[];
  try {
    entries = await fsp.readdir(dir);
  } catch {
    return; // no .phosphor folder
  }
  const doomed = entries.filter((entry) =>
    INDEX_CACHE_NAMES.some((name) => entry === name || entry.startsWith(`${name}.tmp.`))
  );
  await Promise.all(doomed.map((entry) => unlinkQuietly(join(dir, entry))));
}
