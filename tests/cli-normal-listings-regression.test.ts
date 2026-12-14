/**
 * `tests/cli-normal-listings-regression.test.ts` — the 574-run regression fence for the normal
 * (non-detail) listings (`docs/proposals/detailed-listings.md` §15.3, INV-1, R-8, F-5).
 *
 * The fence replays a **fixed matrix** read from
 * `tests/fixtures/regression-fence/normal-listings-baseline.jsonl` and compares the current build
 * with the stored **raw bytes**. It is a "nothing moved since the released baseline" guard (§15.3
 * names the tag and commit), never an oracle for correctness, and it does not replace the
 * hand-authored detail-mode expectations.
 *
 * **Fixed matrix, not a re-derivation.** Every run — part, fixture id, argv, exit code and both
 * stream digests — is data in that file. The matrix is never computed from the current CLI's
 * behaviour, so a regression cannot silently redefine its own expectation, and a mismatch is never
 * auto-regenerated: it fails and is investigated as a regression candidate.
 *
 * **Comparison is byte level.** `stdout` and `stderr` are hashed as they stream in, under a hard
 * per-stream cap; `stderr` is compared raw, `stdout` is compared as the bytes produced by the one
 * permitted normalisation below. No JSON parse/re-serialisation, no global replacement, and no
 * whitespace, newline, Unicode, key-order or path normalisation exists.
 *
 * **The only normalisation** is the `tool.version` value token: the raw bytes must contain
 * exactly one `"version":"<PACKAGE_VERSION>"` token (the version comes from
 * `tests/helpers/package-version.ts`, never a literal here), and that one token — as bytes — is
 * replaced with `"version":"@@TOOL_VERSION@@"` before hashing. Zero or two or more occurrences
 * fail the run: a texture change in the envelope is a finding, not something to skip. Text-format
 * stdout and empty stdout are hashed raw (the token never appears in text output).
 *
 * **Fixtures** are staged once, as disposable copies: committed synthetic fixtures through
 * `tests/helpers/stage.ts` (cwd is the staging directory, so a record's relative operand resolves
 * without any path rewriting), and the five byte fixtures written from their modules into their
 * own directory. Each staged file's SHA-256 is checked against the record before any run. No
 * tracked fixture path is ever passed to the CLI and nothing under `tests/fixtures/` is written.
 *
 * A run fails on a timeout, on a signal, on a stream exceeding its cap, on an exit-code
 * difference, and on any stream digest difference. Failures are collected and reported together,
 * so one run names every regression candidate in the matrix.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as enc03 from './fixtures/bytes/enc-03-sjis.js';
import * as enc04 from './fixtures/bytes/enc-04-undecodable.js';
import * as enc05 from './fixtures/bytes/enc-05-utf16le.js';
import * as hst02 from './fixtures/bytes/hst-02-binary.js';
import * as hst05 from './fixtures/bytes/hst-05-mixed-eol.js';
import { FIXTURES } from './helpers/fixture-registry.js';
import { PACKAGE_VERSION } from './helpers/package-version.js';
import { stage } from './helpers/stage.js';

const CLI_PATH = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const BASELINE_PATH = fileURLToPath(
  new URL('./fixtures/regression-fence/normal-listings-baseline.jsonl', import.meta.url),
);

/** Runs in the fixed matrix: 294 A + 264 B + 8 C + 8 D. */
const EXPECTED_RUNS = 574;
/** The matrix spans every catalogued fixture. */
const EXPECTED_FIXTURES = 49;
/** Hard cap per stream; the largest baseline stream is under 20 KiB. */
const CAP_BYTES = 4 * 1024 * 1024;
/** Per-child wall-clock limit. */
const CHILD_TIMEOUT_MS = 20_000;
/** The whole 574-run replay, sequentially. */
const FENCE_TIMEOUT_MS = 300_000;

/** The marker the comparison hash is taken over, in place of the released version. */
const TOOL_VERSION_MARKER = '@@TOOL_VERSION@@';

const PARTS = ['A', 'B', 'C', 'D'] as const;
const FIXTURE_CLASSES = ['synthetic', 'bytes'] as const;
const COMMANDS = ['tables', 'columns', 'relations', 'indexes'] as const;
const FORMATS = ['text', 'json'] as const;

type Part = (typeof PARTS)[number];
type FixtureClass = (typeof FIXTURE_CLASSES)[number];
type ListingCommand = (typeof COMMANDS)[number];
type OutputFormat = (typeof FORMATS)[number];

interface StreamPin {
  readonly len: number;
  readonly sha256: string;
}

interface RunRecord {
  readonly part: Part;
  readonly id: string;
  readonly fixtureClass: FixtureClass;
  readonly fixtureSha256: string;
  readonly command: ListingCommand;
  readonly format: OutputFormat;
  readonly operand: string | null;
  readonly argv: readonly string[];
  readonly exit: number;
  readonly stdout: StreamPin;
  readonly stderr: StreamPin;
}

/** The five committed byte fixtures, as their modules export them. */
const BYTE_FIXTURES: Readonly<Record<string, Uint8Array>> = {
  'enc-03': enc03.BYTES,
  'enc-04': enc04.BYTES,
  'enc-05': enc05.BYTES,
  'hst-02': hst02.BYTES,
  'hst-05': hst05.BYTES,
};

const HEX64 = /^[0-9a-f]{64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(source: Record<string, unknown>, key: string, context: string): string {
  const value = source[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${context}: ${key} must be a non-empty string`);
  }
  return value;
}

function readEnum<T extends string>(
  source: Record<string, unknown>,
  key: string,
  context: string,
  allowed: readonly T[],
): T {
  const value = readString(source, key, context);
  const match = allowed.find((candidate) => candidate === value);
  if (match === undefined) {
    throw new Error(
      `${context}: ${key} is ${JSON.stringify(value)}, not one of ${allowed.join(', ')}`,
    );
  }
  return match;
}

function readInteger(
  source: Record<string, unknown>,
  key: string,
  context: string,
  minimum: number,
): number {
  const value = source[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) {
    throw new Error(`${context}: ${key} must be an integer >= ${String(minimum)}`);
  }
  return value;
}

function readHex64(source: Record<string, unknown>, key: string, context: string): string {
  const value = readString(source, key, context);
  if (!HEX64.test(value)) throw new Error(`${context}: ${key} is not a lowercase hex SHA-256`);
  return value;
}

function readStreamPin(value: unknown, key: 'stdout' | 'stderr', context: string): StreamPin {
  if (!isRecord(value)) throw new Error(`${context}: ${key} must be an object`);
  return {
    len: readInteger(value, 'len', `${context}: ${key}`, 0),
    sha256: readHex64(value, 'sha256', `${context}: ${key}`),
  };
}

function readOperand(source: Record<string, unknown>, context: string): string | null {
  const value = source['operand'];
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error(`${context}: operand must be a string or null`);
  return value;
}

function readArgv(
  source: Record<string, unknown>,
  context: string,
  command: ListingCommand,
  format: OutputFormat,
  id: string,
  operand: string | null,
): readonly string[] {
  const value = source['argv'];
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${context}: argv must be a non-empty array`);
  }
  const argv: string[] = [];
  for (const item of value) {
    // The empty name is a real operand (part C), so an empty entry is data, not a defect.
    if (typeof item !== 'string') {
      throw new Error(`${context}: argv entries must be strings`);
    }
    argv.push(item);
  }
  if (argv[0] !== command) {
    throw new Error(`${context}: argv[0] is ${JSON.stringify(argv[0])}, not ${command}`);
  }
  const flag = argv.indexOf('--format');
  if (flag < 0 || argv[flag + 1] !== format) {
    throw new Error(`${context}: argv does not spell --format ${format}`);
  }
  const fixtureArg = argv.find((argument) => argument.endsWith('.a5er'));
  if (fixtureArg !== `${id}.a5er`) {
    throw new Error(
      `${context}: argv uses ${JSON.stringify(fixtureArg)}, not the relative ${id}.a5er`,
    );
  }
  // The name, when there is one, is the final operand; otherwise the fixture is the final operand.
  const expectedLast = operand ?? `${id}.a5er`;
  const last = argv.at(-1);
  if (last !== expectedLast) {
    throw new Error(
      `${context}: argv ends with ${JSON.stringify(last)}, not ${JSON.stringify(expectedLast)} ` +
        `(${operand === null ? 'the fixture operand' : 'the recorded operand'})`,
    );
  }
  return argv;
}

function parseRecord(value: unknown, lineNumber: number): RunRecord {
  const context = `baseline line ${String(lineNumber)}`;
  if (!isRecord(value)) throw new Error(`${context}: not a JSON object`);
  const part = readEnum(value, 'part', context, PARTS);
  const id = readString(value, 'id', context);
  const fixtureClass = readEnum(value, 'fixtureClass', context, FIXTURE_CLASSES);
  const fixtureSha256 = readHex64(value, 'fixtureSha256', context);
  const command = readEnum(value, 'command', context, COMMANDS);
  const format = readEnum(value, 'format', context, FORMATS);
  const operand = readOperand(value, context);
  const argv = readArgv(value, context, command, format, id, operand);
  const exit = readInteger(value, 'exit', context, 0);
  const stdout = readStreamPin(value['stdout'], 'stdout', context);
  const stderr = readStreamPin(value['stderr'], 'stderr', context);
  return {
    part,
    id,
    fixtureClass,
    fixtureSha256,
    command,
    format,
    operand,
    argv,
    exit,
    stdout,
    stderr,
  };
}

/** The fixed matrix, validated record by record. Nothing here is derived from the CLI. */
function loadBaseline(): readonly RunRecord[] {
  const text = readFileSync(BASELINE_PATH, 'utf8');
  const records: RunRecord[] = [];
  let lineNumber = 0;
  for (const line of text.split('\n')) {
    lineNumber += 1;
    if (line.trim().length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line) as unknown;
    } catch (error) {
      throw new Error(`baseline line ${String(lineNumber)}: not JSON (${String(error)})`);
    }
    records.push(parseRecord(parsed, lineNumber));
  }
  if (records.length !== EXPECTED_RUNS) {
    throw new Error(
      `baseline holds ${String(records.length)} runs, expected ${String(EXPECTED_RUNS)}`,
    );
  }
  return records;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Hash a byte sequence delivered in pieces; the fence hashes streams chunk by chunk. */
function digestChunks(chunks: readonly Uint8Array[]): string {
  const hash = createHash('sha256');
  for (const chunk of chunks) hash.update(chunk);
  return hash.digest('hex');
}

type Normalization =
  | { readonly ok: true; readonly bytes: Buffer }
  | { readonly ok: false; readonly occurrences: number };

function countOccurrences(haystack: Buffer, needle: Buffer): number {
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return count;
    count += 1;
    from = at + needle.length;
  }
}

/**
 * Replace exactly one occurrence of a byte token.
 *
 * The caller must have established the token's exact wire spelling; a count other than one is a
 * failure, never a skipped or "best effort" replacement. This is the whole of the fence's
 * normalisation: no parsing, no re-serialisation and no other rewriting of the bytes.
 */
function replaceExactlyOne(raw: Buffer, token: Buffer, replacement: Buffer): Normalization {
  const occurrences = countOccurrences(raw, token);
  if (occurrences !== 1) return { ok: false, occurrences };
  const at = raw.indexOf(token);
  return {
    ok: true,
    bytes: Buffer.concat([raw.subarray(0, at), replacement, raw.subarray(at + token.length)]),
  };
}

const TOOL_VERSION_TOKEN = Buffer.from(`"version":"${PACKAGE_VERSION}"`, 'utf8');
const TOOL_VERSION_REPLACEMENT = Buffer.from(`"version":"${TOOL_VERSION_MARKER}"`, 'utf8');

/** The one permitted normalisation: the JSON `tool.version` value token. */
function normalizeJsonStdout(raw: Buffer): Normalization {
  return replaceExactlyOne(raw, TOOL_VERSION_TOKEN, TOOL_VERSION_REPLACEMENT);
}

/**
 * The bytes whose digest is compared: normalised for non-empty JSON stdout, raw for text and for
 * empty stdout. Text output is never searched — the version token cannot appear there.
 */
function comparisonBytes(format: OutputFormat, raw: Buffer): Normalization {
  if (format === 'text' || raw.byteLength === 0) return { ok: true, bytes: raw };
  return normalizeJsonStdout(raw);
}

function normalizedBytes(result: Normalization): Buffer {
  if (!result.ok) {
    throw new Error(`expected one tool.version token, saw ${String(result.occurrences)}`);
  }
  return result.bytes;
}

interface Captured {
  readonly code: number | null;
  readonly signal: string | null;
  readonly timedOut: boolean;
  readonly capped: boolean;
  /** Raw bytes read from stdout (bounded by `CAP_BYTES`); normalised at comparison time. */
  readonly stdout: Buffer;
  readonly stderrLen: number;
  readonly stderrSha256: string;
}

/** Run the built CLI in `cwd`, hashing both streams while they are read under a hard cap. */
function runCli(argv: readonly string[], cwd: string): Promise<Captured> {
  return new Promise<Captured>((resolve, reject) => {
    let stdoutLen = 0;
    let stderrLen = 0;
    const stdoutChunks: Buffer[] = [];
    const stderrHash = createHash('sha256');
    let capped = false;
    let timedOut = false;

    const child = spawn(process.execPath, [CLI_PATH, ...argv], {
      cwd,
      env: { ...process.env, TZ: 'UTC', LANG: 'C' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout = child.stdout;
    const stderr = child.stderr;
    if (stdout === null || stderr === null) {
      child.kill('SIGKILL');
      reject(new Error('spawn did not provide stdout/stderr pipes'));
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, CHILD_TIMEOUT_MS);

    stdout.on('data', (chunk: Buffer) => {
      stdoutLen += chunk.byteLength;
      if (stdoutLen > CAP_BYTES) {
        capped = true;
        child.kill('SIGKILL');
        return;
      }
      stdoutChunks.push(chunk);
    });
    stderr.on('data', (chunk: Buffer) => {
      stderrLen += chunk.byteLength;
      stderrHash.update(chunk);
      if (stderrLen > CAP_BYTES) {
        capped = true;
        child.kill('SIGKILL');
      }
    });

    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        code,
        signal,
        timedOut,
        capped,
        stdout: Buffer.concat(stdoutChunks),
        stderrLen,
        stderrSha256: stderrHash.digest('hex'),
      });
    });
  });
}

interface StagedFixture {
  readonly id: string;
  readonly directory: string;
  readonly path: string;
  readonly sha256: string;
}

interface Staging {
  readonly fixtures: ReadonlyMap<string, StagedFixture>;
  cleanup(): void;
}

/** Stage every fixture in the matrix once, under one root, and verify its bytes. */
function stageFixtures(records: readonly RunRecord[]): Staging {
  const root = mkdtempSync(join(tmpdir(), 'a5er-fence-'));
  const fixtures = new Map<string, StagedFixture>();
  const expectedHashes = new Map<string, string>();
  try {
    for (const record of records) {
      const previousHash = expectedHashes.get(record.id);
      if (previousHash === undefined) {
        expectedHashes.set(record.id, record.fixtureSha256);
      } else if (previousHash !== record.fixtureSha256) {
        throw new Error(`baseline disagrees about the bytes of ${record.id}`);
      }
      if (fixtures.has(record.id)) continue;

      let directory: string;
      let path: string;
      let sha256: string;
      if (record.fixtureClass === 'synthetic') {
        const staged = stage(record.id, { root });
        directory = dirname(staged.path);
        path = staged.path;
        sha256 = staged.sha256;
      } else {
        const bytes = BYTE_FIXTURES[record.id];
        if (bytes === undefined) throw new Error(`${record.id} has no committed byte module`);
        directory = mkdtempSync(join(root, 'a5er-byte-'));
        path = join(directory, `${record.id}.a5er`);
        writeFileSync(path, bytes);
        sha256 = sha256Hex(readFileSync(path));
      }
      if (sha256 !== record.fixtureSha256) {
        throw new Error(
          `staged ${record.id} is ${sha256}, the baseline recorded ${record.fixtureSha256}`,
        );
      }
      fixtures.set(record.id, { id: record.id, directory, path, sha256 });
    }
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }

  if (fixtures.size !== EXPECTED_FIXTURES) {
    rmSync(root, { recursive: true, force: true });
    throw new Error(
      `staged ${String(fixtures.size)} fixtures, expected ${String(EXPECTED_FIXTURES)}`,
    );
  }

  let cleaned = false;
  return {
    fixtures,
    cleanup(): void {
      if (cleaned) return;
      cleaned = true;
      rmSync(root, { recursive: true, force: true });
    },
  };
}

/** One line naming everything a reviewer needs to diagnose a mismatch. */
function describeRecord(record: RunRecord): string {
  return [
    `part=${record.part}`,
    `id=${record.id}`,
    `command=${record.command}`,
    `format=${record.format}`,
    `operand=${record.operand === null ? 'null' : JSON.stringify(record.operand)}`,
    `argv=${JSON.stringify(record.argv)}`,
    `exit=${String(record.exit)}`,
    `stdout=${String(record.stdout.len)}B/${record.stdout.sha256}`,
    `stderr=${String(record.stderr.len)}B/${record.stderr.sha256}`,
  ].join(' ');
}

function compareRun(record: RunRecord, observed: Captured): readonly string[] {
  const problems: string[] = [];
  if (observed.timedOut) problems.push(`timed out after ${String(CHILD_TIMEOUT_MS)} ms`);
  if (observed.capped) problems.push(`output exceeded the ${String(CAP_BYTES)}-byte stream cap`);
  if (observed.signal !== null) problems.push(`terminated by signal ${observed.signal}`);
  if (observed.code !== record.exit) {
    problems.push(
      `exit ${observed.code === null ? 'null' : String(observed.code)} != ${String(record.exit)}`,
    );
  }
  if (observed.stderrLen !== record.stderr.len || observed.stderrSha256 !== record.stderr.sha256) {
    problems.push(
      `stderr ${String(observed.stderrLen)}B/${observed.stderrSha256} != ` +
        `${String(record.stderr.len)}B/${record.stderr.sha256}`,
    );
  }

  const comparison = comparisonBytes(record.format, observed.stdout);
  if (!comparison.ok) {
    problems.push(
      `stdout carries the tool.version token ${String(comparison.occurrences)} times, expected 1`,
    );
  } else {
    const sha256 = sha256Hex(comparison.bytes);
    if (comparison.bytes.byteLength !== record.stdout.len || sha256 !== record.stdout.sha256) {
      problems.push(
        `stdout ${String(comparison.bytes.byteLength)}B/${sha256} != ` +
          `${String(record.stdout.len)}B/${record.stdout.sha256}`,
      );
    }
  }
  return problems;
}

describe('normal-listings regression fence — the baseline matrix is fixed data', () => {
  it(`holds ${String(EXPECTED_RUNS)} complete runs over ${String(EXPECTED_FIXTURES)} fixtures`, () => {
    const records = loadBaseline();
    expect(records).toHaveLength(EXPECTED_RUNS);

    const tally: Record<Part, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (const record of records) tally[record.part] += 1;
    expect(tally).toEqual({ A: 294, B: 264, C: 8, D: 8 });

    // The matrix spans exactly the fixtures with committed bytes: 44 synthetic + 5 byte fixtures.
    const catalogued = FIXTURES.filter(
      (spec) => spec.fixtureClass === 'synthetic' || spec.fixtureClass === 'bytes',
    );
    const ids = [...new Set(records.map((record) => record.id))].sort();
    expect(ids).toHaveLength(EXPECTED_FIXTURES);
    expect(ids).toEqual(catalogued.map((spec) => spec.id).sort());

    // The record's class and bytes must agree with the registry and with every other record.
    const registry = new Map(FIXTURES.map((spec) => [spec.id, spec]));
    const byFixture = new Map<string, { fixtureClass: FixtureClass; fixtureSha256: string }>();
    const problems: string[] = [];
    for (const record of records) {
      const spec = registry.get(record.id);
      if (spec === undefined) {
        problems.push(`${record.id}: not in the fixture registry`);
        continue;
      }
      if (spec.fixtureClass !== record.fixtureClass) {
        problems.push(
          `${record.id}: class ${record.fixtureClass} != registry ${spec.fixtureClass}`,
        );
      }
      const seen = byFixture.get(record.id);
      if (seen === undefined) {
        byFixture.set(record.id, {
          fixtureClass: record.fixtureClass,
          fixtureSha256: record.fixtureSha256,
        });
      } else if (
        seen.fixtureClass !== record.fixtureClass ||
        seen.fixtureSha256 !== record.fixtureSha256
      ) {
        problems.push(`${record.id}: records disagree about the fixture's class or bytes`);
      }
    }
    expect(problems).toEqual([]);
  });

  it(
    'replays all runs against the baseline bytes',
    async () => {
      const records = loadBaseline();
      const staging = stageFixtures(records);
      const failures: string[] = [];
      try {
        for (const record of records) {
          const fixture = staging.fixtures.get(record.id);
          if (fixture === undefined) throw new Error(`${record.id} was not staged`);
          // The record's argv is relative, so the staging directory is the working directory.
          const observed = await runCli(record.argv, fixture.directory);
          const problems = compareRun(record, observed);
          if (problems.length > 0) {
            failures.push(`${describeRecord(record)} :: ${problems.join('; ')}`);
          }
        }
      } finally {
        staging.cleanup();
      }
      expect(failures).toEqual([]);
    },
    FENCE_TIMEOUT_MS,
  );
});

describe('normalisation — the tool.version token is the only rewrite', () => {
  it('replaces a single token with the marker form', () => {
    const raw = Buffer.from(
      `{"tool":{"name":"a5er","version":"${PACKAGE_VERSION}"},"command":"tables"}\n`,
      'utf8',
    );
    const expected = Buffer.from(
      '{"tool":{"name":"a5er","version":"@@TOOL_VERSION@@"},"command":"tables"}\n',
      'utf8',
    );
    const result = normalizeJsonStdout(raw);
    expect(result.ok).toBe(true);
    expect(normalizedBytes(result).equals(expected)).toBe(true);
    expect(sha256Hex(normalizedBytes(result))).toBe(sha256Hex(expected));
  });

  it('fails when the token is absent instead of skipping the run', () => {
    const raw = Buffer.from('{"tool":{"name":"a5er"},"command":"tables"}\n', 'utf8');
    const result = normalizeJsonStdout(raw);
    if (result.ok) throw new Error('normalised a document with no tool.version token');
    expect(result.occurrences).toBe(0);
  });

  it('fails when the token occurs twice', () => {
    const raw = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"other":{"version":"${PACKAGE_VERSION}"}}\n`,
      'utf8',
    );
    const result = normalizeJsonStdout(raw);
    if (result.ok) throw new Error('normalised a document with two tool.version tokens');
    expect(result.occurrences).toBe(2);
  });

  it('fails when a fixture-derived value carries the same token as data', () => {
    // Hand-written, deliberately unescaped, to show that a value carrying the wire token raises
    // the count: the fence refuses rather than rewriting whichever occurrence it meets first.
    const raw = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"tables":[{"comment":"version":"${PACKAGE_VERSION}"}]}\n`,
      'utf8',
    );
    const result = normalizeJsonStdout(raw);
    if (result.ok) throw new Error('normalised a document whose data repeated the token');
    expect(result.occurrences).toBe(2);
  });

  it('leaves an escaped data value alone — only the wire token is rewritten', () => {
    const raw = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"tables":[{"comment":"\\"version\\":\\"${PACKAGE_VERSION}\\""}]}\n`,
      'utf8',
    );
    const expected = Buffer.from(
      `{"tool":{"version":"@@TOOL_VERSION@@"},"tables":[{"comment":"\\"version\\":\\"${PACKAGE_VERSION}\\""}]}\n`,
      'utf8',
    );
    const result = normalizeJsonStdout(raw);
    expect(result.ok).toBe(true);
    expect(normalizedBytes(result).equals(expected)).toBe(true);
  });

  it('handles a version bump through the same rule without a hard-coded version', () => {
    const bumpedToken = Buffer.from('"version":"0.4.0"', 'utf8');
    const marker = Buffer.from(`"version":"${TOOL_VERSION_MARKER}"`, 'utf8');
    const raw = Buffer.from('{"tool":{"version":"0.4.0"},"command":"columns"}\n', 'utf8');
    const expected = Buffer.from(
      '{"tool":{"version":"@@TOOL_VERSION@@"},"command":"columns"}\n',
      'utf8',
    );

    const result = replaceExactlyOne(raw, bumpedToken, marker);
    expect(result.ok).toBe(true);
    expect(sha256Hex(normalizedBytes(result))).toBe(sha256Hex(expected));

    // The production entry point carries this build's version, so it does not match another one:
    // a release bump is a separate, recorded baseline decision, never a silent match.
    const production = normalizeJsonStdout(raw);
    if (production.ok) throw new Error('normalised a foreign version token');
    expect(production.occurrences).toBe(0);
  });

  it('hashes a token and marker split across chunks exactly as it hashes them whole', () => {
    const raw = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"command":"indexes"}\n`,
      'utf8',
    );
    const tokenAt = raw.indexOf(TOOL_VERSION_TOKEN);
    expect(tokenAt).toBeGreaterThanOrEqual(0);
    for (const at of [tokenAt + 3, tokenAt + 4]) {
      expect(digestChunks([raw.subarray(0, at), raw.subarray(at)])).toBe(sha256Hex(raw));
    }

    const normalized = normalizedBytes(normalizeJsonStdout(raw));
    const markerAt = normalized.indexOf(Buffer.from(TOOL_VERSION_MARKER, 'utf8'));
    expect(markerAt).toBeGreaterThanOrEqual(0);
    for (const at of [markerAt + 2, markerAt + 5]) {
      expect(digestChunks([normalized.subarray(0, at), normalized.subarray(at)])).toBe(
        sha256Hex(normalized),
      );
    }
  });

  it('keeps a difference elsewhere in the JSON line detectable', () => {
    const raw = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"tables":[{"name":"alpha"}]}\n`,
      'utf8',
    );
    const changed = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"tables":[{"name":"alphb"}]}\n`,
      'utf8',
    );
    const normalizedRaw = normalizedBytes(normalizeJsonStdout(raw));
    const normalizedChanged = normalizedBytes(normalizeJsonStdout(changed));
    expect(sha256Hex(normalizedChanged)).not.toBe(sha256Hex(normalizedRaw));
    expect(normalizedRaw.equals(normalizedChanged)).toBe(false);
  });

  it('passes text and empty stdout through untouched', () => {
    const text = Buffer.from('ENTITY  alpha\n  COLUMN  id  INTEGER\n', 'utf8');
    const textComparison = comparisonBytes('text', text);
    expect(textComparison.ok).toBe(true);
    expect(normalizedBytes(textComparison).equals(text)).toBe(true);

    const empty = Buffer.alloc(0);
    const emptyComparison = comparisonBytes('json', empty);
    expect(emptyComparison.ok).toBe(true);
    expect(normalizedBytes(emptyComparison).byteLength).toBe(0);
  });

  it('compares a relative source.path as-is, rewriting nothing but the version token', () => {
    const raw = Buffer.from(
      `{"tool":{"version":"${PACKAGE_VERSION}"},"source":{"path":"fmt-01.a5er"}}\n`,
      'utf8',
    );
    const expected = Buffer.from(
      '{"tool":{"version":"@@TOOL_VERSION@@"},"source":{"path":"fmt-01.a5er"}}\n',
      'utf8',
    );
    const normalized = normalizedBytes(normalizeJsonStdout(raw));
    expect(normalized.equals(expected)).toBe(true);

    // Everything outside the one replaced token is byte-identical.
    const tokenAt = raw.indexOf(TOOL_VERSION_TOKEN);
    expect(normalized.subarray(0, tokenAt).equals(raw.subarray(0, tokenAt))).toBe(true);
    expect(
      normalized
        .subarray(tokenAt + TOOL_VERSION_REPLACEMENT.length)
        .equals(raw.subarray(tokenAt + TOOL_VERSION_TOKEN.length)),
    ).toBe(true);
  });
});
