/**
 * `tests/commands-table.test.ts` — the in-process command table (§10.2 item 2, WU-1).
 *
 * `src/commands.ts` is the part of dispatch a test can import: no argv parsing, no `process`, no
 * I/O. These cases assert exactly what the proposal gives it:
 *
 * - `resolveCommand(n) === COMMAND_TABLE[n]` for every entry, and the table and its entries frozen;
 * - a copied entry still runs the original closure, and `execute` takes no `pipeline`, so copying or
 *   rebuilding an entry cannot swap the pipeline the command runs on;
 * - an entry built by the factory from a probe budget **refuses and admits according to that budget**
 *   when its own `execute` runs, so `entry.budget` and the pipeline are the same configuration;
 * - `columns` still requires its name at the options-type level (a compile-time check) and the
 *   shared dispatch shape refuses a name-less call instead of inventing one;
 * - the table lists exactly `tables`, `columns` and `relations` — no `indexes` entry — and
 *   `DEFAULT_RESOURCE_BUDGETS` still has exactly its two keys.
 *
 * Every document here is a committed synthetic fixture staged as a disposable copy, or a fixture
 * text read through the same staging helper; nothing real, nothing generated.
 */

import { describe, expect, it } from 'vitest';
import type { ResourceBudget } from '../src/budget/index.js';
import { DEFAULT_RESOURCE_BUDGETS } from '../src/budget/index.js';
import { runColumnsCommand } from '../src/columns-command.js';
import type { CommandExecutionOptions, CommandRun, ViewCommandName } from '../src/commands.js';
import { COMMAND_TABLE, entry, resolveCommand } from '../src/commands.js';
import type { OutputStream, WriteOutcome } from '../src/io/stdout.js';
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
const TABLE_NAMES: readonly ViewCommandName[] = ['tables', 'columns', 'relations'];

/** Run one entry's `execute` over a staged fixture and return its code and both streams. */
async function runEntry(
  command: { readonly execute: (options: CommandExecutionOptions) => Promise<number> },
  path: string,
  name?: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const stdout = new CollectingStream();
  const stderr = new CollectingStream();
  const code = await command.execute({
    path,
    name,
    format: 'json',
    stdout,
    stderr,
  });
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
      (COMMAND_TABLE.tables as unknown as Record<string, unknown>)['budget'] = undefined;
    }).toThrow(TypeError);
  });

  it('builds each entry on the shipped tables profile', () => {
    for (const name of TABLE_NAMES) {
      expect(COMMAND_TABLE[name].budget, name).toBe(DEFAULT_RESOURCE_BUDGETS.tables);
      expect(typeof COMMAND_TABLE[name].pipeline, name).toBe('function');
    }
  });
});

describe('a copied entry cannot swap the pipeline', () => {
  it('keeps the original execute closure and offers no `pipeline` option', async () => {
    const copy = { ...COMMAND_TABLE.tables };
    expect(copy.execute).toBe(COMMAND_TABLE.tables.execute);
    // The option shape has no `pipeline` member: the type is `CommandExecutionOptions`.
    expect('pipeline' in copy.execute).toBe(false);

    const file = stage('sem-07');
    try {
      const fromTable = await runEntry(COMMAND_TABLE.tables, file.path);
      const fromCopy = await runEntry(copy, file.path);
      expect(fromCopy.code).toBe(fromTable.code);
      expect(fromCopy.stdout).toBe(fromTable.stdout);
      expect(fromCopy.stderr).toBe(fromTable.stderr);
    } finally {
      file.cleanup();
    }
  });
});

describe('a probe budget is the entry’s own configuration', () => {
  /** A probe entry: the real `tables` runner on the probe budget's pipeline. */
  const probe = (budget: ResourceBudget): ReturnType<typeof entry> =>
    entry(
      'tables',
      ((pipeline, options) =>
        runTablesCommand({
          path: options.path,
          format: options.format,
          stdout: options.stdout,
          stderr: options.stderr,
          pipeline,
          ...(options.onPhaseACode === undefined ? {} : { onPhaseACode: options.onPhaseACode }),
        })) satisfies CommandRun,
      budget,
    );

  it('is frozen and exposes the same budget object it was built with', () => {
    const built = probe(PROFILES_OVER_SEM07);
    expect(Object.isFrozen(built)).toBe(true);
    expect(built.budget).toBe(PROFILES_OVER_SEM07);
    expect(built.name).toBe('tables');
  });

  it('refuses below its ceiling and admits at it, through `execute`', async () => {
    const refused = probe(PROFILES_BELOW_SEM07);
    const admitted = probe(PROFILES_OVER_SEM07);

    const file = stage('sem-07');
    try {
      const refusedRun = await runEntry(refused, file.path);
      expect(refusedRun.code).toBe(1);
      expect(refusedRun.stderr).toContain('E_LIMIT_BUDGET');
      expect(refusedRun.stdout).toContain('"status":"failed"');

      const admittedRun = await runEntry(admitted, file.path);
      expect(admittedRun.code).toBe(0);
      expect(admittedRun.stderr).toBe('');
      expect(admittedRun.stdout).not.toContain('"status":"failed"');
    } finally {
      file.cleanup();
    }
  });
});

describe('columns keeps its required name', () => {
  it('requires `name` at the options-type level and refuses a name-less dispatch', async () => {
    const stdout = new CollectingStream();
    const stderr = new CollectingStream();

    // The runner's own options type still requires the operand; the shared dispatch shape makes it
    // optional, which is why the factory adapter fails closed instead of inventing one.
    const withoutName = (): Promise<WriteOutcome | 4> =>
      // @ts-expect-error `name` is required by `ColumnsCommandOptions`
      runColumnsCommand({ path: 'x', format: 'text', stdout, stderr });
    void withoutName;

    await expect(
      COMMAND_TABLE.columns.execute({ path: 'x', format: 'text', stdout, stderr }),
    ).rejects.toThrow('the name operand is required');
  });

  it('answers a selection that is not exactly one object with exit 4 and no stdout', async () => {
    const file = stage('sem-07');
    try {
      const run = await runEntry(COMMAND_TABLE.columns, file.path, 'no such object');
      expect(run.code).toBe(4);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('a5er: error: no object is named');
    } finally {
      file.cleanup();
    }
  });
});

describe('dark state (§10.2 item 3)', () => {
  it('lists exactly tables, columns and relations, with no indexes entry', () => {
    expect(Object.keys(COMMAND_TABLE)).toEqual([...TABLE_NAMES]);
    expect((COMMAND_TABLE as unknown as Record<string, unknown>)['indexes']).toBeUndefined();
    expect(resolveCommand('indexes' as unknown as ViewCommandName) as unknown).toBeUndefined();
  });

  it('keeps DEFAULT_RESOURCE_BUDGETS at its two keys', () => {
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS)).toEqual(['envelope', 'tables']);
  });
});
