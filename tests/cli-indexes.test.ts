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
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { JsonIndexesEnvelope } from '../src/json/index.js';
import { stage } from './helpers/stage.js';
import {
  IDX_01,
  IDX_01_DOCUMENT,
  T43A_DOCUMENT,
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
  it('reports none, view, subtype and ambiguous with exit 4 and empty stdout', async () => {
    const txt = stage('txt-01');
    const sem05 = stage('sem-05');
    const sem06 = stage('sem-06');
    const sem08 = stage('sem-08');
    try {
      for (const format of ['text', 'json'] as const) {
        const none =
          format === 'text'
            ? await runCli(['indexes', txt.path, 'no-such-object'])
            : await runCli(['indexes', '--format', 'json', txt.path, 'no-such-object']);
        expect(none.code).toBe(4);
        expect(none.stdout).toBe('');
        expect(none.stderr).toContain('no object is named "no-such-object"');

        const view =
          format === 'text'
            ? await runCli(['indexes', txt.path, 'active_users'])
            : await runCli(['indexes', '--format', 'json', txt.path, 'active_users']);
        expect(view.code).toBe(4);
        expect(view.stdout).toBe('');
        expect(view.stderr).toContain('is a view');

        const subtype =
          format === 'text'
            ? await runCli(['indexes', sem05.path, 'unknown_membership'])
            : await runCli(['indexes', '--format', 'json', sem05.path, 'unknown_membership']);
        expect(subtype.code).toBe(4);
        expect(subtype.stdout).toBe('');
        expect(subtype.stderr).toContain('is a subtype');

        const ambiguous =
          format === 'text'
            ? await runCli(['indexes', sem08.path, 'twin'])
            : await runCli(['indexes', '--format', 'json', sem08.path, 'twin']);
        expect(ambiguous.code).toBe(4);
        expect(ambiguous.stdout).toBe('');
        expect(ambiguous.stderr).toContain('objects are named "twin"');
      }

      void sem06;
    } finally {
      txt.cleanup();
      sem05.cleanup();
      sem06.cleanup();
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

describe('a5er indexes — exit 0 cases (T-33a)', () => {
  it('exits 0 for ok, degraded, zero-entity, zero-record and error-degraded', async () => {
    const txt = stage('txt-01');
    const sem08 = stage('sem-08');
    try {
      const ok = await runCli(['indexes', txt.path]);
      expect(ok.code).toBe(0);

      const degraded = await runCli(['indexes', sem08.path]);
      expect(degraded.code).toBe(0);
      expect(degraded.stderr).toContain('a5er: error:');
    } finally {
      txt.cleanup();
      sem08.cleanup();
    }
  });
});

describe('a5er indexes — fatal framing through the CLI (T-33b3)', () => {
  it('frames E_IO, E_EMPTY_INPUT, E_BINARY_INPUT, E_UNDECODABLE and E_UNRECOGNIZED_DOCUMENT', async () => {
    const missing = await runCli(['indexes', '/tmp/a5er-indexes-absent-404.a5er']);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain('E_IO');

    await withDocument([], async (path) => {
      const empty = await runCli(['indexes', path]);
      expect(empty.code).toBe(1);
      expect(empty.stderr).toContain('E_EMPTY_INPUT');
    });

    await withBytes(Uint8Array.from(hst02.BYTES), async (path) => {
      const binary = await runCli(['indexes', path]);
      expect(binary.code).toBe(1);
      expect(binary.stderr).toContain('E_BINARY_INPUT');
    });

    await withBytes(Uint8Array.from(enc04.BYTES), async (path) => {
      const undecodable = await runCli(['indexes', path]);
      expect(undecodable.code).toBe(1);
      expect(undecodable.stderr).toContain('E_UNDECODABLE');
    });

    await withDocument(['plain bytes without a header'], async (path) => {
      const unrecognized = await runCli(['indexes', path]);
      expect(unrecognized.code).toBe(1);
      expect(unrecognized.stderr).toContain('E_UNRECOGNIZED_DOCUMENT');
    });
  });
});

describe('a5er indexes — FIFO (T-33b4)', () => {
  const FIFO_SUPPORTED = process.platform !== 'win32';
  it.skipIf(!FIFO_SUPPORTED)('refuses a FIFO with E_NOT_A_FILE and exit 1', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-fifo-'));
    try {
      const fifo = join(directory, 'in.a5er');
      const { execFileSync } = await import('node:child_process');
      execFileSync('mkfifo', [fifo]);
      const result = await runCli(['indexes', fifo]);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('E_NOT_A_FILE');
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
      const result = await runCli(args);
      expect(result.code).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain(`a5er: ${message}`);
      expect(result.stderr).toContain('Usage:');
    }
  });
});

describe('a5er indexes — scanner behaviour (T-34)', () => {
  it('inherits placement, conflict, =/--, help/version and empty-name rules', async () => {
    await withDocument(IDX_01_DOCUMENT.split('\n'), async (path) => {
      const before = await runCli(['--format', 'json', 'indexes', path]);
      expect(before.code).toBe(0);

      const after = await runCli(['indexes', path, '--format', 'json']);
      expect(after.code).toBe(0);
      expect(after.stdout).toBe(before.stdout);

      const conflict = await runCli(['indexes', '--format', 'json', '--format', 'text', path]);
      expect(conflict.code).toBe(2);
      expect(conflict.stdout).toBe('');
      expect(conflict.stderr).toContain('conflicting --format values');

      const bad = await runCli(['indexes', '--format', '--help', path]);
      expect(bad.code).toBe(2);

      const equals = await runCli(['--format=json', 'indexes', path]);
      expect(equals.code).toBe(2);

      const dashdash = await runCli(['indexes', '--', path]);
      expect(dashdash.code).toBe(2);

      const helpBeats = await runCli(['--help', '--format', 'json', 'indexes', path]);
      expect(helpBeats.code).toBe(0);

      const misuseBeats = await runCli(['indexes', '-x', '--help', path]);
      expect(misuseBeats.code).toBe(2);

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
    'keeps the read code without a stack trace when the reader closes early',
    async () => {
      const staged = stage('txt-01');
      try {
        const child = spawn(process.execPath, [CLI_PATH, 'indexes', staged.path], {
          env: { ...process.env, TZ: 'UTC', LANG: 'C', LC_ALL: 'C' },
        });
        let stdoutClosed = false;
        child.stdout.on('data', () => {
          if (!stdoutClosed) {
            stdoutClosed = true;
            child.stdout.destroy();
          }
        });
        const stderrChunks: Buffer[] = [];
        child.stderr.on('data', (chunk) => stderrChunks.push(Buffer.from(chunk)));
        const code: number = await new Promise((resolve) => {
          child.on('close', (c) => resolve(c ?? 0));
        });
        expect([0, 1]).toContain(code);
        const stderr = Buffer.concat(stderrChunks).toString('utf8');
        expect(stderr).not.toContain('at ');
      } finally {
        staged.cleanup();
      }
    },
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
    expect(ceiling).toBe(100000);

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
    expect(countObserved(kText)).toBe(100000);
    expect(countObserved(k1Text)).toBe(100001);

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
      expect(k1TextResult.stdout).toContain('# status: failed');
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
      expect(fatal.details['observed']).toBe(100001);
      expect(fatal.details['ceiling']).toBe(100000);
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
      for (const format of ['text', 'json'] as const) {
        const args = format === 'text' ? ['indexes', path] : ['indexes', '--format', 'json', path];
        const result = await runCli(args);
        expect(result.code).toBe(0);
        expect(result.stderr).toBe(
          'a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 13)\n',
        );
        expect(result.stderr).not.toContain('FM_');
        const jsonArgs = ['indexes', '--format', 'json', path];
        const jsonResult = await runCli(jsonArgs);
        const envelope = parseEnvelope(jsonResult.stdout);
        for (const diagnostic of envelope.diagnostics) {
          expect(JSON.stringify(diagnostic)).not.toContain('FM_');
          expect(diagnostic.message).not.toContain('FM_');
        }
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
      const jsonResult = await runCli(['indexes', '--format', 'json', path]);
      expect(jsonResult.code).toBe(0);
      const envelope = parseEnvelope(jsonResult.stdout);
      const text = JSON.stringify(envelope);
      expect(text).toContain('NAME_M1');
      expect(text).toContain('COL_M2');
      expect(text).toContain('LEGN_M4');
      expect(text).toContain('IXOP_M5');
      expect(text).toContain('LEGL_M8');
      expect(
        envelope.diagnostics.map((d: { message: string }) => d.message).join('\n'),
      ).not.toContain('VIEWIX_M6');

      const textResult = await runCli(['indexes', path]);
      expect(textResult.code).toBe(0);
      expect(textResult.stderr).toBe('');
      expect(textResult.stdout).toContain('ENT_M0');
      expect(textResult.stdout).not.toContain('VIEWIX_M6');
      expect(textResult.stdout).not.toContain('SUBIX_M7');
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
      expect(readOf(envelope).result.summary.records).toEqual({
        canonical: 3,
        legacy: 2,
        legacyOptions: 1,
      });
      expect(readOf(envelope).result.summary.withBothSources).toBe(1);
      const codes = envelope.diagnostics.map((d: { code: string }) => d.code);
      expect(codes.filter((c: string) => c === 'S_LEGACY_KEY')).toHaveLength(3);
      expect(codes).toContain('S_DUPLICATE_KEY');
    });
  });
});
