/**
 * `commands.ts` — the side-effect-free command table (`docs/proposals/indexes-command.md` §10.2
 * item 1, WU-1).
 *
 * **What it is.** One factory, `entry(name, run, budget)`, builds each view command's entry:
 * `pipeline = createPipeline(budget)`, and a frozen object `{ name, budget, pipeline, execute }`
 * whose `execute` is a closure over **that** `run` and **that** pipeline. `COMMAND_TABLE` is the
 * frozen record of the entries and `resolveCommand(name)` returns **the table's own entry object**
 * — never a copy.
 *
 * **Why dispatch lives here.** `src/cli.ts` can only call `resolveCommand(name).execute(options)`,
 * and `execute` has no `pipeline` option, so the CLI cannot supply or replace a pipeline. A copied
 * or rebuilt entry still executes with the original closure, because `execute` closes over the
 * pipeline the factory created. The only way to run one of these commands with a different pipeline
 * is to import its `run*Command` directly, which the static check of T-39f forbids in `cli.ts`.
 *
 * **Option types are per command.** `CommandOptionsByName` is derived from each runner's own
 * options type minus its `pipeline` seam, and `CommandEntry<Name>.execute` takes exactly its
 * command's member of that map. So `COMMAND_TABLE.columns.execute(…)` (and
 * `resolveCommand('columns').execute(…)`) **require** the `name` operand at the type level, while
 * `tables` and `relations` do not; nothing is widened to a shared optional-name shape and nothing
 * is asserted away. `cli.ts` keeps one textual `await resolveCommand(name).execute(options)` inside
 * a small generic helper (T-39f rule 3), which is what makes both arguments' command name agree.
 *
 * **A budget cannot drift after construction.** `entry()` works from a frozen copy of a mutable
 * budget (the shipped defaults are already frozen and are used as-is, so their reference identity —
 * and every shipped ceiling — is preserved). A caller that mutates its own budget object afterwards
 * can therefore not split `entry.budget` from the ceilings the entry's pipeline was built with.
 *
 * **Importing this module performs no I/O.** It builds four pipelines; `createPipeline()` resolves
 * and validates its budget and returns a function without reading anything (`src/pipeline.ts`).
 * **`indexes` is registered** (WU-8 enables it): the table has exactly `tables`, `columns`,
 * `relations` and `indexes`.
 */

import type { ResourceBudget } from './budget/index.js';
import { DEFAULT_RESOURCE_BUDGETS } from './budget/index.js';
import type { ColumnsCommandOptions } from './columns-command.js';
import { runColumnsCommand } from './columns-command.js';
import type { IndexesCommandOptions } from './indexes-command.js';
import { runIndexesCommand } from './indexes-command.js';
import type { IntegrationPipeline } from './pipeline.js';
import { createPipeline } from './pipeline.js';
import type { RelationsCommandOptions } from './relations-command.js';
import { runRelationsCommand } from './relations-command.js';
import type { TablesCommandOptions } from './tables-command.js';
import { runTablesCommand } from './tables-command.js';

/** The view commands this build dispatches. */
export type ViewCommandName = 'tables' | 'columns' | 'relations' | 'indexes';

/**
 * Each command's own options type, minus the `pipeline` seam the CLI must not reach.
 *
 * `columns`' member carries the required `name` operand, so the requirement survives the map
 * instead of being widened to one shared shape.
 */
export interface CommandOptionsByName {
  readonly tables: Omit<TablesCommandOptions, 'pipeline'>;
  readonly columns: Omit<ColumnsCommandOptions, 'pipeline'>;
  readonly relations: Omit<RelationsCommandOptions, 'pipeline'>;
  readonly indexes: Omit<IndexesCommandOptions, 'pipeline'>;
}

/** One frozen table entry: the command name, its budget, its pipeline and the one way to run it. */
export interface CommandEntry<Name extends ViewCommandName> {
  readonly name: Name;
  readonly budget: ResourceBudget;
  readonly pipeline: IntegrationPipeline;
  /** No `pipeline` option: the CLI cannot supply or replace one. */
  readonly execute: (options: CommandOptionsByName[Name]) => Promise<number>;
}

/** The four entries, each still keyed by its own name. */
export type CommandTable = { readonly [Name in ViewCommandName]: CommandEntry<Name> };

/**
 * One command's runner, given the pipeline this entry owns.
 *
 * The factory passes the pipeline it created, so the runner never falls back to its module default
 * here and `entry.budget` and the pipeline it runs are demonstrably the same configuration.
 */
export type CommandRun<Name extends ViewCommandName> = (
  pipeline: IntegrationPipeline,
  options: CommandOptionsByName[Name],
) => Promise<number>;

/**
 * The budget an entry works from: the caller's own object when it is already frozen (the shipped
 * defaults are), otherwise a frozen copy — never the caller's mutable object.
 */
function settledBudget(budget: ResourceBudget): ResourceBudget {
  return Object.isFrozen(budget) ? budget : Object.freeze({ ...budget });
}

/**
 * Build one entry: the budget's pipeline is created here, once, and both the entry and `execute`
 * close over that one instance.
 *
 * Exported so an in-process test can build a probe entry from its own budget and prove that the
 * entry's own configuration (`budget` and the pipeline it closes over) is the one that runs it.
 */
export function entry<Name extends ViewCommandName>(
  name: Name,
  run: CommandRun<Name>,
  budget: ResourceBudget,
): CommandEntry<Name> {
  const applied = settledBudget(budget);
  const pipeline = createPipeline(applied);

  return Object.freeze({
    name,
    budget: applied,
    pipeline,
    // `async` so a runner's own synchronous failure is a rejection, not a throw out of `execute`:
    // the entry's one signature is a promise of an exit code.
    execute: async (options: CommandOptionsByName[Name]): Promise<number> => run(pipeline, options),
  });
}

const tablesRun: CommandRun<'tables'> = (pipeline, options) =>
  runTablesCommand({ ...options, pipeline });

// `options.name` is required by `Omit<ColumnsCommandOptions, 'pipeline'>`, so it cannot be missing
// here; the runner's own per-command check is the argv layer's (a missing name is exit `2`).
const columnsRun: CommandRun<'columns'> = (pipeline, options) =>
  runColumnsCommand({ ...options, pipeline });

const relationsRun: CommandRun<'relations'> = (pipeline, options) =>
  runRelationsCommand({ ...options, pipeline });

const indexesRun: CommandRun<'indexes'> = (pipeline, options) =>
  runIndexesCommand({ ...options, pipeline });

/**
 * The four view commands: `tables`, `columns` and `relations` on the `tables` profile, and
 * `indexes` on the `indexes` profile (`src/indexes-command.ts`).
 */
export const COMMAND_TABLE: CommandTable = Object.freeze({
  tables: entry('tables', tablesRun, DEFAULT_RESOURCE_BUDGETS.tables),
  columns: entry('columns', columnsRun, DEFAULT_RESOURCE_BUDGETS.tables),
  relations: entry('relations', relationsRun, DEFAULT_RESOURCE_BUDGETS.tables),
  indexes: entry('indexes', indexesRun, DEFAULT_RESOURCE_BUDGETS.indexes),
});

/**
 * The table's own entry for `name` — no copy, no rebuild.
 *
 * A name outside `ViewCommandName` is not part of this table and yields `undefined` rather than an
 * invented entry; the CLI reaches this only after `parse()` accepted the token as a command.
 */
export function resolveCommand<Name extends ViewCommandName>(name: Name): CommandEntry<Name> {
  return COMMAND_TABLE[name];
}
