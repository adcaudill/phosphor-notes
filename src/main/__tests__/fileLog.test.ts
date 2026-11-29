import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  formatLogLines,
  initFileLog,
  stopFileLog,
  writeLogLine,
  getLogFilePath,
  getLogDirectory,
  LOG_FILE_NAME,
  OLD_LOG_FILE_NAME
} from '../fileLog';

const FIXED = new Date('2026-01-02T03:04:05.678Z');

describe('formatLogLines', () => {
  it('prefixes each complete line with a timestamp and tag', () => {
    const pending = { buf: '' };
    expect(formatLogLines('one\ntwo\n', pending, 'out', FIXED)).toBe(
      '2026-01-02T03:04:05.678Z [out] one\n2026-01-02T03:04:05.678Z [out] two\n'
    );
    expect(pending.buf).toBe('');
  });

  it('holds a partial line until it is completed', () => {
    const pending = { buf: '' };
    expect(formatLogLines('hel', pending, 'err', FIXED)).toBe('');
    expect(pending.buf).toBe('hel');
    expect(formatLogLines('lo\nnext', pending, 'err', FIXED)).toBe(
      '2026-01-02T03:04:05.678Z [err] hello\n'
    );
    expect(pending.buf).toBe('next');
  });

  it('strips a trailing carriage return', () => {
    expect(formatLogLines('win\r\n', { buf: '' }, 'out', FIXED)).toBe(
      '2026-01-02T03:04:05.678Z [out] win\n'
    );
  });
});

describe('initFileLog', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phosphor-filelog-'));
  });

  afterEach(() => {
    stopFileLog();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const read = (name = LOG_FILE_NAME): string => fs.readFileSync(path.join(dir, name), 'utf8');

  it('writes the header and tees stdout/stderr into the log file', () => {
    const file = initFileLog({ dir, header: 'hello header' });
    expect(file).toBe(path.join(dir, LOG_FILE_NAME));
    expect(getLogFilePath()).toBe(file);
    expect(getLogDirectory()).toBe(dir);

    process.stdout.write('from stdout\n');
    process.stderr.write(Buffer.from('from stderr\n'));
    writeLogLine('renderer:error', 'boom');

    const text = read();
    expect(text).toMatch(/\[app\] hello header\n/);
    expect(text).toMatch(/\[out\] from stdout\n/);
    expect(text).toMatch(/\[err\] from stderr\n/);
    expect(text).toMatch(/\[renderer:error\] boom\n/);
  });

  it('restores the original writers on stop', () => {
    const originalOut = process.stdout.write;
    initFileLog({ dir });
    expect(process.stdout.write).not.toBe(originalOut);
    stopFileLog();
    expect(process.stdout.write).toBe(originalOut);
    process.stdout.write('after stop\n');
    expect(read()).not.toContain('after stop');
  });

  it('rotates an oversized log at startup', () => {
    fs.writeFileSync(path.join(dir, LOG_FILE_NAME), 'x'.repeat(200));
    initFileLog({ dir, maxBytes: 100, header: 'fresh' });
    expect(read(OLD_LOG_FILE_NAME)).toBe('x'.repeat(200));
    expect(read()).toMatch(/^\S+ \[app\] fresh\n$/);
  });

  it('rotates when the log grows past the limit mid-run', () => {
    initFileLog({ dir, maxBytes: 100 });
    writeLogLine('t', 'a'.repeat(120));
    expect(read(OLD_LOG_FILE_NAME)).toContain('a'.repeat(120));
    writeLogLine('t', 'after rotation');
    expect(read()).toMatch(/\[t\] after rotation\n$/);
    expect(read()).not.toContain('a'.repeat(120));
  });

  it('returns null and leaves stdout alone if the log cannot be opened', () => {
    const blocker = path.join(dir, 'not-a-dir');
    fs.writeFileSync(blocker, '');
    const originalOut = process.stdout.write;
    expect(initFileLog({ dir: path.join(blocker, 'logs') })).toBeNull();
    expect(process.stdout.write).toBe(originalOut);
  });
});
