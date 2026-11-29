import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import * as path from 'path';
import os from 'os';

// Wrap the real isEncryptionEnabled so one test can simulate encryption being
// switched on part-way through a write.
const isEncryptionEnabled = vi.hoisted(() => vi.fn());
vi.mock('../vaultState', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../vaultState')>();
  isEncryptionEnabled.mockImplementation(actual.isEncryptionEnabled);
  return { ...actual, isEncryptionEnabled };
});

import { writeIndexCache, readIndexCache, purgeIndexCaches } from '../indexCache';

describe('indexCache', () => {
  let vault: string;
  let phosphorDir: string;

  const encryptVault = (): void => {
    fs.mkdirSync(phosphorDir, { recursive: true });
    fs.writeFileSync(path.join(phosphorDir, 'security.json'), '{"salt":"x","checkToken":"y"}');
  };
  const cacheFiles = (): string[] =>
    fs.existsSync(phosphorDir)
      ? fs
          .readdirSync(phosphorDir)
          .filter((f) => f.startsWith('graph.json') || f.startsWith('tasks.json'))
      : [];

  beforeEach(() => {
    vault = fs.mkdtempSync(path.join(os.tmpdir(), 'phosphor-indexcache-test-'));
    phosphorDir = path.join(vault, '.phosphor');
  });

  afterEach(() => {
    fs.rmSync(vault, { recursive: true, force: true });
  });

  it('writes and reads caches for an unencrypted vault', async () => {
    await writeIndexCache(vault, 'graph.json', '{"a.md":["b.md"]}');
    await writeIndexCache(vault, 'tasks.json', '{"version":1,"tasks":[]}');

    expect(await readIndexCache(vault, 'graph.json')).toBe('{"a.md":["b.md"]}');
    expect(await readIndexCache(vault, 'tasks.json')).toBe('{"version":1,"tasks":[]}');
    expect(cacheFiles().sort()).toEqual(['graph.json', 'tasks.json']); // no stray temp files
  });

  it('returns null for a missing cache', async () => {
    expect(await readIndexCache(vault, 'graph.json')).toBeNull();
  });

  it('never writes a cache for an encrypted vault', async () => {
    encryptVault();
    await writeIndexCache(vault, 'tasks.json', '{"version":1,"tasks":[{"text":"secret task"}]}');
    await writeIndexCache(vault, 'graph.json', '{"Private Note.md":[]}');

    expect(cacheFiles()).toEqual([]);
  });

  it('removes an existing plaintext cache instead of overwriting it in an encrypted vault', async () => {
    await writeIndexCache(vault, 'graph.json', '{"old.md":[]}');
    encryptVault();

    await writeIndexCache(vault, 'graph.json', '{"new.md":[]}');

    expect(cacheFiles()).toEqual([]);
  });

  it('never reads a cache for an encrypted vault, even if one is on disk', async () => {
    fs.mkdirSync(phosphorDir, { recursive: true });
    fs.writeFileSync(path.join(phosphorDir, 'graph.json'), '{"leftover.md":[]}');
    encryptVault();

    expect(await readIndexCache(vault, 'graph.json')).toBeNull();
  });

  it('removes the cache if encryption is enabled while the write is in flight', async () => {
    // Not encrypted when the write starts; encrypted by the time it finishes.
    isEncryptionEnabled.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await writeIndexCache(vault, 'tasks.json', '{"version":1,"tasks":[{"text":"secret"}]}');

    expect(cacheFiles()).toEqual([]);
  });

  it('purges caches and interrupted-write temp files, leaving everything else', async () => {
    encryptVault();
    for (const f of [
      'graph.json',
      'tasks.json',
      'graph.json.tmp.1700000000000.abc123',
      'tasks.json.tmp.1700000000000.def456',
      'mcp-history.json'
    ]) {
      fs.writeFileSync(path.join(phosphorDir, f), 'x');
    }

    await purgeIndexCaches(vault);

    expect(fs.readdirSync(phosphorDir).sort()).toEqual(['mcp-history.json', 'security.json']);
  });

  it('purge is a no-op for a vault without a .phosphor folder', async () => {
    await expect(purgeIndexCaches(vault)).resolves.toBeUndefined();
  });
});
