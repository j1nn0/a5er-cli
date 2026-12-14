# Proposal — detailed `columns` and `relations` listings (`--detail`)

## Status and baseline

> **Status: design proposal r3, written for a limited independent re-confirmation of F-1…F-6. Not
> re-confirmed, not accepted, not implemented.** r1 and r2 each received an independent review result
> of CONDITIONAL, which the administrator accepted; r2 applied R-1…R-10 and r3 applies the six
> remaining findings F-1…F-6 only. The administrator decisions D-1…D-8 (§17.1) and the accepted R-1,
> R-3 and R-10 content are unchanged. Nothing here is shipped behaviour. This document changes
> no code, test, fixture, golden, help text, README, Agent Skill, version tooling or version. The one
> contract rule change it needs is made in `docs/architecture.md` (§4.1) and is a rule, not a shipped
> envelope. Design acceptance, implementation authorisation, any resource measurement, integration
> into `main`, a version bump and publication are **separate decisions**; approving this document
> grants none of the others. `export`, `search`, `summary`, `diff`, `dependencies` and DDL stay out
> of scope, and `TBD-O8` (`docs/architecture.md:1687`) stays undecided.

| | |
|---|---|
| Baseline | `main` at `1c92987956ae2add2096454dd906a742c700bf0f` (`docs: add README banner image`) |
| Relation to the tag | `v0.3.0` peels to `b1c71aacf6be7ec88e75f2b336f5ebfbd51c4764`. `git diff b1c71aa 1c92987` over `src/`, `tests/`, `scripts/`, `package.json` and `pnpm-lock.yaml` changes three `src/` files (`cli.ts`, `indexes-command.ts`, `indexes-guard.ts`); a diff filter that drops comment lines and blank lines leaves **no changed code line**, so the differences are comments only. This was a text filter over the diff, not a comparison of build outputs; WU-1 must compare the outputs (§15.3). |
| Package | `@j1nn0/a5er-cli` `0.3.0` |
| Contract | `CONTRACT_VERSION` `0.1.0` (`src/json/envelope.ts:70`) |
| CLI verbs | six: `inspect`, `validate`, `tables`, `columns`, `relations`, `indexes` — and still six after this work |
| JSON contract identifiers | six today; eight if this proposal is implemented (adds `columns-detail`, `relations-detail`) |
| Target release | `v0.4.0` is a candidate only; no version bump is made or requested here |
| Tracks | [issue #27](https://github.com/j1nn0/a5er-cli/issues/27) (resource exhaustion; open; accepted deferral) for §13; [issue #37](https://github.com/j1nn0/a5er-cli/issues/37) (macOS `ENOTCONN`, open) for §12 |
| Scope | The `--detail` mode of `columns` and `relations`: grammar, semantics, provenance, text and JSON contracts, resource analysis, tests, work units |
| Out of scope | Implementation; `export` and every other candidate command; DDL generation; any change to semantic rules, diagnostics, budgets, exit codes or to `inspect`/`validate`/`tables`/`indexes`; Skill and eval edits (§16 only plans them) |

**Provenance of the review input.** The corrections of r2 (R-1…R-10) and r3 (F-1…F-6) were taken from
the administrator's itemised instructions and each was re-checked against the code and the committed
fixtures. Where a statement rests on a review alone it is not made here.

Normative words (**must**, **must not**, **never**) are requirements on an implementation this
proposal would authorise. Every claim carries one label:

| Label | Meaning |
|---|---|
| **[SHIPPED]** | Established by the accepted code or tests at the baseline (file and line cited). |
| **[DOC]** | Stated by the vendored format documents (`docs/format-coverage.md`, `docs/architecture.md`). |
| **[OBS]** | Observed by running the v0.3.0 build over a committed synthetic fixture, or over a small synthetic document written to a temporary directory. |
| **[PROPOSED]** | New behaviour this document recommends. |
| **[DECIDED]** | Fixed by an administrator decision recorded in §17.1. |
| **[PENDING]** | Needs an administrator approval or a measurement not yet made (§17.2, §13). |
| **[DERIVED]** | Follows by arithmetic from cited code or observed figures; no run is claimed. |

All example output is **hand-derived** from the fixtures or generated documents named beside it.
None was produced by an implementation of this proposal. JSON examples are **illustrative and
abbreviated** (`…`, `<path>`); they are explanations, not wire expectations. Complete one-line wire
expectations are authored independently in the test helpers of WU-2/WU-3 (§15.1). No real `.a5er`
file, schema or envelope was used.

### Revision map r2 → r3

| Finding | Where it is addressed |
|---|---|
| F-1 arity, primary-key states, origin and AC-7, `plain` | §3.4, §7.3, §7.4, §7.6, §9.3, §15.2, AC-7 |
| F-2 accessor input, exhaustive pairing, complexity | §7.5 (accessor, A-7), §14.1, §14.3, §15.2 |
| F-3 DEL-3e and the identifier-as-verb cases | §4.3, §6.2, §15.2, AC-4 |
| F-4 measurement shapes, configuration identity, measurement points | §13.5, AC-11 |
| F-5 fence matrix, baseline, mismatch | §15.3 |
| F-6 test layers, WU-0/2/3/4 | §7.5, §15.2, §18, AC-6 |

### Revision map r1 → r2

| Item | Where it is addressed |
|---|---|
| R-1 contract rule, B-id, type boundary | §4.1, §5, §11, §14.1 |
| R-2 columns provenance and value origin | §7 |
| R-3 relation slot rules and `check` order | §8 |
| R-4 complexity | §14.3 |
| R-5 text/JSON contract and examples | §9, §10 |
| R-6 grammar and enumerated deltas | §4.2, §6 |
| R-7 resource analysis and measurement plan | §13 |
| R-8 normal-mode regression fence | §15.3 |
| R-9 work units | §18 |
| R-10 Skill fallback | §16 |
| Open items | §17.3 |

## 1. Background and motivation

`columns` and `relations` answer "which names" and "how far did they resolve", and stop there. The
information a reader usually wants next — a column's type, nullability, key order, default and
comment; which column maps to which across a relationship — is held in the semantic model and
reaches the user only through `inspect`.

**[OBS]** On synthetic fixtures (v0.3.0 build, output sizes in bytes):

| Fixture | Source | `inspect` | `tables` text | `columns --format json` (one entity) |
|---|---:|---:|---:|---:|
| `fmt-01-baseline` | 935 | 22,251 | 723 | — |
| `txt-01-multi-table-view` | 1,171 | 29,397 | 896 | — |
| `sem-07-domains-commonfields` | 511 | 12,691 | 512 | — |
| `val-06-composite-pk` (3 columns) | — | 8,950 | — | 1,931 (whole document) |

`columns` lists, per effective column, only `pname`, `logicalName`, `source`, `span` and `collision`;
its text table is `N PNAME LNAME SRC COLL`. The data type, `NOT NULL`, key order, default value and
comment of the same column exist only in `inspect`'s `schema.objects[].fields[]`
(`src/json/envelope.ts:173-198`), about 1.5 KB per column with provenance (**[OBS]** 1,514 B and
1,470 B for two `val-06` columns). `relations` carries only the two slot *counts* and the raw
cardinality tokens; the column names of each side exist only in `inspect`'s
`schema.relations[].fromColumns/toColumns` (`src/json/envelope.ts:615-637`). The code says so
deliberately: "the per-column detail is the `inspect` envelope's `schema.relations`"
(`src/view/relations.ts:88-93`).

The motivation is a **measured capability gap**, not measured demand: a question such as "what are
the types of `users`?" or "which columns does this relationship map?" is answered today only by
reading, or writing an extraction script for, a full `inspect` envelope (the Skill ships such a
script, `skills/a5er-cli/SKILL.md:41-61`). This repository holds no usage data and this document
claims none. `export` does not depend on this work technically; detail listings come first for their
direct value and because their projection is reusable (administrator decision C-5).

## 2. Goals and non-goals

### 2.1 Goals

1. G-1 `columns --detail` and `relations --detail`, each in `text` and `json`, explicit opt-in.
2. G-2 Detail values keep the declared / defaulted / inferred / unrecognised distinctions the model
   already makes, and never turn an unknown into a value.
3. G-3 Every detail row is traceable to exactly one source record by construction, never by name.
4. G-4 The six commands' normal output, contract, exit codes and goldens do not change by one byte,
   apart from the enumerated deltas of §4.2.
5. G-5 The existing pipeline, semantic model, selection helper, streaming encoder, text helpers and
   bounded writer are reused; no second parse, no `inspect` envelope in between.
6. G-6 A reviewable resource analysis and a limited measurement plan that gates enablement on `main`.

### 2.2 Non-goals

- N-1 DDL, SQL type mapping, domain resolution to a DBMS type, evaluation of a default expression
  (`docs/architecture.md:1715-1717`, A16 at `:1647`).
- N-2 Any statement about the real database: a mapping shown here is the diagram's declared
  relationship mapping, not a foreign-key constraint, its direction, enforcement or validity (§8.1).
- N-3 New diagnostics, new semantic validation, or a changed meaning of an existing diagnostic.
- N-4 `export`, `search`, `summary`, `diff`, `dependencies`; a JSON Schema file; `--ast`.
- N-5 Changes to `indexes`, to argv rules unrelated to `--detail` (a name operand that begins with `-`
  stays unselectable), or to issue #37.
- N-6 New resource budgets, calibration, or ceiling changes. §13 analyses and plans only.
- N-7 Skill, eval and README edits in this change; §16 and WU-6 plan them. The only other file this
  change touches is `docs/architecture.md` (§4.1).

## 3. Existing implementation and gaps

### 3.1 The command path **[SHIPPED]**

```text
argv → parse() ──► Invocation ──► dispatchView ──► COMMAND_TABLE[key].execute
                                                     │  (pipeline frozen with the entry's budget)
        run*Command: Phase A (eager, guarded): pipeline(path) → integrate() → [select]
                     Phase B (lazy, inside writeOutput's guard):
                         build*Envelope(input, integration, ctx)  →  encodeJson | render*Text
                     writeOutput(stdoutChunks, stderrLines, readCode)
```

- `parse()` (`src/cli.ts:239-351`): a left-to-right scan in which `--help/-h` and `--version/-v` set
  flags (`:249-256`), `--format` consumes the next token (`:257-279`), and any other `-…` token is
  misuse (`:280-282`); the **leftmost violation ends the scan**, so a bad `--format` value or an
  unknown option is reported even when `--help` is present. Then, in order: help (`:286`), version
  (`:287`), a command word (`:289-296`), a non-empty file operand (`:298-302`), the per-verb operand
  rules and early returns (`columns` `:305-317`, `indexes` `:319-331`, the rest `:333-341`), and the
  per-command format check (`:343-348`).
- `runColumnsCommand` (`src/columns-command.ts:102-167`) and `runRelationsCommand`
  (`src/relations-command.ts:70-111`) share the shape above. A throw in Phase A answers exit `70`; a
  throw while the writer pulls Phase B chunks is reported by the writer as a generation failure.
- `COMMAND_TABLE` (`src/commands.ts:139-143`): `columns` and `relations` use
  `DEFAULT_RESOURCE_BUDGETS.tables` (`src/budget/admission.ts:183-189`), frozen per entry by `entry()`
  (`src/commands.ts:103`). The CLI verbs are the `COMMANDS` array (`src/cli.ts:153-160`).
- Selection: `selectObject()` (`src/view/selection.ts:59`) walks `ObjectIdentity[]` by exact decoded
  `PName`; `columns` accepts entity or view, a subtype is ineligible (exit `4`).
- Renderers consume the **JSON envelope object** (`renderColumnsText(envelope: JsonColumnsEnvelope)`,
  `src/text/columns.ts:257`), so text and JSON come from one projection.

### 3.2 What `columns` and `relations` project today **[SHIPPED]**

| | `columns` | `relations` |
|---|---|---|
| Builder | `buildColumnsEnvelope` (`src/view/columns.ts:159`) | `buildRelationsEnvelope` (`src/view/relations.ts:118`) |
| Envelope | 10 keys, `result` at position 7 | same; `RELATION_ROW_KEYS` pins the row (`src/view/relations.ts:51-64`) |
| Row/column record | `JsonEffectiveColumn`: `pname, logicalName, source, span, collision` (`envelope.ts:243-249`, `serialize.ts:670-678`) | `JsonRelationsRow`: `sectionIndex, sectionHeader, pname, from, to, fields1Count, fields2Count, relationType1/2, cardinarity1/2, columnsAligned` (`envelope.ts:1180-1196`) |
| Text columns | `N PNAME LNAME SRC COLL` + notes (`src/text/columns.ts:98-249`) | `IDX SEC NAME EP1 EP2 C1 C2 CARD1 CARD2 ALIGN` + notes (`src/text/relations.ts:210-230`) |
| Duplication | the effective list is emitted three times: `columns`, `declared`, `common` (`serialize.ts:686-690`) | — |

**[OBS]** On `val-06` one normal column row is 152 bytes of JSON, the effective list is 450 bytes,
and `declared[]` repeats it for another 450. These are measurements of the **normal** mode.

### 3.3 Where the detail already lives **[SHIPPED]**

- Declared columns: `section.decoded.fields: DecodedField[]` (`src/schema/field.ts:62`, built at
  `src/schema/registry.ts:493-547`): `dataType`, `notNull`/`notNullToken`/`notNullRaw`,
  `keyOrder`/`keyOrderToken`/`keyOrderRaw`, `defaultValue`, `comment`, each a `Value<T>` with
  `origin ∈ {declared, defaulted}`, `raw` and `span`.
- Common columns: `semantics.commonFields: CommonColumnDeclaration[]`
  (`src/semantic/common-columns.ts:193-229`): plain strings (already unescaped, `:153-156`) plus
  `notNull`/`notNullToken`, `keyOrder`/`keyOrderToken`/`keyOrderRaw`, `elementsSeen`, `rawElements`,
  `span`; **no per-value origin** and no `trailingElementsOmitted`.
- Effective list: `semantics.entityColumns[]` (`EntityColumns`): `declared`, `common`, `effective`,
  `collisions`, `usingCommonColumns`, `indeterminate`. `declared` is `fields` mapped one-to-one
  (`common-columns.ts:301-308`); `common` is `commonFields` mapped one-to-one when
  `using.value === 1` and `[]` otherwise (`:311-320`); `effective = [...declared, ...composed]`
  (`:322`) with only `collision` recomputed (`:355`).
- Primary key: `semantics.primaryKeys` / `indeterminateKeys` (`src/semantic/primary-key.ts:42-66`),
  projected by the **private** `jsonPrimaryKey()` (`serialize.ts:642`), reading `Field` lines only
  (`common-columns.ts:176`: "Nothing here makes a column part of a primary key").
- Type classification: `semantics.domainReferences` (one per `Field` whose type names a domain; a
  plain type has **no** record, `src/semantic/domains.ts:121-129`), carrying the semantic union
  `TypeClassification` (`domains.ts:59-92`).
- Relations: `ResolvedRelation.fromColumns/toColumns: RelationColumnList | null`, each slot
  `{pname, raw, span, index, empty}` (`src/semantic/relations.ts:45-107`) and `semantics.danglingColumns`
  (`:132`). `unverifiedColumns` is computed but **not** carried into `PartialSemantics`
  (`src/semantic/partial.ts:96-136`, `:308-312`); detail does not need it (§8.4).

### 3.4 Facts about Complex values that earlier text got wrong **[SHIPPED]**

- **Complex decoding is total.** `decodeValue` for a `complex` key always returns `ok: true`
  (`src/schema/values.ts:206-218`); `ok: false` exists only for the boolean and integer scalar types
  (`:187`, `:195`, `:163-165`). So for `Field`, `CommonField`, `Fields1` and `Fields2` the
  `!decoded.ok` guards (`schema/registry.ts:479`, `semantic/common-columns.ts:202`,
  `semantic/relations.ts` `columnsOf`) are **unreachable with today's registry**; they are defensive.
  r1's wording that a registered Complex "fails to decode" for ordinary input was wrong.
- What can happen to a Complex value, kept apart:
  1. **Unterminated quote**: `S_COMPLEX_UNTERMINATED_QUOTE` (a warning, `src/syntax/complex.ts:182`),
     the value still decodes and the remainder is one element (**[OBS]** `val-11`).
  2. **Abnormal arity**: `Field` with fewer than 8 elements (`FIELD_MIN_ELEMENTS`) or **more than 10**
     (`FIELD_MAX_ELEMENTS`), so 11 is already too many (`S_FIELD_TOO_FEW_ELEMENTS`/
     `S_FIELD_TOO_MANY_ELEMENTS`, `schema/field.ts:52-56, 201-217`); extra `Field`
     elements are kept in `additionalOption`; a `CommonField` that does not have 8 elements is shaped
     `unexpected-element-count` and keeps every element in `rawElements`
     (`common-columns.ts:224-229`).
  3. **A trailing separator**: the tokeniser sets `trailingElementsOmitted` when the value ends with
     an unquoted blank element after at least one separator (`syntax/complex.ts:190-191`); that last
     blank is not a written slot.
  4. **What the detail projection omits** (§7.2): `option`, `additionalOption`, `color`,
     `elementsSeen`, `rawElements`, per-value `raw` and `span`. Omitted does not mean lost: all of it
     stays in `inspect`.

### 3.5 Gaps this proposal closes, and gaps it does not

| Gap | Handling |
|---|---|
| No listing carries type, `NOT NULL`, key order, default, comment | closed by `columns --detail` |
| No listing carries the column names of a relation side | closed by `relations --detail` |
| `unverifiedColumns` not exposed | not needed: ambiguity is derivable from the endpoint's `status` (§8.4) |
| The existence check consults declared `Field` names only, never common columns (`semantic/relations.ts:239-247`) | **inherited**; stated in the `check` legend, not changed |
| `CommonField` outside `[Manager]` is never read (`common-columns.ts:196`) | inherited |
| The usage block names no detail flag | closed by §6.5 |

## 4. Compatibility invariants

### 4.1 The contract-rule change this design needs (administrator-approved)

`docs/architecture.md` §12 identified a document by `command` and spoke of "a new command" in rules
5–6 and TBD-O5. A detail mode is an explicitly requested **mode** of an existing command that has its
own envelope. The administrator approved the minimum rule change that lets such an identifier be
additive, made in this change set:

| Location | Change |
|---|---|
| `docs/architecture.md:1192-1200` (§12, "Five shapes, one selection key") | adds that `command` identifies the output contract and need not equal the CLI verb, that an explicitly requested mode may carry its own identifier selected by `(command, contractVersion)`, and that a consumer must not assume `command` equals the verb |
| `docs/architecture.md:1348-1349` (rule 5) | "per command's envelope" → "per envelope identifier (the `command` member)" |
| `docs/architecture.md:1350-1358` (rule 6) | versions "the envelope of each identifier"; the additive clause covers a new identifier that belongs to a new command **or to an explicitly requested mode of an existing command**, keeps shared members verbatim, leaves every existing envelope byte-identical and keeps every existing pair's meaning, key order and output; consumers select by pair, reject unsupported pairs and do not assume `command` equals the verb |
| `docs/architecture.md:1684` (TBD-O5) | the same extension, in the closed row |

The change **does not** list any detail identifier as shipped, add one to a table of shipped
commands or envelopes, or generalise the rules further. It makes no claim that every consumer
conforms to the rule: it states what a conforming consumer does. The specification of the two
identifiers lives in this proposal (§10, §11). The README (which says `contractVersion` is
"versioned per command") is not edited here; WU-6 aligns it after publication.

### 4.2 Invariants

A change set that implements this proposal **must** hold all of these. Each is a review checklist
item and, where noted, a test.

| ID | Invariant | Enforced by |
|---|---|---|
| INV-1 | For `inspect`, `validate`, `tables`, `columns`, `relations`, `indexes` **without** `--detail`: stdout, stderr and exit code are byte-identical to the baseline for every input that the six commands accepted, in both formats. Misuse output is governed by DEL-1/DEL-3. | G-10 fence; §15.3 fence; existing suites |
| INV-2 | The 49 committed goldens, `tests/fixtures/` and every existing expectation are unchanged, **except** the expectations that pin text which DEL-1…DEL-3 deliberately change; those are listed in §4.3 and edited in their own commit. `tool.version` placeholder and `CONTRACT_VERSION` untouched. | `git diff`; G-10 |
| INV-3 | The only deliberate changes to existing observable behaviour are DEL-1…DEL-3. | §15.3 |
| INV-4 | Exit codes keep their meaning; no new code. | §12 |
| INV-5 | **Existing execution logic is unchanged.** Permitted: (a) additive types and re-exports; (b) widening the parameter type of `encodeJson` and of `documentPieces` with no change to their logic; (c) `export` keywords on helpers a new module actually reuses, byte-neutral; (d) new modules; (e) additive `COMMAND_TABLE` entries and `ViewCommandName` members; (f) `--detail` parsing and an optional `detail` field on the runners' options whose default path is today's path; (g) `HELP`/`USAGE` text. Not permitted: any edit to `src/semantic/*`, `src/schema/*`, `src/budget/*`, `src/io/*`, `src/pipeline.ts`, the logic of `src/json/stream.ts`, or the logic of the normal builders, renderers and runners. | diff review; a guard test of file hashes for the not-permitted set |
| INV-6 | `--detail` output is never produced by a second parse, by `serialize()` or by an `inspect` envelope. | §14 |
| INV-7 | A detail envelope never reuses the identifier of an existing envelope with a different shape; no identifier is accepted as a CLI verb unless it is one of the six. | contract and grammar tests |
| INV-8 | No tool-generated text of the detail modes claims anything about the real database (§8.1). | wording tests, §15.2 |

### 4.3 Enumerated deliberate deltas

- **DEL-1 — help and usage text.** `HELP` (`src/cli.ts:81`) and `USAGE` (`:132`) gain the
  `[--detail]` forms and two description lines. `USAGE` is appended to **every** exit-`2` stderr
  (`renderMisuse`, `:222-224`), so every misuse's stderr changes by exactly those lines, and
  `a5er --help` (and the no-argument help) stdout changes. Pinned by `tests/cli-argv.test.ts:72-130`,
  `tests/cli-columns.test.ts:678`, `tests/cli.test.ts:148,198,207,240` and the tests that compare
  help text.
- **DEL-2 — internal command table.** `ViewCommandName` and `COMMAND_TABLE` gain
  `columns-detail` and `relations-detail`. Pinned by `tests/commands-table.test.ts:83` and
  `tests/cli-dispatch.test.ts:545-546`; if the pinned runtime import set of `src/cli.ts`
  (`tests/helpers/cli-dispatch-check.ts`) changes, that pin is updated in the same commit.
- **DEL-3 — misuse reasons and cases that change because `--detail` is now recognised.** In v0.3.0
  `--detail` is an unknown option, so the scan ends at it:
  - **3a** `columns --detail …` and `relations --detail …` (valid operands) were exit `2`
    (`unknown option "--detail"`, **[OBS]**) and now proceed. This is the feature.
  - **3b** `inspect`, `validate`, `tables` or `indexes` with `--detail` stay exit `2`, stdout empty,
    but the message changes from `unknown option "--detail"` to the applicability message (§6.2).
  - **3c** `--detail` together with another misuse that comes later in the order (unknown command,
    missing command, missing or empty file operand, operand count) now reports **that** reason; it
    used to report `unknown option "--detail"`.
  - **3d** `--help`/`-h` or `--version`/`-v` together with `--detail` now print help or the version
    and exit `0`; they used to exit `2` because the scan reached `--detail`.
  - **3e** a scan violation that **follows** `--detail`. In v0.3.0 the scan ended at `--detail`; now
    `--detail` is recognised, so the leftmost *remaining* scan violation is reported — a later
    unknown option, or a missing, invalid or conflicting `--format` value. `a5er --detail --help
    --bogus` is **not** help: `--help` only sets a flag, the scan continues, and the result is exit
    `2` with `unknown option "--bogus"` (`src/cli.ts:245-287`); `a5er --detail --format xml f x`
    reports the unsupported value, and `a5er --format json --detail --format text …` the conflicting
    values. The scan priority itself is unchanged.
  - **3d** applies only when the scan is otherwise clean: help or version with `--detail` succeeds
    only if no scan violation precedes or follows it.
  - **Unchanged:** `--format --detail` is still the bad value `"--detail"` (`--format` consumes the
    next token whatever it is, `:257-279`); a scan violation that precedes `--detail` still wins; a
    name operand that begins with `-` is still an unknown option.

All other bytes of the six commands — including all successful reads, failed reads, exit `1`, `3`,
`4`, `70`, `74` — are INV-1.

## 5. Detailed-mode alternatives and recommendation

### 5.1 The rule that decides it

Architecture §12 rules 5–6 (`docs/architecture.md:1348-1359`, as amended in §4.1): `contractVersion`
versions the envelope of each identifier; it moves when a field of an existing identifier's envelope
is added, removed, renamed or reordered, or when a value's meaning changes; a new identifier with its
own shape, selected by `(command, contractVersion)`, that keeps the shared members verbatim and
leaves every existing envelope byte-identical is additive; consumers select decoders by the pair
and reject pairs they do not support (`:1192-1200`).

Consequences: (a) adding detail members to the existing `columns`/`relations` envelope is a
version event for those identifiers, so the normal mode cannot be extended in place; (b) a detail
document that has its own shape needs an identity that a consumer which follows the rule checks
before it reads any member.

### 5.2 Alternatives and comparison

**A** — `--detail`, same `command`, a distinct `contractVersion` for the detail shape.
**B-id** — `--detail`, distinct envelope identifier (`columns-detail`, `relations-detail`),
`contractVersion` `0.1.0`. **B-cli** — separate CLI verbs. **C** — other opt-in forms (a `--format`
value, an environment variable). **D** — text-only detail first, JSON later.

| Criterion | A | B-id | B-cli | C | D |
|---|---|---|---|---|---|
| Identify the actual shape from the document | needs the **pair**; the same `command` carries two shapes | `command` alone | `command` alone | `--format` would mix a *shape* into a *serialisation* choice (`cli.ts:169-170`) | n/a for JSON |
| Existing `(command, contractVersion)` pairs | stay valid | stay valid | stay valid | stay valid | stay valid |
| Global `CONTRACT_VERSION` | needs a second constant; nine envelope types are typed `typeof CONTRACT_VERSION` (`envelope.ts:907, 954, 973, 1109, 1128, 1202, 1221, 1353, 1372`) | unchanged | unchanged | unchanged | unchanged |
| Per-mode version management | `columns@0.1.0` and `columns@0.2.0` coexist; a later change to normal `columns` has no number that does not imply "newer than detail" | none | none | none | none |
| Version tooling | `scripts/lib/version.mjs:46` documents **one** contract version; `:417-421` checks one declaration; `:445-449` requires **every** golden to equal it; `scripts/release-prepare.mjs:45,128,203` treat it as one declaration; `tests/version-management.test.ts:46,193` pin it | none (goldens stay `0.1.0`) | none | none | none |
| Failed envelope | identified only by `contractVersion` | by `command` | by `command` | unclear | n/a |
| TypeScript union | two-field discrimination | one literal field, as today | one literal field | — | — |
| `--help`, Skill, external users | one flag | one flag; `command` differs from the verb (the §4.1 rule says so) | two more verbs in help and in the Skill's command table | — | — |
| Golden protection | detail goldens would break the one-version golden check | detail expectations are TypeScript helpers, not goldens | same | — | — |
| Selectable options | +0 verbs | +0 verbs | +2 verbs | +0 | +0 |

### 5.3 Decision **[DECIDED D-1]**

**B-id is adopted.** `columns --detail` writes `command: "columns-detail"` and `relations --detail`
writes `command: "relations-detail"`, both at `contractVersion` `"0.1.0"`; the six existing
envelopes are unchanged; the CLI verbs stay six; the JSON contract identifiers become eight. `command`
is the output-contract identifier and is not required to equal the argv verb (§4.1). The rule change
the administrator approved (§4.1) resolves the interpretive question r1 left open as O-7.

B-id does not make a consumer that ignores `command` safe; it keeps every existing pair's meaning, key
order and bytes, and gives a rule-following consumer an identifier to reject. A and B-cli are not
adopted; §11.4 records what A would have cost. D is not adopted: renderers consume the envelope object
(§3.1), so the detail types exist regardless.

## 6. CLI grammar

All of this is **[PROPOSED]** except where **[DECIDED]**; the exact message wording is a proposal.

```text
a5er columns   [--detail] [--format text|json] <file> <name>
a5er relations [--detail] [--format text|json] <file>
```

### 6.1 Scan and order

The current scan priority is kept **[SHIPPED]** (`src/cli.ts:239-351`, §3.1). `--detail` is added to
the scan as a boolean flag.

**Scan** (left to right; the leftmost violation ends it and is reported):

1. `--help`/`-h`, `--version`/`-v` set flags; **`--detail` sets a flag, consumes no following token
   and may repeat** (idempotent, like an identical repeated `--format`, **[OBS]** v0.3.0 accepts
   `--format json --format json`).
2. `--format` consumes the next token: missing → `--format requires a value`; not `text`/`json` →
   unsupported value; a second, different value → conflicting values. Hence `--format --detail` is
   the unsupported value `"--detail"` and these misuse reasons precede help and version.
3. Any other `-…` token (`--detail=1`, `-d`, `--details`, `-x`) → `unknown option`. A name operand
   that begins with `-` stays unselectable (N-5).

**After a clean scan**, in this order:

| Step | Check |
|---|---|
| 1 | help flag → help, exit `0` |
| 2 | version flag → version, exit `0` |
| 3 | command word: missing → `missing a command`; not one of the **six verbs** → `unknown command` |
| 4 | file operand: missing → `missing the file operand`; empty → `the file operand is empty` |
| 5 | operand count of the verb: `columns` missing name / extra operand; `indexes` extra operand; others extra operand (unchanged messages) |
| 6 | **`--detail` applicability**: if the flag is set and the verb is not `columns` or `relations` → misuse |
| 7 | the verb's own format check (`inspect`/`validate` reject `--format text`) |

Step 6 sits **after** step 5 and before step 7. Today steps 5–7 live in separate branches and
`columns` and `indexes` return early (`cli.ts:305-331`); an implementation **must not** let an early
return skip step 6 for any of the six verbs — a test per verb pins it. A misuse is always decided from
the tokens alone: no file is opened, stdout is empty, exit `2`, stderr is the message plus usage.

### 6.2 Rules and examples

| Rule | Behaviour |
|---|---|
| Default | `--detail` absent ⇒ normal mode, byte-identical (INV-1). No configuration, no environment switch. |
| Other verbs | `inspect`, `validate`, `tables`, `indexes` with `--detail` → exit `2`: `--detail is accepted only by columns and relations, not by <verb>` |
| Envelope identifiers as verbs | `a5er columns-detail f.a5er users` → `unknown command "columns-detail"`, and, as an **independent** case, `a5er relations-detail f.a5er` → `unknown command "relations-detail"` (INV-7): each message names the word actually passed; the identifiers are not verbs; exit `2`, stdout empty, no file read. |
| `--format` | `text` (default) and `json` combine with `--detail` exactly as without it. |
| Missing / extra operand | unchanged messages; `columns --detail f.a5er` → `missing the name operand for columns`. |
| Empty name | `columns --detail f.a5er ""` is an operand and selects declared-empty names as without `--detail` (exit `4` when none or ambiguous); an empty file operand is misuse. |
| Help, version | `--help`/`-h` and `--version`/`-v` win over `--detail` (DEL-3d) but **not** over a scan violation. |

| argv | Result |
|---|---|
| `a5er columns --detail f.a5er users` | proceeds |
| `a5er relations --detail --format json f.a5er` | proceeds |
| `a5er --help --detail` / `a5er --detail --version` | help / version, exit `0` |
| `a5er --help --format --detail` | exit `2`: `unsupported --format value "--detail"` (scan violation wins) |
| `a5er --help --detail=1` | exit `2`: `unknown option "--detail=1"` |
| `a5er --detail --help --bogus` | exit `2`: `unknown option "--bogus"` (a scan violation after `--detail`; not help) |
| `a5er columns-detail f.a5er users` | exit `2`: `unknown command "columns-detail"` |
| `a5er relations-detail f.a5er` | exit `2`: `unknown command "relations-detail"` |
| `a5er tables --detail f.a5er` | exit `2`: applicability message |
| `a5er indexes --detail f.a5er users` | exit `2`: applicability message (the `indexes` early return does not skip step 6) |
| `a5er inspect --detail --format text f.a5er` | exit `2`: applicability message (step 6 precedes step 7) |
| `a5er tables --detail f.a5er extra` | exit `2`: `extra operand "extra"; exactly one file is read` (step 5 precedes step 6) |
| `a5er foo --detail f.a5er` | exit `2`: `unknown command "foo"` |
| `a5er --detail` | exit `2`: `missing a command (…)` |

### 6.3 Why a flag and not a positional word or a second command

A flag keeps the Skill's command table at six rows and keeps `--help` the one capability check
(§16). A positional word would collide with the `columns` name operand. B-cli's cost is in §5.2.

### 6.4 Not proposed

No short flag, no `--detail=<level>`, no per-field selection, no colour or option toggles.

### 6.5 Help and usage text **[PROPOSED]**

```text
  a5er columns [--detail] [--format text|json] <file> <name>
  a5er relations [--detail] [--format text|json] <file>
...
  columns          List one entity's or view's columns; with --detail, also each
                   column's type, nullability, key order, default and comment
  relations        List every relation with its endpoints; with --detail, also
                   the column names each side declares
```

These lines are DEL-1. `a5er --help` shows `[--detail]` only on a build that has the mode.

## 7. Columns semantics and provenance

### 7.1 What stays exactly as it is **[SHIPPED]**

Exact, case-sensitive selection on decoded `PName`; entity or view accepted, subtype ineligible; no
match / ambiguous / subtype → exit `4`, stdout empty, one stderr line; a fatal read wins over the
selection (exit `1`, a failed document); effective order is declared `Field`s in file order then
composed `CommonField`s (`common-columns.ts:301-322`); collisions are kept and flagged
case-insensitively, an **empty physical name never enters a collision group**
(`common-columns.ts:323-336`, `:325`); a view is the `unknown` state with no list; `partial` when
`UsingCommonColumns` is unrecognised. Phase A of `runColumnsCommand` is shared **unchanged**, and
`collision` and `collisions` are **copied** from the model, never re-derived.

### 7.2 Field set

| Tier | Fields | Verdict |
|---|---|---|
| **Identity and provenance** (as normal mode) | `pname`, `logicalName`, `source`, `span`, `collision` | included |
| **Detail** | `dataType`, `notNull`, `keyOrder`, `defaultValue`, `comment` | included |
| **Type reference** | `typeRef`, projected directly from the semantic `TypeClassification` | included **[DECIDED D-2]** |
| **Entity level** | `primaryKey` (the existing projection), `usingCommonColumns`, `collisions` | included |
| **Excluded** | `option`, `additionalOption`, `color`, `elementsSeen`, per-value `raw` and `span`, `rawElements` (an unrecognised nullability or key-order token is the only `raw` carried, §10.2) | not included: not asked for, presentation or DDL-adjacent (F8, F9, D7), or available from `inspect` |
| **Dropped** | the duplicate `declared[]` and `common[]` lists | one `effective` list, partitioned by `source` **[DECIDED D-2]** |

### 7.3 Value semantics

Every distinction below exists in the model today; the projection **must not** merge any two of them.
No value is unescaped, re-decoded, normalised or evaluated by the projection: it copies the model's
interpreted value, and the encoder applies JSON escaping only.

| Concept | Model fact | Detail representation |
|---|---|---|
| Declared value | `Value.origin='declared'` | `origin: "declared"` |
| Element not written by the file | the writer stopped before the slot, **or** the slot is the blank left by a trailing separator (`trailingElementsOmitted`); `origin='defaulted'`, `raw=''`, `span=null` (`schema/field.ts:219-232`) | `origin: "defaulted"` — **both** input shapes (the writer stopped before the slot; the blank left by a trailing separator) give the same output value and the same `OMIT` letter, and they are tested as separate inputs. It means *the file did not write this element and the tool shows the model's empty fill*. It is **not** a claim that the format specification defines a default (contrast `UsingCommonColumns`, whose absent value defaults to `1` by a documented rule, `semantic/common-columns.ts:263-264`). |
| Declared empty string | `value:''`, `origin:'declared'`, `raw:'""'` or an unquoted empty middle slot | `value: ""`, `origin: "declared"` |
| Null / not applicable | `lname: null` (no `LName`) | JSON `null`; text `-` |
| `NOT NULL`, **Field** | the literal `NOT NULL` ⇒ `true`, empty ⇒ `false` declared (`schema/field.ts:135-163`) | `token: "not-null"` / `"nullable"` |
| `NOT NULL`, **CommonField** | the literal `NotNull` (`common-columns.ts:32, 159-163`) | same tokens |
| Literals are not interchangeable | `NotNull` in a `Field` and `NOT NULL` in a `CommonField` are each **unrecognised** (**[OBS]**) | `token: "unrecognised"`, `raw` = the written element |
| Blank nullability | element empty ⇒ `false` by the format's literal rule, or `false` defaulted when the slot is not written | `token: "nullable"`, `origin` as above. "nullable" means "the file wrote no `NOT NULL`", not a statement about the database. |
| Unrecognised nullability | value `null` (R20), never coerced to `false` | `token: "unrecognised"` |
| Key order | `ordinal` (a `0`-based non-negative safe integer), `empty`, `unrecognised` (`field.ts:165-187`, `common-columns.ts:179-190`) | `keyOrder.token`, `value` (number or `null`), `origin`, `raw` |
| Default value | `defaultValue: Value<string>`, "never evaluated" (`envelope.ts:189`, D3) | string as the model holds it; no quoting, no SQL |
| Type text | `dataType: Value<string>`, "a domain name is not resolved here" (`envelope.ts:179`) | string as held |
| Type classification | `TypeClassification` (`domains.ts:59-92`) | `typeRef` (below) |
| Resolved DBMS type | never computed | never present |

**Where the raw text of a token comes from.** An unrecognised `Field` nullability uses the existing
`notNullRaw`, an unrecognised `Field` key order the existing `keyOrderRaw`. For a `CommonField`
the unrecognised nullability raw is `rawElements[3].raw` (present exactly when the slot was written —
an unrecognised token implies a written slot), and an unrecognised key order uses the existing
`keyOrderRaw`. Raw text is the element **as written** (quotes included) and is distinct from the
interpreted value; the text renderer applies the existing escape once (§9.1).

**Origin of each detail slot.** The existing `Value.origin` is not enough: a `Field`'s key order is
`null` when empty, a `CommonField` carries no origin at all, and `elementsSeen` over-counts a
trailing blank (**[OBS]** `CommonField="c","cc","Integer","NotNull",0,"",` has `elementsSeen` 7, yet
its comment slot, index 6, is the trailing blank and was **not written**). The rule is therefore
taken from the classified occurrence:

> For the slot at index *k* of a record whose occurrence has `n` parts, **defaulted** iff
> `k ≥ n` or (`trailingElementsOmitted` and `k = n − 1`); otherwise **declared**.

`elementsSeen` alone is never used. No new parser and no re-reading of raw text is introduced: the
occurrence's `ComplexValue` (`parts`, `trailingElementsOmitted`) already exists in
`section.entries[].occurrence.decoded` (`schema/registry.ts:478-483`) and is paired with its record
by the exhaustive in-order merge of §7.5 (A-7). For a `Field` the rule is asserted equal to the existing `Value.origin` wherever
the model holds a `Value` (type, default, comment, a recognised nullability and a recognised key
order); for a `CommonField` it is the only source.

`typeRef` **[PROPOSED]**, projected directly from the semantic union, with **no** use of
`jsonTypeResolution`:

| `typeRef` | Source | Meaning |
|---|---|---|
| `{"kind":"plain"}` | no `DomainReference` for this `Field` | the type names no declared domain: a real type, an undeclared name, **or empty type text** (`classifyType` returns `plain` for `''`, `semantic/domains.ts:154-164`) — the format carries no marker (P7). It is **not** "a real type" and never means a DBMS type was determined. |
| `{"kind":"system","name":"@INT","known":true}` | `kind:'system'` | an `@`-system domain; `known:false` outside the documented ten |
| `{"kind":"user","status":"resolved","domain":"int_domain","domainSpan":{…}}` | `kind:'user'`, `status:'resolved'` (`resolvedDomain`, `resolvedSpan`) | exactly one `DomainInfo` matched case-insensitively; the model's own decision |
| `{"kind":"user","status":"ambiguous","candidates":2}` | `status:'ambiguous'` | several match; no target is published; the count only |
| `{"kind":"not-classified"}` | the row is a **common** column | the domain stage classifies `Field` types only (`domains.ts:121`); absence of a classification is never reported as `plain` |

### 7.4 Primary key **[DECIDED D-3]**

- The entity-level `primaryKey` is the **existing** projection (`jsonPrimaryKey`, `serialize.ts:642-667`,
  reused after an `export` keyword — no behaviour change), with `derivedFrom` spans, `columns` and
  `invalidOrdinals` (raw and span kept). Its four states are decided by two facts: whether the entity
  has **usable** ordinals (a `keyOrder` that decoded) and whether it has **unrecognised** ordinals (a
  token that did not decode, `invalidOrdinals`):

  | State | Usable ordinals | Unrecognised ordinals | Carries |
  |---|---|---|---|
  | `absent` | none | none | no key evidence at all |
  | `inferred` | some | none | `value`, `columns`, `derivedFrom` |
  | `partial` | some | some | the decoded `columns` **and** `invalidOrdinals` — the decoded subset is **never** the whole key |
  | `indeterminate` | none | some | `invalidOrdinals` only; no columns |

  `absent` is therefore **not** "no usable ordinal": an entity with no usable ordinal but an
  unrecognised one is `indeterminate`. `inferred` is the project's inference from declared `Field` key
  orders; it is **not** a statement that a database key exists or is correct, and `absent` does not
  say that the table has no key.
- A row carries its own declared `keyOrder`. There is **no** per-row `pk` boolean: it would squeeze
  `partial` and `indeterminate` into a flag.
- A `CommonField`'s key order is shown as declared and **never** contributes to `primaryKey`
  (`common-columns.ts:176`).
- A view has no `primaryKey` member (§10.2).

### 7.5 Provenance: how a row finds its source record (C-2) **[DECIDED D-4]**

**Why a name join is wrong.** Two `Field`s with the same name in one entity (both survive); a
declared and a common column with the same name, case-insensitively (`common-columns.ts:323-336`);
two `CommonField`s with one name (`duplicates`, `:290-297`); the same name in different objects;
names that differ only by case. A name key returns the first match for all of them.

**Construction.** Effective position `k` has source `fields[k]` when `k < declared.length`, else
`commonFields[k − declared.length]` (§3.3). The identity of a record is its position, confirmed
by its span `(sectionIndex, keyLine)`, which is unique per key line.

**Proposed accessor** — a new pure function in a new module (`src/semantic/column-records.ts`, §14)
`columnRecordsOf(identity, classification, entityColumns, commonFields, domainReferences,
primaryKeys, indeterminateKeys)`. It takes the **existing `Classification`** (`Classification.sections`,
`ClassifiedSection.entries`; `src/schema/registry.ts:383, 427`), because a `CommonField` that feeds
the selected entity's effective list is declared in a `[Manager]` section **outside** the selected
entity, and the per-entity records alone cannot reach its occurrence (`declarationsOf` reads every
`[Manager]` section, `src/semantic/common-columns.ts:193-234`). (A pre-built occurrence index built
once from the same `Classification` is an equivalent input.) It changes no existing function, adds no
field to the semantic model, adds no parser and re-reads no input text. It **must** assert the
following and **throw** on the first violation, so that an inconsistent row is never emitted:

| # | Assertion |
|---|---|
| A-1 | the selected `ObjectIdentity.kind` is `'Entity'`; `identity.sectionIndex`, `section.index` and `entityColumns.sectionIndex` are equal and `section.kind` is `'Entity'`; `entityColumns.object` equals `identity.pname` |
| A-2 | `declared.length === section.decoded.fields.length` |
| A-3 | `common.length === (usingCommonColumns.value === 1 ? commonFields.length : 0)`, with the three states kept apart: absent ⇒ `value 1`, `origin defaulted`; declared `1`; declared `0` ⇒ `0` columns; unrecognised ⇒ `value null`, `indeterminate`, `0` columns |
| A-4 | `effective.length === declared.length + common.length` |
| A-5 | for every position `k`: `effective[k].source`, `.pname`, `.logicalName` and the four members of `.span` equal the source record's (`source` is `declared` below `declared.length`, `common` at and above) |
| A-6 | each source record is unique: `Field` occurrences of the section have strictly increasing `keyLine`; the `CommonField` declarations have distinct `(sectionIndex, keyLine)` |
| A-7 | **exhaustive pairing of both sides.** (a) The selected section's `Field` occurrences (parsed, key `Field`, decoded) are collected in one pass and paired with `section.decoded.fields` by a merge in file order: equal counts, `span` equal, `raw` equal for every pair, **no occurrence and no field left unconsumed**. (b) The common side depends on `UsingCommonColumns`: for `value === 1` the pairing target is the **whole** `commonFields` list against the `CommonField` occurrences of **all** `[Manager]` sections (the same predicate as `declarationsOf`: parsed, key `CommonField`, span present, decoded, object value), collected in one pass over the Manager sections' entries only, merged in file order with equal counts, equal `span` and `raw`, and **nothing left unconsumed on either side**; for `value === 0` or `null` (absent ⇒ `1`, §A-3) the target set is **empty**, no Manager entry is read, and `common.length` is asserted `0`. A leftover record on either side is a failure, never a success. This does **not** mean consuming unrelated sections' occurrences: only the selected entity's `Field`s and, when composed, the Manager `CommonField`s are in scope. The pairing is also what supplies `trailingElementsOmitted` |
| A-8 | the `InferredPrimaryKey` or `IndeterminateKey` used has `sectionIndex === section.index`, and every `derivedFrom` span has that section index |
| A-9 | a `DomainReference` used for row `k` has `sectionIndex === section.index`, `span` equal to the row's span and `column` equal to the row's `pname`; at most one per key line |
| A-10 | `collision` is copied from the model; no assertion recomputes it |

A violation in Phase B is a **generation failure** (the writer reports it; exit `70`, §12) and no
partial invalid row is emitted. A test pins A-1…A-9 over every registered fixture, so a future change
to the composition order fails here first. Three different tests exist and are not interchangeable
(§15.2): the **dark-builder** test (anomalous provenance → the builder throws; WU-2), the
**runner-and-writer** test (a thrown builder becomes exit `70`, through the existing runner injection
point; WU-4), and the **real argv** tests, which verify only what a real invocation reaches.

**Alternative not chosen.** Adding a `sourceIndex` to the semantic `EffectiveColumn` would remove the
order coupling but edits the accepted model (INV-5); the accessor plus assertions give the same
exactness without it **[DECIDED D-4]**.

### 7.6 Case matrix (all must be tests, §15.2)

| Case | Behaviour |
|---|---|
| Duplicate `Field` names, one entity | two rows, each its own record and span; both `collision: true` |
| Declared vs common, same name (incl. differing case) | both rows kept, each from its own record; `collision: true`; one `collisions[]` record, as today |
| Two common columns, same name | both rows, both common spans |
| Empty physical name | the row exists; `collision: false` (empty names never group, `common-columns.ts:325`) |
| Same `PName` in two objects | selection is ambiguous (exit `4`) as today; a selected section reads only its own records |
| Repeated `Field` keys | each is a row; repeated `UsingCommonColumns`: last wins (existing) |
| Unterminated quote (`val-11`) | the row exists with the remainder as one element; the warning is in `diagnostics` at the same line |
| Abnormal `Field` arity: 7 elements (`val-05`), 9 (`val-03`), 11 (`val-04`) | `val-05` has 7 elements (`S_FIELD_TOO_FEW_ELEMENTS`), `val-03` 9 (inside the 8–10 range, no arity diagnostic) and `val-04` 11 (more than 10: `S_FIELD_TOO_MANY_ELEMENTS`; **[OBS]**). In all three the five detail slots are **declared** (none of the fixtures omits one of them); `color` is absent only in `val-05`. A slot-defaulted case needs a generated document (G-1 below). |
| Defaulted slots, generated G-1 | a `Field` of 3 elements: nullability, key order, default and comment are `defaulted`; a `Field` ending `"NOT NULL",,`: key order declared empty, default and comment `defaulted` (**[OBS]**) |
| `CommonField` slots, generated G-2 | 3 elements; 7 elements ending in a trailing separator (`elementsSeen` 7, comment slot defaulted); 9 elements with a trailing separator; an unrecognised nullability and key order |
| Literal swap, generated G-3 | `NotNull` in a `Field`, `NOT NULL` in a `CommonField`: both unrecognised |
| Unreadable `Field`/`CommonField` | not reachable (§3.4); the guard exists but no test can reach it |
| `UsingCommonColumns` unrecognised | `partial`: declared rows only, `unknown: "common-fields-not-enumerated"`, as normal mode |
| Entity with zero fields | `complete`, `effective: []`, no table in text (as normal mode) |
| View | `{"status":"unknown","reason":…}`, no rows, no `primaryKey` |
| Selection failure | exit `4`, stdout empty, stderr line unchanged |
| Fatal read | exit `1`, a `failed` document (§10.4) |

## 8. Relations semantics and mapping

### 8.1 Terminology (C-3)

The output is the **declared relationship mapping of the diagram**: the column names the file writes
in `Fields1` and `Fields2` of a `[Relation]`/`[Relationship]` section. It is not a foreign-key
constraint, not evidence that one exists in a database, not a direction or enforcement claim, and not
a validity result. "foreign key", "references", "parent" and "child" **must not** appear in the
tool-generated text of the detail modes (INV-8); notes say "declared mapping". The format documents
`Entity1` as the parent and `Entity2` as the child (`docs/format-coverage.md:199`); the tool keeps
the neutral names `from` = `Entity1` and `to` = `Entity2`.

### 8.2 What stays as it is **[SHIPPED]**

Every relation in file order, `[]` for none (a complete answer, never exit `4`); the alias header
exactly as written; endpoint `declared`/`status`/`candidates`/`resolvedEntity`; `relationType1/2`;
`cardinarity1/2` raw tokens (the format's own misspelling is the key name, `semantic/relations.ts:97-98`);
`columnsAligned` three-valued; an unresolved endpoint is a finding, not a failed read.

### 8.3 Slots — the model's rules, fixed as specification **[OBS]**

A **slot** is one comma-separated position of a side's list, **including empty ones**
(`semantic/relations.ts:160-172, 187-208`). Each rule below was observed by running the v0.3.0 build
over a generated document and reading `fields1Count`:

| `Fields1` written as | Slots | Why |
|---|---:|---|
| key absent | list `null`, count `null` | no occurrence |
| `Fields1=` (empty value) | 1 (empty slot) | one blank element |
| `Fields1=""` | 1 (empty slot) | one declared empty element |
| `Fields1="a,,b"` | 3 | the middle slot is empty and kept (R28) |
| `Fields1="a,"` | 2 | a **comma inside the quotes** leaves an empty second slot |
| `Fields1="a",` | 1 | a separator **outside** the Complex value is a trailing omitted element, not a slot (`trailingElementsOmitted`, `syntax/complex.ts:190-191`) |

The two trailing-comma cases must not be confused: inside the quotes the empty position is a slot;
outside, the value simply ends with a separator. A list is `null` only when the key is absent (the
`!decoded.ok` path cannot occur, §3.4). The tokeniser always yields at least one element, so a
present list has **at least one slot**: an empty value is one empty slot, never `0` slots, and
`fields1Count` is `null` only for an absent key. **Repeated keys:** the occurrence read is the
**last readable one**; since every registered Complex occurrence is readable today, the last
registered occurrence is the one used (**[OBS]** `Fields1="a"`, `Fields1="a,a"` ⇒ 2 slots;
`Fields1="a,b"`, then `Fields1=` ⇒ 1 empty slot). A later empty occurrence replaces an earlier
non-empty one.

### 8.4 Detail content **[DECIDED D-5]**

Per side: the list's `span` and its slots in declared order, each `{ index, name, check }`.

- `index` is the 0-based slot position (`RelationColumn.index`).
- `name` is the decoded physical name, or `null` for an empty slot.
- `check` is the existing existence judgement made visible, decided in this order:

| Order | Condition | `check` |
|---|---|---|
| 1 | the slot is empty | `empty` |
| 2 | the side's endpoint is absent (`null`), `dangling` or `ambiguous` | `not-checked` |
| 3 | the endpoint is `resolved` **and** `semantics.danglingColumns` holds a record with this relation's `sectionIndex`, this endpoint key (`Entity1` for `from`, `Entity2` for `to`) and this decoded exact `pname` | `not-found` |
| 4 | the endpoint is `resolved` and no such record exists | `found` |

The lookup key is `(relation sectionIndex, endpoint key, decoded exact pname)`. For `dangling` the
model also records `V_DANGLING_COLUMN` (with `entity: null`); for `ambiguous` it records none (R25);
neither changes step 2. `found` means exactly: a declared `Field` of the resolved entity has this
physical name, compared exactly and case-sensitively. **Common columns are not consulted**
(`semantic/relations.ts:239-247`), so a name that exists only as a `CommonField` is `not-found` —
shown, not changed; the legend says so. `found` never means "this is a key", "types match" or "the
database enforces it". No new existence check, diagnostic or semantic validation is introduced
(N-3).

**No pairing structure.** The format states no rule that slot *i* of `Fields1` corresponds to slot
*i* of `Fields2`, or that the counts are equal (`docs/format-coverage.md:201`). The JSON carries
**two ordered lists** and the existing `columnsAligned`, and no `pairs`. The **text** lays the lists
side by side by slot number — a presentation, labelled as such — and never drops, truncates or
zips-to-shortest. A consumer that pairs by position does so as its own reading.

### 8.5 Case matrix (tests, §15.2)

| Case | `fromColumns` / `toColumns` | Notes |
|---|---|---|
| Composite `"a,b"` / `"x,y"` (`txt-03`) | 2 slots each, `found` | `columnsAligned: true` |
| Unequal `"a,b"` / `"x,y,z"` (`sem-03`) | 2 vs 3 slots | `columnsAligned: false`; the third `to` slot is shown with no `from` counterpart in text |
| Dangling endpoint (`sem-01`: `ghost_table`) | the `ghost_column` slot is `not-checked`; `user_id` is `found` | the file's three diagnostics (`V_DANGLING_ENTITY` line 14, `V_DANGLING_COLUMN` line 16, `V_DANGLING_PAGE` line 21) are the existing shared ones |
| Ambiguous endpoint | all non-empty slots `not-checked` | no registered fixture has a relation over a duplicated entity name; the test writes one |
| Missing endpoint key | `from`/`to` is `null`; that side's slots `not-checked` | a required-key finding exists |
| Missing list vs one empty slot (`Fields1=`) | `null` vs `{slots:[{index:0,name:null,check:"empty"}]}` | counts `null` vs `1` |
| Slot rules of §8.3 | each of the six rows | pinned |
| Empty slot `"a,,b"` | slot 1 `name: null`, `check: "empty"` | three slots |
| `[Relationship]` alias (`txt-02`) | header echoed | as normal |
| Relation naming a view (generated) | endpoint `dangling` (views are not endpoints, `semantic/relations.ts:15-18`) | `not-checked` |
| Relation naming a common column | `not-found` | inherited rule |
| Repeated `Fields1` | last occurrence | §8.3 |
| No relations | `[]`, exit `0` | complete answer |

## 9. Text output contract

### 9.1 Principles **[PROPOSED]**

- One text document per run; every note starts with `#`, the only non-table lines. Streamed as
  `Iterable<string>` through `chunkPieces`; the table is measured in a first pass (numbers only) and
  emitted in a second (`src/text/columns.ts:115-129, 212-249`). **No** whole-line, whole-note or
  whole-output string is built, **no** fixed-width or per-row padding to a global maximum, and **no**
  large `join`: a note that lists names or spans (the primary-key note, the collision note) yields
  pieces as it goes, like `collisionPieces` (`text/columns.ts:182-193`).
- Reused as-is: `renderNamePieces`/`renderedNameWidth` (`text/escape.ts:184, 252`: `null → -`,
  `'' → ""`, `"-" → "-"`, quoting and `\u{XXXX}` escaping, 16,384-code-point slices), `displayWidth`,
  `PNAME_ALIGN_CAP = 48` (`text/tables.ts:54`), `chunkPieces`, `NOTE_PREFIX`, the diagnostics note.
  `padLeft`/`padRight` are private to each existing renderer; the new renderers carry a local copy
  rather than editing the normal modules (INV-5).
- **Every file-derived cell** — type, default, comment, names, and the raw text of an unrecognised
  token — goes through `renderNamePieces` **once**; the raw text is the element as written (quotes
  included) and is escaped, not re-interpreted. A newline, tab, ESC or bidi control in a value is
  printed in the existing escape form, **`\u{XXXX}` with uppercase hexadecimal and at least four
  digits** (`text/escape.ts:96-98`) — for example LF is `\u{000A}`, TAB `\u{0009}` — and one row is
  always one line. (r1 wrote `\u{A}`; that was wrong.)
- Alignment: a cell wider than 48 display cells is not padded and does not widen its column
  (`text/columns.ts:115-136`); the **last** column is never padded; there is no truncation (D-6).
- **Defaulted markers never share a cell with data.** r1's trailing `*` could not be told from a value
  ending in `*`. The origin of the five detail slots is shown in its **own** column `OMIT`: `-`, or
  the letters of the slots the file did not write, in the fixed order `T` (type), `N` (nullability),
  `K` (key order), `D` (default), `C` (comment) — for example `NKDC`. The cell is tool-generated from
  a closed vocabulary, so it needs no escape. A cell value never carries a marker.
- **Distinguishing the "unknown" kinds** in one cell: `-` means `null` or an empty key order; `""`
  means a declared empty string (as `renderNamePieces` writes it); an unrecognised token is `?`
  followed by its escaped raw text (`?"bogus"`, `?x`), so it cannot be confused with the vocabulary
  words `not-null`/`nullable` or with a number; a side or slot that is absent in the relation
  mapping is `-`, and a column literally named `-` is `"-"`.
- Prohibited wording (INV-8): the **tool-generated** legend and note text must not say "foreign key",
  "references", "parent", "child", "enforced" or "constraint". The test scans that generated text
  only — never file-derived names, comments or the shared diagnostics, which may contain any word.

### 9.2 `columns --detail` table

Columns, in order. The first five equal the normal row up to the `COLL` **value** — defined as a
**byte prefix**: for each row, the bytes from the start of the line through the end of the `COLL`
value are identical to the normal row's bytes through its `COLL` value (the normal row ends there;
the detail row continues with padding and further cells). The header is compared the same way. This
holds because the widths of the first four columns are computed over the same rows.

| Column | Content | Alignment |
|---|---|---|
| `N` | 1-based effective position | right |
| `PNAME`, `LNAME` | as normal | left, cap 48 |
| `SRC` | `D` declared / `C` common | left |
| `COLL` | `!` collision / `-` | left |
| `LINE` | the **1-based `keyLine` of the source record**: the `Field` line, or the `CommonField` line | right |
| `TYPE` | `dataType` | left, cap 48 |
| `REF` | `plain`, `sys`, `sys?` (unknown system domain), `usr`, `amb`, `n/a` (common column) | left |
| `NN` | `not-null`, `nullable`, or `?` + raw | left |
| `KEY` | the ordinal, `-` (empty), `?` + raw; a common row's ordinal is written `(n)` | right |
| `OMIT` | `-` or the letters of §9.1 | left |
| `DEFAULT` | `defaultValue` | left, cap 48 |
| `COMMENT` | `comment` | last, unpadded |

`LINE` of a **common** row points at the `CommonField` line, which is in `[Manager]` and can lie
**outside the selected entity**; a legend note says so whenever a common row is printed
(`# LINE: the source line of the Field, or of the CommonField (a [Manager] line outside this entity)`).
A `(n)` legend is printed only when used: `# (n): a key order declared on a common field; it never
contributes to the primary key`. An `OMIT` legend is printed only when a letter appears:
`# OMIT: elements the file did not write (T type, N nullability, K key order, D default, C comment); the value shown is the tool's empty fill`.

### 9.3 `columns --detail` examples (hand-derived)

Example 1 — `sem-07-domains-commonfields.a5er`, object `with_common`. The `Field` lines are 10 and 11
of section 2; the `CommonField` is line 6 of section 1 (`[Manager]`). All five slots of every row
are written, so `OMIT` is `-`. (`REF` of `value_int` is `sys` — **[OBS]** `inspect` classifies `@INT`
as a known system domain.)

```text
# status: ok
# object: entity with_common (section 2, line 9)
N  PNAME      LNAME   SRC  COLL  LINE  TYPE     REF    NN        KEY  OMIT  DEFAULT  COMMENT
1  id         ID      D    -       10  Serial   plain  not-null    0  -     ""       ""
2  value_int  整数    D    -       11  @INT     sys    nullable    -  -     ""       ""
3  common_id  共通ID  C    -        6  Integer  n/a    nullable    -  -     ""       共通列
# columns: 3 (declared 2, common 1)
# using common columns: 1 (defaulted; the key is absent)
# primary key: inferred from declared key orders: id (a project inference, not a database claim)
# LINE: the source line of the Field, or of the CommonField (a [Manager] line outside this entity)
# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)
```

Example 2 — a generated document **G-1** (two lines of an entity `e`; **[OBS]** the v0.3.0 `columns`
output for it is `status degraded` with `diagnostics: 5 (fatal 0, error 0, warning 4, info 1)` and
columns `p1`, `p3`):

```text
[Entity]
PName="e"
Field="L","p1","Integer"
Field="L3","p3","Integer","NOT NULL",,
```

`p1` has 3 elements: nullability, key order, default and comment are not written. `p3` ends
`"NOT NULL",,`: key order is a **declared empty** slot, default is the trailing blank (not written),
comment is past the end. Neither declares a key order, so the key is `absent`.

```text
# status: degraded
# object: entity e (section 2, line 7)
N  PNAME  LNAME  SRC  COLL  LINE  TYPE     REF    NN        KEY  OMIT  DEFAULT  COMMENT
1  p1     L      D    -        8  Integer  plain  nullable    -  NKDC  ""       ""
2  p3     L3     D    -        9  Integer  plain  not-null    -  DC    ""       ""
# columns: 2 (declared 2, common 0)
# using common columns: 1 (defaulted; the key is absent)
# primary key: absent (the file declares no key order, usable or unrecognised; this is not a statement about the database)
# OMIT: elements the file did not write (T type, N nullability, K key order, D default, C comment); the value shown is the tool's empty fill
# diagnostics: 5 (fatal 0, error 0, warning 4, info 1)
```

The primary-key note names its columns piece by piece; `partial` prints
`# primary key: partial; decoded ordinals: a, b; 1 ordinal did not decode, so this is not the whole key`
and `indeterminate` prints `# primary key: indeterminate (1 ordinal did not decode)`. The word
"partial" there is the key's state and unrelated to the columns' `partial` state, whose existing
notes (`# columns shown: …`, `# note: …`) are unchanged. A view prints the existing view note and no
table; a failed read prints exactly the normal failure framing (`# status: failed`,
`# object: none (status failed)`, the diagnostics note).

### 9.4 `relations --detail` text

The first table and its notes are **byte-identical to the normal mode's**; the mapping section is
inserted **after the endpoint legend and immediately before the diagnostics note**. A **fatal** read
prints the normal failure framing only (`# relations: none (status failed)`, then the diagnostics
note) — no mapping section.

Mapping columns: `IDX` (the relation's `sectionIndex`, right), `SLOT` (1-based, right), `COLUMN1`,
`CHECK1`, `COLUMN2` (left, cap 48), `CHECK2` (last, unpadded). `1` is the `Entity1` side (as `EP1`,
`C1`), `2` the `Entity2` side. A slot present on one side only shows `-` in the other side's two
cells; an empty slot shows `-` and `empty`; a list that is absent shows `-` cells and `C1`/`C2` of the
first table read `unknown`. The section is omitted when no relation has any slot, and its two notes
are printed only when it is.

Example 1 (`txt-03-relation-composite.a5er`, relation at section 4):

```text
# status: ok
# relations: 1
IDX  SEC       NAME  EP1               EP2               C1  C2  CARD1  CARD2  ALIGN
  4  Relation  -     table_a resolved  table_b resolved   2   2  P      Z      true
# endpoint: the declared name, then resolved, dangling, or ambiguous (N candidates)
# mapping: declared slots of each side; the format states no pairing rule, so slot numbers only line the sides up
IDX  SLOT  COLUMN1  CHECK1  COLUMN2  CHECK2
  4     1  a        found   x        found
  4     2  b        found   y        found
# check: found = a declared Field of the resolved entity has this name (exact; common columns are not consulted); not-found; not-checked = no single entity to check against; empty = empty slot
# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)
```

Example 2 (`sem-03-fields-count-mismatch.a5er`, relation at section 4, lists `"a,b"` and `"x,y,z"`; the
first table is the **[OBS]** v0.3.0 output):

```text
# status: degraded
# relations: 1
IDX  SEC       NAME  EP1                EP2               C1  C2  CARD1  CARD2  ALIGN
  4  Relation  -     parent_a resolved  child_b resolved   2   3  P      Z      false
# endpoint: the declared name, then resolved, dangling, or ambiguous (N candidates)
# mapping: declared slots of each side; the format states no pairing rule, so slot numbers only line the sides up
IDX  SLOT  COLUMN1  CHECK1  COLUMN2  CHECK2
  4     1  a        found   x        found
  4     2  b        found   y        found
  4     3  -        -       z        found
# check: found = a declared Field of the resolved entity has this name (exact; common columns are not consulted); not-found; not-checked = no single entity to check against; empty = empty slot
# diagnostics: 1 (fatal 0, error 0, warning 1, info 0)
```

The third row is the unpaired slot of a 2:3 mapping; it is printed, never dropped.

Example 3 (`sem-01-dangling-refs.a5er`, relation at section 3): `Entity2="ghost_table"` is dangling, so the
`ghost_column` slot is `not-checked`, while `user_id` of the resolved `orders` side is `found`. The
three file diagnostics (`V_DANGLING_ENTITY`, `V_DANGLING_COLUMN`, `V_DANGLING_PAGE`; **[OBS]**
`diagnostics: 3 (… warning 3 …)`) are the existing ones, counted unchanged in the diagnostics note.

```text
IDX  SLOT  COLUMN1  CHECK1  COLUMN2       CHECK2
  3     1  user_id  found   ghost_column  not-checked
```

### 9.5 Hostile and long values

Control characters, C1, bidi overrides, zero-width and other invisible code points are escaped
(`text/escape.ts:43-66`); names that would be ambiguous (`-`, `""`) are quoted. A 4 MiB comment is
emitted in 16,384-code-point slices and its width is **computed**, not built (`renderedNameWidth`,
`text/escape.ts:252`). Not claimed: that escaping is a confidentiality control — the text is the
file's own content, made terminal-safe (the README confidentiality banner applies unchanged).

## 10. JSON output contract

Everything in this section is **[PROPOSED]**. The envelope is the existing ten-key envelope; only the
identifier and `result` differ. Examples are illustrative and abbreviated (§Status).

### 10.1 Envelope

Keys, in order (as `COLUMNS_ENVELOPE_KEYS`): `contractVersion`, `tool`, `command`, `status`,
`source`, `limits`, `result`, `unsupported`, `diagnostics`, `completeness`. One document plus one LF.

| Member | Value |
|---|---|
| `contractVersion` | `"0.1.0"` **[DECIDED D-1]** |
| `command` | `"columns-detail"` / `"relations-detail"` |
| `status` | `ok` with no `warning`/`error`/`fatal` (a document with `info` only is `ok`); `degraded` with any `warning` or `error`; `failed` with any `fatal` (`src/validate/index.ts:541-542`, header `:20`) |
| `source`, `limits`, `unsupported`, `diagnostics`, `completeness` | the shared members, **verbatim** (`sharedEnvelopeMembers`, `serialize.ts:1426`); meanings unchanged |
| `result` | below; `null` exactly when `status` is `failed`, together with `source` and `completeness` |

**What the projection omits, and what it keeps.** Following `tables` (§12 rule 4,
`docs/architecture.md:1344-1347`: a projection "cites its object … instead of carrying `raw`"), the
detail `result` carries interpreted values with an `origin` and **one record `span` per row**, and
**no per-value `raw` and no per-value `span`**. Every element of one `Field` shares the record's key
line, so a per-value span would only repeat it. Kept, because dropping them would lose evidence:
`usingCommonColumns` (with its `raw`, `span`, `token`), `collisions` (with their spans),
`primaryKey` (with `derivedFrom`, `columns` and `invalidOrdinals` with their `raw` and `span`),
`domainSpan`, and the shared `unsupported`/`diagnostics`/`completeness`. The only `raw` carried by a
column is that of an **unrecognised** `notNull` or `keyOrder` token. All other raw text stays in
`inspect`.

### 10.2 `columns-detail` result

Two arms, discriminated by `kind`. **Each arm's required members are always present, in the order
written; a member that does not apply to the arm is absent from that arm's type, never emitted as
`null`.** Within an arm, a member whose *value* can be unknown is `null`.

```ts
// Proposed types (additive; src/json/envelope.ts). `readonly` omitted here.
type JsonColumnsDetailCommand = 'columns-detail';

interface JsonColumnsDetailEntityResult {     // keys in this order
  kind: 'entity'; sectionIndex: number; span: JsonSpan; pname: string; lname: string | null;
  primaryKey: JsonPrimaryKey;                 // the existing inferred-key projection (4 states)
  columns: JsonColumnsDetailEntityColumns;
}
interface JsonColumnsDetailViewResult {       // NO primaryKey member
  kind: 'view'; sectionIndex: number; span: JsonSpan; pname: string; lname: string | null;
  columns: { status: 'unknown'; reason: 'view-columns-not-stored' | 'view-columns-named-from-query' };
}
type JsonColumnsDetailResult = JsonColumnsDetailEntityResult | JsonColumnsDetailViewResult;

type JsonColumnsDetailEntityColumns =
  | { status: 'complete'; usingCommonColumns: JsonUsingCommonColumns;
      collisions: readonly JsonColumnCollision[]; effective: readonly JsonColumnDetail[] }
  | { status: 'partial'; unknown: 'common-fields-not-enumerated';
      reason: 'using-common-columns-unrecognised'; usingCommonColumns: JsonUsingCommonColumns;
      collisions: readonly JsonColumnCollision[]; effective: readonly JsonColumnDetail[] };

interface JsonColumnDetail {                  // keys in this order
  pname: string; logicalName: string; source: 'declared' | 'common';
  span: JsonSpan;                             // the Field line or the CommonField line
  collision: boolean;                         // copied from the model
  dataType:     { value: string; origin: 'declared' | 'defaulted' };
  typeRef:      JsonColumnTypeRef;
  notNull:      { token: 'not-null' | 'nullable' | 'unrecognised';
                  origin: 'declared' | 'defaulted'; raw: string | null };   // raw only if unrecognised
  keyOrder:     { token: 'ordinal' | 'empty' | 'unrecognised'; value: number | null;
                  origin: 'declared' | 'defaulted'; raw: string | null };   // raw only if unrecognised
  defaultValue: { value: string; origin: 'declared' | 'defaulted' };
  comment:      { value: string; origin: 'declared' | 'defaulted' };
}
type JsonColumnTypeRef =
  | { kind: 'plain' }
  | { kind: 'system'; name: string; known: boolean }
  | { kind: 'user'; status: 'resolved'; domain: string; domainSpan: JsonSpan }
  | { kind: 'user'; status: 'ambiguous'; candidates: number }
  | { kind: 'not-classified' };
```

- `usingCommonColumns` and `collisions` are the **existing records** (`envelope.ts:252-266`), projected
  locally (the model's `usingCommonColumns` is an inline literal in `jsonEntityColumns`,
  `serialize.ts:697-704`); a test compares them with the `columns` document's. The `partial` arm
  mirrors the normal arm's order, `status`, `unknown`, `reason`, then the shared members
  (`serialize.ts:707-714`).
- `origin` of every slot follows §7.3's rule; `raw` is the existing `notNullRaw`/`keyOrderRaw` (Field)
  or `rawElements[3].raw`/`keyOrderRaw` (CommonField), set **only** when the token is
  `unrecognised`, otherwise `null`.
- Every key listed is always present: absence is `null`, never a missing member, so a consumer needs
  one shape per arm. `declared[]`/`common[]` are not carried. `COLUMNS_DETAIL_ROW_KEYS` pins the row
  order against the bytes, as `RELATION_ROW_KEYS` does today.

**Illustrative example** (abbreviated; `sem-07`, object `with_common`):

```json
{"contractVersion":"0.1.0","tool":{"name":"@j1nn0/a5er-cli","version":"<package-version>"},
 "command":"columns-detail","status":"ok","source":{"path":"<path>","sizeBytes":511,"…":"…"},
 "limits":{"maxBytes":67108864,"truncated":false},
 "result":{"kind":"entity","sectionIndex":2,
  "span":{"sectionIndex":2,"startLine":9,"endLine":9,"keyLine":9},
  "pname":"with_common","lname":null,
  "primaryKey":{"status":"inferred","value":["id"],"origin":"inferred","span":null,
    "derivedFrom":[{"sectionIndex":2,"startLine":10,"endLine":10,"keyLine":10}],
    "columns":[{"pname":"id","ordinal":0,"span":{"sectionIndex":2,"startLine":10,"endLine":10,"keyLine":10}}]},
  "columns":{"status":"complete",
   "usingCommonColumns":{"value":1,"origin":"defaulted","raw":"","span":null,"token":"absent"},
   "collisions":[],
   "effective":[
    {"pname":"id","logicalName":"ID","source":"declared",
     "span":{"sectionIndex":2,"startLine":10,"endLine":10,"keyLine":10},"collision":false,
     "dataType":{"value":"Serial","origin":"declared"},"typeRef":{"kind":"plain"},
     "notNull":{"token":"not-null","origin":"declared","raw":null},
     "keyOrder":{"token":"ordinal","value":0,"origin":"declared","raw":null},
     "defaultValue":{"value":"","origin":"declared"},"comment":{"value":"","origin":"declared"}},
    "… value_int: typeRef system @INT; common_id: source common, span line 6, typeRef not-classified …"]}},
 "unsupported":[],"diagnostics":[],"completeness":{"…":"…"}}
```

Slot defaulting, illustrated for G-1's `p1` (`Field="L","p1","Integer"`): `notNull` is
`{"token":"nullable","origin":"defaulted","raw":null}`, `keyOrder` is
`{"token":"empty","value":null,"origin":"defaulted","raw":null}`, and `defaultValue` and `comment` are
`{"value":"","origin":"defaulted"}`.

### 10.3 `relations-detail` result

```ts
type JsonRelationsDetailCommand = 'relations-detail';
type JsonRelationsDetailResult = readonly JsonRelationsDetailRow[];      // [] when none

interface JsonRelationsDetailRow extends JsonRelationsRow {              // the 12 existing members, verbatim and in order
  fromColumns: JsonRelationSide | null;                                  // appended: key 13
  toColumns:   JsonRelationSide | null;                                  // appended: key 14
}
interface JsonRelationSide { span: JsonSpan; slots: readonly JsonRelationSlot[]; }
interface JsonRelationSlot {
  index: number;                          // 0-based
  name: string | null;                    // null = empty slot
  check: 'found' | 'not-found' | 'not-checked' | 'empty';
}
```

`fields1Count`/`fields2Count` stay and equal `slots.length` when the side is non-null (asserted),
`null` otherwise, so a row's first twelve members are the normal row's. `null` = the key is absent.
**Slots inherit the list's `span`**: every slot of a list is on the list's key line, so the side
carries one `span` and no slot carries one; likewise no `raw` is carried per slot. Illustrative row
for `sem-03` (relation at section 4, `Fields1` line 22, `Fields2` line 23):

```json
{"sectionIndex":4,"sectionHeader":"[Relation]","pname":null,
 "from":{"declared":"parent_a","status":"resolved","candidates":1,"resolvedEntity":"parent_a"},
 "to":{"declared":"child_b","status":"resolved","candidates":1,"resolvedEntity":"child_b"},
 "fields1Count":2,"fields2Count":3,"relationType1":2,"relationType2":4,
 "cardinarity1":"P","cardinarity2":"Z","columnsAligned":false,
 "fromColumns":{"span":{"sectionIndex":4,"startLine":22,"endLine":22,"keyLine":22},
  "slots":[{"index":0,"name":"a","check":"found"},{"index":1,"name":"b","check":"found"}]},
 "toColumns":{"span":{"sectionIndex":4,"startLine":23,"endLine":23,"keyLine":23},
  "slots":[{"index":0,"name":"x","check":"found"},{"index":1,"name":"y","check":"found"},
           {"index":2,"name":"z","check":"found"}]}}
```

### 10.4 Failed and degraded documents

| State | Document |
|---|---|
| `ok` / `degraded` | as above; exit `0` |
| `failed` | `status: "failed"`, `source: null`, `result: null`, `completeness: null`, `command` still `columns-detail`/`relations-detail`, the fatal diagnostic in `diagnostics`, exit `1`, stdout a complete JSON document |
| selection failure (`columns-detail`) | **no document**, exit `4`, stdout empty |
| budget refusal | `E_LIMIT_BUDGET` fatal → the failed document above, exit `1` |
| generation failure | no promise about stdout content, exit `70`, fixed stderr line |

## 11. Contract-version discrimination

### 11.1 Consumer decode rule

As amended in §4.1, a consumer follows `docs/architecture.md:1192-1200` and rule 6: it reads
`contractVersion` and `command` (positions 1 and 3) first, selects a decoder from the pair, rejects a
pair it does not support, and does not assume `command` equals the verb it ran. The supported pairs
would be `(inspect|validate|tables|columns|relations|indexes, 0.1.0)` and, once implemented and
published, `(columns-detail, 0.1.0)` and `(relations-detail, 0.1.0)`. This document makes **no claim
about how any particular consumer behaves**, including the project's own Skill (§16).

### 11.2 The three names

| Invocation | CLI verb (argv) | Internal dispatch key (`COMMAND_TABLE`) | Envelope `command` |
|---|---|---|---|
| `columns` | `columns` | `columns` | `columns` |
| `columns --detail` | `columns` | `columns-detail` | `columns-detail` |
| `relations` | `relations` | `relations` | `relations` |
| `relations --detail` | `relations` | `relations-detail` | `relations-detail` |

The CLI verb list (`COMMANDS`, `cli.ts:153-160`) stays six, so `columns-detail` as an argv word is an
unknown command (§6.2). The dispatch key is chosen from `(verb, --detail)` by `parse()`/`main()`; the
detail entries exist so the budget and pipeline of the detail mode are separate objects that can be
changed or measured without touching the normal commands (D-7). **Each detail entry's adapter always
selects the detail mode** (it passes `detail: true` to the runner) **and each normal entry's adapter
never does**, so a normal entry's meaning cannot change.

### 11.3 TypeScript boundary **[PROPOSED]**

- `JsonDocument` (`envelope.ts:938`) gains two unions, `JsonColumnsDetailEnvelope` and
  `JsonRelationsDetailEnvelope`, each `Read | Failed` exactly like `JsonColumnsEnvelopeRead/Failed`
  (`envelope.ts:1108-1150`); `command` is a one-literal discriminator.
- `src/json/index.ts` re-exports the new types (the existing precedent is its type list,
  `json/index.ts:95-108`).
- `JsonCommand` (`'inspect' | 'validate'`, `envelope.ts:79`) and `JsonEnvelope` are **unchanged**.
- The package root export is **unchanged**: `src/index.ts` exports `VERSION` only.
- `encodeJson` (`json/stream.ts:255`) and the internal `documentPieces` (`:237`) have their
  **parameter type** widened to include the two detail envelopes; **their logic does not change**.
  The detail documents are plain objects and arrays of strings, finite numbers, booleans and `null`,
  so the encoder's byte-equality with `JSON.stringify` holds for them (`stream.ts:11-23`).
- `CONTRACT_VERSION`, `scripts/lib/version.mjs`, `release-prepare.mjs`, `release-check.mjs`,
  `tests/version-management.test.ts` and the 49 goldens are unchanged; detail expectations are
  TypeScript helpers, not files in `tests/fixtures/json-goldens/`. `release:check` must pass at the
  end of every work unit.
- Type tests (`tests/types/`) pin that a detail envelope is not assignable to a normal one and
  vice versa.

### 11.4 What A would have cost (the alternative not adopted)

(1) A second constant `CONTRACT_VERSION_DETAIL` beside `envelope.ts:70`; (2) reworking
`scripts/lib/version.mjs:46, 417-449` and `scripts/release-prepare.mjs:45, 128, 203` from one
contract version to a set; (3) updating `tests/version-management.test.ts:46, 193` and the
golden-set rules; (4) amending architecture rules 5–6 and the README to a per-mode rule and choosing a
numbering policy; (5) requiring every consumer to check `contractVersion` on a `columns` envelope.

## 12. Exit and stream semantics

All behaviours are those of the normal modes; the proposal adds none.

| Exit | Meaning for `columns --detail` / `relations --detail` |
|---|---|
| `0` | the read produced a document (`ok` or `degraded`); `relations --detail` with zero relations is `0` |
| `1` | any fatal diagnostic; a `failed` document (text: failure framing; JSON: `result: null`) |
| `2` | misuse (§6), decided before any file is read, stdout empty |
| `4` | `columns --detail` selection matched no single entity or view; stdout empty. `relations --detail` never exits `4` |
| `70` | output generation failed — including a provenance assertion (§7.5) or an encoder `TypeError`; stdout must be discarded |
| `74` | stdout write failed other than a broken pipe, or stdout closed early; stdout must be discarded |

Unchanged from the README and `src/io/stdout.ts`: a confirmed `EPIPE` stops writing and keeps the
read's code; the first confirmed terminal stdout state wins and `74` outranks `70` without overturning
an already settled stdout state; a clean early close is `74`; **exit `0` reports the read and the
attempt to write, not delivery** — after `70`, `74` or a pipe closed early stdout may hold any
prefix, so a consumer must check the exit code and discard otherwise. Both commands write through
`writeOutput`; neither uses the `inspect`/`validate` direct-write path (`src/cli.ts:388-398`, F-1).

Issue #37 (`ENOTCONN` after a reader disconnect on macOS, flaky R-1j) concerns the shared writer's
classification. This proposal **does not touch it** and does not treat it as a blocker. Any real-pipe
test added for the detail commands reuses the existing harness only where it is robust to #37 and
must not loosen the writer's `ENOTCONN` rule.

## 13. Resource analysis and measurement plan

### 13.1 Status **[PENDING]**

The `tables` profile is a **provisional** choice for the two detail entries **[DECIDED D-7]**:
`composedColumnsUpperBound` `4_194_304`, `relationColumnCountUpperBound` `32_768`,
`entityFieldOccurrences` `500_000`, `contentLineOccurrences` `1_000_000`
(`src/budget/admission.ts:183-189`); read limits `maxBytes` 64 MiB, `maxLines` 2,000,000,
`maxLineLength` 4 MiB code units (`src/io/limits.ts`). **The detail modes are not enabled on `main`
until the measurement of §13.5 is done and the administrator has accepted its result**, and the
final profile is decided after it. This document neither raises, lowers nor adds a ceiling, runs no
benchmark and calibrates nothing (N-6).

Statements this document **does not make**, because they would be unsupported:

- that the 64 MiB input limit bounds the output (it bounds the input; a detail row is larger than the
  smallest `Field` line, and escaping expands characters);
- that the chunk limit (< 262,144 code units, `json/stream.ts`) bounds heap or total output (it
  bounds one chunk; the rows array and the semantic stages are retained);
- that admitting no new input means no new risk (the detail modes produce more output, and retain
  more projection objects, **for inputs that are already admitted**);
- that small measurements prove safety near a ceiling.

The README's own statement stands: a ceiling "is an admission gate, not a resource bound", and
issue #27's accepted deferral (comment of 2026-12-10: "no new resource-budget implementation is
currently authorized") is respected, not extended.

### 13.2 What detail adds, qualitatively

1. **Output volume depends on the file's free text.** Normal `columns` output does not depend on
   default values and comments; detail output does. A file that is mostly long comments and defaults
   yields a small normal listing and a large detail listing.
2. **Rows.** Output rows are `F_selected + C` for `columns --detail` (the selected entity's `Field`s
   plus the common fields when `using.value === 1`), as in normal mode; and the relation slots for
   `relations --detail`.
3. **Per-row structure.** **[OBS]** a normal column row is **152 B** of JSON (appearing twice, in
   `columns[]` and `declared[]`); **[DERIVED]** a hand-written candidate detail row built from
   `val-06`'s `user_id` data is **455 B** (a size of a *drafted JSON string*, not a measurement of any
   implementation, and **not** comparable with a performance figure). The 152 B figure measures the
   normal mode; the 455 B figure is a candidate's size; neither is a detail-mode measurement.
4. **Projection memory.** The builder materialises one row object per effective column (several small
   objects each) before the encoder or the renderer's measuring pass; the pipeline already retains
   the decoded records and the classification (F-4 history, `docs/architecture.md:1005-1018`). The
   share the projection adds is **unmeasured**.
5. **No second parse, no `inspect` envelope, no `serialize()`** (INV-6): no extra stage cost.

### 13.3 Shapes

| Shape | Output and cost drivers | Existing counter | What detail adds | Measurement |
|---|---|---|---|---|
| Field-heavy entity | `F_selected + C` rows; PK array and `derivedFrom` span list are ∝ keyed fields | `entityFieldOccurrences` ≤ 500,000 | per-row object, typeRef, origins; PK arrays | M-1 |
| CommonField-heavy diagram | the pipeline already composes **every** entity's effective list, `E × C` records, an existing stage cost counted by `composedColumnsUpperBound` (≤ 4,194,304); detail's **own** output is `F_selected + C`, never `E × C` | `composedColumnsUpperBound` | rows for one entity only | M-4 |
| Collision-heavy entity | one `collisions[]` record per colliding name with all its spans (existing); the collision note lists spans | none specific | each row flagged; the existing note is inherited | M-6 |
| Long type / default / comment | a value is bounded by the line (`maxLineLength` 4 MiB) and the file (64 MiB); output characters are ∝ input characters × the escape factor (JSON up to ×6 for a code unit; text up to 10 cells per escaped code point, `text/escape.ts:181`) | read limits only | the value text, which normal mode does not print | M-2, M-3 |
| Relation-slot-heavy diagram | slots ≤ the counter, which scores **both** `Fields1` and `Fields2` values, `1 + commas` each (`measure.ts:154`) | `relationColumnCountUpperBound` ≤ 32,768 | slot objects and a `check` each; long slot names are input-bounded | M-5 |
| Unequal mappings | same bound | same | extra slots printed, never dropped | M-5 |
| Unknown / unsupported / diagnostics-heavy diagram | `unsupported` and `diagnostics` are shared members and already dominate such output (`docs/architecture.md:1005`) | `contentLineOccurrences` | nothing added, but the detail rows are on top of them | M-7 |
| Escape-heavy values | every escaped code point costs up to 10 cells in text and up to 6 characters in JSON | read limits | the expansion applies to values normal mode never printed | M-2 |

### 13.4 Provisional conclusion **[DECIDED D-7, PENDING measurement]**

- The two detail entries point at the same frozen `DEFAULT_RESOURCE_BUDGETS.tables` object; a test
  asserts the values. Because each `entry()` freezes its own budget (`src/commands.ts:103`), a later
  dedicated detail profile is a change of the second argument of two entries and cannot move the
  normal commands.
- The justification is partial. For `relations --detail` the slot count follows from an existing
  counter. For `columns --detail` the *row count* is bounded by existing counters, but the *bytes*
  and the *peak memory* are not, and are **unmeasured**.

### 13.5 Measurement plan (not run; its own authorisation)

**What is measured.** The **unintegrated CLI wiring candidate** — the WU-4 Draft PR build — through the **real** path: real `argv`, `parse()`, dispatch to the detail entry, that entry's budget and pipeline, the runner, the writer and a real sink (a pipe or file whose bytes are **counted, never retained**). Runs are **sequential and isolated**.

**Configuration identity (the measured build is the one that would be enabled).** A `git diff --stat` and the printed defaults are not sufficient. The report records, and the review compares:

- the exact commit SHA of the measured build and the exact commit SHA of the final integration candidate;
- the product-code diff between them (`git diff` over `src/`, not only `--stat`);
- the actual build inputs and configuration: `package.json` (its `build` script `tsc -p tsconfig.json`, `package.json:31`), `tsconfig.json`, the dependency set, the `pnpm-lock.yaml` digest and the digest of the `dist/` that was run;
- the Node.js and V8 versions and every runtime setting of each run;
- the detail entry that was **actually dispatched** (the `COMMAND_TABLE` key reached from the real argv, for example `columns-detail`) and the budget, profile and read limits that entry applies — `entry()` freezes the budget and builds its pipeline (`src/commands.ts:103-117`) — printed from the running build.

**Validity after the measurement.** If product code, build inputs, the execution path or the budget change after the measured SHA, whether the result still applies is **decided again**, not assumed. Documentation-only changes (files that neither the build reads nor the run executes: `docs/`, `README.md`, the Skill, tests the harness does not use) are distinguished from measurement-affecting changes (`src/**`, `tsconfig.json`, `package.json`, the lockfile, build scripts, the harness, the Node.js version and runtime settings). Files in doubt are listed in the report, and the scope of any re-measurement is approved by the administrator.

**Pre-run admissibility.** For every generated input, **before the run**, the harness computes and
records from the actual bytes: file bytes (≤ 67,108,864), physical lines (≤ 2,000,000), the longest
line in UTF-16 code units (≤ 4,194,304), and the real counters from the pipeline's own
`measureSourceShape`/`measure` (`entityFieldOccurrences` ≤ 500,000, `contentLineOccurrences` ≤
1,000,000, `composedColumnsUpperBound` ≤ 4,194,304, `relationColumnCountUpperBound` ≤ 32,768). A
combination that exceeds any limit is **excluded and logged as excluded**, not tuned.

| ID | Shape | Scales (intended; admissibility decides) | Compares | Reports |
|---|---|---|---|---|
| M-1 | one entity, N short-valued fields, in three variants: **no key order** (primary key `absent`), a **valid ordinal on every field** (a large `primaryKey` array with a span per column), and values only | N = 1k, 10k, 100k, staged | `columns` vs `--detail`, text and JSON | stdout bytes per row, wall, peak RSS, the §13.5 points |
| M-2 | same, comment and default each of L characters, plus an escape-heavy variant | (N, L) = (10k, 64), (10k, 1,024), (1k, 16,384); input ≈ N·2·L bytes **must be ≤ 64 MiB** (so (10k, 16,384) is excluded: ≈ 328 MB) | detail vs normal | bytes per row vs L; escape expansion factor |
| M-3 | one field with a 1 MiB-character comment and a 1 MiB-character default | the line is ≈ 2,097,152 code units (< 4,194,304) | detail only | peak RSS and the piece, chunk and write sizes of the §13.5 points |
| M-4a | **selected output grows**: E entities × C common fields where the selected entity's output rows `F + C` grow with C (E shrinks as C grows) | E·C = 10⁴, 10⁵, 10⁶ (≤ 4,194,304) | `columns` vs `--detail`; rows emitted | rows emitted, RSS |
| M-4b | **whole-diagram composition grows, selected output small**: many entities (E large), small C, one selected entity with F = 10 | E·C up to the ceiling's lower tenth | `columns` vs `--detail` | the composition cost (the existing stage) kept apart from the selected output; RSS |
| M-5 | relation slots: **long relation column names** (names of up to ~1,024 characters; they cost characters, not counter), **asymmetric slot lists** (for example 16,000 vs 100), **repeated `Fields1`/`Fields2` occurrences**, and the plain shapes | the counter sums **every occurrence on both sides** and must stay ≤ 32,768: for example one relation with 1k, 8k, 16k slots per side (2·16,000 = 32,000), and 1k and 8k relations of 2 slots (score 4 each, ≤ 8,192) | `relations` vs `--detail` | bytes, RSS, character cost of long names |
| M-6 | **collision-heavy**: one name over N fields, and a declared-vs-common collision; then the **composite** shape of that with **long names**, a **primary-key note** that lists every field (all fields keyed) and **shared evidence** (diagnostics and unsupported present) | N = 1k, 10k | `columns` vs `--detail` | collision and primary-key note sizes, shared-member share, wall |
| M-7 | unknown-key-heavy diagram plus one selected entity | up to the `contentLineOccurrences` ceiling's lower tenth | `columns` vs `--detail` | share of shared members in the output |

These shapes are the **candidates** for the A-1 approval; none is run by this document.

**Run conditions to be fixed and approved by the administrator before the first run [PENDING A-1]:**
OS and architecture; Node.js and V8 versions; RAM; heap and RSS settings and any enforced memory
limit; a time limit per child process; an RSS/heap ceiling or an effective memory limit from the
environment; an output-byte ceiling; a temporary-space ceiling; the stop conditions; the condition
for proceeding to the next scale; and the acceptance criteria and the evidence kept. **Stop
conditions** include at least: out-of-memory, any ceiling reached, an unexpected exit code, an
unexpected diagnostic, and incomplete output; on any of them the scale is not increased.

**Measurement points.** The points are distinct, and each is either measured with the stated instrument or recorded as **unmeasured**; none stands in for another:

| Point | Instrument | What the reading does **not** show |
|---|---|---|
| Renderer/encoder pieces and chunks | an in-process harness drains `encodeJson`/`render*Text` over the same built document and records the largest piece and chunk | component level only; it is not the real CLI path |
| Writer's write unit | an in-process runner call with a counting `OutputStream` (the existing runner seam) records each write's size | runner level; not the real argv path |
| Pipe read unit | the reader's `read` sizes in the real CLI run | an observation of the reader only: it **cannot** prove the largest chunk the writer produced, because the OS may merge or split writes |
| Heap | only if a runtime setting recorded in the run conditions (for example GC tracing) yields it in the real CLI run; otherwise **unmeasured** | a before/after figure is not a peak |
| RSS | the external peak (`/usr/bin/time -l` or equivalent) | the peak of the whole process only |
| Total output bytes | counted by the sink while streaming | — |
| Wall time | the parent's timer | — |

Runs are **sequential and isolated**; output is counted and **never retained whole**; a run stops, and the scale is not increased, on an approved ceiling reached, out-of-memory, an unexpected exit code or diagnostic, or incomplete output.

**Recording and reading.** Per run: the input facts above, the environment, the exit code, the measured points of the table above (the others marked unmeasured), and the detail/normal ratios of stdout bytes and peak RSS at equal row count. **No threshold is asserted** in this proposal because none is evidenced; the administrator decides (A-2) after reading the report whether the `tables` profile stands, a dedicated profile is needed, or the mode stays disabled. A figure is never extrapolated to a ceiling without being labelled an extrapolation, and a small run is never described as evidence of safety near a ceiling.

### 13.6 Relation to issue #27

Starting this work does not edit or resolve #27 and does not claim to leave its risk unchanged: the
detail modes raise output volume and retained projection objects for already admitted inputs (§13.2).
The measurement of §13.5 produces new reproducible figures, which is one of #27's own re-evaluation
triggers; nothing here asks for #27 to be edited or closed.

## 14. Implementation architecture

### 14.1 Layers

All paths are proposals. "New" files are additive.

| Layer | New / changed | Content |
|---|---|---|
| `src/semantic/column-records.ts` | **new**, pure | `columnRecordsOf(...)` with the assertions A-1…A-9 (§7.5). Reads the existing `Classification` (the selected section and, when `using.value === 1`, the `[Manager]` sections' entries), `EntityColumns`, `CommonColumnDeclaration[]`, `DomainReference[]`, primary keys; builds new arrays; mutates nothing. |
| `src/json/envelope.ts` | additive types | the `JsonColumnsDetail*` and `JsonRelationsDetail*` types, the two `command` literals, joined into `JsonDocument` |
| `src/json/index.ts` | additive re-exports | the new types |
| `src/json/serialize.ts` | `export` keyword on `jsonPrimaryKey` | no behaviour change; `jsonTypeResolution` is **not** exported (the `typeRef` is projected from the semantic union) |
| `src/json/stream.ts` | parameter type of `encodeJson` and `documentPieces` widened | **no logic change** (INV-5b) |
| `src/view/columns.ts`, `src/view/relations.ts` | `export` keywords on the helpers the detail builders actually import | expected: `spanJson`, `objectSpan`, `decodedText` and `relationRow`; a helper no detail module imports is **not** exported |
| `src/view/columns-detail.ts`, `src/view/relations-detail.ts` | **new** | the builders, key lists (`COLUMNS_DETAIL_ENVELOPE_KEYS`, `COLUMNS_DETAIL_ROW_KEYS`, relation row keys), sharing `selectColumnsObject` and `sharedEnvelopeMembers` |
| `src/text/columns-detail.ts`, `src/text/relations-detail.ts` | **new** | generator-based renderers over the detail envelopes (§9) |
| `src/columns-command.ts`, `src/relations-command.ts` | optional `detail?: boolean`; **Phase B only** chooses builder and renderer | Phase A, selection and exit logic untouched; the default path is today's path |
| `src/commands.ts` | two entries | `'columns-detail'`, `'relations-detail'` in `ViewCommandName`, each `entry(name, run, DEFAULT_RESOURCE_BUDGETS.tables)`; their adapters pass `detail: true`, the existing adapters are unchanged |
| `src/cli.ts` | `--detail` flag, `Parsed`/`Invocation` arms, `HELP`/`USAGE` (DEL-1), dispatch | the rules of §6; `COMMANDS` stays six |
| **not touched** | `src/pipeline.ts`, `src/budget/*`, `src/io/*`, `src/semantic/*` (other than the new file), `src/schema/*`, the logic of `src/json/stream.ts`, `src/view/{columns,relations,tables,indexes}.ts` logic, `src/text/{columns,relations,tables,indexes}.ts` | INV-5 |

Reuse, concretely: the encoder accepts the detail documents (§11.3); its chunk bound is inherited;
the whole-output string is never built; encoder and renderers are lazy; the row array held inside
the envelope is the only retained structure (§14.3).

### 14.2 `export` and the order of work

The `export` keywords are byte-neutral and are made in the work unit whose module first imports the
helper. WU-1 makes the expected list above, so the detail work units start from a settled surface; if
WU-2 or WU-3 needs a helper not on the list, **that** unit adds the keyword under the same diff check
(INV-5c).

### 14.3 Complexity of the new projection **[PROPOSED]**

Let `F` be the selected section's `Field` occurrences, `C` the `CommonField` declarations, `D` the
document's domain references, `E` the entities, `R` the relations and `S` their total slots. The new
projection **must** meet these bounds, and a test over a generated large input checks the shape (not
a timing) by counting visits:

| Concern | Requirement |
|---|---|
| Source occurrences | the accessor receives the existing `Classification` (§7.5). It makes **one pass over the selected section's entries**, and — only when `using.value === 1` — **one pass over the entries of the `[Manager]` sections**, never over other sections' entries; cost `O(sections + E_sel + E_mgr)` where `E_sel` and `E_mgr` are those entries. The two occurrence lists are built once and consumed by an exhaustive merge in file order (A-7); there is no search per column |
| Domain references | indexed once by `keyLine` after filtering by `sectionIndex`, `O(D)`; each `Field` looks up its record in `O(1)`; the key is numeric (`keyLine`), never a concatenated string |
| Dangling columns | indexed once as `Map<sectionIndex, { Entity1: Set<name>, Entity2: Set<name> }>`, `O(|danglingColumns|)`; each slot is an `O(1)` lookup; **no** string-concatenated key (a name may contain any character, so a joined key could collide) |
| Primary key | the selected section's record found by one pass over `primaryKeys`/`indeterminateKeys`, `O(E)`, once |
| Relations | each relation is projected from its own `ResolvedRelation`; **no** per-relation scan of the sections and **no** per-slot scan of the dangling list |
| Selected rows and slots | `O(F + C)` rows, `O(R + S)` relations and slots |
| Characters | every comparison, hash or escape of a name or raw text costs its length: the `Set`/`Map` lookups hash the **name characters** of every slot and every dangling column; the A-5/A-7 equalities compare the names, logical names and `raw` text of **every** row, **including values that are never printed** (a long `raw` is compared even though only a hash or length is needed); escaping and writing cost the **output** characters (§13.3). The total character work is bounded by the input's characters times small constants, and is accounted separately from the record counts |
| Total | `O(sections + E_sel + E_mgr + F + C + D + E + R + S + |danglingColumns|)` records, plus `O(characters compared or hashed + output characters)` |
| Prohibited | a full scan per column or per slot; a re-parse; building an `inspect` envelope; the three duplicate lists; holding both an intermediate and a final copy of the row array; walking the entries of unrelated sections |

All of this is achieved **without changing any existing semantic function**: the model already holds
every input the indexes need.

## 15. Test strategy and regression fence

### 15.1 Principles (AGENTS.md "Data & Testing")

- Synthetic fixtures only; committed fixtures are staged as disposable copies
  (`tests/helpers/stage.ts`), never written. No real `.a5er`, schema or envelope is used, quoted or
  sent anywhere.
- Expectations for detail mode are **hand-authored literals** in new helpers
  (`tests/helpers/columns-detail-expectations.ts`, `relations-detail-expectations.ts` and text
  counterparts), derived from the fixture's own text and the format documents, in the style of
  `tables-expectations.ts`/`indexes-text-expectations.ts`; never from the CLI's output, never a
  snapshot, never `-u`. The complete one-line wire expectations are authored there; the JSON in this
  document is illustrative only. They are new files; no existing expectation is edited apart from
  §4.3.
- No skipped test, weakened assertion or bypassed gate. Shapes no registered fixture reaches are
  written to a `mkdtemp` directory by the test (as `tests/cli-columns.test.ts` does): **G-1**
  short `Field`s (3 elements; one ending `"NOT NULL",,`), **G-2** `CommonField` arities (3 elements; 7
  with a trailing separator; 9 with a trailing separator; an unrecognised nullability and key order),
  **G-3** the literal swap (`NotNull` in a `Field`, `NOT NULL` in a `CommonField`), **G-4** the
  slot rules of §8.3, **G-5** an ambiguous endpoint, **G-6** a relation naming a view and one naming a
  common column. New registered fixtures are not required; if a reviewer wants one it follows the G-8/G-9
  procedure (exact-file `.gitignore` negation, registry entry) and is a separate decision.

### 15.2 New tests

**Three test layers, kept apart.** The runners accept an injectable `pipeline` and `onPhaseACode`, but the real CLI goes through the frozen `COMMAND_TABLE` entries, whose budget and pipeline are fixed when the entry is built, and `dispatchView` passes no `pipeline` (`src/commands.ts:52-62, 103-117, 139-153`; `src/cli.ts:512-547`). So an arbitrary pipeline or a small ceiling **cannot** be injected into a real `a5er` process, and no injection feature, test-only environment variable or hidden option is introduced. Tests are therefore placed by what they can reach:

1. **Dark builder (WU-2/WU-3).** The builder and `columnRecordsOf` are called in-process with anomalous provenance and other doctored inputs; the assertion is that the builder **throws**.
2. **Runner and writer (WU-4).** `run*Command` with the existing runner injection point: a thrown builder becomes exit `70` and the fixed stderr line; a small injected ceiling gives the `E_LIMIT_BUDGET` failure framing; stream and transport cases (`EPIPE`, early close, `74`).
3. **Real argv CLI (WU-4).** A spawned `a5er`: grammar, dispatch to the real detail entry with its real budget, the public output contract, the naturally reachable success and failure paths, the normal-mode fence, and the resource measurement.

An acceptance criterion that asks the real argv CLI to fail by injection is not made; a failure path a real invocation reaches by itself (an absent or empty file, a selection failure) is verified at layer 3.


| Group | Pins |
|---|---|
| Contract (`json-detail-contract`) | envelope keys and order; each union arm's required members and their order (entity `complete`/`partial`, view; relation row 12 + 2); no `primaryKey` on a view; `command` identifiers; `contractVersion` `0.1.0`; failed arm (`source`, `result`, `completeness` `null`); `info`-only is `ok`, `warning`/`error` is `degraded`; type-level non-assignability; no per-value `raw`/`span`; `null`-not-missing |
| Provenance matrix | every row of §7.6 and §8.5, including: duplicate `Field`; declared-vs-common collision with differing case; common duplicates; empty physical names; same-name objects; repeated keys; unterminated quote (`val-11`); `val-03` (9), `val-04` (11), `val-05` (7) elements; G-1 and G-2 defaulted slots; G-3; `partial` (`UsingCommonColumns` unrecognised); zero-field entity (`sem-11`); view (`sem-06`); subtype (`sem-05`); continuation lines (`val-08`); value containing `=` (`val-10`); escapes (`val-01`); key-order gap (`val-09`); composite key (`val-06`); hostile names (`hst-04`, `idx-06`) |
| Alignment invariant | for **every** registered fixture and every entity, A-1…A-9 hold, including full consumption of both sides of each pairing; and (layer 1) a **dark-builder** negative test: an anomalous provenance input (doctored list, a left-over source record, a missing record) makes `columnRecordsOf`/the builder throw (WU-2). The exit `70` that a thrown builder produces is a **separate** layer-2 test in WU-4. |
| Cross-check against normal mode | for every fixture/object, the sequence `(pname, logicalName, source, span, collision)` of `columns-detail` equals the `columns --format json` document's (an independently-oracled output); `usingCommonColumns` and `collisions` equal; the detail text's first five columns equal the normal text's by the byte-prefix rule of §9.2 |
| Semantics | `notNull` three-way for both literals; `keyOrder` three-way incl. negative and non-integer tokens; **a slot the writer did not emit** and **a slot left blank by a trailing separator** as two separate input cases whose outputs are identical (`defaulted`, same `OMIT` letter), both distinct from declared-empty and from an unrecognised token (origin by the §7.3 rule, and equal to the model's `Value.origin` where it exists); `typeRef` five arms incl. empty type text → `plain`; common `keyOrder` never in `primaryKey`; the four primary-key states (§7.4) each with a fixture; `partial` never presented as whole; `check` four arms in the §8.4 order incl. common-only column → `not-found`; the six slot rules of §8.3; repeated keys; unequal counts with no dropped slot; missing vs one empty slot |
| Text | exact bytes for each §9 example; the byte-prefix rule; `OMIT` letters; legends only when used; hostile and long values (control → `\u{000A}`, bidi, a 1 MiB slice, no whole-line build); no trailing padding; mapping section position (after the endpoint legend, before diagnostics); failure framing only on fatal; `#`-only notes |
| Grammar (`cli-argv`, real argv) | the whole §6.1 order and §6.2 table: position, repeat, `--format --detail`, unknown spellings, applicability for **each of the six verbs** (incl. the `columns` and `indexes` early returns), operand-count precedence, `--help`/`--version` with `--detail`, scan violations beating help — **both a violation before and a violation after `--detail`** (`--detail --help --bogus`, `--detail --format xml …`, a conflicting `--format`), `columns-detail f users` and `relations-detail f` as **two separate tests** (each `unknown command` naming the word actually passed; the `relations-detail` test never expects the `columns-detail` message), empty name, exit `2`, empty stdout and **no filesystem access** (the existing no-read harness) |
| Streams/exit | at the runner-and-writer layer: exit `0/1/4/70/74`, `EPIPE`, early close, generation failure injected through the existing runner seam; at the real-argv layer only the paths a real invocation reaches naturally (success, fatal reads such as an empty or absent file, selection failure, a real broken pipe where the existing harness is robust to #37). The writer is reused, so its own suites are not duplicated |
| Resource wiring | the detail entries' budget objects have the `tables` values (an in-process check of `COMMAND_TABLE`); `E_LIMIT_BUDGET` yields the failed detail document and exit `1` through an injected small ceiling at the **runner-and-writer layer** (no shipped ceiling is run, and the real argv CLI is not asked to inject one) |
| Wording (INV-8) | the **tool-generated** legends, notes and help text of the detail modes contain none of: `foreign key`, `references`, `parent`, `child`, `enforced`, `constraint`; file-derived names, comments and shared diagnostics are **not** scanned |
| Complexity (§14.3) | generated inputs at several sizes (for example 1×, 2×, 4×, 8×): the harness counts the **candidate records visited while building the indexes** and the **candidate records visited per lookup**, and asserts that the totals grow linearly with input size — a quadratic scan makes the visit total grow ×4 per ×2 of input and fails. The counts come from the test's own **wrapped inputs** (instrumented collections or a counting accessor passed to the accessor in a unit test); no permanent counter, diagnostic or option is added to production code. A lookup-call count alone is **not** evidence, because a scan hidden inside a lookup would not change it. |

### 15.3 Regression fence for the normal modes **[DECIDED D-8]**

The old-version digest method is adopted as a **regression-only** fence for the normal modes. It says
"nothing moved since v0.3.0", never "the output is correct"; it is **not** an independent oracle and
it **does not** replace the hand-authored expectations of detail mode.

**Coverage of the six commands.** `inspect` and `validate` stay under G-10 (98 runs, 49 fixtures × 2;
`docs/test-strategy.md:415`; unchanged, with its 49 goldens). The new fence covers `tables`,
`columns`, `relations` and `indexes`.

**Design-basis matrix: 574 runs** (a **static tally** from the review, **not a measured count**;
WU-1 verifies and fixes the exact matrix and reports any difference rather than adjusting it):

| Part | Runs | Basis |
|---|---:|---|
| whole-diagram `tables`, `relations`, `indexes` over the 49 catalogued cases, text and JSON | 294 | 49 × 3 commands × 2 formats |
| `columns` and the selecting form of `indexes` over the **name candidates** reachable from each fixture's argv | 264 | 66 name candidates × 2 commands × 2 formats |
| a non-existent name and the empty name, added | 8 | additional runs (2 names × 2 commands × 2 formats on one input) |
| selection-mode runs of the two fatal inputs `enc-04` and `hst-02` | 8 | additional runs (2 inputs × 2 commands × 2 formats) |

The **66 are name candidates, not names that select successfully.** The population includes entities, views, subtypes, ambiguous names, and names a command cannot answer for (for example `indexes` given a view or a subtype). A selection that fails (exit `4`, empty stdout) is part of the population and is **never removed** from it. The exact matrix is verified and fixed in WU-1 under A-3; 574 is a static tally, not an executed count.

**Baseline.** The released `v0.3.0` tag, peeled commit `b1c71aacf6be7ec88e75f2b336f5ebfbd51c4764`,
built with `pnpm install --frozen-lockfile` and `pnpm build`. The baseline file records its
provenance: the tag and commit, the build recipe, Node.js version, OS/architecture, the
`pnpm-lock.yaml` digest, the locale environment, the exact argv of every run, and the SHA-256 of every
staged fixture. WU-1 also builds `BASE` (`1c92987…`, whose `src/` differs from the tag by comments only according to the §Status diff filter) and shows that its outputs equal the baseline over the whole matrix **before** the baseline is
committed.

**What is stored per run:** the argv (a fixed relative path form), the exit code, and for stdout and
stderr the **byte length and SHA-256**. **Comparison** is on raw bytes.

**Normalisation is limited to what cannot be compared otherwise:**

- paths: invoke with a **fixed relative path** so `source.path` echoes it (**[OBS]** the CLI prints
  the path as given), which needs no replacement; only if a case cannot, replace the one known
  `source.path` value token;
- the JSON `tool.version` value token only, and only after confirming the build's printed version
  equals the manifest version (the baseline's own is `0.3.0`; a later release bump changes it);
- **exact wire form first.** Before any replacement the baseline capture confirms from the actual bytes the exact wire spelling of each token to be replaced (for `tool.version`, the value inside the `tool` object, e.g. `"version":"0.3.0"`; for `source.path`, the value of `source.path`); a replacement that does not find exactly the expected number of occurrences (one per JSON document) **fails the run** instead of being skipped.

**Prohibited:** parsing and re-serialising JSON for comparison, global replacement, and any
normalisation of whitespace, newlines, Unicode or key order.

**Execution.** Streams are hashed while read, with a **hard byte cap** per stream; each child process
has a timeout and the suite has a timeout; runs are executed with low concurrency. WU-1 measures
whether the matrix fits the CI time budget. **If cost is a problem the matrix is reported, not reduced
on the author's initiative.** OS-dependent differences are investigated for their cause; where one is
legitimate the baseline is stored **per OS**, with the reason recorded.

**A mismatch is never auto-regenerated.** When the current build differs from the baseline, the run fails and the difference is investigated as a **regression candidate**; the baseline is **never** updated to match a new implementation. If a baseline change is warranted, it needs a **separate administrator decision**, recorded with its reason.

Intended changes (DEL-1…DEL-3) are separated from regressions by being listed in the fence's own
documentation and in the commit that updates their pins; any other byte difference fails the fence.

### 15.4 Gates

After `pnpm install --frozen-lockfile`: `pnpm build`, `typecheck`, `lint`, `format:check`, `test`,
plus `pnpm release:check`. CI on the exact pushed SHA, every job of the `.github/workflows/ci.yml`
matrix. Results are reported as run; platform-specific skips are reported, not hidden; none is added.

## 16. Agent Skill implications

Planned only; no Skill, reference or eval file is edited by this change (WU-6, after publication).

| Concern | Plan |
|---|---|
| Command selection | Add rows: "type / nullability / default / key order / comment of one entity" → `columns --detail <file> <name>`; "which columns does relationship R map" → `relations --detail <file>`. The normal rows stay for name-only questions. |
| Selecting just what is needed | Prefer `columns --detail` over `inspect` for per-object questions and select **one** object. Prefer `--format text` for reading; JSON only when a script must decode, extracting fields in one block. |
| Capability check | `a5er --help` must show `[--detail]` on the `columns`/`relations` lines; the package version and `contractVersion` do not show it. |
| **Detail mode unavailable** (v0.3.0 or earlier, or a build without it) | `a5er columns --detail …` fails safe: exit `2`, stdout empty, `unknown option "--detail"` (**[OBS]**). The agent **checks the capability, tells the user the installed CLI does not provide the mode, and offers the update (`npm install -g @j1nn0/a5er-cli`) or a checkout build. The `inspect`-based fallback is not run until the user has explicitly allowed it**; if allowed, it is the existing documented route with a minimal extraction of `schema.objects[].fields[]` / `schema.relations[]`. |
| Decoding | A script selects its decoder from `(command, contractVersion)` — `columns-detail`/`relations-detail`, `0.1.0` — rejects any other pair, and does not assume `command` equals the verb it ran. The existing extraction block branches on the shape of `result` (`SKILL.md:66-72`); the Skill update selects by `(command, contractVersion)` instead. |
| Raw `.a5er` | still never opened by the agent (Read, `cat`, `grep`), including when `--detail` is missing. |
| Confidentiality | unchanged and not relaxed: detail output carries more of the file (defaults, comments), so the existing rules apply with more force — capture to a temporary directory outside any repository, answer privately with the minimum, delete, never post file-derived output externally. |
| Structure vs database | "the diagram declares…"; never "the table has / the database enforces". `nullable` means "no `NOT NULL` written"; `found` means "a declared Field of that name"; a mapping is "declared", not a foreign key (INV-8). |
| Not reopened | Behaviour #23 and other accepted residual risks are not in scope; `SKILL.md:9` and the DDL-refusal eval (`evals/evals.json:105-106`) are unaffected because DDL stays a non-goal. |
| New risk | an agent may paste a large detail listing into context or a public issue; the existing external-send rule covers it, the examples must show a one-object selection, and a "do not dump the whole listing" eval is to be considered at WU-6 (a proposal, not a commitment). |

## 17. Risks and unresolved decisions

### 17.1 Administrator decisions, recorded

| ID | Decision | Recorded outcome |
|---|---|---|
| D-1 | Detail JSON contract method | **B-id** (§5.3) — with the §4.1 rule change |
| D-2 | MVP column fields and list shape | `typeRef` included; one `effective` list |
| D-3 | Primary-key expression | entity-level `primaryKey` and per-row `keyOrder` |
| D-4 | Provenance mechanism | positional alignment with strengthened assertions; the semantic model is not changed |
| D-5 | Relation mapping | two ordered lists and `check`; no `pairs` |
| D-6 | Long values in text | not truncated; escaped |
| D-7 | Resource profile | `tables` provisional; not enabled on `main` until measured and accepted; final profile decided after measurement |
| D-8 | Normal-mode regression baseline | the old-version digest method as a regression-only fence |

### 17.2 Approvals still pending

| ID | Needed | Before |
|---|---|---|
| A-1 | the run conditions of §13.5 (environment, limits, stop and progression rules, acceptance, evidence) | the first measurement run |
| A-2 | acceptance of the measurement result and the final resource profile (D-7) | enabling the modes on `main` (WU-4 Ready/merge) |
| A-3 | acceptance of the WU-1 findings on the fence's cost and exact matrix | merging WU-1 |

### 17.3 Open items from r1

| ID | Status |
|---|---|
| O-1 | **Resolved.** A registered Complex does not fail to decode (§3.4); the slot rules are fixed from observation (§8.3); the list is `null` only for an absent key. |
| O-2 | **Resolved.** The unreadable-`CommonField` guard is unreachable today; the retained and omitted information of Complex values is separated (§3.4). |
| O-3 | **Resolved by specification.** Origin of a slot is derived from the classified occurrence (`parts`, `trailingElementsOmitted`), never from `elementsSeen`; raw text comes from `notNullRaw`, `keyOrderRaw` and `rawElements[3].raw` (§7.3). An implementer verifies it with G-1/G-2. |
| O-4 | **Resolved.** `plain` is kept (administrator instruction R-2), with its meaning stated in §7.3. |
| O-5 | **Resolved.** `LINE` is adopted and shows the source record's 1-based `keyLine` (§9.2). |
| O-6 | **Pending measurement.** Escape expansion on adversarial values and peak memory are unmeasured (§13.5, M-2). |
| O-7 | **Resolved** by D-1 and the §4.1 rule change. |

**Distinction.** Items an implementer must *verify* (not specification gaps): the §8.3 observations
and the G-1/G-2 slot cases against the committed build; the "comment-only" difference between the tag
and `BASE`; the matrix tally. Items still *undecided in the specification*: none beyond the pending
approvals above.

### 17.4 Residual risks

- A reader of `nullable` or `found` may still hear a database claim; mitigated by wording and the
  INV-8 test, not eliminated.
- Detail text can be large for one big entity (D-6); the Skill plan selects one object, but a human
  can still dump a huge entity.
- The positional accessor couples the view to the composition order; the A-1…A-9 assertions over every
  fixture are its guard, and a violation is a generation failure, not a wrong row.
- Memory and output size at ceiling-adjacent sizes are unmeasured until WU-4's gate; issue #27 stays
  open and accepted.
- B-id makes `command` differ from the argv word for two documents; the §4.1 rule says consumers must
  not assume otherwise, but a consumer that does is not protected by this design.
- The corrections follow the administrator's itemised instructions rather than the review reports'
  full text; an item that rested only on a report may be incomplete and is for the re-review to find.

## 18. Proposed work units

Seven units. Each is its own branch and PR (WU-0 is this change), none starts without an explicit
authorisation, and nothing is reachable from `main` before WU-4's enablement. Resource measurement is
a gate **inside** WU-4; there is **no** verification-only PR.

```text
WU-0 → WU-1 → WU-2 ─┐
              └→ WU-3 ─┴→ WU-4 → WU-5 → (publication, separate approval) → WU-6
```

| WU | Purpose | Depends on | Allowed changes | Invariants | Tests / verification | Acceptance | Independent review |
|---|---|---|---|---|---|---|---|
| **WU-0** Design and contract rule | this r3 (r2's CONDITIONAL accepted) and the **already approved** `docs/architecture.md` changes: the §12 identification text (`:1192-1200`), rules 5–6 (`:1348-1358`) and the TBD-O5 row (`:1684`); limited independent re-review | r2 re-review | `docs/proposals/detailed-listings.md`, and `docs/architecture.md` for exactly those approved changes (not changed again by r3) | no shipped-identifier claim; no other doc, code or test | the re-review | an explicit PASS; D-1…D-8 recorded | **yes** (re-review) |
| **WU-1** Normal-mode fence and neutral helpers | capture the v0.3.0 baseline, verify `BASE` equals it, add the fence, `export` only the helpers a detail module will reuse | WU-0 | new fence test and baseline data, `export` keywords (§14.1) | INV-1…INV-5, zero emitted-byte change; G-10 and goldens unchanged | the fence on the unchanged tree; BASE-vs-tag output equality; existing suites; CI time measured | fence green; matrix verified and recorded; `git diff` of `src/` is `export` keywords only; baseline provenance recorded; A-3 | **yes** (it fixes the baseline) |
| **WU-2** Columns detail | `column-records.ts` and its assertions; `columns-detail` types, builder, key lists, text renderer; **dark** (not wired) | WU-1 | new `src/semantic/column-records.ts`, `src/view/columns-detail.ts`, `src/text/columns-detail.ts`, new tests and helpers; **its own envelope's** additive contract types in `src/json/envelope.ts`, their re-export in `src/json/index.ts`, and the parameter-type widening of `encodeJson`/`documentPieces` for the columns detail envelope (encoder logic unchanged); shared-file rule as WU-3 | INV-5, INV-6, INV-7; normal `columns` byte-unchanged | contract, provenance matrix, alignment over all fixtures, **dark-builder** test (anomalous provenance → the builder throws), cross-check with normal, semantics, text, complexity (§14.3) | all §15.2 groups for columns pass; no normal-path edit | **yes** (provenance is the core risk) |
| **WU-3** Relations detail | `relations-detail` types, builder (`check` from `danglingColumns` and endpoint status), text renderer; **dark** | WU-1 (parallel to WU-2) | new `src/view/relations-detail.ts`, `src/text/relations-detail.ts`, tests; **its own envelope's** additive contract types in `src/json/envelope.ts`, their re-export in `src/json/index.ts`, and the parameter-type widening of `encodeJson`/`documentPieces` for the relations detail envelope (encoder logic unchanged). WU-2 and WU-3 may touch the same files (`envelope.ts`, `json/index.ts`, `json/stream.ts` types): whichever is integrated second **keeps the already-accepted changes of the first** and adds only its own | as WU-2; the first 12 row members equal the normal row | contract, §8.5 matrix, §8.3 slot rules, text examples, no dropped slot, wording, complexity (§14.3) | all §15.2 groups for relations pass | **yes** |
| **WU-4** Wiring, resource verification and enablement | `--detail` grammar, `HELP`/`USAGE`, dispatch, option plumbing (Phase B only), two `COMMAND_TABLE` entries with the provisional `tables` budget; the DEL-1/DEL-2/DEL-3 expectation updates **in their own commit**; **Draft PR**; the approved resource measurement; Ready and merge only after review and acceptance | WU-2, WU-3, A-1 | `src/cli.ts`, `src/commands.ts`, `src/columns-command.ts`, `src/relations-command.ts`, the pinned tests, a measurement report under `docs/calibration/` and its harness outside `src/` | INV-1 (fence green), INV-4; misuse decided from tokens alone; no budget or `src/budget` edit; no injection feature, test-only environment variable or hidden option is added to the CLI | the three layers of §15.2: **runner-and-writer** tests (generation failure → exit `70`, a small injected ceiling → admission failure framing, stream/transport) through the existing runner seam; **real-argv** tests (grammar, dispatch, the real entry and budget, public output contract, naturally reachable success and failure paths, the normal-mode fence); then the §13.5 measurement on this build | §6 pinned; fence green; deltas exactly DEL-1…3; gates green on the exact SHA; the configuration-identity record of §13.5 complete; measurement report recorded; A-2 accepted; an independent PASS | **yes** (the switch and the measurement) |
| **WU-5** Release preparation | dedicated version-bump PR via `pnpm release:prepare`, **release notes**, all gates, review, integration | WU-4 merged | version declarations through the script only, `docs/releases/vX.Y.Z.md` | `CONTRACT_VERSION` and goldens untouched; `release:check` | all gates on the full CI matrix | review PASS; tag, npm publication, GitHub Release and post-publication verification are **separate approvals**, not part of this unit | **yes** |
| **WU-6** Post-release documentation and Skill | README, `architecture.md`, `test-strategy.md`, Skill, `references/examples.md` and evals, based on the **published** CLI (registry install and measured behaviour) | publication verified | docs and `skills/a5er-cli/` only | document only shipped, verified behaviour; no unverified install path | the Skill's own trigger/behaviour evals (command choice, capability check, fallback, no-dump) | independent review PASS | **yes** |

Version bump, tag, npm publication and the GitHub Release are separate approvals (AGENTS.md
"Versioning & Releases"); `pnpm release:prepare` is used for the bump, never a hand edit.

## 19. Acceptance criteria

The design is accepted when the administrator records the pending items that apply to it and an
independent reviewer records PASS on this document. The implementation, once authorised, is accepted
when **all** of these hold, each evidenced by a run, not an assertion:

| ID | Criterion |
|---|---|
| AC-1 | Every INV-1…INV-8 holds; the only changed bytes of existing behaviour are DEL-1…DEL-3. |
| AC-2 | G-10's 98 runs and the 49 goldens are unchanged and green; `git diff` shows nothing under `tests/fixtures/`; `CONTRACT_VERSION` and the `<package-version>` placeholder are untouched; the only changed existing expectations are those pinned by DEL-1…DEL-3. |
| AC-3 | The normal-mode fence (§15.3) is green for the four listing commands in both formats, with the exact matrix and baseline provenance recorded and the BASE-versus-tag equality shown. |
| AC-4 | §6's order and table are pinned by tests, including a scan violation that follows `--detail` (`--detail --help --bogus` is `unknown option "--bogus"`); misuse is decided before any file is read, stdout is empty, exit `2`; `columns-detail f users` and `relations-detail f` are **separate** tests, each `unknown command` naming the word passed. |
| AC-5 | `columns --detail` and `relations --detail` pass every §15.2 group in `text` and `json`; the detail text's first five columns equal the normal text's by the byte-prefix rule. |
| AC-6 | Provenance: for every registered fixture and entity, A-1…A-9 hold (including that both sides of each pairing are fully consumed) and no row is produced by a name join; the dark-module builder throws on a doctored mismatch (WU-2); at the runner-and-writer layer a doctored provenance ends in exit `70` through the existing runner seam (WU-4). The real argv CLI is not asked to fail by injection (§15.2). |
| AC-7 | No distinction of §7.3 is merged: declared / defaulted / declared-empty / null / unrecognised each have a test with distinct output. A slot that the writer did not emit and a slot left blank by a trailing separator are **separate input cases, each with its own test**, and both produce the **same** output: `origin: "defaulted"` and the same `OMIT` letter; neither is output-distinguishable from the other, and both differ from a declared empty string and from an unrecognised token. Origin is never taken from `elementsSeen`. |
| AC-8 | No relation output drops, truncates or zips-to-shortest a slot; the six slot rules, `columnsAligned` and `fieldNCount` keep their meaning; INV-8 passes. |
| AC-9 | The envelope's ten keys and order, the shared members' meaning, the failed arm, exit `1` for fatal reads, `4` for selection failure and `70`/`74` for generation/transport are pinned for the detail commands. |
| AC-10 | `release:check` passes; `build`, `typecheck`, `lint`, `format:check`, `test` pass on the exact pushed SHA in every job of the CI matrix, results reported as run. |
| AC-11 | The §13.5 report exists with the approved run conditions, the measured SHA, the integration-candidate SHA, the product-code diff, the build inputs (`package.json`, `tsconfig.json`, dependencies, lockfile, built `dist/` digest), the Node.js/V8 versions, the dispatched detail entry and its budget, the measurement points of §13.5 (each measured or marked unmeasured), per-run figures and ratios, and the stop-condition log; A-2 is recorded; no ceiling, budget or `src/budget` file changed; the detail modes are not enabled on `main` before A-2. |
| AC-12 | No dependency added (`package.json` `dependencies` stays `{}`); no real `.a5er` or derived output appears in any committed file, log or message. |
| AC-13 | An independent reviewer has recorded an explicit PASS on each of WU-1…WU-5; WU-6 happens only after publication is verified from the registry. |
