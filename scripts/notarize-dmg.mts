// electron-builder `artifactBuildCompleted` hook: notarize and staple each
// signed DMG. Loaded via import() and run by Node's built-in TypeScript type
// stripping (Node 24+), like scripts/ui-probe/probe.mts.
//
// electron-builder notarizes the .app, but not the disk image around it. A
// signed-but-unnotarized DMG is assessed on its own by Gatekeeper and rejected
// ("Unnotarized Developer ID"), so the DMG gets its own notarization ticket
// stapled to it. electron-builder awaits this hook before publishing the
// artifact, so nothing unstapled is ever uploaded.
//
// Stapling changes the file after electron-builder has hashed it, which is why
// electron-builder.yml sets dmg.writeUpdateInfo: false.
//
// Uses the same credentials electron-builder does (first match wins):
//   APPLE_ID + APPLE_APP_SPECIFIC_PASSWORD + APPLE_TEAM_ID
//   APPLE_API_KEY + APPLE_API_KEY_ID + APPLE_API_ISSUER
//   APPLE_KEYCHAIN_PROFILE (+ optional APPLE_KEYCHAIN)
// and skips (with a log line) when none are set or the DMG isn't signed.
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

type Env = Record<string, string | undefined>;

export function credentialArgs(env: Env): string[] | null {
  if (env.APPLE_ID && env.APPLE_APP_SPECIFIC_PASSWORD && env.APPLE_TEAM_ID) {
    return [
      '--apple-id',
      env.APPLE_ID,
      '--password',
      env.APPLE_APP_SPECIFIC_PASSWORD,
      '--team-id',
      env.APPLE_TEAM_ID
    ];
  }
  if (env.APPLE_API_KEY && env.APPLE_API_KEY_ID && env.APPLE_API_ISSUER) {
    return [
      '--key',
      env.APPLE_API_KEY,
      '--key-id',
      env.APPLE_API_KEY_ID,
      '--issuer',
      env.APPLE_API_ISSUER
    ];
  }
  if (env.APPLE_KEYCHAIN_PROFILE) {
    const args = ['--keychain-profile', env.APPLE_KEYCHAIN_PROFILE];
    if (env.APPLE_KEYCHAIN) args.push('--keychain', env.APPLE_KEYCHAIN);
    return args;
  }
  return null;
}

function isSigned(file: string): boolean {
  try {
    execFileSync('codesign', ['--verify', file], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export default async function notarizeDmg(event: { file?: string }): Promise<void> {
  const file = event?.file;
  if (process.platform !== 'darwin' || !file || !file.endsWith('.dmg')) return;

  const name = basename(file);
  const creds = credentialArgs(process.env);
  if (!creds) {
    console.log(`  • skipped DMG notarization  file=${name} reason=no notarization credentials`);
    return;
  }
  if (!isSigned(file)) {
    console.log(`  • skipped DMG notarization  file=${name} reason=DMG is not signed`);
    return;
  }

  console.log(`  • notarizing DMG  file=${name}`);
  // --wait blocks until Apple finishes; a rejected submission exits non-zero
  // and fails the build rather than shipping an unnotarized DMG.
  execFileSync('xcrun', ['notarytool', 'submit', file, '--wait', ...creds], { stdio: 'inherit' });
  execFileSync('xcrun', ['stapler', 'staple', file], { stdio: 'inherit' });
  console.log(`  • DMG notarized and stapled  file=${name}`);
}
