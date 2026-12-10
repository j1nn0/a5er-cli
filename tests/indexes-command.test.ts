/**
 * `tests/indexes-command.test.ts` — the **dark** `indexes` command module
 * (`docs/proposals/indexes-command.md` §5, §5.1, §5.2, §9.2, §10.1, §14 WU-5).
 *
 * `src/indexes-command.ts` is a fourth sibling of `tables`/`columns`/`relations` with two deliberate
 * deviations: the pipeline option is **required** (there is no `indexes` budget while the command is
 * dark, §10.2 item 3) and the whole-diagram arm — no name operand — is a **success** (`all`), not a
 * question. Every case below reaches the module **in-process** through that seam with either
 * `createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)` (the existing profile) or a controlled pipeline
 * returning a hand-built integration; nothing here spawns a CLI, registers a command or reads a real
 * `<entity>` operand from argv. The writer's own state machine is pinned by
 * `tests/io-stdout.test.ts`; what this file adds is the command wiring: which phase decides the code,
 * what reaches stdout and stderr, and that it never writes anything the phases did not produce.
 *
 * **Where the expectations come from.** The registered fixtures' bytes, the inline documents written
 * by this file, and §7/§8/§9.2's rules. A whole text block below is hand-derived from the fixture text
 * (line numbers are the fixture's own) and from the note rules of §7.5; the `keys`/`lines` counters
 * are the accepted `inspect` counters §11.3 uses as evidence, never the indexes renderer's output. No
 * expectation is a recorded run of the command under test.
 *
 * **Confidentiality.** Every document here is synthetic and written to an OS temp directory; nothing
 * is committed, logged or copied into an expectation. The one argv-derived string (§5.2's echo, T-43b)
 * is user text, and it is named as such where it is used.
 */

import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RESOURCE_BUDGETS } from '../src/budget/index.js';
import type { Diagnostic, Severity, SourceStageCode } from '../src/diagnostics/diagnostic.js';
import { emit } from '../src/diagnostics/diagnostic.js';
import type { IndexesCommandOptions } from '../src/indexes-command.js';
import { readIndexesOperands, runIndexesCommand } from '../src/indexes-command.js';
import { DEFAULT_LIMITS } from '../src/io/limits.js';
import type { OutputStream, WriteOutcome } from '../src/io/stdout.js';
import {
  CANNOT_WRITE_PREFIX,
  DIAGNOSTICS_GENERATION_FAILED_LINE,
  EARLY_CLOSE_LINE,
  OUTPUT_GENERATION_FAILED_LINE,
} from '../src/io/stdout.js';
import type { JsonIndexesEnvelope } from '../src/json/index.js';
import { strictReplacer } from '../src/json/serialize.js';
import type { IntegrationPipeline } from '../src/pipeline.js';
import { createPipeline } from '../src/pipeline.js';
import type { IntegrationInput, LoadedIntegrationInput } from '../src/validate/index.js';
import { integrate } from '../src/validate/index.js';
import { buildIndexesEnvelope } from '../src/view/index.js';
import type { ClassifiedSection } from '../src/schema/registry.js';
import { stage } from './helpers/stage.js';

/* ── the two streams: one that accepts immediately, one the test drives ───────────────────────── */

/** A stream that accepts every chunk at once; the accepted path needs no ordering knobs. */
class InstantStream implements OutputStream {
  readonly chunks: string[] = [];
  errored: Error | null = null;
  destroyed = false;

  write(chunk: string, callback: (error?: Error | null) => void): boolean {
    this.chunks.push(chunk);
    callback();
    return true;
  }

  once(): unknown {
    return undefined;
  }

  on(): unknown {
    return undefined;
  }

  off(): unknown {
    return undefined;
  }
}

/** What one `write()` call does: return a value, throw, or emit an `'error'` from inside. */
interface WriteBehaviour {
  readonly returns?: boolean;
  readonly throws?: Error;
  readonly emitsError?: Error;
}

/**
 * The deterministic stream `tests/io-stdout.test.ts` uses, in the reduced form the command needs.
 *
 * `write()` records the chunk and holds the callback until the test completes it, so a case can
 * choose every event order; there is no timer and no real pipe. `errored`/`destroyed` are plain
 * fields so a case can start from the "already closed" state.
 */
class ControlledWritable extends EventEmitter implements OutputStream {
  readonly chunks: string[] = [];
  readonly #callbacks: ((error?: Error | null) => void)[] = [];
  readonly #behaviours: WriteBehaviour[] = [];
  #default: WriteBehaviour = { returns: true };
  errored: Error | null = null;
  destroyed = false;

  write(chunk: string, callback: (error?: Error | null) => void): boolean {
    this.chunks.push(chunk);
    const index = this.#callbacks.length;
    this.#callbacks.push(callback);
    const behaviour = this.#behaviours[index] ?? this.#default;

    if (behaviour.emitsError !== undefined) this.emit('error', behaviour.emitsError);
    if (behaviour.throws !== undefined) throw behaviour.throws;
    return behaviour.returns ?? true;
  }

  /** Choose what the next write(s) do, in order; anything past the list accepts. */
  behave(...behaviours: readonly WriteBehaviour[]): void {
    this.#behaviours.push(...behaviours);
  }

  /** Call the `index`-th write's callback, optionally with an error. */
  complete(index: number, error?: Error): void {
    const callback = this.#callbacks[index];
    if (callback === undefined) throw new Error(`no callback at ${String(index)}`);
    callback(error ?? null);
  }
}

/** An error with a `code`, the shape the writer's classifier reads. */
function codedError(code: string): Error {
  return Object.assign(new Error(`simulated ${code}`), { code });
}

/* ── inline synthetic documents: this file writes them, nothing is registered ─────────────────── */

const BOM = '\uFEFF';

interface InlineDocument {
  readonly path: string;
  cleanup(): void;
}

/** Write one synthetic `.a5er` into a throwaway directory under the OS temp dir. */
function stageInline(
  lines: readonly string[],
  options: { readonly bom?: boolean } = {},
): InlineDocument {
  const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-command-'));
  const path = join(directory, 'inline.a5er');
  const prefix = options.bom === false ? '' : BOM;
  writeFileSync(path, `${prefix}${lines.join('\n')}\n`);
  return {
    path,
    cleanup(): void {
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

/** The header every inline document starts with, so line 1 is a comment in each of them. */
const MANAGER_LINES = ['[Manager]', 'PageInfo="Main",3,"A4Landscape","$FFFFFF"'] as const;

/**
 * T-43b's document: file markers `FM_*` in the index name, a column, an option and a field, plus the
 * `error`-severity `V_DUPLICATE_OBJECT_NAME` that `sem-08` raises (two objects share a `PName`), so
 * the no-leak check has a positively non-empty stderr to inspect.
 */
const ARGM_LINES: readonly string[] = [
  '# A5:ER FORMAT:21',
  '',
  ...MANAGER_LINES,
  '',
  '[Entity]',
  'PName="FM_ENTITY"',
  'Field="FM_FIELD","FM_COLUMN","varchar(10)","",,"","",$FFFFFFFF,"",""',
  'IndexInfo="FM_INDEX",1,"FM_COLUMN","FM_OPTION"',
  'Position="Main",100,100',
  '',
  '[View]',
  'PName="FM_ENTITY"',
  'Query="SELECT 1"',
  'Position="Main",400,300',
];

/** One entity that declared `PName=""` (T-19a). */
const EMPTY_NAME_LINES: readonly string[] = [
  '# A5:ER FORMAT:21',
  '',
  ...MANAGER_LINES,
  '',
  '[Entity]',
  'PName=""',
  'Field="ID","id","Serial","NOT NULL",0,"","",$FFFFFFFF,"",""',
  'Position="Main",100,100',
];

/** Two entities that declared `PName=""`, which makes the empty operand ambiguous (T-19a). */
const TWO_EMPTY_NAMES_LINES: readonly string[] = [
  ...EMPTY_NAME_LINES,
  '',
  '[Entity]',
  'PName=""',
  'Field="ID","id","Serial","NOT NULL",0,"","",$FFFFFFFF,"",""',
  'Position="Main",300,100',
];

/**
 * One entity with no `PName` at all and one with a name (T-19b).
 *
 * The nameless entity carries a record, so whole-diagram scope shows its row with `-` in the `ENTITY`
 * cell while no operand can ever select it; `V_MISSING_REQUIRED_KEY` is the expected `error` for the
 * absent identity key on line 6.
 */
const NAMELESS_LINES: readonly string[] = [
  '# A5:ER FORMAT:21',
  '',
  ...MANAGER_LINES,
  '',
  '[Entity]',
  'IndexInfo="ix1",0,"id"',
  'Position="Main",100,100',
  '',
  '[Entity]',
  'PName="named"',
  'IndexInfo="named_ix",0',
  'Position="Main",300,100',
];

/** A document with no object section at all: the "zero entities" exit `0` case (T-33a). */
const NO_ENTITIES_LINES: readonly string[] = ['# A5:ER FORMAT:21', '', ...MANAGER_LINES];

/* ── shared expectations ──────────────────────────────────────────────────────────────────────── */

const SOURCE_LEGEND =
  '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise';
const TEXT_LEGEND =
  '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record';
const NOT_SHOWN_LEGEND =
  '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here';

/** The eight fixed lines of §7.5 that every `ok`/`degraded` document carries before its notes. */
const LEGENDS = [SOURCE_LEGEND, TEXT_LEGEND, NOT_SHOWN_LEGEND, '# unsupported: 0'] as const;

/** The `# diagnostics:` summary plus one group line per `(severity, code)` (§7.5, §7.6). */
function diagnosticsNote(
  total: number,
  [fatal, error, warning, info]: readonly [number, number, number, number],
  groups: readonly (readonly [Severity, string, string, readonly string[]])[],
): string[] {
  return [
    `# diagnostics: ${total} (fatal ${fatal}, error ${error}, warning ${warning}, info ${info})`,
    ...groups.map(
      ([severity, code, message, locations]) =>
        `#   ${severity} ${code}: ${message} (${locations.join(', ')})`,
    ),
  ];
}

/** The completeness note, one line (§7.5). */
function completenessNote(
  sections: readonly [number, number, number, number],
  keys: readonly [number, number, number],
  lines: readonly [number, number, number],
): string {
  return `# completeness: sections ${sections[0]} (parsed ${sections[1]}, preservedRaw ${sections[2]}, unknown ${sections[3]}); keys ${keys[0]} (parsed ${keys[1]}, preservedRaw ${keys[2]}); lines ${lines[0]} (accounted ${lines[1]}, dropped ${lines[2]}); dropped 0`;
}

const OCCURRENCE = (line: number): string => `line ${String(line)}`;
const VIEW_COLUMNS_MESSAGE = 'A view does not store its columns';
const DUPLICATE_PNAME_MESSAGE = 'Two objects declare the same physical name';

/** `txt-01` whole diagram: two canonical records, three entities, two views (§7.6's layout). */
const TXT_01_TEXT =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX       UNIQUENESS  COLUMNS  TEXT',
    '      2    14  users   IndexInfo  primary  users_ix1   non-unique  id       ""',
    '      3    22  orders  IndexInfo  primary  orders_ix1  non-unique  id       ""',
    '# indexes: 2 (IndexInfo 2, Index 0, IndexOption 0)',
    '# entities: 3 (with records 2, without records 1)',
    '# no records: entities in sections 4',
    '# omitted: views and subtypes declare no indexes (view 2, subtype 0)',
    ...LEGENDS,
    ...diagnosticsNote(
      2,
      [0, 0, 0, 2],
      [['info', 'V_VIEW_COLUMNS_UNKNOWN', VIEW_COLUMNS_MESSAGE, [OCCURRENCE(31), OCCURRENCE(36)]]],
    ),
    completenessNote([7, 7, 0, 0], [33, 33, 0], [49, 49, 0]),
  ].join('\n') + '\n';

/** `txt-01` with `audit_log` selected: a record-less entity is a complete, exit-`0` answer (T-06). */
const TXT_01_AUDIT_LOG_TEXT =
  [
    '# status: ok',
    '# object: entity audit_log (section 4, line 26)',
    '# indexes: 0',
    '# omitted: views and subtypes declare no indexes (view 2, subtype 0)',
    ...LEGENDS,
    ...diagnosticsNote(
      2,
      [0, 0, 0, 2],
      [['info', 'V_VIEW_COLUMNS_UNKNOWN', VIEW_COLUMNS_MESSAGE, [OCCURRENCE(31), OCCURRENCE(36)]]],
    ),
    completenessNote([7, 7, 0, 0], [33, 33, 0], [49, 49, 0]),
  ].join('\n') + '\n';

/** The production `tables` profile, injected as §10.2 item 3 says (`indexes` has none of its own). */
const TABLES_PIPELINE: IntegrationPipeline = createPipeline(DEFAULT_RESOURCE_BUDGETS.tables);

/* ── the seam: one in-process invocation, both streams captured ───────────────────────────────── */

interface RunResult {
  readonly code: WriteOutcome | 4;
  readonly stdout: string;
  /**
   * The same bytes, one entry per `write()` the command issued (§7.7 B-3).
   *
   * Test-only visibility into the writer's boundaries: `stdout` is what the stream ended up with,
   * `stdoutChunks` is how it got there. Nothing in the module can see or set it.
   */
  readonly stdoutChunks: readonly string[];
  readonly stderr: string;
  readonly phases: readonly (0 | 1 | 4 | 70)[];
}

/** Run the command with accepting streams and record the Phase A codes in order. */
async function run(options: {
  readonly path: string;
  readonly name?: string | null;
  readonly format?: 'text' | 'json';
  readonly pipeline?: IntegrationPipeline;
}): Promise<RunResult> {
  const stdout = new InstantStream();
  const stderr = new InstantStream();
  const phases: (0 | 1 | 4 | 70)[] = [];
  const code = await runIndexesCommand({
    path: options.path,
    name: options.name ?? null,
    format: options.format ?? 'text',
    stdout,
    stderr,
    pipeline: options.pipeline ?? TABLES_PIPELINE,
    onPhaseACode: (phase) => {
      phases.push(phase);
    },
  });
  return {
    code,
    stdout: stdout.chunks.join(''),
    stdoutChunks: [...stdout.chunks],
    stderr: stderr.chunks.join(''),
    phases,
  };
}

/** Run one staged fixture and always clean it up. */
async function withFixture(id: string, probe: (path: string) => Promise<void>): Promise<void> {
  const staged = stage(id);
  try {
    await probe(staged.path);
  } finally {
    staged.cleanup();
  }
}

/** Run one inline document and always clean it up. */
async function withInline(
  lines: readonly string[],
  probe: (path: string) => Promise<void>,
  options: { readonly bom?: boolean } = {},
): Promise<void> {
  const document = stageInline(lines, options);
  try {
    await probe(document.path);
  } finally {
    document.cleanup();
  }
}

/* ── §5.1 / T-19d: the operands, as a pure function ───────────────────────────────────────────── */

describe('readIndexesOperands — at most one file and one name (§5.1, §5.2, T-19d)', () => {
  it('refuses a missing file operand', () => {
    expect(readIndexesOperands([])).toEqual({
      kind: 'misuse',
      message: 'missing the file operand for indexes',
    });
  });

  it('refuses an empty file operand with the existing sentence', () => {
    expect(readIndexesOperands([''])).toEqual({
      kind: 'misuse',
      message: 'the file operand is empty',
    });
    // The file check comes before the extra-operand check, as it does for `tables` and `columns`.
    expect(readIndexesOperands(['', 'name', 'third'])).toEqual({
      kind: 'misuse',
      message: 'the file operand is empty',
    });
  });

  it('reads one file operand as whole-diagram scope', () => {
    expect(readIndexesOperands(['/tmp/one.a5er'])).toEqual({
      kind: 'ok',
      path: '/tmp/one.a5er',
      name: null,
    });
  });

  it('reads one file and one name', () => {
    expect(readIndexesOperands(['/tmp/one.a5er', 'users'])).toEqual({
      kind: 'ok',
      path: '/tmp/one.a5er',
      name: 'users',
    });
  });

  it('keeps an empty name operand distinguishable from an absent one', () => {
    expect(readIndexesOperands(['/tmp/one.a5er', ''])).toEqual({
      kind: 'ok',
      path: '/tmp/one.a5er',
      name: '',
    });
  });

  it('refuses a third operand and reads no further', () => {
    expect(readIndexesOperands(['/tmp/one.a5er', 'users', 'third.a5er'])).toEqual({
      kind: 'misuse',
      message: 'extra operand "third.a5er"; at most one file and one name are read',
    });
  });

  it('escapes the extra operand with quoteArg so no code point reaches the terminal raw', () => {
    // A quote and a backslash stay escaped; a C0 control becomes `\uXXXX`.
    expect(readIndexesOperands(['/tmp/one.a5er', 'users', 'a"b\\c'])).toEqual({
      kind: 'misuse',
      message: 'extra operand "a\\"b\\\\c"; at most one file and one name are read',
    });
    // LF is already `\n` in the JSON literal; U+0085 is raw there and `quoteArg` escapes it.
    expect(readIndexesOperands(['/tmp/one.a5er', 'users', 'one\ntwo'])).toEqual({
      kind: 'misuse',
      message: 'extra operand "one\\ntwo"; at most one file and one name are read',
    });
    expect(readIndexesOperands(['/tmp/one.a5er', 'users', 'one\u0085two'])).toEqual({
      kind: 'misuse',
      message: 'extra operand "one\\u0085two"; at most one file and one name are read',
    });
  });
});

/* ── dark: no default pipeline, no dispatch, no CLI reference (§10.2 item 3, §14 WU-5) ────────── */

describe('the module is registered (WU-8)', () => {
  it('has no default pipeline: an invocation with none is a Phase A defect, not a read', async () => {
    const stdout = new InstantStream();
    const stderr = new InstantStream();
    // The option is required by the type; this is the runtime answer if a caller omits it anyway.
    const withoutPipeline = {
      path: '/tmp/never-read.a5er',
      name: null,
      format: 'text',
      stdout,
      stderr,
    } as unknown as IndexesCommandOptions;

    const code = await runIndexesCommand(withoutPipeline);

    // A default would have produced a failed read (exit 1) for this path; no default exists.
    expect(code).toBe(70);
    expect(stdout.chunks).toEqual([]);
    expect(stderr.chunks.join('')).toBe(OUTPUT_GENERATION_FAILED_LINE);
  });

  it('is referenced by the command table but not directly by the CLI', () => {
    const source = (relative: string): string =>
      readFileSync(fileURLToPath(new URL(`../src/${relative}`, import.meta.url)), 'utf8');

    // The CLI dispatches only through the table: no direct import or runner in cli.ts.
    expect(source('cli.ts'), 'cli.ts').not.toContain("from './indexes-command.js'");
    expect(source('cli.ts'), 'cli.ts').not.toContain('runIndexesCommand');
    // The table owns the entry and its pipeline.
    expect(source('commands.ts'), 'commands.ts').toContain("from './indexes-command.js'");
    expect(source('commands.ts'), 'commands.ts').toContain('runIndexesCommand');
  });
});

/* ── whole-diagram scope (§5, T-06) ──────────────────────────────────────────────────────────── */

describe('runIndexesCommand — whole diagram (§5)', () => {
  it('lists every entity in file order and prints the notes of §7.5 (txt-01)', async () => {
    await withFixture('txt-01', async (path) => {
      const result = await run({ path });

      expect(result.code).toBe(0);
      expect(result.stdout).toBe(TXT_01_TEXT);
      // The two info diagnostics never reach stderr (§3.6, §7.5).
      expect(result.stderr).toBe('');
      expect(result.phases).toEqual([0]);
    });
  });

  it('emits one envelope with no selected operand in JSON (txt-01)', async () => {
    await withFixture('txt-01', async (path) => {
      const result = await run({ path, format: 'json' });
      const document = JSON.parse(result.stdout) as JsonIndexesEnvelope;

      expect(result.code).toBe(0);
      expect(document.command).toBe('indexes');
      expect(document.status).toBe('ok');
      expect(document.result?.selection).toBeNull();
      // The join key back to `inspect` is the object position, and only entities are listed.
      expect(document.result?.objects).toEqual({ entity: 3, view: 2, subtype: 0 });
      expect(document.result?.entities.map((entity) => entity.sectionIndex)).toEqual([2, 3, 4]);
      expect(document.result?.entities.map((entity) => entity.objectIndex)).toEqual([0, 1, 2]);
      expect(
        document.result?.entities.map((entity) => [entity.pname, entity.indexes.canonical.length]),
      ).toEqual([
        ['users', 1],
        ['orders', 1],
        ['audit_log', 0],
      ]);
      // A record-less entity is a row with three empty arrays, never an absence (§8.2).
      expect(document.result?.entities[2]?.indexes).toEqual({
        canonical: [],
        legacy: [],
        legacyOptions: [],
        primarySource: 'canonical',
      });
      expect(document.result?.summary).toEqual({
        entities: 3,
        withRecords: 2,
        withoutRecords: 1,
        withBothSources: 0,
        records: { canonical: 2, legacy: 0, legacyOptions: 0 },
        unrecognised: {
          records: 0,
          uniquenessUnknown: 0,
          legacyUnrecognised: 0,
          shortIndexInfo: 0,
          longIndexInfo: 0,
        },
      });
      // The shared members are the inspect envelope's, member for member (§8.1, T-29a).
      expect(Object.keys(document)).toEqual([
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
      expect(document.contractVersion).toBe('0.1.0');
    });
  });
});

/* ── selection (§5.2, T-06 exit, T-16, T-18, T-19a, T-19b) ───────────────────────────────────── */

describe('runIndexesCommand — selection (§5.2)', () => {
  it('selects an entity exactly and case-sensitively (T-16)', async () => {
    await withFixture('txt-01', async (path) => {
      const lower = await run({ path, name: 'users' });
      expect(lower.code).toBe(0);
      expect(lower.stdout).toContain('# object: entity users (section 2, line 9)');

      // `USERS` is not `users`: exit 4, empty stdout in both formats, one line (§5.2, §9.2).
      for (const format of ['text', 'json'] as const) {
        const upper = await run({ path, name: 'USERS', format });
        expect(upper.code, format).toBe(4);
        expect(upper.stdout, format).toBe('');
        expect(upper.stderr, format).toBe('a5er: error: no object is named "USERS"\n');
        expect(upper.phases, format).toEqual([4]);
      }
    });
  });

  it('answers a record-less entity with exit 0 and # indexes: 0 (T-06 exit)', async () => {
    await withFixture('txt-01', async (path) => {
      const result = await run({ path, name: 'audit_log' });

      expect(result.code).toBe(0);
      expect(result.stdout).toBe(TXT_01_AUDIT_LOG_TEXT);
      expect(result.stderr).toBe('');

      const json = await run({ path, name: 'audit_log', format: 'json' });
      const document = JSON.parse(json.stdout) as JsonIndexesEnvelope;
      expect(json.code).toBe(0);
      expect(document.result?.selection).toEqual({ name: 'audit_log', sectionIndex: 4 });
      expect(document.result?.entities).toHaveLength(1);
      expect(document.result?.entities[0]?.indexes.canonical).toEqual([]);
      expect(document.result?.entities[0]?.indexes.legacy).toEqual([]);
      expect(document.result?.entities[0]?.indexes.legacyOptions).toEqual([]);
      // A selection prints no `# entities:` note (§7.5).
      const text = await run({ path, name: 'audit_log' });
      expect(text.stdout).not.toContain('# entities:');
    });
  });

  it('writes no document and one exact line for every selection failure (T-18)', async () => {
    const cases: readonly (readonly [fixture: string, name: string, line: string])[] = [
      ['txt-01', 'nope', 'a5er: error: no object is named "nope"\n'],
      // The operand is argv text and may carry a control code point: `quoteArg` states it as
      // `\uXXXX` (lowercase), so the terminal sees the escape rather than the character. The line
      // below is written by hand from that rule, never produced by calling `quoteArg` (§5.2, §7.3).
      ['txt-01', 'AB\u0001C', 'a5er: error: no object is named "AB\\u0001C"\n'],
      [
        'sem-06',
        'view_with_lname',
        'a5er: error: "view_with_lname" is a view (section 2); a view declares no indexes\n',
      ],
      [
        'sem-05',
        'unknown_membership',
        'a5er: error: "unknown_membership" is a subtype (section 3); a subtype declares no indexes\n',
      ],
      ['sem-08', 'twin', 'a5er: error: 2 objects are named "twin"; candidates are sections 2, 3\n'],
    ];

    for (const [fixture, name, line] of cases) {
      await withFixture(fixture, async (path) => {
        for (const format of ['text', 'json'] as const) {
          const result = await run({ path, name, format });
          expect(result.code, `${fixture} "${name}" ${format}`).toBe(4);
          expect(result.stdout, `${fixture} "${name}" ${format}`).toBe('');
          expect(result.stderr, `${fixture} "${name}" ${format}`).toBe(line);
          expect(result.phases, `${fixture} "${name}" ${format}`).toEqual([4]);
          // The escape is in the line, so the raw code point is nowhere on either stream.
          expect(result.stderr.includes('\u0001'), `${fixture} "${name}" ${format}`).toBe(false);
          expect(result.stdout.includes('\u0001'), `${fixture} "${name}" ${format}`).toBe(false);
        }
      });
    }
  });

  it('selects the one object that declared PName="" with the empty operand (T-19a)', async () => {
    await withInline(EMPTY_NAME_LINES, async (path) => {
      const result = await run({ path, name: '' });
      expect(result.code).toBe(0);
      // The empty operand is a name, not an absence: it selects and echoes `""`.
      expect(result.stdout).toContain('# object: entity "" (section 2, line 7)');
      expect(result.stdout).toContain('# indexes: 0');

      const json = await run({ path, name: '', format: 'json' });
      const document = JSON.parse(json.stdout) as JsonIndexesEnvelope;
      expect(document.result?.selection).toEqual({ name: '', sectionIndex: 2 });
      expect(document.result?.entities[0]?.pname).toBe('');
    });
  });

  it('treats two objects that declared PName="" as ambiguous (T-19a)', async () => {
    await withInline(TWO_EMPTY_NAMES_LINES, async (path) => {
      const result = await run({ path, name: '' });

      expect(result.code).toBe(4);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(
        'a5er: error: 2 objects are named ""; candidates are sections 2, 3\n',
      );
    });
  });

  it('lists an entity with no PName but can never select it (T-19b)', async () => {
    await withInline(NAMELESS_LINES, async (path) => {
      const whole = await run({ path });
      expect(whole.code).toBe(0);
      // The nameless entity is a row with `-` in the ENTITY cell; its record is line 7 of section 2.
      expect(whole.stdout).toContain('      2     7  -       IndexInfo');
      expect(whole.stdout).toContain('# entities: 2 (with records 2, without records 0)');

      const json = await run({ path, format: 'json' });
      const document = JSON.parse(json.stdout) as JsonIndexesEnvelope;
      expect(document.result?.entities.map((entity) => entity.pname)).toEqual([null, 'named']);
      expect(document.result?.summary.entities).toBe(2);

      // No operand can name it: the empty operand is `none`, and so is any text.
      for (const name of ['', 'nameless']) {
        const selected = await run({ path, name });
        expect(selected.code, name).toBe(4);
        expect(selected.stdout, name).toBe('');
        expect(selected.stderr, name).toBe(`a5er: error: no object is named "${name}"\n`);
      }
    });
  });
});

/* ── exit codes (§9.2, T-33a, T-33b1, T-33b2, T-33b2b, T-35) ──────────────────────────────────── */

/** The thirteen `E_*` members of `SourceStageCode` are the fatal family (§9.2). */
type FatalCode = Extract<SourceStageCode, `E_${string}`>;

/** The three `D_*` members, which are non-fatal (§9.2). */
type NonFatalCode = Extract<SourceStageCode, `D_${string}`>;

/**
 * Where each fatal code's framing case lives (§11.2 T-33b1).
 *
 * `Record<FatalCode, …>` over the union: a new `E_*` member without a case fails `typecheck`, and a
 * case for a code that is not one fails it too.
 */
const FATAL_FRAMING: Readonly<Record<FatalCode, 'seam' | 'spawn' | 'seam-only'>> = {
  E_IO: 'seam',
  E_NOT_A_FILE: 'seam-only',
  E_EMPTY_INPUT: 'seam',
  E_BINARY_INPUT: 'seam',
  E_TRUNCATED_INPUT: 'seam-only',
  E_LIMIT_BYTES: 'seam-only',
  E_LIMIT_LINES: 'seam-only',
  E_LIMIT_LINE_LENGTH: 'seam-only',
  E_LIMIT_BUDGET: 'seam-only',
  E_UNDECODABLE: 'seam',
  E_CODEC_UNAVAILABLE: 'seam-only',
  E_UNRECOGNIZED_DOCUMENT: 'seam',
  E_FILE_CHANGED_DURING_READ: 'seam-only',
};

/** The messages the shipped table states, so the expected stderr lines are not read from the run. */
const FATAL_MESSAGES: Readonly<Record<FatalCode, string>> = {
  E_IO: 'The input could not be read',
  E_NOT_A_FILE: 'The input is not a regular file',
  E_EMPTY_INPUT: 'The input is empty',
  E_BINARY_INPUT: 'The input is binary and cannot be treated as text',
  E_TRUNCATED_INPUT: 'The input ended before its declared size',
  E_LIMIT_BYTES: 'The input is larger than the byte limit',
  E_LIMIT_LINES: 'The input has more lines than the limit',
  E_LIMIT_LINE_LENGTH: 'The input has a line longer than the limit',
  E_LIMIT_BUDGET: 'The input would need more work than the processing budget allows',
  E_UNDECODABLE: 'No supported encoding decodes the input without loss',
  E_CODEC_UNAVAILABLE: 'A required character encoding is unavailable in this build',
  E_UNRECOGNIZED_DOCUMENT: 'The input contains no recognised section header',
  E_FILE_CHANGED_DURING_READ: 'The input changed while it was being read',
};

/** The `D_*` severities: info, info, warning; none of them is fatal (§9.2). */
const NON_FATAL_SEVERITIES: Readonly<Record<NonFatalCode, Severity>> = {
  D_BOM_MISSING: 'info',
  D_ENCODING_ASSUMED: 'info',
  D_ENCODING_MISMATCH: 'warning',
};

/** One diagnostic for `code`, with the details the pipeline itself would attach. */
function fatalDiagnostic(code: FatalCode): Diagnostic {
  return code === 'E_LIMIT_BUDGET'
    ? emit(code, {
        details: { counter: 'composedColumnsUpperBound', observed: 2, ceiling: 1 },
        construct: 'Source',
      })
    : emit(code);
}

/** The rejected arm exactly as `refusedLoad`/`readSource` build it: fatal diagnostics plus limits. */
function rejectedArm(diagnostics: readonly Diagnostic[]): IntegrationInput {
  return { load: { ok: false, diagnostics, limits: DEFAULT_LIMITS } };
}

/** The failed framing of §9.2, derived from the diagnostics that were injected. */
function failedTextFraming(diagnostics: readonly Diagnostic[]): string {
  const fatal = diagnostics.filter((one) => one.severity === 'fatal');
  const groups = fatal.map((one) => `#   fatal ${one.code}: ${one.message} (file)` as string);
  return (
    [
      '# status: failed',
      '# indexes: none (status failed)',
      '# unsupported: 0',
      `# diagnostics: ${String(fatal.length)} (fatal ${String(fatal.length)}, error 0, warning 0, info 0)`,
      ...groups,
      '# completeness: none (status failed)',
    ].join('\n') + '\n'
  );
}

describe('runIndexesCommand — exit 0 and the non-fatal family (T-33a, T-33b1)', () => {
  it('covers ok, degraded, zero entities and zero records with exit 0', async () => {
    // ok: two canonical records.
    await withFixture('txt-01', async (path) => {
      expect((await run({ path })).code).toBe(0);
    });

    // degraded with an `error` diagnostic: the document is emitted and the line is written, exit 0.
    await withFixture('sem-08', async (path) => {
      const result = await run({ path });
      expect(result.code).toBe(0);
      expect(result.stdout.startsWith('# status: degraded\n')).toBe(true);
      expect(result.stderr).toBe(
        `a5er: error: V_DUPLICATE_OBJECT_NAME: ${DUPLICATE_PNAME_MESSAGE} (line 12)\n`,
      );
    });

    // zero records: the only entity declares none.
    await withFixture('sem-05', async (path) => {
      const result = await run({ path });
      expect(result.code).toBe(0);
      expect(result.stdout).toContain('# indexes: 0');
    });

    // zero entities: no object section at all.
    await withInline(NO_ENTITIES_LINES, async (path) => {
      const result = await run({ path });
      expect(result.code).toBe(0);
      expect(result.stdout).toContain('# entities: 0 (with records 0, without records 0)');
    });
  });

  it('is exhaustive over the fatal family and the non-fatal family (§11.2 T-33b1)', () => {
    const fatal = Object.keys(FATAL_FRAMING).sort();
    const nonFatal = Object.keys(NON_FATAL_SEVERITIES).sort();

    expect(fatal).toHaveLength(13);
    expect(fatal.every((code) => code.startsWith('E_'))).toBe(true);
    expect(nonFatal).toEqual(['D_BOM_MISSING', 'D_ENCODING_ASSUMED', 'D_ENCODING_MISMATCH']);

    for (const code of nonFatal as readonly NonFatalCode[]) {
      const diagnostic = emit(code);
      expect(diagnostic.severity, code).toBe(NON_FATAL_SEVERITIES[code]);
      expect(diagnostic.severity, code).not.toBe('fatal');
    }
  });

  it('never turns a D_* finding into exit 1: a BOM-less document exits 0', async () => {
    await withInline(
      NO_ENTITIES_LINES,
      async (path) => {
        const result = await run({ path });
        const document = JSON.parse(
          (await run({ path, format: 'json' })).stdout,
        ) as JsonIndexesEnvelope;

        expect(result.code).toBe(0);
        // `D_BOM_MISSING` is `info`: it is in the envelope and in the text note, never on stderr.
        expect(result.stderr).toBe('');
        expect(result.stdout).toContain(
          '#   info D_BOM_MISSING: The input has no byte-order mark; UTF-8 without one is tolerated (file)',
        );
        expect(document.diagnostics.map((one) => one.code)).toEqual(['D_BOM_MISSING']);
        expect(document.status).toBe('ok');
      },
      { bom: false },
    );
  });
});

describe('runIndexesCommand — the fatal family (T-33b2, T-33b2b, T-35)', () => {
  it('relays every fatal code once, in order, with the failed framing (T-33b2)', async () => {
    for (const code of Object.keys(FATAL_FRAMING) as readonly FatalCode[]) {
      const diagnostic = fatalDiagnostic(code);
      const pipeline: IntegrationPipeline = () => rejectedArm([diagnostic]);

      for (const format of ['text', 'json'] as const) {
        const result = await run({
          path: '/tmp/never-read.a5er',
          format,
          pipeline,
        });

        expect(result.code, `${code} ${format}`).toBe(1);
        expect(result.phases, `${code} ${format}`).toEqual([1]);
        // Exactly one stderr line per fatal diagnostic, none lost, none repeated.
        expect(result.stderr, `${code} ${format}`).toBe(
          `a5er: fatal: ${code}: ${FATAL_MESSAGES[code]}\n`,
        );

        if (format === 'text') {
          expect(result.stdout, code).toBe(failedTextFraming([diagnostic]));
        } else {
          const document = JSON.parse(result.stdout) as JsonIndexesEnvelope;
          expect(document.status, code).toBe('failed');
          expect(document.source, code).toBeNull();
          expect(document.result, code).toBeNull();
          expect(document.completeness, code).toBeNull();
          expect(document.unsupported, code).toEqual([]);
          // The envelope states the byte limit and the truncation flag only (§8.1).
          expect(document.limits, code).toEqual({
            maxBytes: DEFAULT_LIMITS.maxBytes,
            truncated: code === 'E_TRUNCATED_INPUT',
          });
          expect(
            document.diagnostics.map((one) => one.code),
            code,
          ).toEqual([code]);
          if (code === 'E_LIMIT_BUDGET') {
            expect(document.diagnostics[0]?.details, code).toEqual({
              counter: 'composedColumnsUpperBound',
              observed: 2,
              ceiling: 1,
            });
          }
        }
      }
    }
  });

  it('keeps the order of several fatal diagnostics and writes one line each (T-33b2b)', async () => {
    const truncated = emit('E_TRUNCATED_INPUT');
    const closed = emit('E_IO', {
      details: { path: '/tmp/never-read.a5er', errno: 'EIO', op: 'close' },
      construct: 'Source',
    });
    const empty = emit('E_EMPTY_INPUT');

    const cases: readonly (readonly [string, readonly Diagnostic[]])[] = [
      ['truncated then close', [truncated, closed]],
      ['empty then close', [empty, closed]],
    ];

    for (const [label, diagnostics] of cases) {
      const pipeline: IntegrationPipeline = () => rejectedArm(diagnostics);
      const json = await run({ path: '/tmp/never-read.a5er', format: 'json', pipeline });
      const document = JSON.parse(json.stdout) as JsonIndexesEnvelope;

      expect(json.code, label).toBe(1);
      expect(json.stderr, label).toBe(
        diagnostics.map((one) => `a5er: fatal: ${one.code}: ${one.message}\n`).join(''),
      );
      expect(document.status, label).toBe('failed');
      expect(document.result, label).toBeNull();
      expect(
        document.diagnostics.map((one) => one.code),
        label,
      ).toEqual(diagnostics.map((one) => one.code));
      // The second entry is the close-side `E_IO`, and `details.op` says so.
      expect(document.diagnostics[1]?.details['op'], label).toBe('close');

      const text = await run({ path: '/tmp/never-read.a5er', pipeline });
      const lines = text.stdout.split('\n');
      expect(lines[0] ?? '', label).toBe('# status: failed');
      expect(lines[3] ?? '', label).toBe('# diagnostics: 2 (fatal 2, error 0, warning 0, info 0)');
      // Both codes are named once each, in order, each with the file-level location.
      const [first, second] = diagnostics;
      expect(lines[4] ?? '', label).toBe(`#   fatal ${first?.code}: ${first?.message} (file)`);
      expect(lines[5] ?? '', label).toBe(`#   fatal ${second?.code}: ${second?.message} (file)`);
      expect(text.stdout).toContain('# completeness: none (status failed)');
    }
  });

  it('emits the failed document when a selection cannot be asked (T-35)', async () => {
    const path = join(tmpdir(), 'a5er-indexes-command-absent.a5er');
    const result = await run({ path, name: 'anything' });

    expect(result.code).toBe(1);
    // The failed document is the answer; the operand question never reaches exit 4.
    expect(result.stdout).toContain('# status: failed');
    expect(result.stdout).toContain('# indexes: none (status failed)');
    expect(result.stderr).toBe('a5er: fatal: E_IO: The input could not be read\n');
    expect(result.phases).toEqual([1]);
  });
});

/* ── the writer outcomes, through the command seam (§9.2, T-36a, T-37a, T-38a, T-38b, T-38f) ──── */

/**
 * Start one invocation over the given streams and return the knobs that drive it.
 *
 * The stream a case does not drive accepts immediately, so only the failing side needs a callback.
 * `writeOutput` issues its first stdout write synchronously, so a stream's behaviour must be chosen
 * **before** this call.
 */
function start(
  path: string,
  options: {
    readonly stdout?: OutputStream;
    readonly stderr?: OutputStream;
    readonly format?: 'text' | 'json';
    readonly name?: string | null;
    readonly pipeline?: IntegrationPipeline;
  } = {},
): {
  readonly stdout: OutputStream;
  readonly stderr: OutputStream;
  readonly phases: (0 | 1 | 4 | 70)[];
  readonly done: Promise<WriteOutcome | 4>;
} {
  const stdout = options.stdout ?? new InstantStream();
  const stderr = options.stderr ?? new InstantStream();
  const phases: (0 | 1 | 4 | 70)[] = [];
  const done = runIndexesCommand({
    path,
    name: options.name ?? null,
    format: options.format ?? 'text',
    stdout,
    stderr,
    pipeline: options.pipeline ?? TABLES_PIPELINE,
    onPhaseACode: (phase) => {
      phases.push(phase);
    },
  });
  return { stdout, stderr, phases, done };
}

/** The one diagnostic line `sem-08` produces on stderr (`error` severity only). */
const SEM_08_D_LINE = `a5er: error: V_DUPLICATE_OBJECT_NAME: ${DUPLICATE_PNAME_MESSAGE} (line 12)\n`;

describe('runIndexesCommand — stdout EPIPE keeps the read code and still writes D (T-36a, T-38h)', () => {
  it('keeps 0 for a degraded document with an error-severity diagnostic', async () => {
    await withFixture('sem-08', async (path) => {
      const stdout = new ControlledWritable();
      const stderr = new InstantStream();
      const harness = start(path, { stdout, stderr });

      // The first write's callback reports the closed reader, exactly as a real pipe does.
      stdout.complete(0, codedError('EPIPE'));

      await expect(harness.done).resolves.toBe(0);
      // The accepted prefix is whatever reached the stream before the pipe closed.
      expect(stdout.chunks.length).toBeGreaterThan(0);
      // `D` is still written and no outcome line is added (§9.2 row 6).
      expect(stderr.chunks.join('')).toBe(SEM_08_D_LINE);
      expect(harness.phases).toEqual([0]);
    });
  });

  it('keeps 1 for a fatal read and writes the fatal line', async () => {
    const path = join(tmpdir(), 'a5er-indexes-command-absent.a5er');
    const stdout = new ControlledWritable();
    const stderr = new InstantStream();
    const harness = start(path, { stdout, stderr });

    stdout.complete(0, codedError('EPIPE'));

    await expect(harness.done).resolves.toBe(1);
    expect(stderr.chunks.join('')).toBe('a5er: fatal: E_IO: The input could not be read\n');
    expect(harness.phases).toEqual([1]);
  });
});

describe('runIndexesCommand — a stdout write failure or an early close exits 74 (T-37a, T-38h)', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['ENOSPC', `${SEM_08_D_LINE}${CANNOT_WRITE_PREFIX}ENOSPC)\n`],
    ['EIO', `${SEM_08_D_LINE}${CANNOT_WRITE_PREFIX}EIO)\n`],
    ['early close', `${SEM_08_D_LINE}${EARLY_CLOSE_LINE}`],
  ];

  for (const [label, expected] of cases) {
    it(`${label}: D first, then exactly one outcome line`, async () => {
      await withFixture('sem-08', async (path) => {
        const stdout = new ControlledWritable();
        const stderr = new InstantStream();
        const harness = start(path, { stdout, stderr });
        if (label === 'early close') {
          stdout.emit('close');
        } else {
          stdout.complete(0, codedError(label));
        }

        await expect(harness.done).resolves.toBe(74);
        expect(stderr.chunks.join('')).toBe(expected);
        expect(stderr.chunks.join('').match(/cannot write to stdout|closed before/g)).toHaveLength(
          1,
        );
      });
    });
  }

  it('a synchronous throw from write() is a write failure too', async () => {
    await withFixture('sem-08', async (path) => {
      const stdout = new ControlledWritable();
      // The behaviour is chosen before the first write, which happens inside `start()`.
      stdout.behave({ throws: codedError('ERR_STREAM_DESTROYED') });
      const stderr = new InstantStream();
      const harness = start(path, { stdout, stderr });

      await expect(harness.done).resolves.toBe(74);
      expect(stderr.chunks.join('')).toBe(
        `${SEM_08_D_LINE}${CANNOT_WRITE_PREFIX}ERR_STREAM_DESTROYED)\n`,
      );
    });
  });
});

describe('runIndexesCommand — Phase A and Phase B defects exit 70 (T-38a, T-38b)', () => {
  it('writes nothing and only the generation line when Phase A throws (T-38a)', async () => {
    const stdout = new InstantStream();
    const stderr = new InstantStream();
    // Record the relative order of the Phase A notification and the first stderr byte.
    const events: string[] = [];
    const write = stderr.write.bind(stderr);
    stderr.write = (chunk, callback): boolean => {
      events.push('stderr-write');
      return write(chunk, callback);
    };

    const code = await runIndexesCommand({
      path: '/tmp/never-read.a5er',
      name: null,
      format: 'text',
      stdout,
      stderr,
      pipeline: () => {
        throw new Error('/secret/path: file text');
      },
      onPhaseACode: (phase) => {
        events.push(`phase-a-${String(phase)}`);
      },
    });

    expect(code).toBe(70);
    expect(stdout.chunks).toEqual([]);
    expect(stderr.chunks.join('')).toBe(OUTPUT_GENERATION_FAILED_LINE);
    // No message, path or stack trace ever reaches stderr.
    expect(stderr.chunks.join('')).not.toContain('/secret/path');
    expect(stderr.chunks.join('')).not.toContain('file text');
    // The code is assigned before the first byte, even on the guard's own write.
    expect(events).toEqual(['phase-a-70', 'stderr-write']);
  });

  it('reports a projection defect inside the Phase B factory as 70 with D + GEN (T-38b)', async () => {
    await withFixture('sem-08', async (path) => {
      // A real loaded integration whose section 2 decoding has no `indexes` member: the decoder
      // produces it for every section, so its absence is a contract violation, not a file property.
      const intact = TABLES_PIPELINE(path) as LoadedIntegrationInput;
      const sections: readonly ClassifiedSection[] = intact.classification.sections;
      const brokenSections = sections.map((section) => {
        if (section.index !== 2) return section;
        const decoded = new Proxy(section.decoded, {
          get(target, key, receiver) {
            if (key === 'indexes') return undefined;
            return Reflect.get(target, key, receiver) as unknown;
          },
        });
        return { ...section, decoded };
      });
      const broken: IntegrationInput = {
        ...intact,
        classification: { ...intact.classification, sections: brokenSections },
      };

      // Phase A integrates: the defect is Phase B's, which is the point of the case.
      expect(() => integrate(broken)).not.toThrow();

      const stdout = new InstantStream();
      const stderr = new InstantStream();
      const phases: (0 | 1 | 4 | 70)[] = [];
      const code = await runIndexesCommand({
        path,
        name: null,
        format: 'text',
        stdout,
        stderr,
        pipeline: () => broken,
        onPhaseACode: (phase) => {
          phases.push(phase);
        },
      });

      expect(code).toBe(70);
      // The factory throws on its first pull, so no chunk was written.
      expect(stdout.chunks).toEqual([]);
      // D first (the document's own error), then the generation-failure line.
      expect(stderr.chunks.join('')).toBe(`${SEM_08_D_LINE}${OUTPUT_GENERATION_FAILED_LINE}`);
      // Phase A reported the read's code before the write, and the exit is the writer's 70.
      expect(phases).toEqual([0]);
    });
  });
});

describe('runIndexesCommand — a failing stderr stream keeps the original code (T-38f)', () => {
  it('does not add a line and does not change exit 0 when stderr errors', async () => {
    await withFixture('sem-08', async (path) => {
      const stderr = new ControlledWritable();
      // The error arrives while the diagnostic line is written; the exit must not move.
      stderr.behave({ returns: true, emitsError: codedError('EPIPE') });
      const harness = start(path, { stderr });

      await expect(harness.done).resolves.toBe(0);
      // The write was attempted once; nothing else was added, and no generation line appeared.
      expect(stderr.chunks.join('')).toBe(SEM_08_D_LINE);
      expect(stderr.chunks.join('')).not.toContain(DIAGNOSTICS_GENERATION_FAILED_LINE);
      expect(harness.phases).toEqual([0]);
    });
  });

  it('keeps the code when the write throws synchronously', async () => {
    await withFixture('sem-08', async (path) => {
      const stderr = new ControlledWritable();
      stderr.behave({ throws: codedError('ENOSPC') });
      const harness = start(path, { stderr });

      await expect(harness.done).resolves.toBe(0);
      expect(stderr.chunks.join('')).toBe(SEM_08_D_LINE);
      expect(stderr.chunks.join('')).not.toContain('cannot write to stdout');
    });
  });
});

/* ── T-25c: the extreme record through the command, on the existing profile ──────────────────── */

/** §7.2's alignment cap: a cell wider than this contributes nothing to its column's width. */
const ALIGN_CAP = 48;

/**
 * One 200,001-character index name and 200,001 **distinct** column names, built per test (§11.2
 * T-25c).
 *
 * The column cell is the names joined by `,` with no space, so it is 1,488,897 characters — far past
 * the 48-cell cap, which therefore contributes nothing to that column's width and is written in full
 * with no padding (§7.2). The names are distinct, so `split(',')` counts them exactly. Nothing here
 * is registered as a fixture and no `GENERATED_BUILDERS` entry exists for it.
 */
const WIDE_COLUMN_NAMES: readonly string[] = Array.from(
  { length: 200_001 },
  (_, index) => `c${String(index)}`,
);
const WIDE_NAME = 'i'.repeat(200_001);
const WIDE_COLUMNS = WIDE_COLUMN_NAMES.join(',');
const WIDE_INDEX_LINE = `IndexInfo="${WIDE_NAME}",0,"${WIDE_COLUMNS}",""`;

const WIDE_LINES: readonly string[] = [
  '# A5:ER FORMAT:21',
  '',
  ...MANAGER_LINES,
  '',
  '[Entity]',
  'PName="wide"',
  WIDE_INDEX_LINE,
  'Position="Main",100,100',
];

/** `text` right-aligned in `width` cells — §7.2's numeric columns (`SECTION`, `LINE`). */
function padLeft(text: string, width: number): string {
  return ' '.repeat(Math.max(0, width - text.length)) + text;
}

/** `text` left-aligned in `width` cells — §7.2's name and fixed-vocabulary columns. */
function padRight(text: string, width: number): string {
  return text + ' '.repeat(Math.max(0, width - text.length));
}

/**
 * What one cell contributes to its column's width (§7.2).
 *
 * This document is ASCII, so a code unit is a display cell here; `pname`/`INDEX`/`COLUMNS` past the
 * cap contribute nothing and are written in full, which is why the two enormous cells leave the
 * header widths at their own lengths.
 */
function alignWidth(rendered: string): number {
  return rendered.length <= ALIGN_CAP ? rendered.length : 0;
}

/**
 * The whole text document of T-25c, hand-derived from §7.1 (line classes and order), §7.2 (the
 * header, the cell order, right/left alignment and the 48-cell cap) and §7.5 (the notes and their
 * print conditions) over the literals above.
 *
 * Nothing here calls `renderIndexesText` or reads the command's output: the widths are numbers
 * computed from the cells' own lengths, and the long cells appear exactly once each, in order.
 */
const WIDE_EXPECTED_TEXT = ((): string => {
  const separator = '  ';
  const widths = {
    section: Math.max('SECTION'.length, '2'.length),
    line: Math.max('LINE'.length, '8'.length),
    entity: Math.max('ENTITY'.length, 'wide'.length),
    source: Math.max('SOURCE'.length, 'IndexInfo'.length),
    role: Math.max('ROLE'.length, 'primary'.length),
    index: Math.max('INDEX'.length, alignWidth(WIDE_NAME)),
    uniqueness: Math.max('UNIQUENESS'.length, 'non-unique'.length),
    columns: Math.max('COLUMNS'.length, alignWidth(WIDE_COLUMNS)),
  };
  const header = [
    padRight('SECTION', widths.section),
    padRight('LINE', widths.line),
    padRight('ENTITY', widths.entity),
    padRight('SOURCE', widths.source),
    padRight('ROLE', widths.role),
    padRight('INDEX', widths.index),
    padRight('UNIQUENESS', widths.uniqueness),
    padRight('COLUMNS', widths.columns),
    // `TEXT` is last and never padded (§7.2).
    'TEXT',
  ].join(separator);
  // A cell past the cap is written in full with no padding, so the two long cells go in whole.
  const row = [
    padLeft('2', widths.section),
    padLeft('8', widths.line),
    padRight('wide', widths.entity),
    padRight('IndexInfo', widths.source),
    padRight('primary', widths.role),
    WIDE_NAME,
    padRight('non-unique', widths.uniqueness),
    WIDE_COLUMNS,
    '""',
  ].join(separator);

  return (
    [
      '# status: ok',
      header,
      row,
      '# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)',
      '# entities: 1 (with records 1, without records 0)',
      '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
      SOURCE_LEGEND,
      TEXT_LEGEND,
      NOT_SHOWN_LEGEND,
      '# unsupported: 0',
      '# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)',
      // Four key lines: `PageInfo`, `PName`, `IndexInfo`, `Position`; nine physical lines.
      completenessNote([2, 2, 0, 0], [4, 4, 0], [9, 9, 0]),
    ].join('\n') + '\n'
  );
})();

describe('runIndexesCommand — a 200,001-character name and 200,001 columns (T-25c)', () => {
  it('admits the document on the existing tables profile and streams it within the chunk bound', async () => {
    // The shape this case is about, asserted before the run: characters and names, not records.
    expect(WIDE_NAME).toHaveLength(200_001);
    expect(WIDE_COLUMN_NAMES).toHaveLength(200_001);
    expect(WIDE_COLUMNS.split(',')).toHaveLength(200_001);
    expect(WIDE_COLUMNS).toHaveLength(1_488_897);
    expect(WIDE_INDEX_LINE.length).toBeGreaterThan(1_600_000);

    await withInline(WIDE_LINES, async (path) => {
      // The input stays inside every established ceiling (§10.2): 64 MiB bytes, 4,194,304 code
      // units per line, 2,000,000 lines. Nothing here relaxes a ceiling or a source limit.
      const bytes = readFileSync(path);
      expect(bytes.byteLength).toBe(1_689_040);
      expect(WIDE_INDEX_LINE.length).toBe(1_688_918);
      expect(WIDE_INDEX_LINE.length).toBeLessThan(DEFAULT_LIMITS.maxLineLength);
      expect(WIDE_LINES).toHaveLength(9);

      // ── JSON: the encoder's own contract (§11.2 T-25a) plus the record field by field ───────
      const input = TABLES_PIPELINE(path);
      const integration = integrate(input);
      const document = buildIndexesEnvelope(input, integration, { path });

      const pipeline: IntegrationPipeline = TABLES_PIPELINE;
      const json = await run({ path, format: 'json', pipeline });
      expect(json.code).toBe(0);
      expect(json.stderr).toBe('');
      expect(json.stdout).toBe(`${JSON.stringify(document, strictReplacer)}\n`);

      const parsed = JSON.parse(json.stdout) as JsonIndexesEnvelope;
      const record = parsed.result?.entities[0]?.indexes.canonical[0];
      expect(record?.name.value).toHaveLength(200_001);
      expect(record?.name.value).toBe(WIDE_NAME);
      // Every column, in declared order — not just the two ends of the list.
      expect(record?.columns).toHaveLength(200_001);
      expect(record?.columns.map((column) => column.value)).toEqual([...WIDE_COLUMN_NAMES]);

      // The boundaries the writer really used: several writes, each inside the 262,144 bound.
      expect(json.stdoutChunks.length).toBeGreaterThan(1);
      for (const chunk of json.stdoutChunks) expect(chunk.length).toBeLessThan(262_144);
      expect(json.stdoutChunks.join('')).toBe(json.stdout);

      // ── text: the whole document, byte for byte, then the same write boundaries ─────────────
      const text = await run({ path, pipeline });
      expect(text.code).toBe(0);
      expect(text.stderr).toBe('');
      expect(text.stdout).toBe(WIDE_EXPECTED_TEXT);
      expect(text.stdout.endsWith('dropped 0\n')).toBe(true);

      expect(text.stdoutChunks.length).toBeGreaterThan(1);
      for (const chunk of text.stdoutChunks) expect(chunk.length).toBeLessThan(262_144);
      expect(text.stdoutChunks.join('')).toBe(text.stdout);
      // Exactly one data row, and the long cells are whole inside it rather than truncated.
      // The prefix is §7.2's alignment over the fixture text: section 2 in 7 cells, the record's
      // key line 8 in 4 cells, `wide` in 6.
      const rows = text.stdout
        .split('\n')
        .filter((line) => line.startsWith('      2     8  wide    '));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain(WIDE_NAME);
      expect(rows[0]).toContain(WIDE_COLUMNS);
    });
  }, 120_000);
});

/* ── T-43b: the argv echo is not file text ───────────────────────────────────────────────────── */

describe('runIndexesCommand — the operand echo is argv text (T-43b)', () => {
  it('prints the operand escaped and none of the file’s FM_ markers', async () => {
    await withInline(ARGM_LINES, async (path) => {
      // The document is degraded on purpose: an `error` diagnostic exists, so a leak into stderr
      // would be visible if the selection failure ever wrote the document.
      const whole = await run({ path });
      expect(whole.code).toBe(0);
      expect(whole.stdout).toContain('FM_INDEX');
      expect(whole.stderr).toBe(
        `a5er: error: V_DUPLICATE_OBJECT_NAME: ${DUPLICATE_PNAME_MESSAGE} (line 13)\n`,
      );

      for (const format of ['text', 'json'] as const) {
        const result = await run({ path, name: 'ARGM_x', format });
        expect(result.code, format).toBe(4);
        expect(result.stdout, format).toBe('');
        // Exactly the operand line: not the duplicate-name line, not GEN, not a file marker.
        expect(result.stderr, format).toBe('a5er: error: no object is named "ARGM_x"\n');
        expect(result.stderr, format).not.toContain('FM_');
      }
    });
  });
});
