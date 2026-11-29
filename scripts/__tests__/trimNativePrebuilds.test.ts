import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import trimNativePrebuilds, { prebuildsToKeep, trimPrebuilds } from '../trim-native-prebuilds.mts';

const ALL = [
  'android-arm64',
  'darwin-arm64',
  'darwin-x64',
  'ios-arm64',
  'linux-arm64',
  'linux-x64',
  'linux-x64-musl',
  'win32-arm64',
  'win32-x64'
];

let root: string;

function makePrebuilds(dir: string, names: string[]): void {
  for (const name of names) {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    fs.writeFileSync(path.join(dir, name, 'sodium-native.node'), 'x');
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'phosphor-prebuilds-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('prebuildsToKeep', () => {
  it('keeps exactly <platform>-<arch>', () => {
    expect(prebuildsToKeep('darwin', 'arm64')).toEqual(['darwin-arm64']);
    expect(prebuildsToKeep('win32', 'x64')).toEqual(['win32-x64']);
    expect(prebuildsToKeep('linux', 'arm64')).toEqual(['linux-arm64']);
  });

  it('keeps both architectures for a universal macOS build', () => {
    expect(prebuildsToKeep('darwin', 'universal')).toEqual(['darwin-x64', 'darwin-arm64']);
  });
});

describe('trimPrebuilds', () => {
  it('removes every other prebuild, including musl and mobile ones', () => {
    makePrebuilds(root, ALL);
    const removed = trimPrebuilds(root, ['linux-x64']);
    expect(fs.readdirSync(root)).toEqual(['linux-x64']);
    expect(removed).toHaveLength(ALL.length - 1);
    expect(removed).toContain('linux-x64-musl');
  });

  it('fails the build when the needed prebuild is missing, removing nothing', () => {
    makePrebuilds(root, ['darwin-arm64', 'linux-x64']);
    expect(() => trimPrebuilds(root, ['win32-arm64'])).toThrow(/no win32-arm64/);
    expect(fs.readdirSync(root).sort()).toEqual(['darwin-arm64', 'linux-x64']);
  });
});

describe('afterPack hook', () => {
  type Context = Parameters<typeof trimNativePrebuilds>[0];
  const context = (electronPlatformName: string, arch: number): Context => ({
    appOutDir: path.join(root, 'out'),
    electronPlatformName,
    arch,
    packager: { getResourcesDir: (appOutDir: string) => path.join(appOutDir, 'resources') }
  });
  const prebuildsDir = (): string =>
    path.join(
      root,
      'out',
      'resources',
      'app.asar.unpacked',
      'node_modules',
      'sodium-native',
      'prebuilds'
    );

  it('trims to the target platform/arch from the build context', async () => {
    makePrebuilds(prebuildsDir(), ALL);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await trimNativePrebuilds(context('win32', 3)); // Arch.arm64
    log.mockRestore();
    expect(fs.readdirSync(prebuildsDir())).toEqual(['win32-arm64']);
  });

  it('fails if sodium-native is no longer unpacked', async () => {
    await expect(trimNativePrebuilds(context('darwin', 1))).rejects.toThrow(/not found/);
  });

  it('rejects unknown architectures', async () => {
    makePrebuilds(prebuildsDir(), ALL);
    await expect(trimNativePrebuilds(context('linux', 99))).rejects.toThrow(/unknown arch 99/);
  });
});
