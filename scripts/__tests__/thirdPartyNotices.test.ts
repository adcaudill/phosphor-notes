import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  packageDirFromId,
  productionDependencyDirs,
  readPackageNotice,
  renderNotices
} from '../thirdPartyNotices';

describe('packageDirFromId', () => {
  it('maps a module id to its package root', () => {
    expect(packageDirFromId('/p/node_modules/react/cjs/react.js')).toBe('/p/node_modules/react');
  });

  it('handles scoped packages, nested copies, queries and virtual prefixes', () => {
    expect(packageDirFromId('/p/node_modules/@codemirror/view/dist/index.js')).toBe(
      '/p/node_modules/@codemirror/view'
    );
    expect(packageDirFromId('/p/node_modules/a/node_modules/b/index.js?worker')).toBe(
      '/p/node_modules/a/node_modules/b'
    );
    expect(packageDirFromId('\0/p/node_modules/x/y.js')).toBe('/p/node_modules/x');
    expect(packageDirFromId('C:\\p\\node_modules\\x\\y.js')).toBe('C:/p/node_modules/x');
  });

  it('ignores first-party and virtual modules', () => {
    expect(packageDirFromId('/p/src/main/index.ts')).toBeNull();
    expect(packageDirFromId('\0vite/preload-helper')).toBeNull();
  });
});

describe('dependency walking and notices', () => {
  let root: string;

  const pkg = (
    dir: string,
    json: Record<string, unknown>,
    files: Record<string, string> = {}
  ): void => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(json));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  };

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'phosphor-notices-')));
    pkg(root, {
      name: 'app',
      dependencies: { a: '1', '@s/b': '1' },
      optionalDependencies: { missing: '1' },
      devDependencies: { dev: '1' }
    });
    const nm = path.join(root, 'node_modules');
    pkg(
      path.join(nm, 'a'),
      { name: 'a', version: '1.0.0', license: 'MIT', dependencies: { c: '1' } },
      {
        LICENSE: 'MIT text for a'
      }
    );
    // a needs its own (nested) c@2; the hoisted c@1 belongs to @s/b
    pkg(path.join(nm, 'a', 'node_modules', 'c'), { name: 'c', version: '2.0.0', license: 'ISC' });
    pkg(
      path.join(nm, '@s', 'b'),
      { name: '@s/b', version: '1.0.0', licence: './LICENSE.txt', dependencies: { c: '1' } },
      {
        'LICENSE.txt': 'custom terms'
      }
    );
    pkg(
      path.join(nm, 'c'),
      { name: 'c', version: '1.0.0', license: { type: 'BSD-3-Clause' } },
      {
        'LICENSE.md': 'bsd text',
        NOTICE: 'notice text'
      }
    );
    pkg(path.join(nm, 'dev'), { name: 'dev', version: '1.0.0', license: 'MIT' });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('walks the production closure with node resolution, skipping devDependencies', () => {
    const names = productionDependencyDirs(root)
      .map((d) => path.relative(root, d).replace(/\\/g, '/'))
      .sort();
    expect(names).toEqual([
      'node_modules/@s/b',
      'node_modules/a',
      'node_modules/a/node_modules/c',
      'node_modules/c'
    ]);
  });

  it('reads license metadata and files', () => {
    const c = readPackageNotice(path.join(root, 'node_modules', 'c'));
    expect(c).toMatchObject({ name: 'c', version: '1.0.0', license: 'BSD-3-Clause' });
    expect(c?.files.map((f) => f.name)).toEqual(['LICENSE.md', 'NOTICE']);

    // Misspelled/missing license field, but a license file is shipped.
    const b = readPackageNotice(path.join(root, 'node_modules', '@s', 'b'));
    expect(b?.license).toBe('see license text');
    expect(b?.files[0].text).toBe('custom terms');
  });

  it('renders a sorted summary and full texts', () => {
    const notices = productionDependencyDirs(root).map((d) => readPackageNotice(d)!);
    const text = renderNotices('Test App', notices);
    expect(text).toContain('Test App - Third-Party Notices');
    expect(text).toContain('Packages (4):');
    const summary = text.split('\n').filter((l) => l.startsWith('  - '));
    expect(summary).toEqual([
      '  - @s/b@1.0.0 (see license text)',
      '  - a@1.0.0 (MIT)',
      '  - c@1.0.0 (BSD-3-Clause)',
      '  - c@2.0.0 (ISC)'
    ]);
    expect(text).toContain('MIT text for a');
    expect(text).toContain('[NOTICE]\nnotice text');
    expect(text).toContain('(No license file is included in this package; it declares: ISC.)');
  });
});
