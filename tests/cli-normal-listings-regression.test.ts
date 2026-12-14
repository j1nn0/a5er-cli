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
 * **The only normalisation** is the top-level `tool.version` value: the document must start with
 * the fixed listing prefix `{"contractVersion":"<digits and dots>","tool":{"name":"@j1nn0/a5er-cli",
 * "version":"`, the value must equal the expected manifest version byte for byte, and the byte
 * after its closing quote must be `}` (the tool object's close). Only those value bytes become
 * `@@TOOL_VERSION@@`; every other byte — a `version` member in any other object, an escaped data
 * string, a literal `@@TOOL_VERSION@@` in data — is preserved exactly. A missing, different or
 * malformed member is a failure, never a skip, so a version that appears only somewhere else does
 * not normalise. The expected version is a parameter: production passes `PACKAGE_VERSION` from
 * `tests/helpers/package-version.ts`, and a release bump keeps the same comparison bytes instead of
 * breaking the rule. Text-format stdout and empty stdout are hashed raw.
 *
 * **Fixtures** are staged once, as disposable copies: committed synthetic fixtures through
 * `tests/helpers/stage.ts` (cwd is the staging directory, so a record's relative operand resolves
 * without any path rewriting), and the five byte fixtures written from their modules into their
 * own directory. Each staged file's SHA-256 is checked against the record before any run. No
 * tracked fixture path is ever passed to the CLI and nothing under `tests/fixtures/` is written.
 *
 * **The baseline is pinned, not trusted.** `BASELINE_SHA256` is the accepted digest of the JSONL
 * file, and `loadBaseline` verifies the raw bytes against it before parsing: a tampered or
 * regenerated baseline is rejected and no run starts.
 *
 * **Execution is bounded twice.** The replay owns a 300 s deadline measured on a monotonic clock
 * (`performance.now()`); each child gets `min(20 s, remaining deadline)`, so a child cannot outlive
 * the budget. The Vitest outer timeout (330 s) only bounds the cleanup that follows the inner
 * deadline: a child is killed, its `close` event is awaited, and the staging root is removed before
 * the test ends. Every abnormal end — deadline reached before a run, child timeout, spawn error,
 * signal termination, stream cap exceeded, test-signal abort — stops the replay at once and is
 * reported as a single failure with its full captured state. Ordinary byte, digest, exit-code and
 * normalisation mismatches are collected and the replay continues within the deadline.
 *
 * **Evidence accounting.** stdout is kept in a cap-bounded buffer, normalised and hashed at
 * comparison time; its digest covers the *retained* bytes only and is never presented as the digest
 * of the whole output when bytes were dropped (`receivedLen != retainedLen`). stderr is hashed per
 * chunk and never buffered, so its digest covers every received byte. The 4 MiB cap is the raw
 * receive threshold that kills the child, not a strict ceiling: the chunk in flight can push the
 * received total past it. On the accepted matrix the observed maxima are 19,804 B raw stdout,
 * 19,815 B normalised stdout (the 11 B delta is the marker replacement) and 91 B stderr.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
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
/**
 * The accepted SHA-256 of `normal-listings-baseline.jsonl`, pinned here and never computed from the
 * file at run time. The matrix is only trustworthy if the bytes it was captured into are the
 * reviewed ones: a tampered or regenerated baseline is rejected before a single run starts.
 */
const BASELINE_SHA256 = 'ae789660a1ace6948f87f33af65636a822862fb7350d3df0a100ae22531eade5';

/** Runs in the fixed matrix: 294 A + 264 B + 8 C + 8 D. */
const EXPECTED_RUNS = 574;
/** The matrix spans every catalogued fixture. */
const EXPECTED_FIXTURES = 49;
/**
 * Raw receive cap per stream. It is the threshold at which the child is killed, not a memory or
 * total-received ceiling: the chunk in flight can take the observed total past it.
 */
const CAP_BYTES = 4 * 1024 * 1024;
/** Longest a single child may run, unless the replay deadline cuts it shorter first. */
const CHILD_TIMEOUT_MS = 20_000;
/** The whole 574-run replay, measured on a monotonic clock. */
const FENCE_DEADLINE_MS = 300_000;
/** Vitest's outer bound: the deadline plus room to kill a child and remove the staging root. */
const OUTER_TEST_TIMEOUT_MS = 330_000;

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

/** Verify that `bytes` are the accepted baseline; throws naming both digests on mismatch. */
function verifyBaselineDigest(bytes: Uint8Array): void {
  const digest = sha256Hex(bytes);
  if (digest !== BASELINE_SHA256) {
    throw new Error(
      `baseline digest ${digest} != accepted ${BASELINE_SHA256}; refusing to parse or replay`,
    );
  }
}

/** The fixed matrix, validated record by record. Nothing here is derived from the CLI. */
function loadBaseline(): readonly RunRecord[] {
  const rawBytes = readFileSync(BASELINE_PATH);
  // Checked before parsing, so a modified file never reaches the matrix or starts a run.
  verifyBaselineDigest(rawBytes);
  const text = rawBytes.toString('utf8');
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
  | { readonly ok: false; readonly reason: string };

function rejected(reason: string): Normalization {
  return { ok: false, reason };
}

/** The fixed opening of every JSON listing envelope. */
const ENVELOPE_PREFIX = '{"contractVersion":"';
/** The fixed continuation between the contractVersion value and the tool.version value. */
const TOOL_PREFIX = '","tool":{"name":"@j1nn0/a5er-cli","version":"';
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const CLOSING_BRACE = 0x7d;

const ENVELOPE_PREFIX_BYTES = Buffer.from(ENVELOPE_PREFIX, 'utf8');
const TOOL_PREFIX_BYTES = Buffer.from(TOOL_PREFIX, 'utf8');
const TOOL_VERSION_MARKER_BYTES = Buffer.from(TOOL_VERSION_MARKER, 'utf8');

function isContractVersionByte(byte: number): boolean {
  return (byte >= 0x30 && byte <= 0x39) || byte === 0x2e;
}

/**
 * Replace the top-level `tool.version` value with the marker, at byte level.
 *
 * The member is located by its exact wire form, never by searching the whole document for a
 * `version` token: a version carried by another object, or by data, is not this member and does not
 * normalise. The value bytes must equal `expectedVersion`, and the tool object must close right
 * after them, so a second `version` member in the tool object is rejected instead of silently
 * preferred. Every byte outside the value is preserved exactly — no parse, no re-serialisation.
 */
function normalizeJsonStdout(raw: Buffer, expectedVersion: string): Normalization {
  if (!raw.subarray(0, ENVELOPE_PREFIX_BYTES.length).equals(ENVELOPE_PREFIX_BYTES)) {
    return rejected('does not start with the listing envelope prefix');
  }

  let at = ENVELOPE_PREFIX_BYTES.length;
  const contractStart = at;
  for (;;) {
    const byte = raw[at];
    if (byte === undefined || !isContractVersionByte(byte)) break;
    at += 1;
  }
  if (at === contractStart) return rejected('the contractVersion value is empty');
  if (!raw.subarray(at, at + TOOL_PREFIX_BYTES.length).equals(TOOL_PREFIX_BYTES)) {
    return rejected('the contractVersion value is not followed by the tool object prefix');
  }

  const valueStart = at + TOOL_PREFIX_BYTES.length;
  let end = valueStart;
  for (;;) {
    const byte = raw[end];
    if (byte === undefined) return rejected('the tool.version value is unterminated');
    if (byte === QUOTE) break;
    if (byte === BACKSLASH) return rejected('the tool.version value contains a backslash');
    end += 1;
  }
  if (end === valueStart) return rejected('the tool.version value is empty');

  if (!raw.subarray(valueStart, end).equals(Buffer.from(expectedVersion, 'utf8'))) {
    return rejected('the tool.version value is not the expected version');
  }
  if (raw[end + 1] !== CLOSING_BRACE) {
    return rejected('the tool object does not close directly after the version value');
  }

  return {
    ok: true,
    bytes: Buffer.concat([
      raw.subarray(0, valueStart),
      TOOL_VERSION_MARKER_BYTES,
      raw.subarray(end),
    ]),
  };
}

/**
 * The bytes whose digest is compared: normalised for non-empty JSON stdout, raw for text and for
 * empty stdout. Text output is never searched — the version member cannot appear there.
 */
function comparisonBytes(
  format: OutputFormat,
  raw: Buffer,
  expectedVersion: string,
): Normalization {
  if (format === 'text' || raw.byteLength === 0) return { ok: true, bytes: raw };
  return normalizeJsonStdout(raw, expectedVersion);
}

function normalizedBytes(result: Normalization): Buffer {
  if (!result.ok) throw new Error(`not a normalisable listing envelope: ${result.reason}`);
  return result.bytes;
}

interface RunLimits {
  /** Longest this child may run; already clipped to the remaining replay deadline. */
  readonly timeoutMs: number;
  readonly capBytes: number;
  /** Aborted when the test times out or the run is cancelled. */
  readonly signal: AbortSignal;
}

interface StdoutEvidence {
  /** Every byte received on the stream. */
  readonly receivedLen: number;
  /** Bytes kept for normalisation and comparison: the received prefix up to the raw cap. */
  readonly retained: Buffer;
  readonly retainedLen: number;
  /** SHA-256 of the retained bytes only — never claimed to cover dropped bytes. */
  readonly digest: string;
  readonly capped: boolean;
}

interface StderrEvidence {
  /** Every byte received on the stream, including a chunk in flight at the cap. */
  readonly receivedLen: number;
  /** SHA-256 over every received byte. */
  readonly digest: string;
  readonly capped: boolean;
}

interface RunOutcome {
  readonly code: number | null;
  readonly signal: string | null;
  /** Our per-child timer fired and killed the child. */
  readonly timedOut: boolean;
  /** The test's abort signal killed the child. */
  readonly aborted: boolean;
  /** Either stream hit the raw receive cap. */
  readonly capped: boolean;
  /** Set when the process could not be spawned; there is then no child and no close event. */
  readonly spawnError: string | null;
  /** Monotonic wall time from spawn to settlement. */
  readonly elapsedMs: number;
  readonly stdout: StdoutEvidence;
  readonly stderr: StderrEvidence;
}

interface SpawnSpec {
  readonly command: string;
  readonly args: readonly string[];
}

/** The built CLI as a spawn target. Tests may pass another target to force abnormal stream shapes. */
function cliSpawn(argv: readonly string[]): SpawnSpec {
  return { command: process.execPath, args: [CLI_PATH, ...argv] };
}

/** Run the built CLI in `cwd` under the given limits. */
function runCli(argv: readonly string[], cwd: string, limits: RunLimits): Promise<RunOutcome> {
  return runProcess(cliSpawn(argv), cwd, limits);
}

/**
 * Run one spawned process, hashing both streams as they are read.
 *
 * **Settlement is exactly once.** A failed spawn emits `error` with no child to wait for (Node:
 * "The 'exit' event may or may not fire after an error has occurred"), so that path settles
 * immediately; otherwise `close` is the one confirmation that the process is gone, including after
 * our SIGKILL. The `settled` guard keeps an error/close race from resolving twice.
 *
 * **Evidence scopes differ on purpose.** stdout is retained only up to the raw cap, so its digest
 * covers the retained bytes and is never presented as the digest of the complete output; stderr is
 * not buffered at all, so its digest covers every received byte. The cap is a kill threshold, not
 * a ceiling — the chunk in flight can push `receivedLen` past it.
 */
function runProcess(spec: SpawnSpec, cwd: string, limits: RunLimits): Promise<RunOutcome> {
  return new Promise<RunOutcome>((resolve) => {
    let settled = false;
    let timedOut = false;
    let aborted = false;
    let stdoutCapped = false;
    let stderrCapped = false;
    let stdoutReceivedLen = 0;
    let retainedLen = 0;
    let stderrReceivedLen = 0;
    const startedAt = performance.now();
    const stdoutChunks: Buffer[] = [];
    const stdoutHash = createHash('sha256'); // retained stdout bytes only
    const stderrHash = createHash('sha256'); // every received stderr byte

    const child = spawn(spec.command, [...spec.args], {
      cwd,
      env: { ...process.env, TZ: 'UTC', LANG: 'C' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout = child.stdout;
    const stderr = child.stderr;

    const kill = (): void => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone: `close` still settles the run.
      }
    };

    const onAbort = (): void => {
      aborted = true;
      kill();
    };

    const timer = setTimeout(
      () => {
        timedOut = true;
        kill();
      },
      Math.max(1, limits.timeoutMs),
    );

    const settle = (fields: {
      readonly code: number | null;
      readonly signal: string | null;
      readonly spawnError: string | null;
    }): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      limits.signal.removeEventListener('abort', onAbort);
      stdout?.removeAllListeners('data');
      stderr?.removeAllListeners('data');
      resolve({
        code: fields.code,
        signal: fields.signal,
        timedOut,
        aborted,
        capped: stdoutCapped || stderrCapped,
        spawnError: fields.spawnError,
        elapsedMs: performance.now() - startedAt,
        stdout: {
          receivedLen: stdoutReceivedLen,
          retained: Buffer.concat(stdoutChunks),
          retainedLen,
          digest: stdoutHash.digest('hex'),
          capped: stdoutCapped,
        },
        stderr: {
          receivedLen: stderrReceivedLen,
          digest: stderrHash.digest('hex'),
          capped: stderrCapped,
        },
      });
    };

    if (stdout === null || stderr === null) {
      kill();
      settle({
        code: null,
        signal: null,
        spawnError: 'spawn did not provide stdout/stderr pipes',
      });
      return;
    }

    if (limits.signal.aborted) onAbort();
    else limits.signal.addEventListener('abort', onAbort, { once: true });

    stdout.on('data', (chunk: Buffer) => {
      stdoutReceivedLen += chunk.byteLength;
      const room = limits.capBytes - retainedLen;
      if (chunk.byteLength > room) {
        if (room > 0) {
          const kept = chunk.subarray(0, room);
          stdoutChunks.push(kept);
          stdoutHash.update(kept);
          retainedLen += kept.byteLength;
        }
        stdoutCapped = true;
        kill();
        return;
      }
      stdoutChunks.push(chunk);
      stdoutHash.update(chunk);
      retainedLen += chunk.byteLength;
    });
    stderr.on('data', (chunk: Buffer) => {
      stderrReceivedLen += chunk.byteLength;
      stderrHash.update(chunk);
      if (stderrReceivedLen > limits.capBytes) {
        stderrCapped = true;
        kill();
      }
    });

    // A failed spawn produced no child: settle here rather than wait for a close that may not come.
    child.on('error', (error: Error) => {
      settle({ code: null, signal: null, spawnError: error.message });
    });
    // After a kill, `close` is the confirmation that the child has been reaped.
    child.on('close', (code, signal) => {
      settle({ code, signal, spawnError: null });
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
  /** The one temporary root every staged fixture lives under. */
  readonly root: string;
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
    root,
    fixtures,
    cleanup(): void {
      if (cleaned) return;
      cleaned = true;
      rmSync(root, { recursive: true, force: true });
    },
  };
}

/** One line naming the accepted pins of a record — everything a reviewer needs. */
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

type AbortKind = 'deadline' | 'timeout' | 'spawn-error' | 'signal' | 'cap' | 'aborted';

interface ReplayLimits {
  /** Longest a single child may run; the replay deadline may clip it shorter. */
  readonly childTimeoutMs: number;
  /** Whole-replay budget, measured from the start of `replayMatrix` on a monotonic clock. */
  readonly deadlineMs: number;
  readonly capBytes: number;
  /** The test's abort signal: a Vitest timeout or a cancelled run. */
  readonly signal: AbortSignal;
}

interface StdoutComparison {
  readonly comparable: boolean;
  readonly reason: string;
  /** Exactly which bytes the digest covers; a partial digest is never called complete. */
  readonly scope: 'normalised-retained' | 'raw-retained';
  readonly length: number;
  readonly sha256: string;
}

function compareStdout(record: RunRecord, outcome: RunOutcome): StdoutComparison {
  const comparison = comparisonBytes(record.format, outcome.stdout.retained, PACKAGE_VERSION);
  if (!comparison.ok) {
    return {
      comparable: false,
      reason: comparison.reason,
      scope: 'raw-retained',
      length: outcome.stdout.retainedLen,
      sha256: outcome.stdout.digest,
    };
  }
  return {
    comparable: true,
    reason: '',
    scope:
      record.format === 'json' && outcome.stdout.retainedLen > 0
        ? 'normalised-retained'
        : 'raw-retained',
    length: comparison.bytes.byteLength,
    sha256: sha256Hex(comparison.bytes),
  };
}

interface Inspection {
  readonly problems: readonly string[];
  /** Expected pins, observed capture, digest scopes and the comparison bytes, on one line. */
  readonly evidence: string;
}

/**
 * Compare one outcome with its pins and render the evidence line.
 *
 * A normalisation failure is an ordinary mismatch: it is collected and the replay continues.
 * Abnormal endings are recognised by `abnormalKind` and abort the replay; their evidence is the
 * same line, with every captured field, so the abort names what was actually observed.
 */
function inspectRun(record: RunRecord, outcome: RunOutcome, deadlineReached: boolean): Inspection {
  const comparison = compareStdout(record, outcome);
  const problems: string[] = [];

  if (outcome.code !== record.exit) {
    problems.push(
      `exit ${outcome.code === null ? 'null' : String(outcome.code)} != ${String(record.exit)}`,
    );
  }
  if (
    outcome.stderr.receivedLen !== record.stderr.len ||
    outcome.stderr.digest !== record.stderr.sha256
  ) {
    problems.push(
      `stderr ${String(outcome.stderr.receivedLen)}B/${outcome.stderr.digest} != ` +
        `${String(record.stderr.len)}B/${record.stderr.sha256}`,
    );
  }
  if (!comparison.comparable) {
    problems.push(`stdout is not a comparable listing envelope: ${comparison.reason}`);
  } else if (
    comparison.length !== record.stdout.len ||
    comparison.sha256 !== record.stdout.sha256
  ) {
    problems.push(
      `stdout ${String(comparison.length)}B/${comparison.sha256} != ` +
        `${String(record.stdout.len)}B/${record.stdout.sha256}`,
    );
  }

  const stdoutScope =
    outcome.stdout.receivedLen > outcome.stdout.retainedLen ? 'retained-bytes' : 'all-received';
  const evidence = [
    describeRecord(record),
    `observed exit=${outcome.code === null ? 'null' : String(outcome.code)}`,
    `signal=${outcome.signal ?? 'null'}`,
    `timedOut=${String(outcome.timedOut)}`,
    `aborted=${String(outcome.aborted)}`,
    `deadlineReached=${String(deadlineReached)}`,
    `capped=${String(outcome.capped)}`,
    `spawnError=${outcome.spawnError === null ? 'null' : JSON.stringify(outcome.spawnError)}`,
    `stdout received=${String(outcome.stdout.receivedLen)}B retained=${String(outcome.stdout.retainedLen)}B digestScope=${stdoutScope}=${outcome.stdout.digest}`,
    `stderr received=${String(outcome.stderr.receivedLen)}B digestScope=all-received=${outcome.stderr.digest}`,
    comparison.comparable
      ? `stdout comparison=${comparison.scope} ${String(comparison.length)}B/${comparison.sha256}`
      : `stdout comparison unavailable (${comparison.reason})`,
  ].join(' ');
  return { problems, evidence };
}

/** The abnormal endings that stop the replay; ordinary mismatches are not among them. */
function abnormalKind(outcome: RunOutcome, deadlineReached: boolean): AbortKind | null {
  if (outcome.spawnError !== null) return 'spawn-error';
  if (outcome.aborted) return 'aborted';
  if (outcome.capped) return 'cap';
  if (outcome.timedOut) return deadlineReached ? 'deadline' : 'timeout';
  if (outcome.signal !== null) return 'signal';
  return null;
}

interface ReplayStep {
  readonly record: RunRecord;
  readonly outcome: RunOutcome;
  /** Ordinary mismatch findings; empty for runs that also ended abnormally. */
  readonly problems: readonly string[];
  /** True when this child's timeout came from the replay deadline, not the per-child limit. */
  readonly deadlineReached: boolean;
}

interface ReplayAbort {
  readonly kind: AbortKind;
  /** The run that ended abnormally, or the first run that was never started. */
  readonly record: RunRecord;
  readonly outcome: RunOutcome | null;
  readonly deadlineReached: boolean;
  /** Runs started and counted in `steps`, including the abnormal one if it ran. */
  readonly startedRuns: number;
  readonly elapsedMs: number;
  readonly message: string;
}

interface ReplayResult {
  readonly steps: readonly ReplayStep[];
  readonly failures: readonly string[];
  readonly abort: ReplayAbort | null;
  readonly elapsedMs: number;
}

/**
 * Replay the fixed matrix sequentially, one child at a time, under a monotonic deadline.
 *
 * Before every run the remaining budget is checked; a spent deadline or an aborted test signal
 * stops the loop without spawning. Each child's timeout is clipped to the remaining budget, so the
 * replay cannot outlive the deadline even if every child hangs. An abnormal end aborts the whole
 * replay at once: `runCli` has already killed the child and awaited its `close` before it resolved,
 * no further run is spawned, and the caller's `finally` removes the staging root. Failures are
 * otherwise collected, so one replay names every ordinary regression candidate.
 */
async function replayMatrix(
  records: readonly RunRecord[],
  staging: Staging,
  limits: ReplayLimits,
): Promise<ReplayResult> {
  const startedAt = performance.now();
  const deadlineAt = startedAt + limits.deadlineMs;
  const steps: ReplayStep[] = [];
  const failures: string[] = [];
  let abort: ReplayAbort | null = null;

  for (const record of records) {
    const remaining = deadlineAt - performance.now();
    const elapsedMs = performance.now() - startedAt;

    if (limits.signal.aborted) {
      abort = {
        kind: 'aborted',
        record,
        outcome: null,
        deadlineReached: remaining <= 0,
        startedRuns: steps.length,
        elapsedMs,
        message: `replay aborted by the test signal after ${String(steps.length)} run(s); ${describeRecord(record)} and the rest of the matrix were not started`,
      };
      break;
    }
    if (remaining <= 0) {
      abort = {
        kind: 'deadline',
        record,
        outcome: null,
        deadlineReached: true,
        startedRuns: steps.length,
        elapsedMs,
        message: `replay deadline of ${String(limits.deadlineMs)} ms reached after ${String(steps.length)} run(s); ${describeRecord(record)} and the rest of the matrix were not started`,
      };
      break;
    }

    const fixture = staging.fixtures.get(record.id);
    if (fixture === undefined) throw new Error(`${record.id} was not staged`);

    // The deadline clips the per-child limit, so no child can outlive the replay budget.
    const deadlineReached = remaining <= limits.childTimeoutMs;
    const timeoutMs = Math.min(limits.childTimeoutMs, remaining);
    // cwd is the staging directory: the record's argv operand is relative to it.
    const outcome = await runCli(record.argv, fixture.directory, {
      timeoutMs,
      capBytes: limits.capBytes,
      signal: limits.signal,
    });

    const inspection = inspectRun(record, outcome, deadlineReached);
    const kind = abnormalKind(outcome, deadlineReached);
    steps.push({
      record,
      outcome,
      problems: kind === null ? inspection.problems : [],
      deadlineReached,
    });

    if (kind !== null) {
      abort = {
        kind,
        record,
        outcome,
        deadlineReached,
        startedRuns: steps.length,
        elapsedMs: performance.now() - startedAt,
        message: `${inspection.evidence} :: abnormal end (${kind}); replay stopped after ${String(steps.length)} run(s)`,
      };
      break;
    }

    if (inspection.problems.length > 0) {
      failures.push(`${inspection.evidence} :: ${inspection.problems.join('; ')}`);
    }
  }

  if (abort !== null) failures.push(abort.message);
  return { steps, failures, abort, elapsedMs: performance.now() - startedAt };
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
    'replays all runs against the baseline bytes within the deadline',
    async ({ signal }) => {
      const records = loadBaseline();
      const staging = stageFixtures(records);
      try {
        const result = await replayMatrix(records, staging, {
          childTimeoutMs: CHILD_TIMEOUT_MS,
          deadlineMs: FENCE_DEADLINE_MS,
          capBytes: CAP_BYTES,
          signal,
        });
        expect(result.abort).toBeNull();
        expect(result.failures).toEqual([]);
        expect(result.steps).toHaveLength(EXPECTED_RUNS);
        expect(result.elapsedMs).toBeLessThan(FENCE_DEADLINE_MS);
      } finally {
        // Runs after the inner deadline settles, so the outer timeout only has to cover cleanup.
        staging.cleanup();
      }
    },
    OUTER_TEST_TIMEOUT_MS,
  );
});

describe('normalisation — only the top-level tool.version value is rewritten', () => {
  /** Hand-written head of a JSON listing envelope, up to (not including) the version value. */
  const HAND_HEAD = `${ENVELOPE_PREFIX}0.1.0${TOOL_PREFIX}`;
  const HAND_TAIL = '"},"command":"tables","status":"ok"}\n';

  function handWrittenListing(version: string, tail: string = HAND_TAIL): Buffer {
    return Buffer.from(`${HAND_HEAD}${version}${tail}`, 'utf8');
  }

  function handWrittenExpected(tail: string = HAND_TAIL): Buffer {
    return handWrittenListing(TOOL_VERSION_MARKER, tail);
  }

  /** Byte offset where the version value starts in a hand-written line. */
  const VALUE_AT = Buffer.byteLength(HAND_HEAD, 'utf8');

  it('normalises the top-level tool.version value to the marker form', () => {
    const raw = handWrittenListing(PACKAGE_VERSION);
    const expected = handWrittenExpected();
    const result = normalizeJsonStdout(raw, PACKAGE_VERSION);
    expect(result.ok).toBe(true);
    expect(normalizedBytes(result).equals(expected)).toBe(true);
    expect(sha256Hex(normalizedBytes(result))).toBe(sha256Hex(expected));
  });

  it('fails when the tool object has no version member', () => {
    const raw = Buffer.from(
      '{"contractVersion":"0.1.0","tool":{"name":"@j1nn0/a5er-cli"},"command":"tables"}\n',
      'utf8',
    );
    const result = normalizeJsonStdout(raw, PACKAGE_VERSION);
    if (result.ok) throw new Error('normalised a document without a tool.version member');
    expect(result.reason).toContain('tool object prefix');
  });

  it('fails when the document has no tool member at all', () => {
    const raw = Buffer.from(
      '{"contractVersion":"0.1.0","command":"tables","status":"ok"}\n',
      'utf8',
    );
    const result = normalizeJsonStdout(raw, PACKAGE_VERSION);
    if (result.ok) throw new Error('normalised a document without a tool member');
    expect(result.reason).toContain('tool object prefix');
  });

  it('fails when the version value differs from the expected version', () => {
    // Differs from PACKAGE_VERSION by construction, so a future manifest bump cannot make this
    // line accidentally match the expectation it is meant to fail.
    const foreignVersion = `${PACKAGE_VERSION}-foreign`;
    const result = normalizeJsonStdout(handWrittenListing(foreignVersion), PACKAGE_VERSION);
    if (result.ok) throw new Error('normalised a foreign version value');
    expect(result.reason).toContain('not the expected version');
  });

  it('fails on a second version member inside the tool object', () => {
    const raw = Buffer.from(
      `${HAND_HEAD}${PACKAGE_VERSION}","version":"${PACKAGE_VERSION}"},"command":"tables"}\n`,
      'utf8',
    );
    const result = normalizeJsonStdout(raw, PACKAGE_VERSION);
    if (result.ok) throw new Error('normalised a tool object with two version members');
    expect(result.reason).toContain('does not close directly after');
  });

  it('fails when the expected version appears only in another object', () => {
    const raw = Buffer.from(
      `${ENVELOPE_PREFIX}0.1.0","tool":{"name":"@j1nn0/a5er-cli"},` +
        `"data":{"version":"${PACKAGE_VERSION}"},"command":"tables"}\n`,
      'utf8',
    );
    const result = normalizeJsonStdout(raw, PACKAGE_VERSION);
    if (result.ok) throw new Error('normalised a document whose tool has no version member');
    expect(result.reason).toContain('tool object prefix');
  });

  it('leaves an escaped data value untouched while the tool value is normalised', () => {
    const tail = `"},"tables":[{"comment":"\\"version\\":\\"${PACKAGE_VERSION}\\""}],"command":"tables"}\n`;
    const result = normalizeJsonStdout(handWrittenListing(PACKAGE_VERSION, tail), PACKAGE_VERSION);
    expect(result.ok).toBe(true);
    expect(normalizedBytes(result).equals(handWrittenExpected(tail))).toBe(true);
  });

  it('leaves an unescaped version token in another object byte-for-byte untouched', () => {
    const tail = `"},"data":{"version":"${PACKAGE_VERSION}"},"command":"tables"}\n`;
    const result = normalizeJsonStdout(handWrittenListing(PACKAGE_VERSION, tail), PACKAGE_VERSION);
    expect(result.ok).toBe(true);
    expect(normalizedBytes(result).equals(handWrittenExpected(tail))).toBe(true);
    // The data token is still there, verbatim.
    expect(
      normalizedBytes(result).includes(
        Buffer.from(`"data":{"version":"${PACKAGE_VERSION}"}`, 'utf8'),
      ),
    ).toBe(true);
  });

  it('preserves a marker collision in data and still normalises the tool value', () => {
    const tail = `"},"data":"${TOOL_VERSION_MARKER}","command":"tables"}\n`;
    const result = normalizeJsonStdout(handWrittenListing(PACKAGE_VERSION, tail), PACKAGE_VERSION);
    expect(result.ok).toBe(true);
    const normalized = normalizedBytes(result);
    expect(normalized.equals(handWrittenExpected(tail))).toBe(true);
    expect(sha256Hex(normalized)).toBe(sha256Hex(handWrittenExpected(tail)));
  });

  it('keeps a one-byte difference elsewhere in the JSON line detectable', () => {
    const tailA = '"},"tables":[{"name":"alpha"}],"command":"tables"}\n';
    const tailB = '"},"tables":[{"name":"alphb"}],"command":"tables"}\n';
    const normalizedA = normalizedBytes(
      normalizeJsonStdout(handWrittenListing(PACKAGE_VERSION, tailA), PACKAGE_VERSION),
    );
    const normalizedB = normalizedBytes(
      normalizeJsonStdout(handWrittenListing(PACKAGE_VERSION, tailB), PACKAGE_VERSION),
    );
    expect(normalizedA.equals(normalizedB)).toBe(false);
    expect(sha256Hex(normalizedA)).not.toBe(sha256Hex(normalizedB));
  });

  it('passes text and legitimate empty stdout through untouched', () => {
    const text = Buffer.from('ENTITY  alpha\n  COLUMN  id  INTEGER\n', 'utf8');
    const textComparison = comparisonBytes('text', text, PACKAGE_VERSION);
    expect(textComparison.ok).toBe(true);
    expect(normalizedBytes(textComparison).equals(text)).toBe(true);

    const empty = Buffer.alloc(0);
    const emptyComparison = comparisonBytes('json', empty, PACKAGE_VERSION);
    expect(emptyComparison.ok).toBe(true);
    expect(normalizedBytes(emptyComparison).byteLength).toBe(0);
  });

  it('rejects malformed envelopes instead of guessing', () => {
    const wrongKey = Buffer.from(
      `{"contractversion":"0.1.0","tool":{"name":"@j1nn0/a5er-cli","version":"${PACKAGE_VERSION}"}},"command":"tables"}\n`,
      'utf8',
    );
    const wrongName = Buffer.from(
      `{"contractVersion":"0.1.0","tool":{"name":"a5er","version":"${PACKAGE_VERSION}"}},"command":"tables"}\n`,
      'utf8',
    );
    const backslashValue = Buffer.from(
      `${HAND_HEAD}${PACKAGE_VERSION}\\x"},"command":"tables"}\n`,
      'utf8',
    );
    const emptyValue = Buffer.from(`${HAND_HEAD}"},"command":"tables"}\n`, 'utf8');
    const unterminated = Buffer.from(`${HAND_HEAD}${PACKAGE_VERSION}`, 'utf8');
    // The value closes its quote, but a comma follows instead of the tool object's `}`.
    const toolNotClosed = handWrittenListing(PACKAGE_VERSION, '","command":"tables"}\n');

    const cases: readonly (readonly [string, Buffer, string])[] = [
      ['contractVersion key misspelt', wrongKey, 'envelope prefix'],
      ['tool name differs', wrongName, 'tool object prefix'],
      ['value contains a backslash', backslashValue, 'contains a backslash'],
      ['value is empty', emptyValue, 'value is empty'],
      ['value is unterminated', unterminated, 'unterminated'],
      ['tool object does not close', toolNotClosed, 'does not close directly after'],
    ];
    for (const [label, raw, expectedReason] of cases) {
      const result = normalizeJsonStdout(raw, PACKAGE_VERSION);
      if (result.ok) throw new Error(`${label}: normalised a malformed document`);
      expect(result.reason, label).toContain(expectedReason);
    }
  });

  it('normalises any expected version, so a release bump keeps the comparison bytes', () => {
    // The input version is derived from the manifest but differs from it by construction, so this
    // test holds for any future PACKAGE_VERSION and never pins a foreign-version constant.
    const inputVersion = `${PACKAGE_VERSION}-next`;
    const raw = handWrittenListing(inputVersion);
    const expected = handWrittenExpected();

    expect(normalizedBytes(normalizeJsonStdout(raw, inputVersion)).equals(expected)).toBe(true);

    // The same line under the manifest version fails only because the values differ.
    if (inputVersion !== PACKAGE_VERSION) {
      const production = normalizeJsonStdout(raw, PACKAGE_VERSION);
      if (production.ok) throw new Error('normalised a version that is not the expected one');
      expect(production.reason).toContain('not the expected version');
    }

    // The manifest's own line produces the marker bytes, both today and after a bump.
    const manifestLine = handWrittenListing(PACKAGE_VERSION);
    expect(sha256Hex(normalizedBytes(normalizeJsonStdout(manifestLine, PACKAGE_VERSION)))).toBe(
      sha256Hex(expected),
    );
    expect(sha256Hex(expected)).toBe(
      sha256Hex(Buffer.from(`${HAND_HEAD}${TOOL_VERSION_MARKER}${HAND_TAIL}`, 'utf8')),
    );
  });

  it('hashes a value and marker split across chunks exactly as it hashes them whole', () => {
    const raw = handWrittenListing(PACKAGE_VERSION);
    for (const at of [VALUE_AT + 1, VALUE_AT + 2]) {
      expect(digestChunks([raw.subarray(0, at), raw.subarray(at)])).toBe(sha256Hex(raw));
    }

    const normalized = normalizedBytes(normalizeJsonStdout(raw, PACKAGE_VERSION));
    for (const at of [VALUE_AT, VALUE_AT + 3]) {
      expect(digestChunks([normalized.subarray(0, at), normalized.subarray(at)])).toBe(
        sha256Hex(normalized),
      );
    }
  });

  it('normalises the concatenated chunks exactly like the whole line, never per chunk', () => {
    const raw = handWrittenListing(PACKAGE_VERSION);
    const whole = normalizedBytes(normalizeJsonStdout(raw, PACKAGE_VERSION));
    const valueEnd = VALUE_AT + Buffer.byteLength(PACKAGE_VERSION, 'utf8');
    // Mid-value, and exactly across the `"version":"` boundary into the value.
    for (const split of [VALUE_AT, VALUE_AT + 2, valueEnd - 1]) {
      const head = raw.subarray(0, split);
      const tail = raw.subarray(split);

      // Neither piece is a document on its own: the tail does not start with the envelope
      // prefix, so the pipeline is concat-then-normalise, not per-chunk normalisation.
      expect(tail.subarray(0, ENVELOPE_PREFIX_BYTES.length).equals(ENVELOPE_PREFIX_BYTES)).toBe(
        false,
      );
      expect(normalizeJsonStdout(head, PACKAGE_VERSION).ok).toBe(false);
      expect(normalizeJsonStdout(tail, PACKAGE_VERSION).ok).toBe(false);

      // The retained chunks are concatenated exactly as runProcess retains them.
      const concatenated = Buffer.concat([head, tail]);
      expect(concatenated.equals(raw)).toBe(true);
      const result = normalizeJsonStdout(concatenated, PACKAGE_VERSION);
      expect(result.ok).toBe(true);
      expect(normalizedBytes(result).equals(handWrittenExpected())).toBe(true);
      expect(sha256Hex(normalizedBytes(result))).toBe(sha256Hex(whole));
    }
  });

  it('compares a relative source.path as-is, rewriting nothing but the version value', () => {
    const tail = '"},"source":{"path":"fmt-01.a5er"},"command":"tables"}\n';
    const raw = handWrittenListing(PACKAGE_VERSION, tail);
    const normalized = normalizedBytes(normalizeJsonStdout(raw, PACKAGE_VERSION));
    expect(normalized.equals(handWrittenExpected(tail))).toBe(true);
    expect(normalized.subarray(0, VALUE_AT).equals(raw.subarray(0, VALUE_AT))).toBe(true);

    const afterValue = VALUE_AT + Buffer.byteLength(PACKAGE_VERSION, 'utf8');
    expect(
      normalized
        .subarray(VALUE_AT + TOOL_VERSION_MARKER_BYTES.length)
        .equals(raw.subarray(afterValue)),
    ).toBe(true);
  });
});

describe('baseline integrity — the accepted bytes are pinned', () => {
  // The only place the real file is read here; nothing is ever written to it.
  const accepted = readFileSync(BASELINE_PATH);

  function recordIndexes(lines: readonly string[]): readonly number[] {
    return lines.flatMap((line, index) => (line.trim().length === 0 ? [] : [index]));
  }

  function lineAt(lines: readonly string[], index: number): string {
    const line = lines[index];
    if (line === undefined) throw new Error(`baseline line ${String(index)} is missing`);
    return line;
  }

  function mutatedLines(mutate: (lines: string[]) => void): Buffer {
    const lines = accepted.toString('utf8').split('\n');
    mutate(lines);
    return Buffer.from(lines.join('\n'), 'utf8');
  }

  /** Assert the digest check rejects these bytes, naming the expected and the actual digest. */
  function expectRejectedAsTampered(mutated: Buffer, label: string): void {
    const digest = sha256Hex(mutated);
    expect(digest, label).not.toBe(BASELINE_SHA256);
    let message = '';
    try {
      verifyBaselineDigest(mutated);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message.length, label).toBeGreaterThan(0);
    expect(message, label).toContain(BASELINE_SHA256);
    expect(message, label).toContain(digest);
  }

  function countRecords(bytes: Buffer): number {
    return bytes
      .toString('utf8')
      .split('\n')
      .filter((line) => line.trim().length > 0).length;
  }

  it('accepts the reviewed baseline file exactly', () => {
    expect(sha256Hex(accepted)).toBe(BASELINE_SHA256);
    expect(() => verifyBaselineDigest(accepted)).not.toThrow();
  });

  it('rejects a duplicate of one record that replaced another', () => {
    const mutated = mutatedLines((lines) => {
      const indexes = recordIndexes(lines);
      const keep = indexes[0];
      const replaced = indexes[1];
      if (keep === undefined || replaced === undefined) throw new Error('too few records');
      lines[replaced] = lineAt(lines, keep);
    });
    // The count is unchanged: only content moved.
    expect(countRecords(mutated)).toBe(EXPECTED_RUNS);
    expectRejectedAsTampered(mutated, 'duplicate record');
  });

  it('rejects a changed Part B name candidate', () => {
    const mutated = mutatedLines((lines) => {
      const index = lines.findIndex((line) => line.includes('"part":"B"'));
      if (index < 0) throw new Error('no Part B record');
      const line = lineAt(lines, index);
      const match = /"operand":"([^"]+)"/.exec(line);
      const name = match?.[1];
      if (name === undefined) throw new Error('Part B record has no named operand');
      lines[index] = line.replace(`"operand":"${name}"`, `"operand":"${name}x"`);
    });
    expectRejectedAsTampered(mutated, 'Part B name');
  });

  it('rejects a changed Part C and a changed Part D fixed operand', () => {
    for (const part of ['C', 'D'] as const) {
      const mutated = mutatedLines((lines) => {
        const index = lines.findIndex(
          (line) =>
            line.includes(`"part":"${part}"`) && line.includes('"operand":"no_such_object"'),
        );
        if (index < 0) throw new Error(`no Part ${part} record with the fixed operand`);
        const line = lineAt(lines, index);
        lines[index] = line.replace('"operand":"no_such_object"', '"operand":"no_such_objects"');
      });
      expectRejectedAsTampered(mutated, `Part ${part} operand`);
    }
  });

  it('rejects an extra argv element on one record', () => {
    const mutated = mutatedLines((lines) => {
      const index = lines.findIndex((line) => line.trim().length > 0);
      if (index < 0) throw new Error('no records');
      const record = JSON.parse(lineAt(lines, index)) as { argv: string[] };
      record.argv.push('--extra-argument');
      lines[index] = JSON.stringify(record);
    });
    expectRejectedAsTampered(mutated, 'extra argv element');
  });

  it('rejects a single changed exit code with the record count intact', () => {
    const mutated = mutatedLines((lines) => {
      const index = lines.findIndex((line) => line.includes('"exit":0'));
      if (index < 0) throw new Error('no record with exit 0');
      lines[index] = lineAt(lines, index).replace('"exit":0', '"exit":1');
    });
    expect(countRecords(mutated)).toBe(EXPECTED_RUNS);
    expectRejectedAsTampered(mutated, 'changed exit code');
  });
});

describe('bounded execution — deadline, child shutdown and cleanup (M-3)', () => {
  /** Limits for one direct run (not a replay): a per-child timeout, not a matrix deadline. */
  const RUN_LIMITS = { timeoutMs: 20_000, capBytes: CAP_BYTES };

  function tempDir(prefix: string): string {
    return mkdtempSync(join(tmpdir(), prefix));
  }

  /**
   * A plain A5ER document with `entities` entity blocks, written under `os.tmpdir()` only — never
   * under `tests/fixtures/`. It is input data the real CLI reads; the CLI gains no test hook.
   */
  function writeLargeFixture(directory: string, entities: number): string {
    const lines = [
      '# A5:ER FORMAT:21',
      '# A5:ER ENCODING:UTF8',
      '',
      '[Manager]',
      'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
      '',
    ];
    for (let index = 0; index < entities; index += 1) {
      lines.push(
        '[Entity]',
        `PName="e${String(index)}"`,
        `LName="entity_${String(index)}"`,
        'Field="id","id","Serial","NOT NULL",0,"","",$FFFFFFFF,"",""',
        '',
      );
    }
    const path = join(directory, 'large.a5er');
    writeFileSync(path, `${lines.join('\n')}\n`, 'utf8');
    return path;
  }

  it('reaps a healthy real CLI run and matches the accepted pin', async ({ signal }) => {
    const records = loadBaseline();
    const record = records.find(
      (candidate) =>
        candidate.part === 'A' &&
        candidate.id === 'fmt-01' &&
        candidate.command === 'tables' &&
        candidate.format === 'json',
    );
    if (record === undefined) throw new Error('fmt-01 tables json record is missing');
    const staged = stage(record.id);
    try {
      const outcome = await runCli(record.argv, dirname(staged.path), {
        ...RUN_LIMITS,
        signal,
      });
      expect(outcome.code).toBe(record.exit);
      expect(outcome.signal).toBeNull();
      expect(outcome.timedOut).toBe(false);
      expect(outcome.aborted).toBe(false);
      expect(outcome.capped).toBe(false);
      expect(outcome.spawnError).toBeNull();
      expect(outcome.stdout.retainedLen).toBe(outcome.stdout.receivedLen);
      expect(outcome.stdout.receivedLen).toBeGreaterThan(0);
      expect(outcome.stderr.receivedLen).toBe(0);
      expect(inspectRun(record, outcome, false).problems).toEqual([]);
    } finally {
      staged.cleanup();
    }
  });

  it('kills a real CLI run at the child timeout, awaits close, and keeps partial output bounded', async ({
    signal,
  }) => {
    const directory = tempDir('a5er-fence-timeout-');
    try {
      // Output only starts after the parse/serialise phase, so calibrate against a full run first:
      // the timeout is set inside the write phase, where partial bytes must already exist.
      const path = writeLargeFixture(directory, 20_000);
      const spec = ['tables', '--format', 'json', basename(path)];
      const calibration = await runCli(spec, directory, {
        timeoutMs: 60_000,
        capBytes: 64 * 1024 * 1024,
        signal,
      });
      expect(calibration.code).toBe(0);
      expect(calibration.timedOut).toBe(false);
      expect(calibration.stdout.receivedLen).toBeGreaterThan(1024 * 1024);

      // Calibrated at 0.8x the measured full run with only a floor: an upper clamp could let a
      // slow platform finish inside it, observe timedOut=false and fail for the wrong reason.
      const timeoutMs = Math.max(100, Math.floor(calibration.elapsedMs * 0.8));
      const startedAt = performance.now();
      const outcome = await runCli(spec, directory, {
        timeoutMs,
        capBytes: 64 * 1024 * 1024,
        signal,
      });
      const elapsed = performance.now() - startedAt;

      expect(outcome.timedOut).toBe(true);
      // `close` reported the kill: the promise resolved only after the child was gone.
      expect(outcome.signal).toBe('SIGKILL');
      expect(outcome.code).toBeNull();
      expect(outcome.aborted).toBe(false);
      expect(outcome.capped).toBe(false);
      // Partial output, accounted as retained bytes (no cap here, so retained == received).
      expect(outcome.stdout.receivedLen).toBeGreaterThan(0);
      expect(outcome.stdout.retainedLen).toBe(outcome.stdout.receivedLen);
      expect(outcome.stdout.digest).toBe(sha256Hex(outcome.stdout.retained));
      expect(elapsed).toBeLessThan(timeoutMs + 5_000);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 120_000);

  it('stops the replay when the deadline is reached', async ({ signal }) => {
    const records = loadBaseline();
    const staging = stageFixtures(records);
    try {
      // (a) A spent deadline is caught before the first spawn: nothing runs, and the failure says so.
      const expiredStart = performance.now();
      const expired = await replayMatrix(records, staging, {
        childTimeoutMs: 200,
        deadlineMs: 0,
        capBytes: CAP_BYTES,
        signal,
      });
      expect(expired.abort?.kind).toBe('deadline');
      expect(expired.steps).toHaveLength(0);
      expect(expired.failures).toHaveLength(1);
      expect(expired.failures[0]).toContain('deadline of 0 ms reached');
      expect(performance.now() - expiredStart).toBeLessThan(5_000);

      // (b) A deadline shorter than the child timeout clips every child, so the replay stops inside
      // the matrix instead of finishing it.
      const startedAt = performance.now();
      const result = await replayMatrix(records, staging, {
        childTimeoutMs: 200,
        deadlineMs: 120,
        capBytes: CAP_BYTES,
        signal,
      });
      const elapsed = performance.now() - startedAt;
      expect(result.abort?.kind).toBe('deadline');
      expect(result.abort?.deadlineReached).toBe(true);
      expect(result.steps.length).toBeLessThan(EXPECTED_RUNS);
      expect(result.failures).toHaveLength(1);
      // Either the loop stopped before a run, or the deadline-clipped timeout killed one.
      expect(result.failures[0]).toMatch(/deadline of 120 ms reached|abnormal end \(deadline\)/);
      expect(elapsed).toBeLessThan(10_000);
    } finally {
      staging.cleanup();
    }
  }, 30_000);

  it('caps retained stdout and reports the retained digest scope', async ({ signal }) => {
    const directory = tempDir('a5er-fence-cap-');
    try {
      const path = writeLargeFixture(directory, 400);
      const capBytes = 4 * 1024;
      const outcome = await runCli(['tables', '--format', 'json', basename(path)], directory, {
        timeoutMs: 20_000,
        capBytes,
        signal,
      });
      expect(outcome.capped).toBe(true);
      expect(outcome.stdout.capped).toBe(true);
      expect(outcome.stderr.capped).toBe(false);
      expect(outcome.signal).toBe('SIGKILL');
      expect(outcome.stdout.receivedLen).toBeGreaterThan(capBytes);
      expect(outcome.stdout.retainedLen).toBeLessThanOrEqual(capBytes);
      expect(outcome.stdout.retainedLen).toBeLessThan(outcome.stdout.receivedLen);
      expect(outcome.stdout.retained).toHaveLength(outcome.stdout.retainedLen);
      // The digest covers the retained prefix only; it is never the digest of the whole output.
      expect(outcome.stdout.digest).toBe(sha256Hex(outcome.stdout.retained));
      expect(outcome.stderr.receivedLen).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 60_000);

  it('caps stderr while its digest still covers every received byte', async ({ signal }) => {
    const capBytes = 4 * 1024;
    // A synthetic child: the real CLI cannot be made to write 64 KiB to stderr on demand, and the
    // product gains no test hook for it.
    const outcome = await runProcess(
      {
        command: process.execPath,
        args: ['-e', "process.stderr.write('e'.repeat(65536)); setTimeout(() => {}, 200);"],
      },
      tmpdir(),
      {
        timeoutMs: 20_000,
        capBytes,
        signal,
      },
    );
    expect(outcome.capped).toBe(true);
    expect(outcome.stderr.capped).toBe(true);
    expect(outcome.stdout.capped).toBe(false);
    expect(outcome.capped).toBe(true);
    expect(outcome.stderr.receivedLen).toBeGreaterThan(capBytes);
    expect(outcome.stdout.receivedLen).toBe(0);
    // stderr is not buffered, so the digest covers every received byte: recompute it from the
    // known payload and the observed length.
    expect(outcome.stderr.digest).toBe(sha256Hex(Buffer.alloc(outcome.stderr.receivedLen, 0x65)));
  }, 30_000);

  it('settles a failed spawn exactly once without waiting for a close', async ({ signal }) => {
    const missing = join(tmpdir(), `a5er-missing-${String(process.pid)}-${String(Date.now())}`);
    const startedAt = performance.now();
    const outcome = await runProcess({ command: missing, args: [] }, tmpdir(), {
      timeoutMs: 20_000,
      capBytes: CAP_BYTES,
      signal,
    });
    expect(outcome.spawnError).not.toBeNull();
    expect(outcome.spawnError ?? '').toContain('ENOENT');
    expect(outcome.code).toBeNull();
    expect(outcome.signal).toBeNull();
    expect(outcome.timedOut).toBe(false);
    expect(outcome.stdout.receivedLen).toBe(0);
    expect(outcome.stderr.receivedLen).toBe(0);
    // No close event is pending: the promise settles from the spawn error alone.
    expect(performance.now() - startedAt).toBeLessThan(5_000);
  });

  it('reports a child killed by a signal and still cleans up', async ({ signal }) => {
    const outcome = await runProcess(
      {
        command: process.execPath,
        args: ['-e', "setTimeout(() => { process.kill(process.pid, 'SIGKILL'); }, 50);"],
      },
      tmpdir(),
      { timeoutMs: 20_000, capBytes: CAP_BYTES, signal },
    );
    expect(outcome.timedOut).toBe(false);
    expect(outcome.aborted).toBe(false);
    expect(outcome.spawnError).toBeNull();
    if (process.platform === 'win32') {
      // Node approximates SIGKILL with `TerminateProcess` on Windows, and a child that died from
      // it reports `signal === null` with a non-null exit code, so the exit code is the evidence
      // that the child terminated. No skip: the same assertions on cleanup and digest still run,
      // and the two guards below keep this branch from masking a timeout or an abort.
      expect(outcome.signal).toBeNull();
      expect(outcome.code).not.toBeNull();
      expect(outcome.timedOut).toBe(false);
      expect(outcome.aborted).toBe(false);
    } else {
      expect(outcome.signal).toBe('SIGKILL');
      expect(outcome.code).toBeNull();
    }
    expect(sha256Hex(outcome.stdout.retained)).toBe(outcome.stdout.digest);
  });

  it('removes the staging root after an abnormal abort', async ({ signal }) => {
    const records = loadBaseline();
    const staging = stageFixtures(records);
    try {
      const result = await replayMatrix(records, staging, {
        childTimeoutMs: 1,
        deadlineMs: 60_000,
        capBytes: CAP_BYTES,
        signal,
      });
      expect(result.abort).not.toBeNull();
      expect(existsSync(staging.root)).toBe(true);
    } finally {
      staging.cleanup();
    }
    expect(existsSync(staging.root)).toBe(false);
  }, 30_000);

  it('spawns no further run after an abnormal one', async ({ signal }) => {
    const records = loadBaseline();
    const staging = stageFixtures(records);
    const startedAt = performance.now();
    try {
      const result = await replayMatrix(records, staging, {
        // A 1 ms child timeout aborts on the very first run; the matrix has 574.
        childTimeoutMs: 1,
        deadlineMs: 60_000,
        capBytes: CAP_BYTES,
        signal,
      });
      const elapsed = performance.now() - startedAt;
      expect(result.abort?.kind).toBe('timeout');
      expect(result.steps).toHaveLength(1);
      // Exactly one abnormal failure, and its context includes the expected pins.
      expect(result.failures).toHaveLength(1);
      expect(result.failures[0]).toContain('abnormal end (timeout)');
      expect(result.failures[0]).toContain('part=A');
      expect(result.failures[0]).toContain('observed exit=');
      expect(elapsed).toBeLessThan(5_000);
    } finally {
      staging.cleanup();
    }
  }, 30_000);
});
