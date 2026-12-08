/**
 * `indexes-command.ts` — `a5er indexes`, end to end, **dark**
 * (`docs/proposals/indexes-command.md` §5, §5.1, §9.2, §10.1, §14 WU-5).
 *
 * **Two phases, one selection.** Phase A is eager and runs before any output: the injected pipeline,
 * `integrate()` for the exit policy, then — only for a loaded, non-fatal read that carries a name
 * operand — the pure selection of `view/indexes.ts`. Phase B is lazy and runs *inside* the writer's
 * guard, so a defect in the projection or in a renderer is an output-generation failure (exit `70`)
 * rather than a stack trace: the indexes envelope is a pure function of the stage results and their
 * integration, and the CLI stays the only parser.
 *
 * **Why the pipeline is required and has no default.** `indexes` is not registered and owns no
 * budget until WU-6 and WU-8 (`§10.2` item 3, §14's integration rule): there is no `indexes`
 * profile to default to, and borrowing another command's module-level pipeline would name a ceiling
 * twice. Every caller therefore injects one — the real CLI (from WU-8) its own approved profile,
 * and tests either `createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)` (the existing profile) or a
 * controlled pipeline returning a hand-built integration. This module never calls `createPipeline`
 * and never reads `DEFAULT_RESOURCE_BUDGETS`.
 *
 * **The whole-diagram arm is a success.** Unlike `columns`, the absent operand is not a question:
 * `selectIndexesEntity(…, null)` answers `all`, and `all` lists every `[Entity]` in file order —
 * including one that declares no `PName` and one that declares no record (§5, §10.1). Only `none`,
 * `ambiguous` and `ineligible` are selection failures, and they are **not** diagnostics: nothing is
 * written to stdout in either format, one escaped line goes to stderr, and the exit is `4`. A fatal
 * read takes precedence over the selection question, because "this file cannot be read" is a fact
 * about the input, not a property of the operand.
 *
 * **Why the writer is separate.** `src/io/stdout.ts` owns the §7.2 state machine — the single
 * terminal stdout state, backpressure, `EPIPE` versus an early close, and the rule that a stderr
 * callback error must release a pending wait. This module only decides *what* to write and which
 * read code to fall back on; it never touches `process`, so tests can pass fakes.
 *
 * **Phase A's own guard (§7.2 item 10).** A throw from the pipeline, from `integrate()` or from the
 * selection is an internal defect, not a finding about the file. It writes nothing to stdout and
 * only the generation-failure line to stderr — through the same writer, so the stderr rules (bounded
 * chunks, the stopping flag, failures ignored) still hold — and exits `70` even when that write
 * fails.
 *
 * Exit codes are the writer's: `0` or `1` for an accepted or closed stdout, `74` for a write failure
 * or an early close, `70` for a generation failure. `74` outranks `70`, which outranks the read's
 * code. `4` is returned whatever the stderr write does, because the answer is the selection's.
 */

import type { OutputStream, WriteOutcome } from './io/stdout.js';
import { OUTPUT_GENERATION_FAILED_LINE, writeOutput } from './io/stdout.js';
import { encodeJson } from './json/index.js';
import type { IntegrationPipeline } from './pipeline.js';
import { quoteArg, tablesDiagnosticLines } from './text/index.js';
import { renderIndexesText } from './text/index.js';
import type { Integration, IntegrationInput } from './validate/index.js';
import { integrate, isLoadedInput } from './validate/index.js';
import type { IndexesSelection, IndexesSelectionContext } from './view/index.js';
import { buildIndexesEnvelope, selectIndexesEntity } from './view/index.js';

/** The two output formats `indexes` accepts (§3.2, §3.3). */
export type IndexesFormat = 'text' | 'json';

/** What one `a5er indexes` invocation needs (§6). */
export interface IndexesCommandOptions {
  /** The file operand, echoed and read as given; never resolved further (§8 `source.path`). */
  readonly path: string;
  /**
   * The optional second operand, or `null` when it was not given (§5, §5.2).
   *
   * `''` is a **declared-empty name operand** and is not `null`: it selects the one object whose
   * `PName=""` and is otherwise `none`. Only the file operand is refused when empty; that refusal is
   * argv misuse (§5.1) and belongs to the scanner, not to this module.
   */
  readonly name: string | null;
  readonly format: IndexesFormat;
  /** `process.stdout` in the CLI, a deterministic fake in tests. */
  readonly stdout: OutputStream;
  /** `process.stderr` in the CLI, a deterministic fake in tests. */
  readonly stderr: OutputStream;
  /**
   * Phase A of the shared composition — **required**: `indexes` ships no pipeline and no budget
   * while it is dark (§10.2 item 3). The CLI passes its own profile; tests inject the existing
   * `tables` profile or a controlled pipeline.
   */
  readonly pipeline: IntegrationPipeline;
  /**
   * Called once, the moment Phase A settles and before any byte is written (§7.2 item 1).
   *
   * The CLI assigns `process.exitCode` from it, so the code the process carries is the read's (or
   * the selection's, or `70` when the guard fired) even if the process dies while the output is
   * still being written. It never changes the value this function returns.
   */
  readonly onPhaseACode?: (code: 0 | 1 | 4 | 70) => void;
}

/** The operands the command reads: at most one file and one name (§5.1, T-19d). */
export type IndexesOperands =
  | {
      readonly kind: 'ok';
      readonly path: string;
      readonly name: string | null;
    }
  | { readonly kind: 'misuse'; readonly message: string };

/**
 * Read the operand list — the one grammar rule `indexes` adds (§5, §5.1, T-19d).
 *
 * Pure and scanner-free: the tokens are already split and unescaped, and this function decides only
 * how many of them are read. Wording is the proposal's, in the same order the shared scanner applies
 * it to `tables` and `columns` (missing file, empty file, then an extra operand), and the extra
 * token is escaped with `quoteArg` so a hostile operand cannot reach the terminal raw.
 *
 * This is **not** wired to the CLI: `indexes` stays dark and the shared scanner keeps its own
 * sentences until WU-8 (§14).
 */
export function readIndexesOperands(operands: readonly string[]): IndexesOperands {
  const [path, name, extra] = operands;
  if (path === undefined) {
    return { kind: 'misuse', message: 'missing the file operand for indexes' };
  }
  if (path === '') return { kind: 'misuse', message: 'the file operand is empty' };
  if (extra !== undefined) {
    return {
      kind: 'misuse',
      message: `extra operand ${quoteArg(extra)}; at most one file and one name are read`,
    };
  }
  // An empty name operand is allowed and stays distinguishable from an absent one (§5.2).
  return { kind: 'ok', path, name: name ?? null };
}

/**
 * The one stderr line a selection failure writes (§9.2).
 *
 * Concise, escaped with `quoteArg` (a JSON string literal, so no code point reaches the terminal
 * raw), and never a list of objects' names: only the section indexes of the candidates, which are
 * this tool's own numbering. The matched view or subtype is named by its section, not by its
 * `PName`.
 */
function selectionErrorLine(selection: IndexesSelection, name: string): string {
  const quoted = quoteArg(name);
  switch (selection.kind) {
    case 'none':
      return `a5er: error: no object is named ${quoted}\n`;
    case 'ambiguous': {
      const sections = selection.sectionIndexes.map((index) => String(index)).join(', ');
      return `a5er: error: ${String(selection.sectionIndexes.length)} objects are named ${quoted}; candidates are sections ${sections}\n`;
    }
    case 'ineligible': {
      const section = `(section ${String(selection.sectionIndex)});`;
      return selection.objectKind === 'View'
        ? `a5er: error: ${quoted} is a view ${section} a view declares no indexes\n`
        : `a5er: error: ${quoted} is a subtype ${section} a subtype declares no indexes\n`;
    }
    default:
      // `all` and `selected` are the success arms and never reach here; explicit for the compiler.
      return '';
  }
}

/**
 * Run one `a5er indexes` invocation and resolve with its exit code.
 *
 * Phase A's guard is the only `try`/`catch`: selection runs inside it so a defect in the pure layer
 * is the same internal-error answer as a defect in a stage, and everything after is either the
 * writer's own guard or a value the writer returns.
 */
export async function runIndexesCommand(options: IndexesCommandOptions): Promise<WriteOutcome | 4> {
  const { path, name, format, stdout, stderr, pipeline } = options;

  // ── Phase A: eager, before any output, guarded ─────────────────────────────────────────────
  let input: IntegrationInput;
  let integration: Integration;
  let selection: IndexesSelection | null;
  try {
    input = pipeline(path);
    // One integration, reused by the exit policy and by the stderr line source.
    integration = integrate(input);
    // A fatal read is answered as a document, not as a selection question: the failure wins.
    selection =
      isLoadedInput(input) && integration.status !== 'failed'
        ? selectIndexesEntity(input.semantics.identities, name)
        : null;
  } catch {
    // A Phase A defect is exit 70 from the very first moment, before anything is written.
    options.onPhaseACode?.(70);
    // Nothing on stdout. The line goes through the writer so stderr keeps its §7.2 item 8 rules,
    // and the exit stays 70 even when that write fails: there is nowhere left to report it.
    await writeOutput({
      stdoutChunks: () => [],
      stderrLines: () => [OUTPUT_GENERATION_FAILED_LINE],
      stdout,
      stderr,
      readCode: 0,
    });
    return 70;
  }

  // ── A selection that is not the whole diagram or one entity: no document, exit 4 ─────────
  if (
    name !== null &&
    selection !== null &&
    selection.kind !== 'all' &&
    selection.kind !== 'selected'
  ) {
    options.onPhaseACode?.(4);
    // Nothing on stdout, in either format: a selection failure is not a document. The line goes
    // through the writer so stderr keeps its bounded-chunk rules; the answer stays 4 even if that
    // write fails, because there is no output to have been lost.
    await writeOutput({
      stdoutChunks: () => [],
      stderrLines: () => [selectionErrorLine(selection, name)],
      stdout,
      stderr,
      readCode: 0,
    });
    return 4;
  }

  // The operand is echoed only on the selected arm: whole-diagram scope names no object, and a
  // failed read keeps the failed framing (`selection: null`), as `inspect`'s members do (§8.5).
  const context: IndexesSelectionContext | null =
    name !== null && selection !== null && selection.kind === 'selected'
      ? { name, identity: selection.identity }
      : null;

  // The read's code is set before the first write, so a process that dies mid-output still reports
  // what the read found rather than the platform's default (§7.2 item 1).
  options.onPhaseACode?.(integration.exitPolicy.inspect);

  // ── Phase B: lazy, pulled chunk by chunk by the writer (§2) ────────────────────────────────
  const stdoutChunks = (): Iterable<string> => {
    // Inside the writer's guard: a throw here is reported as a generation failure, never as prose.
    const envelope = buildIndexesEnvelope(input, integration, { path, selection: context });
    return format === 'json' ? encodeJson(envelope) : renderIndexesText(envelope);
  };

  return writeOutput({
    stdoutChunks,
    stderrLines: () => tablesDiagnosticLines(integration),
    stdout,
    stderr,
    readCode: integration.exitPolicy.inspect,
  });
}
