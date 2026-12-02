/**
 * `tests/helpers/cli-dispatch-check.ts` — the static dispatch-binding check (T-39f, §10.2 item 2;
 * `docs/proposals/indexes-command.md`).
 *
 * **What it answers.** A pure `checkCliDispatch(sourceText): string[]`: an empty array when `src/cli.ts`
 * satisfies every dispatch rule of §10.2, otherwise one human-readable violation per broken rule. It
 * is a test helper, not part of the shipped CLI, and it never touches the filesystem.
 *
 * **Why a hand-written lexer.** With the pinned `typescript` 7.0.2 the ordinary root import exposes
 * `version` but not `createSourceFile`, and the proposal (correctly) refuses to depend on an unstable
 * entry point or to add a dependency for this. So the check is a narrow token rule over a small lexer:
 * comments are dropped, the literal text of strings and templates is not code (the `${…}` parts of a
 * template are), and anything the lexer cannot classify — a regular-expression literal, an unbalanced
 * brace, an unterminated string — is a violation, so the check **fails closed**.
 *
 * **The rules, one function each** (§10.2 item 2):
 *
 * 1. the runtime imports are **exactly** the allowed `(specifier, name)` pairs — all 7 modules and
 *    all 8 pairs must be present and nothing else — each a plain named import with no alias, no
 *    `type` modifier inside the braces, no default, no namespace, no side-effect-only form, no
 *    dynamic `import(` and no `require(`; an import list that names no binding is rejected, the
 *    canonical `resolveCommand` binding must exist (an occurrence count alone is not enough), and
 *    type-only imports are allowed only from `./json/index.js` and `./validate/index.js` with the
 *    names listed — the approved §10.2 set, which this check keeps exact;
 * 2. the identifier `resolveCommand` occurs exactly twice: its import and the dispatch;
 * 3. exactly one `.execute` and it is a **call** — `.execute(` followed by a balanced argument list
 *    — whose receiver is `resolveCommand(<balanced arguments>)` immediately preceded by `await`; a
 *    bare `.execute` reference is rejected;
 * 4. no `run…Command`, `COMMAND_TABLE`, `entry` or `pipeline` identifier;
 * 5. `createPipeline` and `DEFAULT_RESOURCE_BUDGETS` occur exactly twice each — their import and the
 *    one envelope call — and `DEFAULT_RESOURCE_BUDGETS` is only ever read as `.envelope`.
 *
 * **Line terminators.** `LF`, `CRLF`, `CR`, `U+2028` and `U+2029` all end a `//` comment and the
 * shebang, so a banned import after a comment is never swallowed. Inside a quoted string the lexer
 * follows ECMAScript: raw `U+2028`/`U+2029` are content, raw `LF`/`CR`/`CRLF` fail closed, and a
 * backslash before any line terminator is one line continuation (`\` + `CRLF` included).
 *
 * **What it does not check:** computed or dynamic access, anything outside `src/cli.ts`, or which
 * command name is passed (the argv suite owns that).
 */

interface Token {
  readonly kind: 'ident' | 'punct' | 'string' | 'template' | 'number';
  readonly value: string;
}

/** Every punctuation character the lexer emits; `/` is deliberately absent (see `lex`). */
const PUNCTUATION = new Set('(){}[],;:.=+-*!?<>|&%^~@'.split(''));

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;
const DIGIT = /[0-9]/;

/** §10.2 rule 1's runtime table: specifier → the only names allowed from it. */
const RUNTIME_IMPORTS: Readonly<Record<string, readonly string[]>> = {
  './budget/index.js': ['DEFAULT_RESOURCE_BUDGETS'],
  './index.js': ['VERSION'],
  './json/index.js': ['serialize', 'toJsonString'],
  './pipeline.js': ['createPipeline'],
  './validate/index.js': ['integrate'],
  './text/index.js': ['quoteArg'],
  './commands.js': ['resolveCommand'],
};

/** §10.2 rule 1's type-only table: erased, so never a runtime import. */
const TYPE_IMPORTS: Readonly<Record<string, readonly string[]>> = {
  './json/index.js': [
    'JsonColumnsCommand',
    'JsonCommand',
    'JsonRelationsCommand',
    'JsonTablesCommand',
  ],
  './validate/index.js': ['Integration'],
};

/** JavaScript's line terminators: `LF`, `CR`, `U+2028` and `U+2029`. */
const LINE_TERMINATORS = new Set(['\n', '\r', '\u2028', '\u2029']);

/** True for any line terminator a `//` comment, a string literal or the shebang must respect. */
function isLineTerminator(ch: string): boolean {
  return LINE_TERMINATORS.has(ch);
}

/** `runTablesCommand`, `runColumnsCommand`, … — the direct runner calls rule 4 forbids in `cli.ts`. */
const RUNNER_IDENT = /^run[A-Za-z0-9_]*Command$/;

/** Identifiers rule 4 forbids outright: the table, its factory and a pipeline in the wrong place. */
const FORBIDDEN_IDENTS: readonly string[] = ['COMMAND_TABLE', 'entry', 'pipeline'];

interface LexResult {
  readonly tokens: readonly Token[];
  readonly error: string | null;
}

/** Lex `source` into code tokens, dropped comments and opaque string/template-literal text. */
function lex(source: string): LexResult {
  const tokens: Token[] = [];
  const length = source.length;
  let index = 0;
  let error: string | null = null;

  // The shebang is not code (and would otherwise look like a `/` the lexer refuses). It ends at the
  // first line terminator of any spelling, so a CR-only or U+2028 file is not swallowed whole.
  if (source.startsWith('#!')) {
    index = 2;
    while (index < length && !isLineTerminator(source[index] ?? '')) index += 1;
  }

  const push = (kind: Token['kind'], value: string): void => {
    tokens.push({ kind, value });
  };

  const fail = (message: string): boolean => {
    if (error === null) error = message;
    return false;
  };

  const isWhitespace = (ch: string): boolean =>
    ch === ' ' ||
    ch === '\t' ||
    ch === '\f' ||
    ch === '\v' ||
    // `LF`, `CR` (also the `CRLF` pair), `U+2028` and `U+2029` are all whitespace to the lexer.
    isLineTerminator(ch);

  /**
   * A quoted string: its text is one `string` token, escapes included, never code.
   *
   * This follows ECMAScript's own string rules, checked against Node 24 (`new Function`):
   *
   * - a raw `LF`, `CR` or `CRLF` inside a quoted string is a syntax error and fails closed;
   * - raw `U+2028` and `U+2029` are ordinary string content (ES2019+), so they are accepted;
   * - a backslash followed by a line terminator is a **line continuation**, consumed and not part
   *   of the text, and `\` + `CRLF` is one continuation (not `\` + `CR` and a stray `LF`);
   * - any other backslash escape is kept verbatim in the token text.
   */
  const readString = (quote: string): boolean => {
    index += 1;
    let value = '';
    while (index < length) {
      const ch = source[index];
      if (ch === undefined) break;
      if (ch === '\\') {
        const next = source[index + 1];
        if (next === undefined) return fail('unterminated string literal');
        // `index` still points at the backslash here, and every advance below is measured from it:
        // the continuation is exactly `\` + its terminator, so `\` + LF, `\` + CR, `\` + U+2028
        // and `\` + U+2029 are 2 code units, and `\` + CRLF is 3 (`\`, CR, LF). Nothing after the
        // continuation is skipped and the continuation contributes no text.
        if (next === '\r' && source[index + 2] === '\n') {
          index += 3;
          continue;
        }
        if (isLineTerminator(next)) {
          index += 2;
          continue;
        }
        value += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (ch === quote) {
        index += 1;
        push('string', value);
        return true;
      }
      // A raw CR, LF or CRLF cannot appear in a quoted string; U+2028/U+2029 can.
      if (ch === '\n' || ch === '\r') return fail('unterminated string literal');
      value += ch;
      index += 1;
    }
    return fail('unterminated string literal');
  };

  /**
   * A template literal: literal parts become `template` tokens, and each `${…}` is lexed as code up
   * to its balanced closing brace. Nested templates recurse.
   */
  const readTemplate = (): boolean => {
    index += 1;
    let text = '';
    while (index < length) {
      const ch = source[index];
      if (ch === '\\') {
        text += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (ch === '`') {
        index += 1;
        push('template', text);
        return true;
      }
      if (ch === '$' && source[index + 1] === '{') {
        push('template', text);
        text = '';
        index += 2;
        if (!lexCode(true)) return false;
        continue;
      }
      text += ch;
      index += 1;
    }
    return fail('unterminated template literal');
  };

  /**
   * Code, either the whole file (`stopAtBrace === false`) or one `${…}` interpolation.
   *
   * `depth` counts braces inside an interpolation only: the `}` that closes it is the first one at
   * depth `0`. In the whole file every `}` has a partner, so an unpaired one is a lexer error.
   */
  const lexCode = (stopAtBrace: boolean): boolean => {
    let depth = 0;
    while (index < length) {
      const ch = source[index];
      if (ch === undefined) break;
      if (isWhitespace(ch)) {
        index += 1;
        continue;
      }
      if (ch === '/' && source[index + 1] === '/') {
        // A line comment ends at the first line terminator of any spelling (LF, CRLF, CR,
        // U+2028, U+2029), so nothing after the comment can be hidden from the rules.
        index += 2;
        while (index < length && !isLineTerminator(source[index] ?? '')) index += 1;
        continue;
      }
      if (ch === '/' && source[index + 1] === '*') {
        const end = source.indexOf('*/', index + 2);
        if (end === -1) return fail('unterminated block comment');
        index = end + 2;
        continue;
      }
      if (ch === '/') {
        return fail('a `/` token cannot be lexed (a regular-expression literal is not supported)');
      }
      if (ch === "'" || ch === '"') {
        if (!readString(ch)) return false;
        continue;
      }
      if (ch === '`') {
        if (!readTemplate()) return false;
        continue;
      }
      if (stopAtBrace && ch === '}' && depth === 0) {
        index += 1;
        return true;
      }
      if (ch === '{') {
        depth += 1;
        push('punct', ch);
        index += 1;
        continue;
      }
      if (ch === '}') {
        if (depth === 0) return fail('unbalanced `}`');
        depth -= 1;
        push('punct', ch);
        index += 1;
        continue;
      }
      if (PUNCTUATION.has(ch)) {
        push('punct', ch);
        index += 1;
        continue;
      }
      if (IDENT_START.test(ch)) {
        let value = ch;
        index += 1;
        while (index < length) {
          const part = source[index];
          if (part === undefined || !IDENT_PART.test(part)) break;
          value += part;
          index += 1;
        }
        push('ident', value);
        continue;
      }
      if (DIGIT.test(ch)) {
        let value = ch;
        index += 1;
        while (index < length) {
          const part = source[index];
          if (part === undefined || !/[0-9._]/.test(part)) break;
          value += part;
          index += 1;
        }
        push('number', value);
        continue;
      }
      return fail(`unhandled character ${JSON.stringify(ch)}`);
    }
    if (stopAtBrace) return fail('unterminated template interpolation');
    return true;
  };

  const ok = lexCode(false);
  return ok ? { tokens, error: null } : { tokens, error };
}

/** The indexes of every `ident` token whose value is `name`. */
function identOccurrences(tokens: readonly Token[], name: string): number[] {
  const found: number[] = [];
  for (const [at, token] of tokens.entries()) {
    if (token.kind === 'ident' && token.value === name) found.push(at);
  }
  return found;
}

function isPunct(token: Token | undefined, value: string): boolean {
  return token !== undefined && token.kind === 'punct' && token.value === value;
}

function isIdent(token: Token | undefined, value: string): boolean {
  return token !== undefined && token.kind === 'ident' && token.value === value;
}

interface ImportScan {
  readonly violations: readonly string[];
  /** Token indexes of the imported names (rule 1's bindings), so a later rule can tell them apart. */
  readonly nameIndexes: ReadonlySet<number>;
}

/** The whole of rule 1: every import in the file must be one of the two allowed tables. */
function checkImports(tokens: readonly Token[]): ImportScan {
  const violations: string[] = [];
  const nameIndexes = new Set<number>();
  const seenRuntime = new Set<string>();
  const seenType = new Set<string>();
  // Rule 1 is an exact set: every runtime `(specifier, name)` pair the table requires is recorded
  // here, and anything the table does not name is already a violation.
  const foundRuntime = new Set<string>();

  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (!isIdent(token, 'import')) continue;

    const afterImport = tokens[at + 1];
    if (isPunct(afterImport, '(')) {
      violations.push('rule 1: a dynamic `import(` is not an allowed import form');
      continue;
    }

    let cursor = at + 1;
    let typeOnly = false;
    if (isIdent(tokens[cursor], 'type')) {
      typeOnly = true;
      cursor += 1;
    }

    if (tokens[cursor]?.kind === 'string') {
      violations.push("rule 1: a side-effect-only `import '…'` is not an allowed import form");
      at = cursor;
      continue;
    }

    if (!isPunct(tokens[cursor], '{')) {
      violations.push("rule 1: only a plain named import `import { name } from '…'` is allowed");
      continue;
    }
    cursor += 1;

    const names: number[] = [];
    let closed = false;
    let broken = false;
    while (cursor < tokens.length) {
      const current = tokens[cursor];
      if (isPunct(current, '}')) {
        closed = true;
        cursor += 1;
        break;
      }
      if (isPunct(current, ',')) {
        cursor += 1;
        continue;
      }
      if (current === undefined || current.kind !== 'ident') {
        violations.push('rule 1: an import list may hold only plain names');
        broken = true;
        break;
      }
      if (isIdent(tokens[cursor + 1], 'as')) {
        violations.push(`rule 1: an aliased import (\`${current.value} as …\`) is not allowed`);
        broken = true;
        break;
      }
      if (current.value === 'type' && tokens[cursor + 1]?.kind === 'ident') {
        violations.push(
          'rule 1: a `type` modifier inside the braces is not an allowed import form',
        );
        cursor += 2;
        continue;
      }
      names.push(cursor);
      cursor += 1;
    }
    if (broken) continue;
    if (!closed) {
      violations.push('rule 1: an import list is not closed');
      continue;
    }

    if (!isIdent(tokens[cursor], 'from')) {
      violations.push("rule 1: an import must be `import … from '<specifier>'`");
      continue;
    }
    const specifierToken = tokens[cursor + 1];
    if (specifierToken === undefined || specifierToken.kind !== 'string') {
      violations.push("rule 1: an import must be `import … from '<specifier>'`");
      continue;
    }
    cursor += 2;
    const specifier = specifierToken.value;

    const table = typeOnly ? TYPE_IMPORTS : RUNTIME_IMPORTS;
    // Own-property lookup only: a specifier such as `constructor` or `__proto__` must be "not in
    // the table", never a function inherited from `Object.prototype` (which used to throw).
    const allowed = Object.hasOwn(table, specifier) ? table[specifier] : undefined;
    const form = typeOnly ? 'type-only' : 'runtime';
    if (names.length === 0) {
      violations.push(
        `rule 1: the ${form} import from '${specifier}' names no binding; the runtime table is an exact set`,
      );
    }
    if (allowed === undefined) {
      violations.push(`rule 1: ${form} import from '${specifier}' is not in the allowed table`);
    } else {
      const seen = typeOnly ? seenType : seenRuntime;
      if (seen.has(specifier)) {
        violations.push(`rule 1: the specifier '${specifier}' is imported twice`);
      }
      seen.add(specifier);
      for (const nameIndex of names) {
        const nameToken = tokens[nameIndex];
        const name = nameToken === undefined ? '' : nameToken.value;
        if (!allowed.includes(name)) {
          violations.push(`rule 1: '${name}' is not an allowed ${form} export of '${specifier}'`);
        }
        if (!typeOnly) {
          const pair = `${specifier}\u0000${name}`;
          if (foundRuntime.has(pair)) {
            violations.push(`rule 1: '${name}' from '${specifier}' is imported twice`);
          }
          foundRuntime.add(pair);
        }
        nameIndexes.add(nameIndex);
      }
    }

    if (isPunct(tokens[cursor], ';')) cursor += 1;
    at = cursor - 1;
  }

  // The exact set, the other way round: a required pair that no import declares is a violation, so
  // deleting an import — or hiding one behind a comment the lexer now ends correctly — cannot pass.
  for (const [specifier, allowedNames] of Object.entries(RUNTIME_IMPORTS)) {
    for (const name of allowedNames) {
      if (foundRuntime.has(`${specifier}\u0000${name}`)) continue;
      violations.push(
        `rule 1: the required runtime import '${name}' from '${specifier}' is missing; the runtime table is an exact set`,
      );
    }
  }

  return { violations, nameIndexes };
}

/** Rules 2–5 over the code tokens. */
function checkDispatchRules(tokens: readonly Token[], nameIndexes: ReadonlySet<number>): string[] {
  const violations: string[] = [];

  // Rule 2: the identifier occurs exactly twice — the import and the dispatch.
  const resolveCommand = identOccurrences(tokens, 'resolveCommand');
  if (resolveCommand.length !== 2) {
    violations.push(
      `rule 2: \`resolveCommand\` occurs ${String(resolveCommand.length)} times; exactly two (the import and the dispatch) are allowed`,
    );
  }

  // Rule 3: exactly one `.execute`, it is a **call**, its receiver the canonical call, and that
  // call is preceded by `await`. A bare `.execute` reference (no argument list) is rejected.
  const executeSites: number[] = [];
  for (let at = 0; at + 1 < tokens.length; at += 1) {
    if (isPunct(tokens[at], '.') && isIdent(tokens[at + 1], 'execute')) executeSites.push(at);
  }
  if (executeSites.length !== 1) {
    violations.push(
      `rule 3: \`.execute\` occurs ${String(executeSites.length)} times; exactly one dispatch call is allowed`,
    );
  }
  for (const site of executeSites) {
    const dot = site;
    // Call, not reference: the property must be followed by its argument list, and that list must
    // close. `.execute;`, `.execute === f` and a truncated `.execute(` all fail closed here.
    if (!isPunct(tokens[dot + 2], '(')) {
      violations.push(
        'rule 3: `.execute` is referenced, not called; the only use must be `await resolveCommand(…).execute({…})`',
      );
      continue;
    }
    let args = 0;
    let close = -1;
    for (let at = dot + 2; at < tokens.length; at += 1) {
      if (isPunct(tokens[at], '(')) args += 1;
      if (isPunct(tokens[at], ')')) {
        args -= 1;
        if (args === 0) {
          close = at;
          break;
        }
      }
    }
    if (close === -1) {
      violations.push('rule 3: the `.execute` call has no balanced argument list');
      continue;
    }
    if (!isPunct(tokens[dot - 1], ')')) {
      violations.push(
        'rule 3: `.execute` must be called on `resolveCommand(…)`, not on a stored value',
      );
      continue;
    }
    let depth = 0;
    let open = -1;
    for (let at = dot - 1; at >= 0; at -= 1) {
      if (isPunct(tokens[at], ')')) depth += 1;
      if (isPunct(tokens[at], '(')) {
        depth -= 1;
        if (depth === 0) {
          open = at;
          break;
        }
      }
    }
    if (open === -1) {
      violations.push('rule 3: the `.execute` receiver has no balanced call');
      continue;
    }
    if (!isIdent(tokens[open - 1], 'resolveCommand')) {
      violations.push('rule 3: the `.execute` receiver must be `resolveCommand(…)`');
      continue;
    }
    if (!isIdent(tokens[open - 2], 'await')) {
      violations.push('rule 3: `resolveCommand(…).execute(…)` must be awaited in place');
    }
  }

  // Rule 4: no direct runner call, no table, no factory name, no stray pipeline identifier.
  for (const token of tokens) {
    if (token.kind !== 'ident') continue;
    if (RUNNER_IDENT.test(token.value)) {
      violations.push(`rule 4: \`${token.value}\` is a direct runner call and is not allowed here`);
    }
    if (FORBIDDEN_IDENTS.includes(token.value)) {
      violations.push(`rule 4: the identifier \`${token.value}\` is not allowed in \`src/cli.ts\``);
    }
    if (token.value === 'require') {
      violations.push('rule 1: `require(` is not an allowed import form');
    }
  }

  // Rule 5: one envelope pipeline, built once from the envelope profile and nothing else.
  for (const name of ['createPipeline', 'DEFAULT_RESOURCE_BUDGETS'] as const) {
    const occurrences = identOccurrences(tokens, name);
    if (occurrences.length !== 2) {
      violations.push(
        `rule 5: \`${name}\` occurs ${String(occurrences.length)} times; exactly two (the import and the one envelope call) are allowed`,
      );
    }
  }
  const pipelineCall = identOccurrences(tokens, 'createPipeline').filter(
    (at) => !nameIndexes.has(at),
  );
  for (const at of pipelineCall) {
    const expected = ['(', 'DEFAULT_RESOURCE_BUDGETS', '.', 'envelope', ')'];
    const actual = [1, 2, 3, 4, 5].map((offset) => {
      const token = tokens[at + offset];
      if (token === undefined) return '';
      return token.kind === 'punct' ? token.value : token.value;
    });
    const matches = expected.every((value, position) => actual[position] === value);
    if (!matches) {
      violations.push(
        'rule 5: the only `createPipeline(…)` here must be `createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope)`',
      );
    }
  }
  for (const at of identOccurrences(tokens, 'DEFAULT_RESOURCE_BUDGETS')) {
    if (nameIndexes.has(at)) continue;
    if (!isPunct(tokens[at + 1], '.') || !isIdent(tokens[at + 2], 'envelope')) {
      violations.push(
        'rule 5: `DEFAULT_RESOURCE_BUDGETS` may only be read as `.envelope` in `src/cli.ts`',
      );
    }
  }

  return violations;
}

/**
 * Check one `cli.ts` source text against every dispatch rule of §10.2 item 2.
 *
 * Returns the violations in the order the rules are checked; an empty array means the source
 * satisfies all five rules. Failing to lex is itself one violation (the check fails closed).
 */
export function checkCliDispatch(sourceText: string): string[] {
  const { tokens, error } = lex(sourceText);
  if (error !== null) {
    return [`lexer: ${error}; the check fails closed on syntax it cannot classify`];
  }

  const { violations, nameIndexes } = checkImports(tokens);
  return [...violations, ...checkDispatchRules(tokens, nameIndexes)];
}
