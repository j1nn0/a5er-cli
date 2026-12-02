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
/**
 * §10.2 rule 1's exact runtime set plus the type-only imports `cli.ts` uses, one line per module.
 * Every FAIL case that only changes the dispatch reuses it, so the import set stays the whole
 * allowed set and the exact-set rule is not what those cases trip over.
 */
const IMPORT_SET = [
  "import { DEFAULT_RESOURCE_BUDGETS } from './budget/index.js';",
  "import { VERSION } from './index.js';",
  "import { resolveCommand } from './commands.js';",
  "import { serialize, toJsonString } from './json/index.js';",
  "import type { JsonCommand } from './json/index.js';",
  "import { createPipeline } from './pipeline.js';",
  "import type { Integration } from './validate/index.js';",
  "import { integrate } from './validate/index.js';",
  "import { quoteArg } from './text/index.js';",
].join('\n');

/** The canonical dispatch call, as one block the FAIL cases replace wholesale. */
const DISPATCH_CALL = [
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
].join('\n');

/**
 * A small source that satisfies every rule: the present `cli.ts` import set and one dispatch.
 *
 * It is written here rather than sliced from the real file so that each FAIL case below can be one
 * textual mutation of a source that is known to pass.
 */
const PASS_SOURCE = [
  IMPORT_SET,
  '',
  'const inputFor = createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope);',
  '',
  'async function dispatch(kind: string): Promise<void> {',
  DISPATCH_CALL,
  '}',
  '',
  'void dispatch;',
  'void inputFor;',
  'void VERSION;',
  'void serialize;',
  'void toJsonString;',
  'void integrate;',
  'void quoteArg;',
  'type typeRef = [JsonCommand, Integration];',
].join('\n');

/** `PASS_SOURCE` with the whole dispatch call replaced by `replacement`'s lines. */
function withDispatch(replacement: readonly string[]): string {
  return PASS_SOURCE.replace(DISPATCH_CALL, replacement.join('\n'));
}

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

  it('rejects a required runtime import that is missing (exact set)', () => {
    expectFailure(
      PASS_SOURCE.replace("import { VERSION } from './index.js';\n", ''),
      "rule 1: the required runtime import 'VERSION' from './index.js' is missing",
    );
    expectFailure(
      PASS_SOURCE.replace(
        "import { serialize, toJsonString } from './json/index.js';",
        "import { serialize } from './json/index.js';",
      ),
      "rule 1: the required runtime import 'toJsonString' from './json/index.js' is missing",
    );
    expectFailure(
      PASS_SOURCE.replace("import { DEFAULT_RESOURCE_BUDGETS } from './budget/index.js';\n", ''),
      "rule 1: the required runtime import 'DEFAULT_RESOURCE_BUDGETS' from './budget/index.js' is missing",
    );
  });

  it('rejects an import list that names no binding', () => {
    expectFailure(
      PASS_SOURCE.replace(
        "import { serialize, toJsonString } from './json/index.js';",
        "import {} from './json/index.js';",
      ),
      "rule 1: the runtime import from './json/index.js' names no binding",
    );
  });

  it('rejects a local resolver that merely keeps the identifier count at two', () => {
    // The identifier occurs exactly twice (the local function and the call), so rule 2 alone cannot
    // tell this apart from the import: the exact-set rule must.
    const source = [
      PASS_SOURCE.replace("import { resolveCommand } from './commands.js';\n", ''),
      'function resolveCommand(kind: string): string {',
      '  return kind;',
      '}',
    ].join('\n');

    expectFailure(
      source,
      "rule 1: the required runtime import 'resolveCommand' from './commands.js' is missing",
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

  it('rejects a bare `.execute` reference with no call', () => {
    expectFailure(
      withDispatch([
        '  const pending = resolveCommand(kind).execute;',
        '  await pending({ path: "x" });',
      ]),
      'rule 3: `.execute` is referenced, not called',
    );
    expectFailure(
      withDispatch(['  process.exitCode = await resolveCommand(kind).execute;']),
      'rule 3: `.execute` is referenced, not called',
    );
  });

  it('rejects an `.execute` call whose argument list never closes', () => {
    expectFailure(
      withDispatch(['  process.exitCode = await resolveCommand(kind).execute({ path: "x" }']),
      'rule 3: the `.execute` call has no balanced argument list',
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

describe('line terminators (§10.2 item 2)', () => {
  /** An unapproved dispatcher and its use: a violation wherever it is reached. */
  const BANNED_IMPORT = [
    "import { executeView } from './view-dispatch.js';",
    'const extra = executeView;',
    'void extra;',
  ].join('\n');

  // Real code points, built from their numbers so no escape can be mistaken for the text.
  const LF = String.fromCharCode(0x0a);
  const CR = String.fromCharCode(0x0d);
  const CRLF = String.fromCharCode(0x0d, 0x0a);
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);

  const TERMINATORS: readonly (readonly [string, string])[] = [
    ['LF', LF],
    ['CRLF', CRLF],
    ['CR', CR],
    ['U+2028', LS],
    ['U+2029', PS],
  ];

  for (const [label, terminator] of TERMINATORS) {
    it(`does not let a // comment swallow the next import (${label})`, () => {
      const source = [PASS_SOURCE, '// note', BANNED_IMPORT, ''].join(terminator);

      expectFailure(
        source,
        "rule 1: runtime import from './view-dispatch.js' is not in the allowed table",
      );
    });

    it(`accepts a comment-only mention of the same text (${label})`, () => {
      const source = [
        PASS_SOURCE,
        '// import { executeView } from "./view-dispatch.js";',
        '// const extra = executeView; void extra;',
        '',
      ].join(terminator);

      expect(checkCliDispatch(source)).toEqual([]);
    });
  }

  it('ends a shebang at a CR or U+2028 terminator instead of swallowing the file', () => {
    const source = `#!/usr/bin/env node${LS}${PASS_SOURCE}`;
    expect(checkCliDispatch(source)).toEqual([]);

    const withBanned = `#!/usr/bin/env node${CR}${PASS_SOURCE.replace(
      "import { resolveCommand } from './commands.js';\n",
      `${"import { resolveCommand } from './commands.js';"}\n${BANNED_IMPORT}`,
    )}`;
    expectFailure(
      withBanned,
      "rule 1: runtime import from './view-dispatch.js' is not in the allowed table",
    );
  });
});

describe('string literals (§10.2 item 2)', () => {
  // Real code points, built from their numbers: `String.fromCharCode(0x2028)` is one U+2028
  // character in the input, never the six-character text `\u2028`.
  const LF = String.fromCharCode(0x0a);
  const CR = String.fromCharCode(0x0d);
  const CRLF = String.fromCharCode(0x0d, 0x0a);
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);

  /** ECMAScript accepts these inside a quoted string, so the checker must not invent a violation. */
  const ACCEPTED: readonly (readonly [string, string])[] = [
    ['a raw U+2028 in single quotes', `const s1 = 'a${LS}b';`],
    ['a raw U+2028 in double quotes', `const s1 = "a${LS}b";`],
    ['a raw U+2029 in single quotes', `const s2 = 'a${PS}b';`],
    ['a raw U+2029 in double quotes', `const s2 = "a${PS}b";`],
    ['backslash + CRLF in single quotes', `const s3 = 'a\\${CRLF}b';`],
    ['backslash + CRLF in double quotes', `const s3 = "a\\${CRLF}b";`],
    ['backslash + LF in single quotes', `const s4 = 'a\\${LF}b';`],
    ['backslash + LF in double quotes', `const s4 = "a\\${LF}b";`],
    ['backslash + CR in single quotes', `const s5 = 'a\\${CR}b';`],
    ['backslash + CR in double quotes', `const s5 = "a\\${CR}b";`],
    ['backslash + U+2029 in single quotes', `const s6 = 'a\\${PS}b';`],
  ];

  for (const [label, statement] of ACCEPTED) {
    it(`accepts ${label}`, () => {
      // The statement carries the real code point; a banned import before it still fails, so the
      // whole input is lexed and not silently skipped.
      expect(checkCliDispatch(`${PASS_SOURCE}\n${statement}`)).toEqual([]);
    });
  }

  /** A raw `LF`, `CR` or `CRLF` inside a quoted string is a syntax error: fail closed. */
  const REJECTED: readonly (readonly [string, string])[] = [
    ['a raw LF inside single quotes', `const s7 = 'a${LF}b';`],
    ['a raw LF inside double quotes', `const s7 = "a${LF}b";`],
    ['a raw CR inside single quotes', `const s8 = 'a${CR}b';`],
    ['a raw CRLF inside single quotes', `const s9 = 'a${CRLF}b';`],
    ['a raw CRLF inside double quotes', `const s9 = "a${CRLF}b";`],
    ['a single-quoted string that never closes', `const s10 = 'a${LS}b;`],
    ['a double-quoted string that never closes', `const s10 = "a${PS}b;`],
  ];

  for (const [label, statement] of REJECTED) {
    it(`fails closed on ${label}`, () => {
      expectFailure(`${PASS_SOURCE}\n${statement}`, 'unterminated string literal');
    });
  }

  it('does not treat a U+2028 inside a string as the end of a preceding line comment', () => {
    // The `//` comment ends at the first real terminator; the string after it is code, and the
    // U+2028 inside that string must not make the rest of the input disappear.
    const source = [
      PASS_SOURCE,
      '// note',
      `const text = 'a${LS}b';`,
      "import { executeView } from './view-dispatch.js';",
      'const extra = executeView;',
      'void extra;',
    ].join(LF);

    expectFailure(
      source,
      "rule 1: runtime import from './view-dispatch.js' is not in the allowed table",
    );
  });
});

describe('the type-only import table stays the approved set (§10.2 rule 1)', () => {
  it('rejects importing the command-table option types from ./commands.js', () => {
    expectFailure(
      [
        PASS_SOURCE,
        "import type { CommandOptionsByName, ViewCommandName } from './commands.js';",
        'type opts = [CommandOptionsByName, ViewCommandName];',
      ].join('\n'),
      "rule 1: type-only import from './commands.js' is not in the allowed table",
    );
  });

  it('rejects a type-only import of just one of them', () => {
    expectFailure(
      [
        PASS_SOURCE,
        "import type { CommandOptionsByName } from './commands.js';",
        'type opts = CommandOptionsByName;',
      ].join('\n'),
      "rule 1: type-only import from './commands.js' is not in the allowed table",
    );
  });
});

describe('a prototype name used as a specifier fails closed', () => {
  it('reports `constructor` and `__proto__` as not in the table instead of throwing', () => {
    expectFailure(
      `${PASS_SOURCE}\nimport { serialize } from 'constructor';`,
      "rule 1: runtime import from 'constructor' is not in the allowed table",
    );
    expectFailure(
      `${PASS_SOURCE}\nimport type { Integration } from '__proto__';`,
      "rule 1: type-only import from '__proto__' is not in the allowed table",
    );
    expectFailure(
      `${PASS_SOURCE}\nimport { VERSION } from 'toString';`,
      "rule 1: runtime import from 'toString' is not in the allowed table",
    );
  });
});

describe('string line continuations advance by exactly their length (§10.2 item 2)', () => {
  // Real code points, built from their numbers, so the input never contains the six-character
  // text `\u2028` and never confuses an escape with a terminator.
  const LF = String.fromCharCode(0x0a);
  const CR = String.fromCharCode(0x0d);
  const CRLF = String.fromCharCode(0x0d, 0x0a);
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);

  const CONTINUATIONS: readonly (readonly [string, string])[] = [
    ['LF', LF],
    ['CR', CR],
    ['CRLF', CRLF],
    ['U+2028', LS],
    ['U+2029', PS],
  ];

  // Node 24 (`new Function`) agrees with every expectation below: a continuation is `\` plus its
  // terminator (`\`+CRLF counts as one), it contributes no text, and the next character is content.

  for (const [label, terminator] of CONTINUATIONS) {
    it(`accepts backslash + ${label} immediately before the closing quote`, () => {
      // The continuation is the last thing in the string: an over-long advance would swallow the
      // closing quote and leave the input unterminated, so this case fails if the arithmetic is off.
      expect(checkCliDispatch(`${PASS_SOURCE}\nconst end = 'a\\${terminator}';`)).toEqual([]);
      expect(checkCliDispatch(`${PASS_SOURCE}\nconst end = "a\\${terminator}";`)).toEqual([]);
    });

    it(`keeps the character after backslash + ${label} as string content`, () => {
      // The module specifier is a string token and rule 1 prints its text, so the message is a
      // direct assertion on what the lexer produced: the `d` after the continuation must survive.
      const result = check(
        `${PASS_SOURCE}\nimport { executeView } from './view\\${terminator}dispatch.js';`,
      );
      expect(result).toContain(
        "rule 1: runtime import from './viewdispatch.js' is not in the allowed table",
      );
      expect(result).not.toContain('./viewispatch.js');
    });

    it(`still detects a banned import after backslash + ${label}`, () => {
      expectFailure(
        `${PASS_SOURCE}\nconst s = 'a\\${terminator}b';\nimport { executeView } from './view-dispatch.js';`,
        "rule 1: runtime import from './view-dispatch.js' is not in the allowed table",
      );
    });
  }

  // Raw LF, CR and CRLF stay syntax errors even when they sit right before the closing quote.
  for (const [label, terminator] of [
    ['LF', LF],
    ['CR', CR],
    ['CRLF', CRLF],
  ] as const) {
    it(`still rejects a raw ${label} immediately before the closing quote`, () => {
      expectFailure(`${PASS_SOURCE}\nconst bad = 'a${terminator}';`, 'unterminated string literal');
    });
  }
});
