/**
 * `tests/cli-dispatch.test.ts` — T-39f, the static dispatch-binding check
 * (`docs/proposals/indexes-command.md` §10.2 item 2, WU-1).
 *
 * Two jobs, and neither spawns the CLI:
 *
 * 1. **the real file** — `src/cli.ts`, after the WU-1 refactor, satisfies all five rules with zero
 *    violations;
 * 2. **the rules themselves** — every allowed shape passes and every forbidden shape fails, so a
 *    check that silently stopped looking would fail here. That includes the two standalone
 *    regressions of §10.2: `resolveCommand` imported from another module, and a second dispatcher
 *    (`executeView`) imported and used beside the canonical call.
 *
 * A comment and a string hold the same text as code elsewhere in the suite: the lexer drops the
 * first and keeps the second opaque, so neither can create or hide a violation.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkCliDispatch } from './helpers/cli-dispatch-check.js';

const CLI_SOURCE = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

/**
 * A small source that satisfies every rule: the present `cli.ts` import list and one dispatch.
 *
 * It is written here rather than sliced from the real file so that each FAIL case below can be one
 * textual mutation of a source that is known to pass.
 */
const PASS_SOURCE = [
  "import { DEFAULT_RESOURCE_BUDGETS } from './budget/index.js';",
  "import { VERSION } from './index.js';",
  "import { resolveCommand } from './commands.js';",
  "import type { JsonCommand } from './json/index.js';",
  "import { serialize, toJsonString } from './json/index.js';",
  "import { createPipeline } from './pipeline.js';",
  "import type { Integration } from './validate/index.js';",
  "import { integrate } from './validate/index.js';",
  "import { quoteArg } from './text/index.js';",
  '',
  'const inputFor = createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope);',
  '',
  'async function dispatch(kind: string): Promise<void> {',
  '  process.exitCode = await resolveCommand(kind).execute({',
  '    path: "x",',
  '    name: undefined,',
  '    format: "text",',
  '    stdout: process.stdout,',
  '    stderr: process.stderr,',
  '    onPhaseACode: (code): void => {',
  '      process.exitCode = code;',
  '    },',
  '  });',
  '}',
  '',
  'void dispatch;',
  'void inputFor;',
  'void VERSION;',
  'void serialize;',
  'void toJsonString;',
  'void integrate;',
  'void quoteArg;',
  'void typeRef;',
  'type typeRef = [JsonCommand, Integration];',
].join('\n');

/** Run the check and flatten the violations into one searchable string. */
function check(source: string): string {
  return checkCliDispatch(source).join('\n');
}

function expectFailure(source: string, expected: string): void {
  const result = check(source);
  expect(result, 'a forbidden shape must be reported').not.toBe('');
  expect(result).toContain(expected);
}

describe('the real src/cli.ts (§10.2 rule 1–5)', () => {
  it('has no dispatch-binding violation', () => {
    expect(checkCliDispatch(readFileSync(CLI_SOURCE, 'utf8'))).toEqual([]);
  });

  it('reads comments and strings as text, not as code', () => {
    const withNoise = [
      PASS_SOURCE.replace(
        "import { resolveCommand } from './commands.js';",
        [
          '// import { runTablesCommand } from "./tables-command.js";',
          "import { resolveCommand } from './commands.js';",
        ].join('\n'),
      ),
      '// const pipeline = createPipeline(DEFAULT_RESOURCE_BUDGETS.tables);',
      '// COMMAND_TABLE["tables"].execute({});',
      'const note = "runColumnsCommand and .execute( and COMMAND_TABLE and pipeline and resolveCommand";',
      'const template = `resolveCommand(k).execute({ ${note} })`;',
      'void note;',
      'void template;',
    ].join('\n');

    expect(checkCliDispatch(withNoise)).toEqual([]);
  });
});

describe('rule 1 — the allowed import set', () => {
  it('rejects an import from another specifier', () => {
    expectFailure(
      PASS_SOURCE.replace(
        "import { resolveCommand } from './commands.js';",
        `${"import { resolveCommand } from './commands.js';"}\nimport { runTablesCommand } from './tables-command.js';`,
      ),
      "rule 1: runtime import from './tables-command.js' is not in the allowed table",
    );
  });

  it('rejects an extra name from an allowed module', () => {
    expectFailure(
      PASS_SOURCE.replace(
        "import { serialize, toJsonString } from './json/index.js';",
        "import { serialize, toJsonString, encodeJson } from './json/index.js';",
      ),
      "rule 1: 'encodeJson' is not an allowed runtime export of './json/index.js'",
    );
  });

  it('rejects an alias, a default import, a namespace import and a side-effect-only import', () => {
    expectFailure(
      PASS_SOURCE.replace(
        "import { VERSION } from './index.js';",
        "import { VERSION as version } from './index.js';",
      ),
      'rule 1: an aliased import',
    );
    expectFailure(
      PASS_SOURCE.replace(
        "import { VERSION } from './index.js';",
        "import VERSION from './index.js';",
      ),
      'rule 1: only a plain named import',
    );
    expectFailure(
      PASS_SOURCE.replace(
        "import { VERSION } from './index.js';",
        "import * as version from './index.js';",
      ),
      'rule 1: only a plain named import',
    );
    expectFailure(
      PASS_SOURCE.replace("import { VERSION } from './index.js';", "import './index.js';"),
      'rule 1: a side-effect-only `import',
    );
  });

  it('rejects a dynamic import, a require call and a `type` modifier inside the braces', () => {
    expectFailure(
      `${PASS_SOURCE}\nconst late = import('./index.js');\nvoid late;`,
      'rule 1: a dynamic',
    );
    expectFailure(
      `${PASS_SOURCE}\nconst late = require('./index.js');\nvoid late;`,
      'rule 1: `require(`',
    );
    expectFailure(
      PASS_SOURCE.replace(
        "import { integrate } from './validate/index.js';",
        "import { integrate, type Integration as I } from './validate/index.js';",
      ),
      'rule 1: a `type` modifier inside the braces',
    );
  });

  it('rejects a type import from a module outside the type-only table', () => {
    expectFailure(
      `${PASS_SOURCE}\nimport type { OutputStream } from './io/stdout.js';\ntype out = OutputStream;`.replace(
        'void dispatch;',
        'void dispatch;\ntype out = OutputStream;',
      ),
      "rule 1: type-only import from './io/stdout.js' is not in the allowed table",
    );
  });

  it('rejects a specifier imported twice', () => {
    expectFailure(
      `${PASS_SOURCE}\nimport { serialize } from './json/index.js';`,
      "rule 1: the specifier './json/index.js' is imported twice",
    );
  });
});

describe('rule 2 — resolveCommand occurs exactly twice', () => {
  it('rejects a local shadow of the binding', () => {
    expectFailure(
      `${PASS_SOURCE}\nfunction resolveCommand(name: string): string {\n  return name;\n}`,
      'rule 2: `resolveCommand` occurs 3 times',
    );
  });

  it('rejects a source that never imports the dispatcher', () => {
    expectFailure(
      PASS_SOURCE.replace("import { resolveCommand } from './commands.js';\n", ''),
      'rule 2: `resolveCommand` occurs 1 times',
    );
  });
});

describe('rule 3 — exactly one awaited dispatch call', () => {
  it('rejects a second `.execute` call', () => {
    expectFailure(
      `${PASS_SOURCE}\nconst again = resolveCommand('x').execute({});\nvoid again;`,
      'rule 3: `.execute` occurs 2 times',
    );
  });

  it('rejects a receiver that is not the canonical call', () => {
    expectFailure(
      PASS_SOURCE.replace(
        '  process.exitCode = await resolveCommand(kind).execute({',
        '  const selected = resolveCommand(kind);\n  process.exitCode = await selected.execute({',
      ),
      'rule 3: `.execute` must be called on `resolveCommand(…)`',
    );
  });

  it('rejects a call that is not awaited in place', () => {
    expectFailure(
      PASS_SOURCE.replace(
        '  process.exitCode = await resolveCommand(kind).execute({',
        '  process.exitCode = resolveCommand(kind).execute({',
      ),
      'rule 3: `resolveCommand(…).execute(…)` must be awaited in place',
    );
  });

  it('rejects `.execute` on an unrelated value', () => {
    expectFailure(
      `${PASS_SOURCE}\nconst other = { execute: (): void => {} };\nother.execute();`,
      'rule 3: `.execute` occurs 2 times',
    );
  });
});

describe('rule 4 — no runner, table, factory or stray pipeline identifier', () => {
  it('rejects a direct runner call', () => {
    expectFailure(
      `${PASS_SOURCE}\nconst direct = runTablesCommand;\nvoid direct;`,
      'rule 4: `runTablesCommand` is a direct runner call',
    );
  });

  it('rejects COMMAND_TABLE, entry and pipeline as identifiers', () => {
    expectFailure(
      `${PASS_SOURCE}\nconst table = COMMAND_TABLE;\nvoid table;`,
      'rule 4: the identifier `COMMAND_TABLE`',
    );
    expectFailure(
      `${PASS_SOURCE}\nconst built = entry;\nvoid built;`,
      'rule 4: the identifier `entry`',
    );
    expectFailure(
      `${PASS_SOURCE}\nconst fallback = pipeline;\nvoid fallback;`,
      'rule 4: the identifier `pipeline`',
    );
  });
});

describe('rule 5 — one envelope pipeline, built once', () => {
  it('rejects a second createPipeline call', () => {
    expectFailure(
      `${PASS_SOURCE}\nconst other = createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope);\nvoid other;`,
      'rule 5: `createPipeline` occurs 3 times',
    );
  });

  it('rejects the tables or indexes profile', () => {
    expectFailure(
      PASS_SOURCE.replace(
        'createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope)',
        'createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)',
      ),
      'rule 5: `DEFAULT_RESOURCE_BUDGETS` may only be read as `.envelope`',
    );
    expectFailure(
      PASS_SOURCE.replace(
        'createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope)',
        'createPipeline(DEFAULT_RESOURCE_BUDGETS.indexes)',
      ),
      'rule 5: the only `createPipeline(…)` here must be',
    );
  });
});

describe('standalone regressions (§10.2 item 2)', () => {
  it('fails when the resolveCommand import source is swapped for another module', () => {
    expectFailure(
      PASS_SOURCE.replace(
        "import { resolveCommand } from './commands.js';",
        "import { resolveCommand } from './view-dispatch.js';",
      ),
      "rule 1: runtime import from './view-dispatch.js' is not in the allowed table",
    );
  });

  it('fails when a second dispatcher is imported and used beside the canonical call', () => {
    expectFailure(
      `${PASS_SOURCE}\nimport { executeView } from './view-dispatch.js';\nconst extra = executeView;\nvoid extra;`,
      "rule 1: runtime import from './view-dispatch.js' is not in the allowed table",
    );
  });
});

describe('the lexer fails closed', () => {
  it('reports a regular-expression literal it cannot classify', () => {
    expectFailure(`${PASS_SOURCE}\nconst re = /a+/;\nvoid re;`, 'the check fails closed');
  });

  it('reports an unterminated template literal, string or block comment', () => {
    expectFailure(`${PASS_SOURCE}\nconst open = \`text;`, 'unterminated template literal');
    expectFailure(`${PASS_SOURCE}\nconst open = "text;`, 'unterminated string literal');
    expectFailure(`${PASS_SOURCE}\n/* open`, 'unterminated block comment');
  });
});
