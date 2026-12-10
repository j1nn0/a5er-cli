/**
 * `tests/commands-table.test.ts` — the in-process command table (§10.2 item 2, WU-1).
 *
 * `src/commands.ts` is the part of dispatch a test can import: no argv parsing, no `process`, no
 * I/O. These cases assert exactly what the proposal gives it:
 *
 * - `resolveCommand(n) === COMMAND_TABLE[n]` for every entry, and the table and its entries frozen;
 * - a copied entry still runs the original closure, and `execute` takes no `pipeline`, so copying or
 *   rebuilding an entry cannot swap the pipeline the command runs on;
 * - an entry built by the factory from a probe budget **refuses and admits according to that
 *   budget** when its own `execute` runs, so `entry.budget` and the pipeline are the same
 *   configuration — and a later mutation of the caller's budget object cannot split them;
 * - the per-command option types are real: `COMMAND_TABLE.columns.execute(…)` and
 *   `resolveCommand('columns').execute(…)` require `name` at the type level (both `@ts-expect-error`
 *   checks below), while `tables` and `relations` require none — and the positive calls compile;
 * - the table lists exactly `tables`, `columns`, `relations` and `indexes`, and
 *   `DEFAULT_RESOURCE_BUDGETS` has exactly its three keys (`envelope`, `tables`, `indexes`).
 *
 * Every document here is a committed synthetic fixture staged as a disposable copy, or a fixture
 * text read through the same staging helper; nothing real, nothing generated.
 */

import { describe, expect, it } from 'vitest';
import type { ResourceBudget } from '../src/budget/index.js';
import { DEFAULT_RESOURCE_BUDGETS } from '../src/budget/index.js';
import { runColumnsCommand } from '../src/columns-command.js';
import type { CommandEntry, CommandRun, ViewCommandName } from '../src/commands.js';
import { COMMAND_TABLE, entry, resolveCommand } from '../src/commands.js';
import type { OutputStream } from '../src/io/stdout.js';
import { runTablesCommand } from '../src/tables-command.js';
import { stage } from './helpers/stage.js';

/** A stream that accepts every chunk at once and records it; no backpressure, no events. */
class CollectingStream implements OutputStream {
  readonly chunks: string[] = [];
  errored: Error | null = null;
  destroyed = false;

  write(chunk: string, callback: (error?: Error | null) => void): boolean {
    this.chunks.push(chunk);
    callback(null);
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

/** `sem-07`'s composed-column bound, counted from the fixture's text: two `[Entity]` × 1. */
const SEM07_COMPOSED = 2 * 1;

/** Let-it-through settings for the counters this probe does not exercise. */
const PERMISSIVE = 1_000_000;

/** One ceiling below `sem-07`'s composed bound: the `tables` profile must refuse the document. */
const PROFILES_BELOW_SEM07: ResourceBudget = {
  profile: 'tables',
  composedColumnsUpperBound: SEM07_COMPOSED - 1,
  relationColumnCountUpperBound: PERMISSIVE,
  entityFieldOccurrences: PERMISSIVE,
  contentLineOccurrences: PERMISSIVE,
};

/** The same profile above every bound: the same document must be admitted. */
const PROFILES_OVER_SEM07: ResourceBudget = {
  profile: 'tables',
  composedColumnsUpperBound: SEM07_COMPOSED,
  relationColumnCountUpperBound: PERMISSIVE,
  entityFieldOccurrences: PERMISSIVE,
  contentLineOccurrences: PERMISSIVE,
};

/** The names the table must have, in declaration order. */
const TABLE_NAMES: readonly ViewCommandName[] = ['tables', 'columns', 'relations', 'indexes'];

/** The probe's runner: the real `tables` runner on whatever pipeline the entry owns. */
const probeRun: CommandRun<'tables'> = (pipeline, options) =>
  runTablesCommand({ ...options, pipeline });

/** A probe entry on a budget the test supplies. */
function probe(budget: ResourceBudget): CommandEntry<'tables'> {
  return entry('tables', probeRun, budget);
}

/**
 * Run one entry's `execute` over a staged fixture and return its code and both streams.
 *
 * `build` receives the two collecting streams and returns that command's own options object, so
 * each command's options type is checked by the compiler exactly as it would be at the CLI.
 */
async function runEntry<Options>(
  command: { readonly execute: (options: Options) => Promise<number> },
  build: (streams: { readonly stdout: OutputStream; readonly stderr: OutputStream }) => Options,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const stdout = new CollectingStream();
  const stderr = new CollectingStream();
  const code = await command.execute(build({ stdout, stderr }));
  return { code, stdout: stdout.chunks.join(''), stderr: stderr.chunks.join('') };
}

describe('identity and freezing (§10.2 item 1)', () => {
  it('resolveCommand returns the table’s own entry object for every name', () => {
    for (const name of TABLE_NAMES) {
      expect(resolveCommand(name)).toBe(COMMAND_TABLE[name]);
      expect(COMMAND_TABLE[name].name).toBe(name);
    }
  });

  it('freezes the table and every entry, so nothing can be reassigned', () => {
    expect(Object.isFrozen(COMMAND_TABLE)).toBe(true);
    for (const name of TABLE_NAMES) {
      expect(Object.isFrozen(COMMAND_TABLE[name]), name).toBe(true);
    }

    expect(() => {
      (COMMAND_TABLE as unknown as Record<string, unknown>)['tables'] = undefined;
    }).toThrow(TypeError);
    expect(() => {
      (COMMAND_TABLE['tables'] as unknown as Record<string, unknown>)['budget'] = undefined;
    }).toThrow(TypeError);
  });

  it('builds each entry on its shipped profile', () => {
    for (const name of TABLE_NAMES) {
      const expected =
        name === 'indexes' ? DEFAULT_RESOURCE_BUDGETS.indexes : DEFAULT_RESOURCE_BUDGETS.tables;
      expect(COMMAND_TABLE[name].budget, name).toBe(expected);
      expect(typeof COMMAND_TABLE[name].pipeline, name).toBe('function');
    }
  });
});

describe('a copied entry cannot swap the pipeline', () => {
  it('keeps the original execute closure and offers no `pipeline` option', async () => {
    const copy = { ...COMMAND_TABLE['tables'] };
    expect(copy.execute).toBe(COMMAND_TABLE['tables'].execute);
    // The options type has no `pipeline` member, so the entry's own pipeline is the only one.
    expect('pipeline' in copy.execute).toBe(false);

    const file = stage('sem-07');
    try {
      const build = ({
        stdout,
        stderr,
      }: {
        readonly stdout: OutputStream;
        readonly stderr: OutputStream;
      }): { path: string; format: 'json'; stdout: OutputStream; stderr: OutputStream } => ({
        path: file.path,
        format: 'json',
        stdout,
        stderr,
      });

      const fromTable = await runEntry(COMMAND_TABLE['tables'], build);
      const fromCopy = await runEntry(copy, build);
      expect(fromCopy.code).toBe(fromTable.code);
      expect(fromCopy.stdout).toBe(fromTable.stdout);
      expect(fromCopy.stderr).toBe(fromTable.stderr);
    } finally {
      file.cleanup();
    }
  });
});

describe('a probe budget is the entry’s own configuration', () => {
  it('is frozen and works from its own frozen budget', () => {
    const built = probe(PROFILES_OVER_SEM07);
    expect(Object.isFrozen(built)).toBe(true);
    expect(built.name).toBe('tables');
    expect(Object.isFrozen(built.budget)).toBe(true);
    expect(built.budget).toEqual(PROFILES_OVER_SEM07);
  });

  it('refuses below its ceiling and admits at it, through `execute`', async () => {
    const refused = probe(PROFILES_BELOW_SEM07);
    const admitted = probe(PROFILES_OVER_SEM07);

    const file = stage('sem-07');
    try {
      const build = ({
        stdout,
        stderr,
      }: {
        readonly stdout: OutputStream;
        readonly stderr: OutputStream;
      }): { path: string; format: 'json'; stdout: OutputStream; stderr: OutputStream } => ({
        path: file.path,
        format: 'json',
        stdout,
        stderr,
      });

      const refusedRun = await runEntry(refused, build);
      expect(refusedRun.code).toBe(1);
      expect(refusedRun.stderr).toContain('E_LIMIT_BUDGET');
      expect(refusedRun.stdout).toContain('"status":"failed"');

      const admittedRun = await runEntry(admitted, build);
      expect(admittedRun.code).toBe(0);
      expect(admittedRun.stderr).toBe('');
      expect(admittedRun.stdout).not.toContain('"status":"failed"');
    } finally {
      file.cleanup();
    }
  });
});

describe('a later mutation of the caller’s budget cannot split the entry', () => {
  it('keeps `entry.budget` and the pipeline on the construction-time ceilings', async () => {
    // A mutable object (not a `ResourceBudget` annotation) so the test can change it afterwards
    // without any assertion; it is still assignable to `ResourceBudget`.
    const source = {
      profile: 'tables' as const,
      composedColumnsUpperBound: SEM07_COMPOSED,
      relationColumnCountUpperBound: PERMISSIVE,
      entityFieldOccurrences: PERMISSIVE,
      contentLineOccurrences: PERMISSIVE,
    };
    const built = probe(source);

    // The entry works from a frozen copy, not from the caller's object.
    expect(built.budget).not.toBe(source);
    expect(Object.isFrozen(built.budget)).toBe(true);
    expect(built.budget).toEqual(source);

    // Mutate the caller's object to a ceiling that would refuse `sem-07`, after construction.
    source.composedColumnsUpperBound = SEM07_COMPOSED - 1;
    expect(Object.isFrozen(source)).toBe(false);

    // `entry.budget` still reports the ceilings it was built with...
    expect(built.budget.composedColumnsUpperBound).toBe(SEM07_COMPOSED);

    // ...and the pipeline still admits the document: the two cannot disagree.
    const file = stage('sem-07');
    try {
      const run = await runEntry(built, ({ stdout, stderr }) => ({
        path: file.path,
        format: 'json' as const,
        stdout,
        stderr,
      }));
      expect(run.code).toBe(0);
      expect(run.stderr).toBe('');
      expect(run.stdout).not.toContain('"status":"failed"');
    } finally {
      file.cleanup();
    }
  });
});

describe('columns keeps its required name', () => {
  it('requires `name` at the options-type level for both entry forms', () => {
    const stdout = new CollectingStream();
    const stderr = new CollectingStream();

    // Compile-time only: the body is never called, so nothing is read and nothing is written.
    const typeChecks = (): void => {
      // @ts-expect-error `COMMAND_TABLE.columns.execute` requires the `name` operand
      void COMMAND_TABLE['columns'].execute({ path: 'x', format: 'text', stdout, stderr });
      // @ts-expect-error `resolveCommand('columns').execute` requires the `name` operand
      void resolveCommand('columns').execute({ path: 'x', format: 'text', stdout, stderr });

      // Positive cases that must compile: `columns` with its name, and the two commands without.
      void COMMAND_TABLE['columns'].execute({
        path: 'x',
        format: 'text',
        stdout,
        stderr,
        name: 'n',
      });
      void resolveCommand('columns').execute({
        path: 'x',
        format: 'text',
        stdout,
        stderr,
        name: 'n',
      });
      void COMMAND_TABLE['tables'].execute({ path: 'x', format: 'text', stdout, stderr });
      void resolveCommand('tables').execute({ path: 'x', format: 'text', stdout, stderr });
      void COMMAND_TABLE['relations'].execute({ path: 'x', format: 'text', stdout, stderr });
      void resolveCommand('relations').execute({ path: 'x', format: 'text', stdout, stderr });

      // The runner's own options type keeps the same requirement.
      // @ts-expect-error `name` is required by `ColumnsCommandOptions`
      void runColumnsCommand({ path: 'x', format: 'text', stdout, stderr });
    };
    void typeChecks;
  });

  it('answers a selection that is not exactly one object with exit 4 and no stdout', async () => {
    const file = stage('sem-07');
    try {
      const run = await runEntry(COMMAND_TABLE['columns'], ({ stdout, stderr }) => ({
        path: file.path,
        name: 'no such object',
        format: 'json' as const,
        stdout,
        stderr,
      }));
      expect(run.code).toBe(4);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('a5er: error: no object is named');
    } finally {
      file.cleanup();
    }
  });
});

describe('registered state (§10.2 item 3, WU-8)', () => {
  it('lists exactly tables, columns, relations and indexes', () => {
    expect(Object.keys(COMMAND_TABLE)).toEqual([...TABLE_NAMES]);
    expect(COMMAND_TABLE.indexes).toBeDefined();
    expect(resolveCommand('indexes')).toBe(COMMAND_TABLE.indexes);
  });

  it('keeps DEFAULT_RESOURCE_BUDGETS at its three keys', () => {
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS)).toEqual(['envelope', 'tables', 'indexes']);
  });
});
