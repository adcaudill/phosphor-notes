import fs from 'fs';
import path from 'path';

/**
 * Persistent log file for the main process, so packaged builds (where nobody
 * sees stdout) leave something behind for bug reports.
 *
 * Rather than replacing every console.* call, this tees process.stdout and
 * process.stderr into the file. That also captures worker_threads output (the
 * indexer and importer workers write through the parent's stdout/stderr), and
 * keeps terminal output in dev - and for the UI probe - exactly as before.
 *
 * Writes are synchronous on purpose: the lines that matter most are the ones
 * right before a crash, and a buffered stream would lose them.
 */

export const LOG_FILE_NAME = 'main.log';
export const OLD_LOG_FILE_NAME = 'main.old.log';
/** main.log is rotated to main.old.log past this size (at startup or mid-run). */
export const MAX_LOG_BYTES = 5 * 1024 * 1024;

type StreamTag = 'out' | 'err';

interface LogState {
  dir: string;
  file: string;
  fd: number | null;
  bytes: number;
  maxBytes: number;
}

let state: LogState | null = null;
const restorers: Array<() => void> = [];

export function getLogDirectory(): string | null {
  return state?.dir ?? null;
}

export function getLogFilePath(): string | null {
  return state?.file ?? null;
}

/**
 * Prefixes each complete line in `text` with a timestamp and tag. A trailing
 * partial line is held in `pending.buf` until the rest of it arrives, so lines
 * written in several chunks aren't split across log entries.
 */
export function formatLogLines(
  text: string,
  pending: { buf: string },
  tag: string,
  now: Date = new Date()
): string {
  const parts = (pending.buf + text).split('\n');
  pending.buf = parts.pop() ?? '';
  if (parts.length === 0) return '';
  const ts = now.toISOString();
  return parts.map((line) => `${ts} [${tag}] ${line.replace(/\r$/, '')}\n`).join('');
}

function rotate(s: LogState): void {
  if (s.fd !== null) {
    try {
      fs.closeSync(s.fd);
    } catch {
      // ignore
    }
    s.fd = null;
  }
  try {
    fs.renameSync(s.file, path.join(s.dir, OLD_LOG_FILE_NAME));
  } catch {
    // Missing file or rename failure: just keep appending to the current one.
  }
  open(s);
}

function open(s: LogState): void {
  try {
    s.fd = fs.openSync(s.file, 'a');
    s.bytes = fs.fstatSync(s.fd).size;
  } catch {
    s.fd = null;
    s.bytes = 0;
  }
}

/** Appends already-formatted text to the log file. Never throws. */
function append(text: string): void {
  const s = state;
  if (!s || s.fd === null || text.length === 0) return;
  try {
    const buf = Buffer.from(text, 'utf8');
    fs.writeSync(s.fd, buf);
    s.bytes += buf.length;
    if (s.bytes > s.maxBytes) rotate(s);
  } catch {
    // A logging failure must never take the app down with it.
  }
}

/** Writes one line to the log file only (not to stdout/stderr). */
export function writeLogLine(tag: string, message: string): void {
  append(formatLogLines(message + '\n', { buf: '' }, tag));
}

function tee(stream: NodeJS.WriteStream, tag: StreamTag): void {
  const original = stream.write;
  const pending = { buf: '' };
  const patched = function (
    this: NodeJS.WriteStream,
    chunk: string | Uint8Array,
    encodingOrCb?: BufferEncoding | ((err?: Error | null) => void),
    cb?: (err?: Error | null) => void
  ): boolean {
    try {
      const text =
        typeof chunk === 'string'
          ? chunk
          : Buffer.from(chunk).toString(typeof encodingOrCb === 'string' ? encodingOrCb : 'utf8');
      append(formatLogLines(text, pending, tag));
    } catch {
      // ignore - still pass the write through below
    }
    return original.call(this, chunk, encodingOrCb as BufferEncoding, cb);
  };
  stream.write = patched as typeof stream.write;
  restorers.push(() => {
    stream.write = original;
  });
}

export interface InitFileLogOptions {
  dir: string;
  /** First line written for this run, e.g. app version and platform. */
  header?: string;
  maxBytes?: number;
}

/**
 * Starts teeing stdout/stderr into `<dir>/main.log`. Safe to call once; later
 * calls are ignored. Returns the log file path, or null if it couldn't be
 * opened (logging then stays terminal-only).
 */
export function initFileLog(options: InitFileLogOptions): string | null {
  if (state) return state.file;
  const maxBytes = options.maxBytes ?? MAX_LOG_BYTES;
  const file = path.join(options.dir, LOG_FILE_NAME);
  try {
    fs.mkdirSync(options.dir, { recursive: true });
  } catch {
    return null;
  }
  const s: LogState = { dir: options.dir, file, fd: null, bytes: 0, maxBytes };
  open(s);
  if (s.fd === null) return null;
  state = s;
  if (s.bytes > maxBytes) rotate(s);

  if (options.header) writeLogLine('app', options.header);
  tee(process.stdout, 'out');
  tee(process.stderr, 'err');
  return file;
}

/** Undoes initFileLog (for tests). */
export function stopFileLog(): void {
  while (restorers.length) restorers.pop()?.();
  if (state?.fd != null) {
    try {
      fs.closeSync(state.fd);
    } catch {
      // ignore
    }
  }
  state = null;
}
