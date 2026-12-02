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
 * **Importing this module performs no I/O.** It builds three pipelines; `createPipeline()` resolves
 * and validates its budget and returns a function without reading anything (`src/pipeline.ts`).
 *
 * **`execute`'s option type is deliberately one shared shape**, so the single textual call site in
 * `cli.ts` type-checks for all three commands (T-39f rule 3). The per-command requirement stays on
 * each runner's own options type — `ColumnsCommandOptions.name` is still required — and the factory
 * adapter for `columns` refuses an options object without a name rather than inventing one.
 *
 * **`indexes` is not here** (WU-1 keeps it dark): the table has exactly `tables`, `columns` and
 * `relations`, and `resolveCommand('indexes')` is not defined.
 */

import type { ResourceBudget } from './budget/index.js';
import { DEFAULT_RESOURCE_BUDGETS } from './budget/index.js';
import { runColumnsCommand } from './columns-command.js';
import type { OutputStream } from './io/stdout.js';
import type { IntegrationPipeline } from './pipeline.js';
import { createPipeline } from './pipeline.js';
import { runRelationsCommand } from './relations-command.js';
import { runTablesCommand } from './tables-command.js';

/** The view commands this build dispatches; `indexes` is not one of them (WU-1). */
export type ViewCommandName = 'tables' | 'columns' | 'relations';

/**
 * What one dispatch needs, for every view command.
 *
 * `name` is the `columns` operand and is absent for `tables` and `relations`; it is declared
 * `string | undefined` so one object literal type-checks at the one call site, while the runner's
 * own options type keeps it required where it is required.
 */
export interface CommandExecutionOptions {
  /** The operand, echoed and read as given; never resolved further. */
  readonly path: string;
  /** `columns`' exact physical name; unused by the other two commands. */
  readonly name?: string | undefined;
  readonly format: 'text' | 'json';
  readonly stdout: OutputStream;
  readonly stderr: OutputStream;
  /** Called once, the moment Phase A settles and before any byte is written (§7.2 item 1). */
  readonly onPhaseACode?: ((code: number) => void) | undefined;
}

/**
 * One command's runner, given the pipeline this entry owns.
 *
 * The factory passes the pipeline it created, so the runner never falls back to its module default
 * here and `entry.budget` and the pipeline it runs are demonstrably the same configuration.
 */
export type CommandRun = (
  pipeline: IntegrationPipeline,
  options: CommandExecutionOptions,
) => Promise<number>;

/** One frozen table entry: the command name, its budget, its pipeline and the one way to run it. */
export interface CommandEntry {
  readonly name: ViewCommandName;
  readonly budget: ResourceBudget;
  readonly pipeline: IntegrationPipeline;
  /** No `pipeline` option: the CLI cannot supply or replace one. */
  readonly execute: (options: CommandExecutionOptions) => Promise<number>;
}

/**
 * Build one entry: the budget's pipeline is created here, once, and both the entry and `execute`
 * close over that one instance.
 *
 * Exported so an in-process test can build a probe entry from its own budget and prove that the
 * entry's own configuration (`budget` and the pipeline it closes over) is the one that runs it.
 */
export function entry(
  name: ViewCommandName,
  run: CommandRun,
  budget: ResourceBudget,
): CommandEntry {
  const pipeline = createPipeline(budget);

  return Object.freeze({
    name,
    budget,
    pipeline,
    // `async` so a runner's own synchronous refusal (the `columns` name check) is a rejection, not
    // a throw out of `execute`: the entry's one signature is a promise of an exit code.
    execute: async (options: CommandExecutionOptions): Promise<number> => run(pipeline, options),
  });
}

/**
 * `columns`' options carry the name the runner requires; the shared dispatch shape makes it
 * optional, so a dispatch without it is refused here instead of being silently replaced by `''`.
 */
function columnsName(options: CommandExecutionOptions): string {
  const { name } = options;
  if (name === undefined) {
    throw new Error('a5er columns: the name operand is required');
  }
  return name;
}

const tablesRun: CommandRun = (pipeline, options) =>
  runTablesCommand({
    path: options.path,
    format: options.format,
    stdout: options.stdout,
    stderr: options.stderr,
    pipeline,
    ...(options.onPhaseACode === undefined ? {} : { onPhaseACode: options.onPhaseACode }),
  });

const columnsRun: CommandRun = (pipeline, options) =>
  runColumnsCommand({
    path: options.path,
    name: columnsName(options),
    format: options.format,
    stdout: options.stdout,
    stderr: options.stderr,
    pipeline,
    ...(options.onPhaseACode === undefined ? {} : { onPhaseACode: options.onPhaseACode }),
  });

const relationsRun: CommandRun = (pipeline, options) =>
  runRelationsCommand({
    path: options.path,
    format: options.format,
    stdout: options.stdout,
    stderr: options.stderr,
    pipeline,
    ...(options.onPhaseACode === undefined ? {} : { onPhaseACode: options.onPhaseACode }),
  });

/**
 * The three view commands, each on the `tables` profile — the budget all three run on today
 * (`src/tables-command.ts`, `src/columns-command.ts`, `src/relations-command.ts`).
 */
export const COMMAND_TABLE: Readonly<Record<ViewCommandName, CommandEntry>> = Object.freeze({
  tables: entry('tables', tablesRun, DEFAULT_RESOURCE_BUDGETS.tables),
  columns: entry('columns', columnsRun, DEFAULT_RESOURCE_BUDGETS.tables),
  relations: entry('relations', relationsRun, DEFAULT_RESOURCE_BUDGETS.tables),
});

/**
 * The table's own entry for `name` — no copy, no rebuild.
 *
 * A name outside `ViewCommandName` is not part of this table and yields `undefined` rather than an
 * invented entry; the CLI reaches this only after `parse()` accepted the token as a command.
 */
export function resolveCommand(name: ViewCommandName): CommandEntry {
  return COMMAND_TABLE[name];
}
