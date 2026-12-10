/**
 * `tests/cli-indexes.test.ts` — `a5er indexes` end to end (WU-8).
 *
 * Every assertion spawns the built `dist/cli.js`, so what is tested is the shipped
 * artefact: the exit code, the bytes on each stream, and the envelope the public
 * dispatch produces. No new fixtures, goldens, registry entries or `.gitignore`
 * negations are added here: committed fixtures are staged via `stage()`, every
 * other document is written to a `mkdtemp` directory from literals and removed
 * afterwards. Deterministic (`TZ=UTC LC_ALL=C`).
 *
 * Coverage (section 11.2, WU-8 owner only): T-11a, T-16, T-18, T-24b, T-24c,
 * T-27c, T-28, T-33a, T-33b3, T-33b4, T-33c2, T-34, T-35, T-36b, T-37b, T-39e,
 * T-43a, T-43b, T-44, T-46. T-39c and T-39f are proved by the updated
 * `tests/indexes-guard.test.ts` and `tests/cli-dispatch.test.ts`; T-45c by
 * `tests/budget-admission.test.ts`. No full-combination explosion, no DSL.
 */

import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { JsonIndexesEnvelope } from '../src/json/index.js';
import { VERSION } from '../src/index.js';
import { stage, sha256File } from './helpers/stage.js';
import {
  IDX_01,
  IDX_01_DOCUMENT,
  T43A_DOCUMENT,
  T44,
  T44_DOCUMENT,
} from './helpers/indexes-text-expectations.js';
import * as enc04 from './fixtures/bytes/enc-04-undecodable.js';
import * as hst02 from './fixtures/bytes/hst-02-binary.js';

const CLI_PATH = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const RECORD_PATH = fileURLToPath(
  new URL('../docs/calibration/indexes-budget.json', import.meta.url),
);

interface CliResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

function runCli(args: readonly string[], cwd?: string): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [CLI_PATH, ...args],
      {
        encoding: 'utf8',
        timeout: 20_000,
        maxBuffer: 10 * 1024 * 1024,
        env: { ...process.env, TZ: 'UTC', LANG: 'C', LC_ALL: 'C' },
        cwd,
      },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ code: 0, stdout, stderr });
          return;
        }
        if (typeof error.code !== 'number') {
          reject(error);
          return;
        }
        resolve({ code: error.code, stdout, stderr });
      },
    );
  });
}

function runCliLarge(args: readonly string[]): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [CLI_PATH, ...args],
      {
        encoding: 'utf8',
        timeout: 120_000,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, TZ: 'UTC', LANG: 'C', LC_ALL: 'C' },
      },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ code: 0, stdout, stderr });
          return;
        }
        if (typeof error.code !== 'number') {
          reject(error);
          return;
        }
        resolve({ code: error.code, stdout, stderr });
      },
    );
  });
}

async function withDocument<T>(
  lines: readonly string[],
  use: (path: string) => Promise<T>,
): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-'));
  const path = join(directory, 'doc.a5er');
  try {
    writeFileSync(path, lines.join('\n'), 'utf8');
    return await use(path);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function withBytes<T>(bytes: Uint8Array, use: (path: string) => Promise<T>): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-'));
  const path = join(directory, 'doc.a5er');
  try {
    writeFileSync(path, bytes);
    return await use(path);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function parseEnvelope(stdout: string): JsonIndexesEnvelope {
  return JSON.parse(stdout) as JsonIndexesEnvelope;
}

function readOf(
  document: JsonIndexesEnvelope,
): Extract<JsonIndexesEnvelope, { status: 'ok' | 'degraded' }> {
  if (document.result === null) throw new Error('expected a read arm, got the failed one');
  return document;
}

/** The exact failed text block of §9.2 for one file-level fatal (null span renders as `(file)`). */
function failedTextBlock(code: string, message: string): string {
  return (
    '# status: failed\n' +
    '# indexes: none (status failed)\n' +
    '# unsupported: 0\n' +
    '# diagnostics: 1 (fatal 1, error 0, warning 0, info 0)\n' +
    `#   fatal ${code}: ${message} (file)\n` +
    '# completeness: none (status failed)\n'
  );
}

/** The exact misuse framing of §5.1: exit 2, empty stdout, message + Usage + trailer. */
function expectMisuse(result: CliResult, message: string): void {
  expect(result.code).toBe(2);
  expect(result.stdout).toBe('');
  expect(result.stderr.startsWith(`a5er: ${message}\n\nUsage:\n`)).toBe(true);
  expect(result.stderr).toContain('a5er indexes [--format text|json] <file> [<name>]');
  expect(result.stderr.endsWith(`Run 'a5er --help' for details.\n`)).toBe(true);
}

/** The exact failed framing of §9.2 in both formats: exit 1, full block, one fatal line. */
function expectFailedFraming(
  text: CliResult,
  json: CliResult,
  code: string,
  message: string,
): void {
  const line = `a5er: fatal: ${code}: ${message}\n`;
  expect(text.code).toBe(1);
  expect(text.stdout).toBe(failedTextBlock(code, message));
  expect(text.stderr).toBe(line);
  expect(json.code).toBe(1);
  const envelope = parseEnvelope(json.stdout);
  expect(envelope.command).toBe('indexes');
  expect(envelope.status).toBe('failed');
  expect(envelope.source).toBeNull();
  expect(envelope.result).toBeNull();
  expect(envelope.completeness).toBeNull();
  expect(envelope.unsupported).toEqual([]);
  expect(envelope.limits.truncated).toBe(false);
  expect(envelope.diagnostics).toHaveLength(1);
  const fatal = envelope.diagnostics[0];
  if (fatal === undefined) throw new Error(`expected one ${code} diagnostic`);
  expect(fatal.code).toBe(code);
  expect(fatal.severity).toBe('fatal');
  expect(json.stderr).toBe(line);
}

/** What one destroyed-reader probe observed (mirrors tables R-1: no EPIPE assumption). */
interface DestroyedReaderResult {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly received: number;
  readonly stderr: string;
  readonly destroyedAfterFirstChunk: boolean;
  readonly timedOut: boolean;
}

/** Spawn the CLI and destroy its stdout reader after the first `data` chunk. */
function withDestroyedReader(args: readonly string[]): Promise<DestroyedReaderResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, TZ: 'UTC', LANG: 'C', LC_ALL: 'C' },
    });
    let received = 0;
    let stderr = '';
    let destroyed = false;
    let destroyedAfterFirstChunk = false;
    let timedOut = false;
    let settled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, 20_000);
    const finish = (code: number | null, signal: NodeJS.Signals | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, signal, received, stderr, destroyedAfterFirstChunk, timedOut });
    };
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.stdout.on('data', (chunk: Buffer) => {
      received += chunk.byteLength;
      if (!destroyed) {
        destroyed = true;
        destroyedAfterFirstChunk = true;
        child.stdout.destroy();
      }
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      reject(error);
    });
    child.on('close', (code, signal) => {
      finish(code, signal);
    });
  });
}

describe('a5er indexes — mixed spellings (T-11a)', () => {
  it('lists both spellings whole, with both-sources, no V_INDEX_LEGACY_ONLY', async () => {
    await withDocument(IDX_01_DOCUMENT.split('\n'), async (path) => {
      const text = await runCli(['indexes', path]);
      expect(text.code).toBe(0);
      expect(text.stderr).toBe('');
      expect(text.stdout).toContain('ix_a');
      expect(text.stdout).toContain('ix_old');
      expect(text.stdout).toContain('IXOP_MARKER');
      expect(text.stdout).toContain('# both sources: entities in sections 2');
      expect(text.stdout).not.toContain('V_INDEX_LEGACY_ONLY');

      const json = await runCli(['indexes', '--format', 'json', path]);
      expect(json.code).toBe(0);
      const envelope = parseEnvelope(json.stdout);
      expect(envelope.command).toBe('indexes');
      expect(envelope.status).toBe('degraded');
      expect(readOf(envelope).result.entities).toHaveLength(2);
      const first = readOf(envelope).result.entities[0];
      if (first === undefined) throw new Error('expected first entity');
      expect(first.indexes.canonical).toHaveLength(3);
      expect(first.indexes.legacy).toHaveLength(2);
      expect(first.indexes.legacyOptions).toHaveLength(1);
      expect(readOf(envelope).result.summary.withBothSources).toBe(1);
      const codes = envelope.diagnostics.map((d: { code: string }) => d.code);
      expect(codes).not.toContain('V_INDEX_LEGACY_ONLY');
      expect(codes.filter((c: string) => c === 'S_LEGACY_KEY')).toHaveLength(3);
    });
  });
});

describe('a5er indexes — selection is case-sensitive (T-16)', () => {
  it('exits 4 with empty stdout for USERS in txt-01', async () => {
    const staged = stage('txt-01');
    try {
      const result = await runCli(['indexes', staged.path, 'USERS']);
      expect(result.code).toBe(4);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('no object is named "USERS"');
    } finally {
      staged.cleanup();
    }
  });
});

describe('a5er indexes — selection failures (T-18)', () => {
  it('reports none, view, subtype and ambiguous with exit 4, empty stdout and one exact line', async () => {
    const txt = stage('txt-01');
    const sem05 = stage('sem-05');
    const sem08 = stage('sem-08');
    try {
      const cases: ReadonlyArray<readonly [string, string, string]> = [
        [txt.path, 'no-such-object', 'a5er: error: no object is named "no-such-object"\n'],
        [
          txt.path,
          'active_users',
          'a5er: error: "active_users" is a view (section 5); a view declares no indexes\n',
        ],
        [
          sem05.path,
          'unknown_membership',
          'a5er: error: "unknown_membership" is a subtype (section 3); a subtype declares no indexes\n',
        ],
        [
          sem08.path,
          'twin',
          'a5er: error: 2 objects are named "twin"; candidates are sections 2, 3\n',
        ],
      ];
      for (const [path, name, line] of cases) {
        for (const format of ['text', 'json'] as const) {
          const args =
            format === 'text'
              ? ['indexes', path, name]
              : ['indexes', '--format', 'json', path, name];
          const result = await runCli(args);
          expect(result.code, `${name} ${format}`).toBe(4);
          expect(result.stdout, `${name} ${format}`).toBe('');
          expect(result.stderr, `${name} ${format}`).toBe(line);
        }
      }
    } finally {
      txt.cleanup();
      sem05.cleanup();
      sem08.cleanup();
    }
  });
});

describe('a5er indexes — hostile names JSON bytes (T-24b)', () => {
  it('round-trips JSON with raw C1, zero-width and bidi bytes', async () => {
    const staged = stage('idx-06');
    try {
      const result = await runCli(['indexes', '--format', 'json', staged.path]);
      expect(result.code).toBe(0);
      expect(result.stdout.includes('\u202E')).toBe(true);
      expect(result.stdout.includes('\u0085')).toBe(true);
      expect(result.stdout.includes('\u200B')).toBe(true);
      const envelope = parseEnvelope(result.stdout);
      const reparsed = JSON.parse(JSON.stringify(envelope));
      expect(reparsed).toEqual(envelope);
    } finally {
      staged.cleanup();
    }
  });

  it('round-trips DEL and U+2028 from an inline document', async () => {
    const lines = [
      '﻿# A5:ER FORMAT:21',
      '',
      '[Manager]',
      'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
      '',
      '[Entity]',
      'PName="t_del"',
      'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
      'IndexInfo="ix\u2028del\u007F",1,"c1",""',
      'Position="Main",10,10',
    ];
    await withDocument(lines, async (path) => {
      const result = await runCli(['indexes', '--format', 'json', path]);
      expect(result.code).toBe(0);
      const envelope = parseEnvelope(result.stdout);
      expect(JSON.parse(JSON.stringify(envelope))).toEqual(envelope);
      expect(result.stdout).toContain('ix\u2028del\u007F');
    });
  });
});

describe('a5er indexes — lone surrogate counterpart (T-24c)', () => {
  it('refuses an undecodable file with E_UNDECODABLE and exit 1', async () => {
    await withBytes(Uint8Array.from(enc04.BYTES), async (path) => {
      const result = await runCli(['indexes', '--format', 'json', path]);
      expect(result.code).toBe(1);
      expect(parseEnvelope(result.stdout).status).toBe('failed');
      expect(result.stderr).toContain('E_UNDECODABLE');
    });
  });
});

describe('a5er indexes — determinism (T-27c)', () => {
  it('is byte-equal across two runs and two cwds with the same absolute path', async () => {
    await withDocument(IDX_01_DOCUMENT.split('\n'), async (path) => {
      const first = await runCli(['indexes', path]);
      const second = await runCli(['indexes', path], tmpdir());
      expect(second.stdout).toBe(first.stdout);
      expect(second.stderr).toBe(first.stderr);
      const firstJson = await runCli(['indexes', '--format', 'json', path]);
      const secondJson = await runCli(['indexes', '--format', 'json', path], tmpdir());
      expect(secondJson.stdout).toBe(firstJson.stdout);
    });
  });
});

describe('a5er indexes — JSON key sets (T-28)', () => {
  it('emits the ten-key envelope with command indexes and contract 0.1.0', async () => {
    for (const id of ['val-02', 'fmt-02', 'txt-01'] as const) {
      const staged = stage(id);
      try {
        const result = await runCli(['indexes', '--format', 'json', staged.path]);
        expect(result.code).toBe(0);
        const envelope = parseEnvelope(result.stdout);
        expect(Object.keys(envelope)).toEqual([
          'contractVersion',
          'tool',
          'command',
          'status',
          'source',
          'limits',
          'result',
          'unsupported',
          'diagnostics',
          'completeness',
        ]);
        expect(envelope.command).toBe('indexes');
        expect(envelope.contractVersion).toBe('0.1.0');
      } finally {
        staged.cleanup();
      }
    }
  });
});
describe('a5er indexes — the input file is never modified (T-41)', () => {
  it('leaves the staged input byte- and mtime-identical across text, json, selection and failure', async () => {
    const staged = stage('txt-01');
    try {
      const snapshot = (): { sha256: string; mtimeMs: number } => ({
        sha256: sha256File(staged.path),
        mtimeMs: statSync(staged.path).mtimeMs,
      });
      const before = snapshot();

      const text = await runCli(['indexes', staged.path]);
      expect(text.code).toBe(0);
      expect(text.stdout.startsWith('# status:')).toBe(true);

      const json = await runCli(['indexes', '--format', 'json', staged.path]);
      expect(json.code).toBe(0);
      expect(parseEnvelope(json.stdout).command).toBe('indexes');

      const selected = await runCli(['indexes', staged.path, 'users']);
      expect(selected.code).toBe(0);
      expect(selected.stdout).toContain('# object:');

      const selectedJson = await runCli(['indexes', '--format', 'json', staged.path, 'users']);
      expect(selectedJson.code).toBe(0);
      expect(parseEnvelope(selectedJson.stdout).command).toBe('indexes');

      const failure = await runCli(['indexes', staged.path, 'no-such-object']);
      expect(failure.code).toBe(4);
      expect(failure.stdout).toBe('');
      const failureJson = await runCli([
        'indexes',
        '--format',
        'json',
        staged.path,
        'no-such-object',
      ]);
      expect(failureJson.code).toBe(4);
      expect(failureJson.stdout).toBe('');

      expect(snapshot()).toEqual(before);
    } finally {
      staged.cleanup();
    }
  });
});

describe('a5er indexes — exit 0 cases (T-33a)', () => {
  it('exits 0 for ok, degraded and error-degraded with the expected stderr contract', async () => {
    const txt = stage('txt-01');
    const sem08 = stage('sem-08');
    try {
      const ok = await runCli(['indexes', txt.path]);
      expect(ok.code).toBe(0);
      expect(ok.stderr).toBe('');

      const degraded = await runCli(['indexes', sem08.path]);
      expect(degraded.code).toBe(0);
      expect(degraded.stderr).toContain('a5er: error:');
    } finally {
      txt.cleanup();
      sem08.cleanup();
    }
  });

  it('exits 0 for whole-diagram zero records with counts and empty stderr', async () => {
    const sem05 = stage('sem-05');
    try {
      const text = await runCli(['indexes', sem05.path]);
      expect(text.code).toBe(0);
      expect(text.stderr).toBe('');
      expect(text.stdout).toContain('# status: ok\n');
      expect(text.stdout).toContain('# indexes: 0\n');
      expect(text.stdout).toContain('# entities: 1 (with records 0, without records 1)\n');

      const json = await runCli(['indexes', '--format', 'json', sem05.path]);
      expect(json.code).toBe(0);
      expect(json.stderr).toBe('');
      const envelope = parseEnvelope(json.stdout);
      expect(envelope.status).toBe('ok');
      expect(readOf(envelope).result.objects).toEqual({ entity: 1, view: 0, subtype: 1 });
      expect(readOf(envelope).result.entities).toHaveLength(1);
    } finally {
      sem05.cleanup();
    }
  });

  it('exits 0 for whole-diagram zero entities with counts and empty stderr', async () => {
    const lines = [
      '# A5:ER FORMAT:21',
      '',
      '[Manager]',
      'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
    ];
    await withDocument(lines, async (path) => {
      const text = await runCli(['indexes', path]);
      expect(text.code).toBe(0);
      expect(text.stderr).toBe('');
      expect(text.stdout).toContain('# status: ok\n');
      expect(text.stdout).toContain('# indexes: 0\n');
      expect(text.stdout).toContain('# entities: 0 (with records 0, without records 0)\n');

      const json = await runCli(['indexes', '--format', 'json', path]);
      expect(json.code).toBe(0);
      expect(json.stderr).toBe('');
      const envelope = parseEnvelope(json.stdout);
      expect(envelope.status).toBe('ok');
      expect(readOf(envelope).result.objects).toEqual({ entity: 0, view: 0, subtype: 0 });
      expect(readOf(envelope).result.entities).toEqual([]);
    });
  });

  // Selected-entity zero records needs no new CLI case: the in-process seam in
  // tests/indexes-command.test.ts already proves a selected record-less entity
  // exits 0 with `# indexes: 0`, and the T-41 CLI case below re-checks a healthy
  // selection end to end.
});

describe('a5er indexes — fatal framing through the CLI (T-33b3)', () => {
  it('frames every reproducible fatal in both text and JSON with no extra bytes', async () => {
    const missing = '/tmp/a5er-indexes-absent-404.a5er';
    expectFailedFraming(
      await runCli(['indexes', missing]),
      await runCli(['indexes', '--format', 'json', missing]),
      'E_IO',
      'The input could not be read',
    );

    await withDocument([], async (path) => {
      expectFailedFraming(
        await runCli(['indexes', path]),
        await runCli(['indexes', '--format', 'json', path]),
        'E_EMPTY_INPUT',
        'The input is empty',
      );
    });

    await withBytes(Uint8Array.from(hst02.BYTES), async (path) => {
      expectFailedFraming(
        await runCli(['indexes', path]),
        await runCli(['indexes', '--format', 'json', path]),
        'E_BINARY_INPUT',
        'The input is binary and cannot be treated as text',
      );
    });

    await withBytes(Uint8Array.from(enc04.BYTES), async (path) => {
      expectFailedFraming(
        await runCli(['indexes', path]),
        await runCli(['indexes', '--format', 'json', path]),
        'E_UNDECODABLE',
        'No supported encoding decodes the input without loss',
      );
    });

    await withDocument(['plain bytes without a header'], async (path) => {
      expectFailedFraming(
        await runCli(['indexes', path]),
        await runCli(['indexes', '--format', 'json', path]),
        'E_UNRECOGNIZED_DOCUMENT',
        'The input contains no recognised section header',
      );
    });
  });
});

describe('a5er indexes — FIFO (T-33b4)', () => {
  const FIFO_SUPPORTED = process.platform !== 'win32';
  it.skipIf(!FIFO_SUPPORTED)('refuses a FIFO with the exact E_NOT_A_FILE framing', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-fifo-'));
    try {
      const fifo = join(directory, 'in.a5er');
      const { execFileSync } = await import('node:child_process');
      execFileSync('mkfifo', [fifo]);
      expectFailedFraming(
        await runCli(['indexes', fifo]),
        await runCli(['indexes', '--format', 'json', fifo]),
        'E_NOT_A_FILE',
        'The input is not a regular file',
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('a5er indexes — misuse through the shared scanner (T-33c2)', () => {
  it('exits 2 with empty stdout for every section 5.1 misuse', async () => {
    const cases: Array<[readonly string[], string]> = [
      [['indexes'], 'missing the file operand for indexes'],
      [['indexes', ''], 'the file operand is empty'],
      [
        ['indexes', 'a.a5er', 'b', 'c'],
        'extra operand "c"; at most one file and one name are read',
      ],
    ];
    for (const [args, message] of cases) {
      expectMisuse(await runCli(args), message);
    }
  });
});

describe('a5er indexes — scanner behaviour (T-34)', () => {
  it('inherits placement, conflict, =/--, help/version and empty-name rules', async () => {
    const help = await runCli(['--help']);
    expect(help.code).toBe(0);
    expect(help.stderr).toBe('');
    expect(help.stdout).toContain('a5er indexes [--format text|json] <file> [<name>]');
    expect(help.stdout).toContain(
      'columns selected no single entity or view; indexes selected no single entity;',
    );
    const versionBody = `${VERSION}\n`;

    await withDocument(IDX_01_DOCUMENT.split('\n'), async (path) => {
      const before = await runCli(['--format', 'json', 'indexes', path]);
      expect(before.code).toBe(0);

      const after = await runCli(['indexes', path, '--format', 'json']);
      expect(after.code).toBe(0);
      expect(after.stdout).toBe(before.stdout);

      expectMisuse(
        await runCli(['indexes', '--format', 'json', '--format', 'text', path]),
        'conflicting --format values "json" and "text"',
      );

      expectMisuse(
        await runCli(['indexes', '--format']),
        '--format requires a value (text or json)',
      );

      expectMisuse(
        await runCli(['indexes', '--format', 'xml', 'x']),
        'unsupported --format value "xml"; supported values are text and json',
      );

      expectMisuse(
        await runCli(['indexes', '--format', '--help', path]),
        'unsupported --format value "--help"; supported values are text and json',
      );

      expectMisuse(
        await runCli(['--format=json', 'indexes', path]),
        'unknown option "--format=json"',
      );

      expectMisuse(await runCli(['indexes', '--', path]), 'unknown option "--"');

      expectMisuse(await runCli(['indexes', path, '-x']), 'unknown option "-x"');

      expectMisuse(await runCli(['--help', 'indexes', '-x']), 'unknown option "-x"');

      expectMisuse(await runCli(['indexes', '-x', '--help', path]), 'unknown option "-x"');

      const helpBeats = await runCli(['--help', '--format', 'json', 'indexes', path]);
      expect(helpBeats.code).toBe(0);
      expect(helpBeats.stderr).toBe('');
      expect(helpBeats.stdout).toBe(help.stdout);

      const helpBeatsVersion = await runCli(['--help', '--version']);
      expect(helpBeatsVersion.code).toBe(0);
      expect(helpBeatsVersion.stderr).toBe('');
      expect(helpBeatsVersion.stdout).toBe(help.stdout);

      const shortHelp = await runCli(['-h']);
      expect(shortHelp.code).toBe(0);
      expect(shortHelp.stderr).toBe('');
      expect(shortHelp.stdout).toBe(help.stdout);

      for (const args of [['-v'], ['--version']] as const) {
        const result = await runCli([...args]);
        expect(result.code).toBe(0);
        expect(result.stderr).toBe('');
        expect(result.stdout).toBe(versionBody);
      }

      const emptyName = await runCli(['indexes', path, '']);
      expect(emptyName.code).toBe(4);
      expect(emptyName.stdout).toBe('');
    });
  });
});

describe('a5er indexes — fatal read wins over selection (T-35)', () => {
  it('exits 1 with a failed document when the file is missing and a name is given', async () => {
    const result = await runCli([
      'indexes',
      '--format',
      'json',
      '/tmp/a5er-indexes-absent-405.a5er',
      'whatever',
    ]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('E_IO');
    const envelope = parseEnvelope(result.stdout);
    expect(envelope.status).toBe('failed');
  });
});

describe('a5er indexes — real-pipe EPIPE supplementary (T-36b)', () => {
  const POSIX = process.platform !== 'win32';
  it.skipIf(!POSIX)(
    'keeps the read code and the exact diagnostic line when the reader closes early',
    async () => {
      // A duplicate-name error document whose text output well exceeds pipe capacity:
      // 15000 indexed entities plus one duplicated name, so the read code is 0
      // and the only stderr line is the V_DUPLICATE_OBJECT_NAME error.
      const lines = [
        '\uFEFF# A5:ER FORMAT:21',
        '',
        '[Manager]',
        'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
        '',
      ];
      for (let i = 0; i < 15000; i += 1) {
        lines.push(
          '[Entity]',
          `PName="big_${i}"`,
          'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
          `IndexInfo="ix_${i}",1,"c1",""`,
          'Position="Main",10,10',
          '',
        );
      }
      const field = 'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""';
      lines.push(
        '[Entity]',
        'PName="dup"',
        field,
        'IndexInfo="dup_a",1,"c1",""',
        'Position="Main",20,20',
        '',
      );
      lines.push(
        '[Entity]',
        'PName="dup"',
        field,
        'IndexInfo="dup_b",1,"c1",""',
        'Position="Main",30,30',
      );
      const dupLine = lines.indexOf('PName="dup"', lines.indexOf('PName="dup"') + 1) + 1;
      const expectedD = `a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line ${dupLine})\n`;
      await withDocument(lines, async (path) => {
        const full = await runCli(['indexes', path]);
        expect(full.code).toBe(0);
        expect(full.stderr).toBe(expectedD);
        const fullBytes = Buffer.byteLength(full.stdout, 'utf8');
        expect(fullBytes).toBeGreaterThan(1048576);

        const observed = await withDestroyedReader(['indexes', path]);
        expect(observed.timedOut).toBe(false);
        expect(observed.signal).toBeNull();
        expect(observed.code).toBe(full.code);
        expect(observed.received).toBeGreaterThan(0);
        expect(observed.received).toBeLessThanOrEqual(fullBytes);
        expect(observed.destroyedAfterFirstChunk).toBe(true);
        expect(observed.stderr).toBe(expectedD);
        expect(observed.stderr).not.toContain('at ');
      });
    },
    120_000,
  );
});

describe('a5er indexes — /dev/full (T-37b)', () => {
  it.runIf(process.platform === 'linux')('reports ENOSPC as exit 74', async () => {
    const staged = stage('txt-01');
    try {
      const result = await new Promise<{ code: number; stderr: string }>((resolve, reject) => {
        execFile(
          'sh',
          ['-c', `"${process.execPath}" "${CLI_PATH}" indexes "$1" > /dev/full`, 'sh', staged.path],
          { timeout: 20_000, env: { ...process.env, TZ: 'UTC', LANG: 'C', LC_ALL: 'C' } },
          (error, _stdout, stderr) => {
            const code = error === null ? 0 : error.code;
            if (typeof code !== 'number') {
              reject(error);
              return;
            }
            resolve({ code, stderr: String(stderr) });
          },
        );
      });
      expect(result.code).toBe(74);
      expect(result.stderr).toBe('a5er: error: cannot write to stdout (ENOSPC)\n');
    } finally {
      staged.cleanup();
    }
  });
});

describe('a5er indexes — K/K+1 boundary through the real dispatch (T-39e)', () => {
  it('admits K and refuses K+1 by exactly one indexColumnCountUpperBound E_LIMIT_BUDGET', async () => {
    const recordText = readFileSync(RECORD_PATH, 'utf8');
    const record = JSON.parse(recordText) as {
      profile: string;
      ceilings: { indexColumnCountUpperBound: number };
    };
    const ceiling = record.ceilings.indexColumnCountUpperBound;
    expect(record.profile).toBe('indexes');

    const head = [
      '# A5:ER FORMAT:21',
      '',
      '[Manager]',
      'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
      '',
    ];
    const pad5 = (i: number): string => String(i).padStart(5, '0');
    const std = (i: number): string => `IndexInfo="IX_B_${pad5(i)}",0,"a${pad5(i)},b${pad5(i)}",""`;
    const plus = (i: number): string =>
      `IndexInfo="IX_B_${pad5(i)}",0,"a${pad5(i)},b${pad5(i)},c${pad5(i)}",""`;
    const build = (lines: string[]): string =>
      [...head, '', '[Entity]', 'PName="many"', ...lines, 'Position="Main",100,100', ''].join('\n');

    const kLines: string[] = [];
    for (let i = 1; i <= 20000; i += 1) kLines.push(std(i));
    const k1Lines: string[] = [];
    for (let i = 1; i <= 19999; i += 1) k1Lines.push(std(i));
    k1Lines.push(plus(20000));

    const kText = build(kLines);
    const k1Text = build(k1Lines);

    const countObserved = (text: string): number => {
      let total = 0;
      for (const line of text.split('\n')) {
        const equals = line.indexOf('=');
        if (line.startsWith('IndexInfo=') && equals >= 0) {
          const raw = line.slice(equals + 1);
          let commas = 0;
          for (let i = 0; i < raw.length; i += 1) {
            if (raw[i] === ',') commas += 1;
          }
          total += 1 + commas;
        }
      }
      return total;
    };
    expect(countObserved(kText)).toBe(ceiling);
    expect(countObserved(k1Text)).toBe(ceiling + 1);

    expect(Buffer.byteLength(kText, 'utf8')).toBe(880119);
    expect(Buffer.byteLength(k1Text, 'utf8')).toBe(880126);
    expect((kText.match(/\n/g) ?? []).length).toBe(20009);
    expect((k1Text.match(/\n/g) ?? []).length).toBe(20009);
    expect(createHash('sha256').update(kText, 'utf8').digest('hex')).toBe(
      'e28b3db73b474bb4a72f541d59243a4e5fb7cae342724455f7c15a1dd885ca23',
    );
    expect(createHash('sha256').update(k1Text, 'utf8').digest('hex')).toBe(
      'e0f110153f08a8512ae0eaa5900c9960f4404900d1891caa2442b89ac943afe9',
    );

    const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-k-'));
    try {
      const kPath = join(directory, 'k.a5er');
      const k1Path = join(directory, 'k1.a5er');
      writeFileSync(kPath, kText);
      writeFileSync(k1Path, k1Text);

      const kTextResult = await runCliLarge(['indexes', kPath]);
      expect(kTextResult.code).toBe(0);
      expect(kTextResult.stderr).toBe('');
      expect(kTextResult.stderr).not.toContain('E_LIMIT_BUDGET');
      expect(kTextResult.stdout).toContain('# indexes: 20000');

      const kJsonResult = await runCliLarge(['indexes', '--format', 'json', kPath]);
      expect(kJsonResult.code).toBe(0);
      expect(kJsonResult.stderr).toBe('');
      const kEnvelope = parseEnvelope(kJsonResult.stdout);
      expect(kEnvelope.command).toBe('indexes');
      expect(kEnvelope.status).toBe('ok');
      expect(readOf(kEnvelope).result.summary.records).toEqual({
        canonical: 20000,
        legacy: 0,
        legacyOptions: 0,
      });
      const kEntity = readOf(kEnvelope).result.entities[0];
      if (kEntity === undefined) throw new Error('expected K entity');
      const kCanonical = kEntity.indexes.canonical;
      expect(kCanonical).toHaveLength(20000);
      let kColumns = 0;
      for (const record of kCanonical) kColumns += record.columns.length;
      expect(kColumns).toBe(40000);
      expect(kEnvelope.diagnostics.map((d: { code: string }) => d.code)).not.toContain(
        'E_LIMIT_BUDGET',
      );

      const k1TextResult = await runCliLarge(['indexes', k1Path]);
      expect(k1TextResult.code).toBe(1);
      expect(k1TextResult.stdout).toBe(
        failedTextBlock(
          'E_LIMIT_BUDGET',
          'The input would need more work than the processing budget allows',
        ),
      );
      expect(k1TextResult.stderr).toBe(
        'a5er: fatal: E_LIMIT_BUDGET: The input would need more work than the processing budget allows\n',
      );

      const k1JsonResult = await runCliLarge(['indexes', '--format', 'json', k1Path]);
      expect(k1JsonResult.code).toBe(1);
      const k1Envelope = parseEnvelope(k1JsonResult.stdout);
      expect(k1Envelope.command).toBe('indexes');
      expect(k1Envelope.status).toBe('failed');
      expect(k1Envelope.result).toBeNull();
      expect(k1Envelope.source).toBeNull();
      expect(k1Envelope.completeness).toBeNull();
      expect(k1Envelope.unsupported).toEqual([]);
      expect(k1Envelope.limits.truncated).toBe(false);
      expect(k1Envelope.diagnostics).toHaveLength(1);
      const fatal = k1Envelope.diagnostics[0];
      if (fatal === undefined) throw new Error('expected one fatal diagnostic');
      expect(fatal.code).toBe('E_LIMIT_BUDGET');
      expect(fatal.severity).toBe('fatal');
      expect(fatal.details['counter']).toBe('indexColumnCountUpperBound');
      expect(fatal.details['observed']).toBe(ceiling + 1);
      expect(fatal.details['ceiling']).toBe(ceiling);
      expect(fatal.construct).toBe('Source');
      expect(fatal.span).toBeNull();
      expect(k1JsonResult.stderr).toBe(
        'a5er: fatal: E_LIMIT_BUDGET: The input would need more work than the processing budget allows\n',
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('a5er indexes — no file text in stderr (T-43a)', () => {
  it('prints only the duplicate-name error to stderr in both formats', async () => {
    await withDocument(T43A_DOCUMENT.split('\n'), async (path) => {
      const textResult = await runCli(['indexes', path]);
      expect(textResult.code).toBe(0);
      expect(textResult.stderr).toBe(
        'a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 13)\n',
      );
      expect(textResult.stderr).not.toContain('FM_');

      const jsonResult = await runCli(['indexes', '--format', 'json', path]);
      expect(jsonResult.code).toBe(0);
      expect(jsonResult.stderr).toBe(
        'a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 13)\n',
      );
      expect(jsonResult.stderr).not.toContain('FM_');
      const envelope = parseEnvelope(jsonResult.stdout);
      for (const diagnostic of envelope.diagnostics) {
        expect(JSON.stringify(diagnostic)).not.toContain('FM_');
        expect(diagnostic.message).not.toContain('FM_');
      }
    });
  });
});

describe('a5er indexes — argv echo is distinguished (T-43b)', () => {
  it('exits 4 with the escaped operand and no file markers', async () => {
    await withDocument(T43A_DOCUMENT.split('\n'), async (path) => {
      const result = await runCli(['indexes', path, 'ARGM_x']);
      expect(result.code).toBe(4);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe('a5er: error: no object is named "ARGM_x"\n');
      expect(result.stderr).not.toContain('FM_');
    });
  });
});

describe('a5er indexes — marker placement (T-44)', () => {
  it('keeps each marker to its allowed JSON, text and stderr paths', async () => {
    await withDocument(T44_DOCUMENT.split('\n'), async (path) => {
      const textResult = await runCli(['indexes', path]);
      expect(textResult.code).toBe(0);
      expect(textResult.stderr).toBe('');
      expect(textResult.stdout).toBe(T44);

      const jsonResult = await runCli(['indexes', '--format', 'json', path]);
      expect(jsonResult.code).toBe(0);
      expect(jsonResult.stderr).toBe('');
      const envelope = parseEnvelope(jsonResult.stdout);
      expect(envelope.command).toBe('indexes');
      expect(envelope.status).toBe('degraded');
      const result = readOf(envelope).result;
      expect(result.objects).toEqual({ entity: 2, view: 1, subtype: 1 });
      expect(result.entities.map((entity) => entity.pname)).toEqual(['ENT_M0', 'ENT_L']);
      expect(result.entities.map((entity) => entity.span)).toEqual([
        { sectionIndex: 2, startLine: 7, endLine: 7, keyLine: 7 },
        { sectionIndex: 3, startLine: 15, endLine: 15, keyLine: 15 },
      ]);
      expect(result.summary).toEqual({
        entities: 2,
        withRecords: 2,
        withoutRecords: 0,
        withBothSources: 1,
        records: { canonical: 1, legacy: 2, legacyOptions: 1 },
        unrecognised: {
          records: 0,
          uniquenessUnknown: 0,
          legacyUnrecognised: 0,
          shortIndexInfo: 0,
          longIndexInfo: 0,
        },
      });
      expect(envelope.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'V_INDEX_LEGACY_ONLY',
        'V_VIEW_COLUMNS_UNKNOWN',
        'S_UNKNOWN_KEY',
        'V_UNSUPPORTED_SUBTYPE_MEMBERSHIP',
        'S_UNKNOWN_KEY',
      ]);
      expect(envelope.unsupported.map((entry) => entry.kind)).toEqual([
        'unknown-key',
        'subtype-membership',
        'unknown-key',
      ]);
      expect(envelope.unsupported.map((entry) => entry.raw)).toEqual([
        'IndexInfo="VIEWIX_M6",0,"COL_M2","VIEWOPT_M6"',
        '[Subtype]',
        'Index=SUBIX_M7=0,COL_M2',
      ]);
      expect(envelope.unsupported.map((entry) => entry.span)).toEqual([
        { sectionIndex: 4, startLine: 23, endLine: 23, keyLine: 23 },
        { sectionIndex: 5, startLine: 26, endLine: 26, keyLine: 26 },
        { sectionIndex: 5, startLine: 30, endLine: 30, keyLine: 30 },
      ]);
      expect(envelope.completeness).toEqual({
        sections: { total: 5, parsed: 5, preservedRaw: 0, unknown: 0 },
        keys: { total: 21, parsed: 19, preservedRaw: 2 },
        lines: { total: 32, accounted: 32, dropped: 0 },
        dropped: 0,
      });

      const entM0 = result.entities[0];
      const entL = result.entities[1];
      if (entM0 === undefined || entL === undefined) throw new Error('expected two entities');
      expect(entM0.pname).toBe('ENT_M0');
      expect(entL.pname).toBe('ENT_L');
      expect(JSON.stringify(entM0)).not.toContain('ENT_L');
      expect(entM0.indexes.primarySource).toBe('canonical');
      expect(entL.indexes.primarySource).toBe('canonical');
      const canonical = entM0.indexes.canonical[0];
      if (canonical === undefined) throw new Error('expected one canonical record');
      expect(canonical.name.value).toBe('NAME_M1');
      expect(canonical.name.raw).toBe('"NAME_M1"');
      expect(canonical.raw).toBe('"NAME_M1",1,"COL_M2","OPT_M3\\qX"');
      expect(canonical.columns.map((column) => column.value)).toEqual(['COL_M2']);
      expect(canonical.columns.map((column) => column.raw)).toEqual(['COL_M2']);
      expect(canonical.option.value).toBe("OPT_M3'X");
      expect(canonical.option.raw).toBe('"OPT_M3\\qX"');
      expect(canonical.role).toBe('primary');
      expect(canonical.span).toEqual({ sectionIndex: 2, startLine: 9, endLine: 9, keyLine: 9 });
      const legacy = entM0.indexes.legacy[0];
      if (legacy === undefined) throw new Error('expected one legacy record');
      expect(legacy.name?.value).toBe('LEGN_M4');
      expect(legacy.name?.raw).toBe('LEGN_M4');
      expect(legacy.columns.map((column) => column.value)).toEqual(['COL_M2']);
      expect(legacy.columns.map((column) => column.raw)).toEqual(['COL_M2']);
      expect(legacy.payload.value).toBe('LEGN_M4=0,COL_M2');
      expect(legacy.payload.raw).toBe('LEGN_M4=0,COL_M2');
      expect(legacy.raw).toBe('LEGN_M4=0,COL_M2');
      expect(legacy.role).toBe('compatibility');
      expect(legacy.span).toEqual({ sectionIndex: 2, startLine: 10, endLine: 10, keyLine: 10 });
      const legacyOption = entM0.indexes.legacyOptions[0];
      if (legacyOption === undefined) throw new Error('expected one legacy option');
      expect(legacyOption.payload.value).toBe('IXOP_M5');
      expect(legacyOption.payload.raw).toBe('IXOP_M5');
      expect(legacyOption.raw).toBe('IXOP_M5');
      expect(legacyOption.role).toBe('compatibility');
      expect(legacyOption.span).toEqual({
        sectionIndex: 2,
        startLine: 11,
        endLine: 11,
        keyLine: 11,
      });
      const entLegacy = entL.indexes.legacy[0];
      if (entLegacy === undefined) throw new Error('expected one legacy record');
      expect(entLegacy.name?.value).toBe('LEGL_M8');
      expect(entLegacy.name?.raw).toBe('LEGL_M8');
      expect(entLegacy.columns.map((column) => column.value)).toEqual(['COL_M2']);
      expect(entLegacy.columns.map((column) => column.raw)).toEqual(['COL_M2']);
      expect(entLegacy.payload.raw).toBe('LEGL_M8=0,COL_M2');
      expect(entLegacy.raw).toBe('LEGL_M8=0,COL_M2');
      expect(entLegacy.payload.value).toBe('LEGL_M8=0,COL_M2');
      expect(entLegacy.span).toEqual({ sectionIndex: 3, startLine: 17, endLine: 17, keyLine: 17 });

      const finding = envelope.diagnostics[3];
      if (finding === undefined) throw new Error('expected the fourth diagnostic');
      expect(finding.code).toBe('V_INDEX_LEGACY_ONLY');
      expect(finding.details['object']).toBe('ENT_L');
      expect(finding.span).toEqual({ sectionIndex: 3, startLine: 17, endLine: 17, keyLine: 17 });

      const forbiddenInResult = JSON.stringify(result);
      for (const marker of ['VIEWIX_M6', 'VIEWOPT_M6', 'SUBIX_M7']) {
        expect(forbiddenInResult).not.toContain(marker);
      }
      const diagnosticsText = JSON.stringify(envelope.diagnostics);
      for (const marker of ['NAME_M1', 'VIEWIX_M6', 'VIEWOPT_M6', 'SUBIX_M7', 'ENT_M0']) {
        expect(diagnosticsText).not.toContain(marker);
      }
      expect(JSON.stringify(entM0.indexes.legacy)).not.toContain('NAME_M1');
      expect(JSON.stringify(entM0.indexes.legacyOptions)).not.toContain('NAME_M1');
      expect(JSON.stringify(envelope.unsupported)).not.toContain('NAME_M1');
      expect(JSON.stringify(entL)).not.toContain('NAME_M1');
      expect(JSON.stringify(envelope.diagnostics)).not.toContain('COL_M2');
      expect(
        JSON.stringify({
          legacy: entM0.indexes.legacy,
          options: entM0.indexes.legacyOptions,
          unsupported: envelope.unsupported,
          diagnostics: envelope.diagnostics,
        }),
      ).not.toContain('OPT_M3');
      expect(canonical.option.value.includes('\\')).toBe(false);
      expect(
        JSON.stringify({
          canonical: entM0.indexes.canonical,
          options: entM0.indexes.legacyOptions,
          second: entL,
          unsupported: envelope.unsupported,
          diagnostics: envelope.diagnostics,
        }),
      ).not.toContain('LEGN_M4');
      expect(
        JSON.stringify({
          canonical: entM0.indexes.canonical,
          legacy: entM0.indexes.legacy,
          unsupported: envelope.unsupported,
          diagnostics: envelope.diagnostics,
        }),
      ).not.toContain('IXOP_M5');
      expect(
        JSON.stringify({
          first: entM0,
          unsupported: envelope.unsupported,
          diagnostics: envelope.diagnostics,
        }),
      ).not.toContain('LEGL_M8');
      expect(JSON.stringify(envelope.unsupported)).not.toContain('ENT_M0');
      expect(JSON.stringify(envelope.unsupported)).not.toContain('ENT_L');

      const messages = envelope.diagnostics.map((diagnostic) => diagnostic.message);
      for (const marker of [
        'NAME_M1',
        'COL_M2',
        'OPT_M3',
        'LEGN_M4',
        'IXOP_M5',
        'LEGL_M8',
        'VIEWIX_M6',
        'VIEWOPT_M6',
        'SUBIX_M7',
        'ENT_M0',
        'ENT_L',
        'v_m6',
        's_m7',
      ]) {
        expect(messages.join('\n')).not.toContain(marker);
      }
      const viewHolder = envelope.diagnostics[4];
      if (viewHolder === undefined) throw new Error('expected the view diagnostic');
      expect(viewHolder.details['view']).toBe('v_m6');
      const subtypeHolder = envelope.diagnostics[6];
      if (subtypeHolder === undefined) throw new Error('expected the subtype diagnostic');
      expect(subtypeHolder.details['subtype']).toBe('s_m7');
    });
  });
});

describe('a5er indexes — example C end to end (T-46)', () => {
  it('emits the complete section 7.6 C block and the six JSON records', async () => {
    await withDocument(IDX_01_DOCUMENT.split('\n'), async (path) => {
      const textResult = await runCli(['indexes', path]);
      expect(textResult.code).toBe(0);
      expect(textResult.stdout).toBe(IDX_01);

      const jsonResult = await runCli(['indexes', '--format', 'json', path]);
      expect(jsonResult.code).toBe(0);
      const envelope = parseEnvelope(jsonResult.stdout);
      expect(envelope.status).toBe('degraded');
      expect(envelope.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'S_DUPLICATE_KEY',
        'S_LEGACY_KEY',
      ]);
      expect(envelope.diagnostics.map((diagnostic) => diagnostic.span?.startLine ?? null)).toEqual([
        14, 15, 16, 16,
      ]);
      expect(envelope.diagnostics.map((diagnostic) => diagnostic.code)).not.toContain(
        'V_INDEX_LEGACY_ONLY',
      );
      const result = readOf(envelope).result;
      expect(result.objects).toEqual({ entity: 2, view: 0, subtype: 0 });
      expect(result.entities.map((entity) => [entity.pname, entity.sectionIndex])).toEqual([
        ['t_one', 2],
        ['t_two', 3],
      ]);
      const tOne = result.entities[0];
      const tTwo = result.entities[1];
      if (tOne === undefined || tTwo === undefined) throw new Error('expected two entities');
      expect(tTwo.indexes).toEqual({
        canonical: [],
        legacy: [],
        legacyOptions: [],
        primarySource: 'canonical',
      });
      expect(tOne.indexes.primarySource).toBe('canonical');
      const ixA = tOne.indexes.canonical[0];
      if (ixA === undefined) throw new Error('expected three canonical records');
      expect(ixA.name.value).toBe('ix_a');
      expect(ixA.uniqueness?.value).toBe('unique');
      expect(ixA.uniquenessToken).toBe('1');
      expect(ixA.columns.map((column) => column.value)).toEqual(['c1', 'c2']);
      expect(ixA.option.value).toBe('WITH (x=1)');
      expect(ixA.option.raw).toBe('"WITH (x=1)"');
      expect(ixA.option.origin).toBe('declared');
      expect(ixA.elementsSeen).toBe(4);
      expect(ixA.role).toBe('primary');
      expect(ixA.span.keyLine).toBe(11);
      const ixB = tOne.indexes.canonical[1];
      if (ixB === undefined) throw new Error('expected three canonical records');
      expect(ixB.name.value).toBe('ix_b');
      expect(ixB.uniqueness).toBeNull();
      expect(ixB.uniquenessToken).toBe('7');
      expect(ixB.columns.map((column) => column.value)).toEqual(['c3']);
      expect(ixB.option.origin).toBe('declared');
      expect(ixB.option.raw).toBe('""');
      expect(ixB.elementsSeen).toBe(4);
      expect(ixB.role).toBe('primary');
      expect(ixB.span.keyLine).toBe(12);
      const ixC = tOne.indexes.canonical[2];
      if (ixC === undefined) throw new Error('expected three canonical records');
      expect(ixC.name.value).toBe('ix_c');
      expect(ixC.uniqueness?.value).toBe('non-unique');
      expect(ixC.columns).toEqual([]);
      expect(ixC.option).toEqual({ value: '', origin: 'defaulted', raw: '', span: null });
      expect(ixC.elementsSeen).toBe(2);
      expect(ixC.role).toBe('primary');
      expect(ixC.span.keyLine).toBe(13);
      const legacy = tOne.indexes.legacy[0];
      if (legacy === undefined) throw new Error('expected two legacy records');
      expect(legacy.shape).toBe('observed');
      expect(legacy.name?.value).toBe('ix_old');
      expect(legacy.uniqueness?.value).toBe('non-unique');
      expect(legacy.columns.map((column) => column.value)).toEqual(['c1']);
      expect(legacy.payload.value).toBe('ix_old=0,c1');
      expect(legacy.role).toBe('compatibility');
      expect(legacy.span.keyLine).toBe(14);
      const unrecognised = tOne.indexes.legacy[1];
      if (unrecognised === undefined) throw new Error('expected two legacy records');
      expect(unrecognised.shape).toBe('unrecognised');
      expect(unrecognised.name).toBeNull();
      expect(unrecognised.uniqueness).toBeNull();
      expect(unrecognised.columns).toEqual([]);
      expect(unrecognised.payload.value).toBe('not-a-known-shape');
      expect(unrecognised.role).toBe('compatibility');
      expect(unrecognised.span.keyLine).toBe(16);
      const option = tOne.indexes.legacyOptions[0];
      if (option === undefined) throw new Error('expected one legacy option');
      expect(option.shape).toBe('undocumented');
      expect(option.payload.value).toBe('IXOP_MARKER');
      expect(option.role).toBe('compatibility');
      expect(option.span.keyLine).toBe(15);
      expect(result.summary).toEqual({
        entities: 2,
        withRecords: 1,
        withoutRecords: 1,
        withBothSources: 1,
        records: { canonical: 3, legacy: 2, legacyOptions: 1 },
        unrecognised: {
          records: 3,
          uniquenessUnknown: 1,
          legacyUnrecognised: 1,
          shortIndexInfo: 1,
          longIndexInfo: 0,
        },
      });
    });
  });
});
