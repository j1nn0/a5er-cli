# Proposal — `a5er indexes`: a human-friendly view of index definitions

## 1. Status and baseline

> **Status: design formally accepted by the user on 2026-12-02 (independent design review PASS at r8, `b9042ee`; decisions D-1…D-11 approved; WU-0 complete; §13). Not implemented. No budget value is approved. Implementation, calibration, integration and publication remain separately authorised.**
> `a5er indexes` does not exist in any released version: today it exits `2` with
> `unknown command "indexes"`. Nothing here is shipped behaviour. This document changes no code, test,
> fixture, golden, contract, help text, README, Agent Skill or version. Design acceptance,
> implementation authorisation, calibration of any resource ceiling, integration into `main` and
> publication are **separate decisions**; approving this document grants none of the others.

| | |
|---|---|
| Baseline | `main` at `9b04d82277ca3a998a76869a4c0726377e5c7a14` |
| Package | `@j1nn0/a5er-cli` `0.2.0` |
| Contract | `CONTRACT_VERSION` `0.1.0`, and it stays `0.1.0` (§8.6) |
| Shipped commands | `inspect`, `validate`, `tables`, `columns`, `relations` |
| Revision | r10 (acceptance record) over r9 (approval record) over r8: focused corrections after the r7 review of PR #58 (the static dispatch check now pins the runtime import set by specifier and name; the TypeScript 7 Compiler-API remark corrected). Earlier revisions corrected earlier findings. Independent design review: **PASS** at r8. D-series approved 2026-12-02 (§13); recorded in r9 without changing the reviewed specification; the design as a whole was formally accepted by the user on 2026-12-02 (recorded in r10 without changing the specification). |
| Tracks | [issue #27](https://github.com/j1nn0/a5er-cli/issues/27) (F-4, still open) for the resource section (§10) |
| Scope | A read-only projection of already-decoded index records: interface, semantics, text and JSON output, diagnostics, exit codes, resource controls, test plan, work units |
| Out of scope | Implementation, new fixtures, goldens, README/help/Skill edits, ceiling values, calibration runs, column-name resolution, primary-key or constraint inference, the Agent Skill follow-ups listed in §13.3 |

Normative words: **must**, **must not** and **never** are requirements on an implementation this
proposal would authorise. Every claim carries one of these labels:

| Label | Meaning |
|---|---|
| **[SHIPPED]** | Established by the accepted code and its current tests at the baseline above (file and line cited). |
| **[DOC]** | Stated by the format documents the project vendors in `docs/format-coverage.md` / `docs/architecture.md` (the upstream A5:SQL Mk-2 specification, as recorded there). |
| **[OBS]** | Observed from committed synthetic fixtures or the vendor `[aux v2.20]` material, as recorded in those documents. |
| **[PROPOSED]** | New behaviour this document recommends. |
| **[OPEN]** | Unresolved. As of 2026-12-02 no `[OPEN]` item remains: every former `[OPEN → D-n]` tag was decided in §13.1 and is now written `[DECIDED D-n]`. |
| **[DERIVED]** | Follows by arithmetic on the code's own rules; no run is claimed. |

Where `docs/proposals/human-cli.md`, `docs/architecture.md` or `docs/test-strategy.md` still carry
historical text that contradicts the accepted code, the code and its tests win; the mismatches that
matter here are listed in §12.3.

All example output in this document is **hand-derived** from the committed synthetic fixtures named
next to it (or from invented synthetic names). None of it was produced by a shipped build, and no real
`.a5er` file, schema or envelope was used or quoted.

## 2. Goals and non-goals

### 2.1 Goals

1. Let a person or an AI agent answer "which indexes does this diagram define, on which columns, with
   what uniqueness and options, and where in the file?" without reading the `.a5er` text and without
   parsing the `inspect` envelope.
2. Be a **projection over the existing pipeline** (`loadSource → … → classify → derivePartialSemantics`),
   never a second reader of the file (`AGENTS.md`: the CLI is the source of truth for parsing).
3. Follow the conventions the `tables` family already ships: one text surface by default, one JSON
   envelope with `--format json`, the same ten envelope members, the same diagnostics and
   completeness reporting, the same escaping, the same exit codes, the same bounded writer.
4. Lose nothing silently: canonical, legacy and undocumented index records are all shown, labelled by
   source and role; whatever cannot be interpreted is kept verbatim and counted.
5. Keep `contractVersion` at `0.1.0` and leave every existing byte of `inspect`, `validate`,
   `tables`, `columns` and `relations` output unchanged.

### 2.2 Non-goals

- No new parser, no new decoder, no change to `src/schema/indexinfo.ts` decoding rules.
- No merging, deduplication or "equivalence" between canonical and legacy records.
- No primary-key, unique-constraint-on-column, foreign-key or `CHECK` view; no claim that an index
  implements a key.
- No resolution of index column names against the entity's declared columns (§6.6).
- No DDL generation, no SQL, no filtering/sorting/paging flags, no `--section`, no colour.
- No change to the Agent Skill, README, `--help` text or any test or fixture **in this task**.

## 3. Existing implementation and format evidence

### 3.1 What the format documents say

| Fact | Label | Source |
|---|---|---|
| `IndexInfo="<name>",<flag>,"<column list>","<option>"`; the flag is `0` non-unique, `1` unique, `2` unique constraint; the column list is comma-separated **inside one quoted element**; the option is appended to `CREATE INDEX`. | [DOC] | `docs/format-coverage.md:186` |
| `[aux v2.20]` and earlier wrote `Index=<name>=<flag>,<col>,…` plus `IndexOption`; v2.21 introduced `IndexInfo` and tells readers to ignore the old keys. Followed literally, every index of an older file disappears. | [DOC]/[OBS] | `docs/format-coverage.md:188`, `:275-281` |
| The payload of `Index` / `IndexOption` is **not documented** (U7); its shape is observable only from `[aux v2.20]` and third-party parsers. | [DOC] | `docs/format-coverage.md:358` |
| A primary key is not an object: it is `Field` element 5 (`キー順`, a 0-based ordinal). `CHECK` and constraint-name generation are not planned. | [DOC] | `docs/format-coverage.md:186-187`, `docs/architecture.md:626-631` |
| A `[View]` carries no `Field` and no `Index`. | [DOC] | `docs/format-coverage.md:163` |
| A `[Subtype]` registers no index key: the key is an unknown key there. (The format document says nothing about `[Subtype]` and `Index`.) | [SHIPPED] | `src/schema/registry.ts:223-229` |

### 3.2 What the accepted code already does with indexes

All of it is **[SHIPPED]**; citations are `file:line` at the baseline.

| Topic | Behaviour | Where |
|---|---|---|
| Decoders | One file decodes all three spellings: `decodeIndexInfo`, `decodeLegacyIndex`, `decodeIndexOption`, assembled by `indexesOf` into `DecodedIndexes {canonical[], legacy[], legacyOptions[], primarySource}`. | `src/schema/indexinfo.ts:142-230` |
| Canonical record | `name` (`Value<string>`), `uniqueness` (`'non-unique' \| 'unique' \| 'unique-constraint' \| null`), `uniquenessToken` (the flag text, kept next to a `null`), `columns` (`Value<string>[]` in declared order), `option` (`Value<string>`: `value` is the element content **unescaped**, `raw` the element with its quotes restored; DDL text, never parsed), `elementsSeen`, `raw`, `span`. | `src/schema/indexinfo.ts:37-59` |
| Legacy record | `shape: 'observed' \| 'unrecognised'`, nullable `name`/`uniqueness`, `columns`, always-present `payload`, `raw`, `span`. `observed` means the payload has a first `=` at index ≥ 1 (a non-empty name before it); everything after it is read as `<flag>,<col>,<col>…`. The flag is **not** part of the shape test: `Index=ix=7,a,b` and `Index=ix=,a` are `observed` with `uniqueness: null` and their columns kept, and `Index=ix=0` is `observed` with no columns. `unrecognised` is only the case with no `=` or an empty name (`Index=ix`, `Index==0,a`); then only `payload` is claimed. There is no `uniquenessToken`: an out-of-range legacy flag survives only inside `payload`/`raw`. The legacy `payload` is the raw value text, quotes and escapes untouched (`Index="lx=0,c1"` is `observed` with the name `"lx` and the column `c1"`: the legacy decoder never unquotes). | `src/schema/indexinfo.ts:64-78`, `:171-196` |
| `IndexOption` | `shape: 'undocumented'`, `payload` (raw value text, quotes included), `raw`, `span`; nothing is decoded and no link to an `Index` record is inferred. | `src/schema/indexinfo.ts:81-91`, `:199-206` |
| Missing / malformed elements | Decoders are **total**: there is no failure arm. An absent element 4 is an empty `defaulted` value (an absent element 1 cannot occur in a real file: the `defaulted` fallback for the name is defensive and unreachable) (JSON publishes `origin: "defaulted"`, `raw: ""`, `span: null`; a written `""` is `declared` with `raw: "\"\""`), an absent flag or one that is not `0`, `1` or `2` is `uniqueness: null`, an absent or empty column list is `[]`; fewer than four elements raises no diagnostic (`elementsSeen < 4` is the only evidence); elements beyond four are kept only in `raw` (`elementsSeen > 4`). A trailing empty slot (`"ix",1,"a",`) is `declared` with `raw: ''`, **not** `defaulted`, because `decodeIndexInfo` ignores `trailingElementsOmitted` (unlike `src/schema/field.ts:220-233`). | `src/schema/indexinfo.ts:136-162` |
| Profiles and roles | Both spellings are decoded under **every** profile. `FORMAT:21` → `primarySource: 'canonical'`, canonical `role: 'primary'`, and `Index` **and** `IndexOption` both `role: 'compatibility'` (one shared legacy role); `FORMAT:19`, `20`, absent, `99` → `primarySource: 'legacy'` with the roles swapped. `primarySource` is the *profile's* preference, not a statement about the file. The absent/`99`/future row is this project's assumption, not specification. | `src/schema/profiles.ts:52-86`, `src/schema/indexinfo.ts:94-107`, `:215-230`; `tests/json-contract.test.ts:2055-2096` |
| Carrier | Only `[Entity]` registers the three keys (`ENTITY_KEYS`); `[View]` and `[Subtype]` do not, so an index key there is `S_UNKNOWN_KEY` plus a preserved `unknown-key` entry in `unsupported`, and the section's `indexes` is empty. | `src/schema/registry.ts:137-160`, `:193-229`, `:300-304` |
| Diagnostics | `S_LEGACY_KEY` (info, **one per `Index`/`IndexOption` key line**). `V_INDEX_LEGACY_ONLY` (warning, **one per object** that has at least one legacy `Index` record and **no** canonical `IndexInfo`; span = first legacy `Index` line; the rule is deliberately profile-free and never consults `legacyOptions`, so an `IndexOption` alone, or canonical + `IndexOption`, does **not** trigger it even though its message says "the only index data"). `S_DUPLICATE_KEY` (warning) fires on a second `Index` line in one section because `Index` is not a repeatable key; the decoder still keeps **every** `Index` record. `S_COMPLEX_UNTERMINATED_QUOTE` (warning, one per value) can reach a broken `IndexInfo`. `S_UNKNOWN_KEY` (one per key line) covers index keys in `[View]`/`[Subtype]`. No index arity, flag, duplicate-name or column-existence diagnostic exists, and the `V_*` set is a closed enum. | `src/diagnostics/diagnostic.ts:283-286`, `:313-316`; `src/semantic/indexes.ts:48-76` (trigger at `:57-63`); `src/semantic/partial.ts:217-229`; `src/schema/registry.ts:640-647`, `:669-677` |
| Coexistence | When canonical and legacy records coexist on one object nothing is compared, reconciled or reported; both lists stay whole. The only coexistence effect is the *absence* of `V_INDEX_LEGACY_ONLY`; `S_LEGACY_KEY` still fires per legacy line. | `src/semantic/indexes.ts:59-60`; `tests/semantic-indexes.test.ts:74-81`; `tests/schema-profiles.test.ts:23-35` |
| Primary key | `primaryKeysOf` reads only `Field` ordinals and never touches indexes ("P8 keeps them separate"). | `src/semantic/primary-key.ts:18-19`, `:115-174` |
| Column names | One `Value<string>` per name, split on every comma of the element's content **after** quote handling, `unescapeEscaped` per name, no `trim`, no per-column span (each inherits the key line's span). A name containing a comma is therefore unrepresentable. No resolver links names to `Field` entries and an unknown name raises nothing. | `src/schema/indexinfo.ts:124-132`; `tests/schema-indexinfo.test.ts:181-189` |
| No ordering facts | There is no ASC/DESC, nulls ordering or key-order element; declared array order is the only ordering fact. `キー順` belongs to the primary key, not to indexes. | `src/schema/indexinfo.ts:7`; `src/schema/field.ts:12`, `:34-36` |
| Already exposed | `inspect` and `validate` JSON already carry `schema.objects[i].indexes` for **entities** (`JsonIndexes`: `canonical`, `legacy`, `legacyOptions`, `primarySource`, each record with a `role`). Views and subtypes have no `indexes` member. `tables`, `columns`, `relations` and the text renderers never read indexes. | `src/json/envelope.ts:199-240`, `:513-544`; `src/json/serialize.ts:463-508`, `:733`; `src/cli.ts:346-356` |
| Existing evidence | Registered synthetic fixtures with index keys: `fmt-01`, `fmt-02`, `fmt-03`, `fmt-05`, `val-02`, `sem-04`, `txt-01` (goldens exist for each). `IndexOption` is in **no** fixture. | `tests/helpers/fixture-registry.ts` (entries `:135-137`, `:173`, `:670-672`, `:1036`); `tests/fixtures-content.test.ts:274-294`, `:346-353` |

**Consequence [DERIVED]:** an `indexes` command needs **no new decoder**. Everything it must show is
already decoded, role-labelled and span-carrying; the new work is selection, projection, rendering,
admission and tests.

### 3.3 What is not available and must not be invented

- No column-name → declared-column resolution, so "this index covers a column the entity does not
  have" is not knowable today and is not reported (§6.6).
- No sort direction, no key-order, no clustered/partial/expression information.
- No relationship between an `IndexOption` record and an `Index` record, and none between a canonical
  and a legacy record.
- No raw flag token for a legacy record outside `payload`.
- No index-specific diagnostic other than `V_INDEX_LEGACY_ONLY` / `S_LEGACY_KEY`.

## 4. CLI interface alternatives

Existing grammar **[SHIPPED]** (`src/cli.ts:210-308`, left-to-right scan; `--format` consumes the next
token; `=` form and `--` are unknown options): `tables`/`relations`/`inspect`/`validate` take exactly
one file operand; `columns` takes a file and **exactly one** exact-name operand and exits `4` when it
selects no single entity/view; there are no filter, section, limit or sort options. Misuse is exit
`2` with empty stdout.

| # | Interface | Whole-diagram listing | One entity | New grammar needed | Notes |
|---|---|---|---|---|---|
| A | `a5er indexes <file>` only | yes | no (filter downstream) | none | Smallest; mirrors `tables`/`relations`. A reader of a large diagram must page through everything, and an AI agent pays tokens for every entity. |
| B | `a5er indexes <file> [<entity>]` (second operand optional) | yes | yes, exact | one arity rule: 1 or 2 operands for this command | Reuses the `columns` selection rule and exit `4`. The only new grammar is "name is optional". |
| C | `a5er indexes <file> <entity>` (name required, like `columns`) | no | yes | none | Cannot answer "which indexes exist at all?". Weakest for discovery. |
| D | `a5er indexes <file> --entity NAME` (flag) | yes | yes | a value-taking option other than `--format` | The parser has exactly one value-taking option today; adds the first. No precedent, more misuse cases (`--entity` last, repeated, conflicting). |
| E | `a5er indexes <file>` plus `--source canonical\|legacy\|all` | yes | no | value-taking option | Pushes the legacy/canonical question onto the user; contradicts "show both, labelled" (§6.3). |

Selection sub-questions (alternatives and the evidence for each):

| Question | Options | Evidence / consequence |
|---|---|---|
| Match rule | exact and case-sensitive on the **identity `pname`** (§5.2) · case-insensitive · prefix/glob | `columns` compares `identity.pname === name` (`src/view/columns.ts:73-89`): strict equality, no normalisation. The project refuses fuzzy matching, and exact keeps one rule across commands. |
| Eligible objects | entity only · entity + view · entity + view + subtype | Only entities carry index records: the format says so for views [DOC] and the registry registers the keys only in `[Entity]` [SHIPPED] (`src/schema/registry.ts:137-160`, `:193-229`). A name that matches a view or subtype is a *different failure* from "no such name" and deserves its own message (the `columns` subtype arm is the precedent). |
| Selection of a view/subtype | exit `4` with a specific message · exit `0` with an empty answer | A view "has no indexes" is a statement about the *format*, not about this file; exit `0` with an empty list would read as a complete negative for an object that cannot be answered. |
| Failure channel | exit `4`, empty stdout, one escaped stderr line · a diagnostic in the envelope | `columns` precedent: selection failure is not a diagnostic (`src/columns-command.ts:131-144`). |

## 5. Recommended interface [PROPOSED]

**Alternative B**, with exact selection and the `columns` failure semantics.

```text
a5er indexes [--format text|json] <file> [<entity>]
```

- `a5er indexes <file>` lists every `[Entity]`'s index records, in file order, **including an entity
  that declares no `PName`** (listed with `pname: null`, shown `-`; `tables` lists such an entity too).
  Entity rows therefore come from the classified sections, not from the identity list.
- `a5er indexes <file> <entity>` lists one entity. The operand is matched **exactly and
  case-sensitively** against the object identities using the same rule as `columns`
  (`selectColumnsObject`), with the consequences in §5.2.
- `--format text` is the default; `--format json` emits one envelope. Option placement, `--format`
  consumption, `=`/`--` refusal, `--help`/`--version` precedence and the repeated/conflicting
  `--format` rules are inherited unchanged from the one shared scanner (`src/cli.ts:210-255`).
- No other flag. Specifically none for filtering by source, uniqueness or column, no `--section`,
  no `--limit`, no `--verbose`.
- Views and subtypes are **not listed**. Naming one as the selection is a selection failure.

Rationale: B is the smallest interface that answers both questions an agent asks ("what indexes does
this diagram define?" and "what are `users`' indexes?") while adding exactly one grammar rule
(optional second operand) and reusing, not re-deciding, selection, exit `4`, escaping and the bounded
writer. A leaves a large diagram unreadable for an agent; C cannot answer the first question; D and E
add the first new value-taking option for no capability B lacks.

**Cost of B [DECIDED D-1: B is approved]:** the optional operand makes `indexes` the only command with a variable
operand count, so its misuse messages differ in wording from `columns`; and if the project prefers to
ship the smallest possible first increment, A is a strict subset of B (adding the operand later is
additive). §13 asks the approver to choose.

### 5.1 Argument errors (all exit `2`, stdout empty, stderr `a5er: <message>` + usage) [PROPOSED]

| Case | Message |
|---|---|
| no file operand | `missing the file operand for indexes` |
| empty file operand | `the file operand is empty` (existing) |
| third operand | `extra operand "<x>"; at most one file and one name are read` (`<x>` escaped with `quoteArg`) |
| a name operand beginning with `-` | `unknown option "<token>"` (existing; see §5.2). `--help`, `-h`, `--version`, `-v` are tested **before** `--format` and before the `-…` misuse test (`src/cli.ts:220-227` < `:228` < `:251`), so as their **own token** they are never an operand and never an unknown option; the decision to print help/version is taken **after** the loop (`:257-258`). Two exceptions follow from the same code: `--format` consumes the **next token unconditionally** (`:231-235`), so `--format --help` is a bad `--format` value (misuse, exit `2`), not help; and any `return` inside the loop (bad or conflicting `--format`, an unknown option) wins over a help/version flag already seen, so `a5er tables -x --help` and `a5er tables --help -x` are both `unknown option "-x"`, exit `2`. Help wins over version when both are seen |
| unknown option / `--format` problems | existing wording, unchanged |

The existing sentences that enumerate commands (`missing a command (inspect, validate, tables,
columns or relations)`, the help text) must be extended to name `indexes`; see §12.2 for why that is a
decision, not a detail.

### 5.2 What the selection rule actually matches [SHIPPED rule; proposal reuses it unchanged]

The rule is whatever `selectColumnsObject` does today over `semantics.identities`
(`src/semantic/identity.ts:95-119`, `src/view/columns.ts:60-89`). Each point below was verified on the
accepted code and on synthetic documents; none is a new decision unless marked.

| Case | Behaviour | Evidence |
|---|---|---|
| `PName="x"` | identity with `pname` `x`; the operand `x` selects it | `identity.ts:101-119` |
| `PName=""` (declared empty) | **an identity with `pname` `''`**: the empty operand `""` selects it (`# object: entity "" (section …)`, exit `0`); two such objects are `ambiguous` (exit `4`), not `none` | probe; `view/columns.ts:77` strict equality; argv accepts an empty name operand (`src/cli.ts:269-286`, only the *file* operand is refused when empty) |
| `PName` absent, or present but undecodable | **no identity at all**: such an entity can be listed by whole-diagram `indexes` (it has a section) but **can never be selected**; a selection naming it can only be `none` | `identity.ts:101-107` |
| `PName` repeated in one section | the **last** occurrence's value wins (`.at(-1)`); every occurrence keeps its span | `identity.ts:104-106,114-116` |
| escapes in `PName` | `PName` is a plain `string` key: **unquoted only, never unescaped** (`PName="a\qb"` is the four characters `a\qb`; the operand `a\qb` selects it, `aqb` does not). This differs from a canonical **index name**, which *is* unescaped (`\q` → `'`), so an operand is never comparable to an index name. The comment at `identity.ts:27` ("escapes applied") is inaccurate for `PName` | `registry.ts:138,175,194,224`; `values.ts:172-177`; `indexinfo.ts:150` |
| the same name on an entity and a view | `ambiguous` (exit `4`, candidate section numbers) | `view/columns.ts:73-89` |
| an operand beginning with `-` | **unreachable**: `--help`/`-h`/`--version`/`-v` as their own token are consumed as flags (help/version, exit `0`, unless a misuse is returned first; see §5.1), and the scanner has no `--` terminator and treats every other `-`-leading token as an unknown option (exit `2`), for the name operand as for the file. An entity named `-x` cannot be selected by argv; whole-diagram listing still shows it | `src/cli.ts:210-255` (`:251-253`) |

**Echo of the operand.** A selection failure prints the user-supplied operand on stderr, escaped with `quoteArg`. That escaping makes the line terminal-safe; it is **not** confidentiality protection: the operand is whatever the user typed, may be a real entity name, and appears in the user's own terminal and in anything that captures stderr. The prohibited sinks of §8.8 apply to it as to any schema-derived text.

These are **inherited limitations**, not features. If the project wants a different rule (matching a
name with an absent `PName`, a `--` terminator, unescaping), that is a change to the argv grammar and to
`columns` as well, and stays **unresolved** (D-1b below) rather than being slipped into this command.
No committed test covers `PName=""` or an absent `PName` for `columns` (`grep` finds none), so T-19
must add them for `indexes` and the same expectations should be added to `columns` only under a
separate decision.

## 6. Index semantics and compatibility

This section states **what each record means to `a5er indexes`**. It adds no decoding rule: every
field below is already produced by the decoder (§3.2). Each rule is tagged by origin.

### 6.1 Canonical `IndexInfo` records

| Element | Meaning shown | Missing / malformed | Origin |
|---|---|---|---|
| name | the index name (`value` is **unescaped** by the canonical decoder; `raw` keeps the quotes), escaped for display (§7.3) | **a real file cannot produce an absent name**: `splitComplex` always returns at least one part, so even `IndexInfo=`, `IndexInfo=""` and `IndexInfo=,1,"a",""` give a `declared` empty name (`raw` `''`, `""` and `''` respectively), shown as `""`. The `emptyDefault()` fallback for element 1 (`src/schema/indexinfo.ts:149-150`) is a defensive branch unreachable from a file (probed). No diagnostic. | [SHIPPED] decode; [PROPOSED] display |
| uniqueness | `non-unique` (0), `unique` (1), `unique-constraint` (2) | absent or any other token → `null`; text shows `unrecognised`; JSON keeps `uniquenessToken` (`null` when the element is absent) | [DOC] values; [SHIPPED] decode |
| columns | the ordered list of names, one `Value<string>` each (unescaped per name; **not** trimmed) | absent or `""` → empty list, shown as `-`; a name that matches no declared column is shown as written (§6.6) | [SHIPPED] |
| option | the `CREATE INDEX` option text: `value` is the element content **unescaped**, `raw` the element with its quotes restored; never parsed | element absent → `defaulted` empty, shown as `-`; written `""` or a trailing empty slot → `declared` empty, shown as `""` | [DOC]; [SHIPPED] |
| shape facts | `elementsSeen` (documented shape = 4), `raw` | fewer than 4 or more than 4 elements raises no diagnostic; elements beyond the fourth are visible only in `raw` | [SHIPPED] |
| provenance | `span` of the key line, `role` | — | [SHIPPED] |

Three things are deliberately kept apart in the model and in this command: a **decoded** value
(`value`: unquoted, and for canonical names/options also unescaped), the **raw** text the file wrote
(`raw`), and an **internal fallback** (`origin: "defaulted"`, produced when an element is absent; JSON
publishes the `origin`, so a consumer can always tell "not written" from "written empty").

### 6.2 Legacy `Index` and `IndexOption` records

| Record | Meaning shown | Origin |
|---|---|---|
| `Index`, shape `observed` | `<name>=<flag>,<cols…>` split at the **first** `=` (index ≥ 1): the name, the uniqueness (`non-unique`/`unique`/`unique-constraint`, or `null` when the flag is empty, absent or outside `0`–`2`) and the ordered columns. **A malformed flag does not make the record unrecognised**: `Index=ix=7,a,b` is `observed` with `uniqueness: null` and the columns `a`, `b`; `Index=ix=0` is `observed` with no columns. No option element exists in this spelling. | [OBS] shape, [SHIPPED] decode |
| `Index`, shape `unrecognised` | only when there is no `=` or the name is empty (`Index=ix`, `Index==0,a`, `Index=not-a-known-shape`): **no field is claimed**; only the undecoded `payload` (and `raw`, `span`) is shown; name, uniqueness and columns are shown as `-` | [SHIPPED] decode, [PROPOSED] display |
| `IndexOption`, shape `undocumented` | only the `payload`, which is the **raw value text** (quotes and escapes untouched, unlike a canonical option); it is **not** attached to any `Index` record, because no document says which record it belongs to | [SHIPPED] decode, [PROPOSED] display |
| legacy flag outside `0`/`1`/`2` or empty | uniqueness `unrecognised`; the flag text exists only inside `payload`/`raw` (the legacy record has no `uniquenessToken`) | [SHIPPED] |
| quoted legacy payload | the legacy grammar has no quoting and the decoder applies none, so quote characters become part of the name and the last column; shown as decoded, never repaired | [SHIPPED] |

Both record kinds are decoded and shown under every `FORMAT` (§3.2). The command **never filters by
profile**: it does not apply the 2.21 instruction "ignore `Index`/`IndexOption`", which
`docs/format-coverage.md:275-281` classifies as a data-loss bug. Every `Index` line yields one record
even when the key is repeated (`S_DUPLICATE_KEY` is a warning about the repeat, not a filter).

### 6.3 Source roles and coexistence [PROPOSED]

- Every record row carries its **source** (`IndexInfo`, `Index`, `IndexOption`) and its **role**
  (`primary` / `compatibility`) exactly as the decoder assigned it (§3.2). The role is *which
  spelling the profile prefers*, not a claim about the file.
- The command **never merges, deduplicates, orders by preference, or declares two records equivalent**.
  A canonical `IndexInfo` and a legacy `Index` with the same name and columns are two records. No
  document says they describe the same database object, and the code deliberately does not compare
  them. `IndexOption` is likewise never attached to an `Index` or an `IndexInfo`.
- `primarySource` is shown per entity in JSON (it is already part of `JsonIndexes`) and never
  interpreted: for a `FORMAT:21` file with only a legacy `Index`, `primarySource` is `canonical` while
  all data is legacy, and `V_INDEX_LEGACY_ONLY` is what says so. The command relays that diagnostic
  unchanged.

**Terms used by the notes and by `summary` (§7.5, §8.4).**

- *Index record* = any decoded record: a canonical `IndexInfo`, a legacy `Index` (either shape) or an
  `IndexOption`. An `IndexOption` is a record, not a documented index definition; the command counts
  it as a record and says so, and does not call an entity "with indexes" merely because it has one.
- *Legacy spelling* = `Index` or `IndexOption`.
- *Both sources* (`withBothSources`; a **proposed** summary value of the new command, not a shipped field) = an entity with **at least one canonical `IndexInfo` and at least
  one record of the legacy spelling (`Index` or `IndexOption`)**. It is a statement about the file's
  spellings, not about equivalence, and it is not a diagnostic.

**The five coexistence cases, separately** (the first four columns are [SHIPPED], measured on synthetic documents under
`FORMAT:21`, and the diagnostics are relayed, never produced, by this command; the last column, `withBothSources`, is a **[PROPOSED]** summary value of the new command and is not shipped):

| # | Entity holds | `S_LEGACY_KEY` | `V_INDEX_LEGACY_ONLY` | document status (from these alone) | `withBothSources` |
|---|---|---|---|---|---|
| a | canonical only | no | no | `ok` | no |
| b | legacy `Index` only (any shape) | one per `Index` line | **yes**, one per object | `degraded` (warning) | no |
| c | `IndexOption` only | one per `IndexOption` line | **no** (`legacy` is empty) | `ok` | no |
| d | canonical + `Index` | one per `Index` line | no (canonical exists) | `ok` | yes |
| e | canonical + `IndexOption` only | one per `IndexOption` line | no | `ok` | yes |

The document status in the last-but-one column is that of a file holding **only** that entity. In a file that also holds legacy-only entities the document is `degraded` because of **them**, and a selection does not remove document-wide diagnostics: `status`, `diagnostics`, `unsupported` and `completeness` are document members, while selection narrows only the records and the `summary` (§8.2, §8.4).

Case c is the one that is easy to misread: an entity whose only record is an `IndexOption` raises **no**
warning, although no index definition exists for it. The command shows the record (§7.2) and counts it
(`records.legacyOptions`, §8.4) rather than adding a diagnostic (D-4).
A repeated `Index` line adds `S_DUPLICATE_KEY` (warning), which can degrade the status on its own
(§7.6 C).

### 6.4 FORMAT 19 versus FORMAT 21 [SHIPPED, relayed]

| Declaration | `primarySource` | canonical role | legacy role (**both** `Index` and `IndexOption`) | Fixture evidence |
|---|---|---|---|---|
| `FORMAT:21` | `canonical` | `primary` | `compatibility` | `fmt-01`, `val-02`, `txt-01` (canonical); `sem-04` (legacy only, `V_INDEX_LEGACY_ONLY`) |
| `FORMAT:19` | `legacy` | `compatibility` | `primary` | `fmt-02` (legacy only, `V_INDEX_LEGACY_ONLY`); `idx-02` (`Index` and `IndexOption`, every record `primary`) |
| `FORMAT:20`, absent, `99` | `legacy` (`20`: the "treat as `< 21`" policy of the version map, K2; absent and future values: this project's assumption, not specification) | `compatibility` | `primary` | `fmt-03` (absent), `fmt-05` (`99`); `fmt-04` (`20`) has **no record**, so it evidences only the per-entity `primarySource: "legacy"`, never a record `role` |

The command prints roles; it does not explain them beyond the legend lines of §7.5.

### 6.5 Related concepts [PROPOSED]

| Concept | Shown by `indexes`? | Rule |
|---|---|---|
| Index definitions (`IndexInfo`, legacy `Index`) | yes | §6.1–§6.2 |
| `IndexOption` | yes, as its own record, undecoded | §6.2 |
| Unique index vs unique constraint | yes, as the documented flag values `unique` and `unique-constraint`, never collapsed | [DOC] distinction, [SHIPPED] decode |
| Primary-key declarations | **no** | A primary key is `Field` element 5, a different concept; the model keeps them separate by decision (`src/semantic/primary-key.ts:18-19`). The command does not state or imply that an index is the key's index, and an entity with no index is **not** thereby keyless. |
| Relationship-based constraints / foreign keys | **no** | They are `[Relation]` records (`a5er relations`). No document links them to `IndexInfo`. |
| `CreatePkIndex`, `DefaultPkIndexName`, `DefaultIndexName` | **no** | `[Manager]` DDL-only keys, not schema facts (`src/schema/registry.ts:111`, `:120-121`). |

A fixed one-line legend (§7.5) tells a text reader that primary keys and constraints are not listed
and where to look; it is wording only and adds no data.

### 6.6 What is explicitly not decided or not done

- **Column resolution [DECIDED D-8: not in this design].** Whether an index names a column the entity declares is not
  checked (`tests/schema-indexinfo.test.ts:181-189` pins "no `V_*` here"). The proposal keeps that:
  names are shown as written. A future `resolved` flag would need a resolver, a diagnostic decision
  and fixtures; it is not part of this design.
- **Whitespace in column names [SHIPPED, relayed].** `splitColumns` does not `trim`, so `"a, b"`
  yields the name ` b`. The renderer quotes any name containing whitespace (§7.3), so a leading or
  trailing space is *visible*, not hidden. No code path normalises it.
- **Comma in a column name** is unrepresentable (`:124-132`); a name that the file author meant to
  contain a comma is already split by the decoder. The command cannot detect this and says nothing.
- **Duplicate index names** in one entity, or the same column twice in one index, are shown as
  written; nothing detects them today.
- **Sort direction and key order** do not exist in the model and are not shown.

## 7. Text output specification [PROPOSED]

Text is the default and is a **human surface**: like the other commands' text it is not covered by
`contractVersion` (`docs/proposals/human-cli.md:1280-1282`), and an agent that needs a stable contract
uses `--format json` (§8). The conventions below are inherited from `tables`/`columns`/`relations`
(`src/text/*`, `docs/proposals/human-cli.md` §4.8, §4.10, §4.11) and are restated only where this
command adds to them.

### 7.1 Line classes and layout

- One LF-terminated line per record or note; no CR, no blank line, no trailing whitespace; two spaces
  between cells; no colour, no TTY sniffing, no locale, no clock, no terminal width.
- A **note** starts with `#`; the **header** starts with a letter (`SECTION`); a **data row** starts
  with a number or a blank, so the three classes never collide.
- `unknown` / `-` rule: `-` is the only placeholder for a value that is absent or not claimed. A
  literal name `-` is rendered `"-"` and an empty name `""`, so a placeholder can never be read as
  data (`src/text/escape.ts:184-227`).

Order of output:

1. `# status: ok|degraded|failed`. For `failed` the table, the `# indexes:` / `# entities:` counts and the other conditional notes are suppressed and the output is `# status: failed`, `# indexes: none (status failed)`, `# unsupported: 0`, the diagnostics group and `# completeness: none (status failed)`, as `tables` does.
2. when an entity was selected: `# object: entity <name> (section S, line L)` (same shape as `columns`)
3. the header and one row per index record, only if at least one record exists
4. `# indexes: …`, then `# entities: …` (whole-diagram scope only), then the conditional notes of §7.5
5. `# omitted: …`, the three legend lines, `# unsupported: …`, `# diagnostics: …`,
   `# completeness: …` (the last three exactly as the other commands print them)

### 7.2 Columns

Header: `SECTION  LINE  ENTITY  SOURCE  ROLE  INDEX  UNIQUENESS  COLUMNS  TEXT`.

| Cell | Content | Alignment | Source of the value |
|---|---|---|---|
| `SECTION` | the entity's section index | right | `span.sectionIndex` |
| `LINE` | the record's key line (`span.startLine`) | right | record `span` (the key line; WU-2 confirms `startLine == keyLine` for single-line records) |
| `ENTITY` | the entity `PName` as a file-name cell | left, 48-cell cap | decoded `PName`; absent → `-` |
| `SOURCE` | `IndexInfo`, `Index`, `Index:unrecognised`, `IndexOption` | left | fixed vocabulary, never file text |
| `ROLE` | `primary`, `compatibility` | left | decoder `role` |
| `INDEX` | the index name as a file-name cell | left, 48-cell cap | `name`; `-` when absent/not claimed |
| `UNIQUENESS` | `non-unique`, `unique`, `unique-constraint`, `unrecognised`, or `-` | left | fixed vocabulary; `-` only for `IndexOption` and `Index:unrecognised` (nothing claimed) |
| `COLUMNS` | names joined by `,` (no space), each a file-name cell; `-` for an empty list or a record that claims no columns | left, 48-cell cap on the **whole** cell | `columns[*].value` |
| `TEXT` | `IndexInfo`: the option as a file-name cell; `Index` (observed): `-`; `Index:unrecognised` and `IndexOption`: the undecoded `payload` | last, never padded | `option` / `payload` |

Rules:

- A comma can never appear inside a rendered column name (the decoder splits on every comma, §6.6), so
  joining with `,` is unambiguous. A name containing whitespace, a quote, a backslash or an
  escape-set code point is quoted by the existing rule, so `,` between cells stays unambiguous.
- A `defaulted` value (the element was not written) renders `-`; a `declared` empty value (written as `""`, or a trailing empty slot) renders `""`; an absent or non-`0`/`1`/`2` flag renders `unrecognised` (it is `null`, not a defaulted `Value`). This keeps
  "the file did not write it" distinct from "the file wrote an empty string".
- `UNIQUENESS` `unrecognised` shows no token: the flag text is file text and may be long or hostile.
  The note `# unrecognised: …` (§7.5) counts such records and `--format json` carries the token or
  payload.
- Rows are file order (§7.4). A 48-cell alignment cap and the arithmetic width rule apply exactly as in
  `tables` (`PNAME_ALIGN_CAP`, `renderedNameWidth`): a wider cell is written in full followed by two
  spaces, widths are computed from numbers, and no whole row or cell is ever joined into one string.

### 7.3 Escaping and terminal safety

Every file-derived text goes through the **existing** renderer (`renderNamePieces`, `quoteArg`,
`escapeText` in `src/text/escape.ts`): the frozen escape set (C0, DEL/C1, bidi controls, zero-width,
tag characters, lone surrogates, noncharacters; a lone surrogate cannot come from a decoded file, so that case is a renderer unit test, not a fixture), `\"`, `\\`, `\u{XXXX}`, slices of 16,384 code points.
No new escaping rule is introduced. File text appears **only** in name-cells; diagnostics `message`
text is escaped with `escapeText`; `details` is never printed. The selection operand is argv text and
is rendered in stderr with `quoteArg` (as `columns` does, `src/columns-command.ts:74-93`).

**This escaping is the text surface only.** `--format json` is serialised by `JSON.stringify` (§8.8) and
is **not** terminal-safe: it escapes `"`, `\` and C0, but writes C1 (including U+0085), DEL, U+2028/2029,
zero-width characters and bidi controls (U+202E, U+2066–2069) as raw bytes. The two formats therefore
differ by construction, and a consumer must not print JSON strings to a terminal unescaped.
Confidentiality of the values is a separate matter again (§8.8, §12.5).

Hostile examples (invented): an index name `a"b\c` → `"a\"b\\c"`; a name containing a newline →
`"x\u{000A}y"`; a name containing U+202E → `"\u{202E}…"`; a 200,001-character name costs no padding and is
emitted in slices.

### 7.4 Ordering and determinism

- Entities: file order (`classification.sections`). Records of one entity: ascending `span.startLine`,
  i.e. the file's own interleaving of `IndexInfo`, `Index` and `IndexOption` lines, so an `IndexOption`
  appears next to the lines it follows without the tool claiming a link. Ties (impossible for distinct
  lines) break canonical, legacy, option. **[DECIDED D-11: by line]:** the alternative, grouping by source, is not adopted.
- Output is a pure function of the bytes of the file and the operands: no wall clock, no environment,
  no randomness, no map iteration order. `LC_ALL`/`TZ` have no effect.

### 7.5 Notes

| Note | Printed when | Meaning |
|---|---|---|
| `# indexes: N (IndexInfo a, Index b, IndexOption c)` | status ok/degraded | **record** counts of the listed scope; `# indexes: 0` when none; `# indexes: none (status failed)` otherwise. `Index b` counts **both** `observed` and `unrecognised` shapes; `IndexOption c` counts undocumented records, which are not index definitions (§6.3). |
| `# entities: E (with records W, without records X)` | whole-diagram scope | counts `[Entity]` sections; "with records" = at least one record of any of the three kinds |
| `# no records: entities in sections 4, 9` | whole-diagram scope and X > 0 | section numbers only (never names), like `tables`' section lists; a selected entity with none prints `# indexes: 0` |
| `# both sources: entities in sections 2` | at least one entity has a canonical record **and** a record of the legacy spelling (`Index` or `IndexOption`) | a fact about spellings, not a warning; the records are listed separately and **not compared** |
| `# unrecognised: R records (uniqueness U, legacy payload L, short IndexInfo S, long IndexInfo G)` | R > 0 | counts of decoder facts (definitions in §8.4). **R is the number of distinct records that fall in at least one category**, so `R ≤ U + L + S + G` and the categories may overlap; raw text is in JSON |
| `# omitted: views and subtypes declare no indexes (view V, subtype T)` | status ok/degraded | accounting of objects not listed; an index key inside a view or subtype is `unsupported` / `S_UNKNOWN_KEY` evidence, not an index |
| `# source: …`, `# text: …`, `# not shown: …` | status ok/degraded | three fixed legend lines (wording below) |
| `# unsupported:`, `# diagnostics:`, `# completeness:` | as in `tables` | the existing note renderers; `details` never printed |

Legend wording [PROPOSED]: `# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise`;
`# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record`;
`# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here`
(the wording is part of this proposal's text-format approval; no separate Skill-owner step exists, and the Skill is not touched before a shipped release, WU-9).

**Bounded pieces and long notes.** Like `tables`, no note or row is ever joined into one string:
the renderer yields pieces and `chunkPieces` is the only accumulator (a chunk is flushed once it holds at least 65,536 code units and **no chunk reaches 262,144**: the emitted maximum is 262,143, `src/text/chunks.ts:21-24,50-66`, `src/json/stream.ts:42-48,208,221`; a name is emitted in slices of 16,384 code points). The section lists of `# no records:` and
`# both sources:` can be as long as the entity count and the `# diagnostics:` group lines carry every
location, so a note can be one very long line: that is emitted piece by piece, but the lists themselves
(O(entities) section numbers, O(diagnostics) locations) are held in memory while the note is written,
exactly as `tables` does today (§10.2).

### 7.6 Examples (hand-derived, illustrative)

Examples A, B and C are **complete** outputs: no line is elided, so each can serve as a whole-output oracle (§11.2 T-14, T-46) once the renderer exists. They are hand-derived, not produced by any build.

**A. Canonical, two flags, one option — from `val-02`** (`FORMAT:21`; lines 7 and 8 of the fixture;
keys/lines totals are those the shipped `tables --format json` reports for this fixture):

```text
# status: ok
SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX      UNIQUENESS         COLUMNS             TEXT
      1     7  users   IndexInfo  primary  users_ix1  unique             user_name,birthday  ""
      1     8  users   IndexInfo  primary  users_ix2  unique-constraint  user_name           UNIQUE
# indexes: 2 (IndexInfo 2, Index 0, IndexOption 0)
# entities: 1 (with records 1, without records 0)
# omitted: views and subtypes declare no indexes (view 0, subtype 0)
# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise
# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record
# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here
# unsupported: 0
# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)
# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 7 (parsed 7, preservedRaw 0); lines 12 (accounted 12, dropped 0); dropped 0
```

**B. Legacy only under `FORMAT:19` — from `fmt-02`** (exit `0`; the two diagnostics are those
`tables` already prints for this fixture):

```text
# status: degraded
SECTION  LINE  ENTITY         SOURCE  ROLE     INDEX              UNIQUENESS  COLUMNS  TEXT
      1     7  legacy_orders  Index   primary  legacy_orders_ix1  non-unique  id       -
# indexes: 1 (IndexInfo 0, Index 1, IndexOption 0)
# entities: 1 (with records 1, without records 0)
# omitted: views and subtypes declare no indexes (view 0, subtype 0)
# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise
# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record
# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here
# unsupported: 0
# diagnostics: 2 (fatal 0, error 0, warning 1, info 1)
#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 7)
#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 7)
# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 5 (parsed 5, preservedRaw 0); lines 11 (accounted 11, dropped 0); dropped 0
```

**C. Mixed spellings, malformed and unrecognised records — the synthetic document of §11.3 (`idx-01`)**
(`FORMAT:21`, BOM, 22 lines; both spellings on one entity; an `IndexOption`; an unrecognised legacy
payload; a canonical flag `7`; a two-element `IndexInfo`; a second entity with no index record). The
numbers below were checked by running the accepted build on that document (`tables` for the status and
the diagnostics, `inspect --format json` for every decoded field); the index table itself is
hand-derived from those decoded fields, because `indexes` does not exist:

```text
# status: degraded
SECTION  LINE  ENTITY  SOURCE              ROLE           INDEX   UNIQUENESS    COLUMNS  TEXT
      2    11  t_one   IndexInfo           primary        ix_a    unique        c1,c2    "WITH (x=1)"
      2    12  t_one   IndexInfo           primary        ix_b    unrecognised  c3       ""
      2    13  t_one   IndexInfo           primary        ix_c    non-unique    -        -
      2    14  t_one   Index               compatibility  ix_old  non-unique    c1       -
      2    15  t_one   IndexOption         compatibility  -       -             -        IXOP_MARKER
      2    16  t_one   Index:unrecognised  compatibility  -       -             -        not-a-known-shape
# indexes: 6 (IndexInfo 3, Index 2, IndexOption 1)
# entities: 2 (with records 1, without records 1)
# no records: entities in sections 3
# both sources: entities in sections 2
# unrecognised: 3 records (uniqueness 1, legacy payload 1, short IndexInfo 1, long IndexInfo 0)
# omitted: views and subtypes declare no indexes (view 0, subtype 0)
# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise
# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record
# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here
# unsupported: 0
# diagnostics: 4 (fatal 0, error 0, warning 1, info 3)
#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 14, line 15, line 16)
#   warning S_DUPLICATE_KEY: A non-repeatable key appears more than once; the last occurrence is selected (line 16)
# completeness: sections 3 (parsed 3, preservedRaw 0, unknown 0); keys 15 (parsed 15, preservedRaw 0); lines 22 (accounted 22, dropped 0); dropped 0
```

Why the status is `degraded`: **not** because of any index finding. `V_INDEX_LEGACY_ONLY` is absent
(canonical records exist), and `S_LEGACY_KEY` is `info`. The one warning is `S_DUPLICATE_KEY`: `Index`
is not a repeatable key, and the document carries two `Index` lines (14 and 16). The decoder still keeps
**both** records. Remove line 16 and the status is `ok`.

What each row shows, from the decoded fields: line 11 `uniqueness: unique`, `elementsSeen: 4`, option
`declared`; line 12 `uniqueness: null`, `uniquenessToken: "7"`, option `""` `declared` (hence `""`); line 13
`IndexInfo="ix_c",0` has `elementsSeen: 2`, no columns and a **`defaulted`** option (hence `-`); line 14 is
an `observed` legacy record; line 15 is the `IndexOption` whose payload is the raw text `IXOP_MARKER`
(it would show its quotes if the file wrote them) and is **not** linked to line 14; line 16 is
`unrecognised`, so only its payload is claimed. `# unrecognised:` counts the three distinct records on
lines 12, 13 and 16 (§8.4). The entity row's `LINE` is the **record's** key line, not the entity's.

**D. Selection** — stdout empty, exit `4`, one stderr line (wording, §9.2):

```text
$ a5er indexes val-02.a5er nope
a5er: error: no object is named "nope"
```

## 8. JSON output specification [PROPOSED]

`--format json` emits **one** envelope and one trailing `\n`, built by the same machinery as the
`tables` family: explicit object literals (never a spread of another document), the shared members from
`sharedEnvelopeMembers`, and the bounded encoder (`encodeJson`, byte-equal to
`JSON.stringify(document, strictReplacer) + "\n"`).

### 8.1 Envelope

The ten top-level keys, in this order **[SHIPPED pattern]**:

```text
contractVersion, tool, command, status, source, limits, result, unsupported, diagnostics, completeness
```

- `contractVersion` is `"0.1.0"`; `tool` is unchanged; `command` is the new literal `"indexes"`;
  `status` is `ok | degraded | failed`; `source`, `limits`, `unsupported`, `diagnostics` and
  `completeness` are the shared members built by `sharedEnvelopeMembers`. They are equal to what
  `inspect` and `tables` report **only under identical conditions**: the same `source.path` string (the
  operand as written), the same limits, and the same admission outcome under both budget profiles.
  `inspect`/`validate` run the `envelope` profile and `tables`/`columns`/`relations` the `tables` profile
  (`src/cli.ts:319`, `src/tables-command.ts:77`), so a document refused by one and admitted by the other
  yields `failed` / `ok` envelopes whose `source`, `diagnostics`, `completeness` and `status` all differ.
  The same applies to `indexes` and its own profile (§10.2). A selection failure emits no envelope at all.
  A test compares the shared members only for fixtures admitted by every profile involved, as
  `tests/json-tables-contract.test.ts:384-434` does for `tables`.
- The payload member is **`result`**, and the type states `readonly schema?: never` like the other view
  envelopes. `command` is the discriminator; `indexes` joins `JsonDocument` as a fourth view envelope
  next to `JsonTablesEnvelope`, `JsonColumnsEnvelope`, `JsonRelationsEnvelope`
  (`src/json/envelope.ts:938-942`) and is **not** added to `JsonCommand`.
- `failed` ⇒ `source`, `result` and `completeness` are all `null`; `ok`/`degraded` ⇒ all three non-null;
  the builder throws on a contradiction (same invariants as `view/tables.ts:352-357`).

### 8.2 `result`

```text
result: {
  selection: null | { name: string, sectionIndex: number },
  objects:   { entity: number, view: number, subtype: number },
  entities:  JsonIndexesEntity[],
  summary:   JsonIndexesSummary
}
```

| Field | Type | Meaning |
|---|---|---|
| `selection` | `null` \| `{name, sectionIndex}` | `null` for whole-diagram scope. For a selected entity, `name` is the argv operand (not file text) and `sectionIndex` the matched section. |
| `objects` | three non-negative integers | document-level counts of entity/view/subtype sections, unaffected by selection, so `entity + view + subtype == schema.objects.length` of `inspect`; views and subtypes are never listed and cannot carry indexes [DOC]. |
| `entities` | array | every `[Entity]` in file order (whole-diagram scope), or exactly the selected one. **Entities with no records are present**, with three empty arrays, so "none declared" is an explicit answer and not an absence. |
| `summary` | object | §8.4, computed by the projection over `entities`. |

`JsonIndexesEntity` (field order is the emission order):

| Field | Type | Meaning |
|---|---|---|
| `objectIndex` | integer | position in `schema.objects` of `inspect` (views and subtypes are gaps, never renumbered), as in `JsonTableRow` |
| `sectionIndex` | integer | the entity's section |
| `span` | `JsonSpan` | the object's span as `JsonTableRow.span` defines it (the last `PName` line, else the header; `src/view/tables.ts:183-185`) |
| `pname` | string \| null | decoded `PName`; `null` when the entity declares none; `''` stays `''` (same as `JsonTableRow`) |
| `lname` | string \| null | same as `JsonTableRow` |
| `indexes` | `JsonIndexes` | **the exact shipped object** from `inspect`'s `schema.objects[objectIndex].indexes` (§8.3) |

### 8.3 Records: reuse, not redefinition

`indexes` is the **same** `JsonIndexes` the `inspect` envelope already publishes
(`src/json/envelope.ts:199-240`, built by `jsonIndexes` in `src/json/serialize.ts:463-508`):

```text
indexes: {
  canonical:     [ { name: JsonValue<string>, uniqueness: JsonValue<Uniqueness>|null, uniquenessToken: string|null,
                     columns: [JsonValue<string>…], option: JsonValue<string>, elementsSeen: number,
                     raw: string, span: JsonSpan, role: "primary"|"compatibility" } ],
  legacy:        [ { shape: "observed"|"unrecognised", name: JsonValue<string>|null,
                     uniqueness: JsonValue<Uniqueness>|null, columns: [JsonValue<string>…],
                     payload: JsonValue<string>, raw: string, span: JsonSpan, role: … } ],
  legacyOptions: [ { shape: "undocumented", payload: JsonValue<string>, raw: string, span: JsonSpan, role: … } ],
  primarySource: "canonical" | "legacy"
}
```

`JsonValue<T>` is `{value, origin: "declared"|"defaulted", raw, span}`. Reusing the shipped shape means
(a) no second serializer for the same facts, (b) `result.entities[i].indexes` must be **deep-equal** to
`inspect`'s member for the same entity, which is a strong, cheap test, (c) the provenance (`span` per
record, `raw`, `origin`) and the unrecognised-shape payloads are exactly what `inspect` consumers
already see, and (d) a future change to index decoding changes both commands together.

Property worth stating: the arrays keep file order **within each source kind**; the text surface
interleaves by line (§7.4), JSON does not.

### 8.4 `summary`

```text
summary: {
  entities: number,              // entities listed (== result.entities.length)
  withRecords: number,           // entities with >= 1 record of any of the three kinds
  withoutRecords: number,        // entities - withRecords
  withBothSources: number,       // entities with >= 1 canonical AND >= 1 legacy-spelling record (Index or IndexOption)
  records: { canonical: number, legacy: number, legacyOptions: number },
  unrecognised: {
    records: number,             // DISTINCT records in the union of the four categories below
    uniquenessUnknown: number,   // canonical records, and legacy shape "observed" records, whose uniqueness is null
    legacyUnrecognised: number,  // legacy records with shape "unrecognised"
    shortIndexInfo: number,      // canonical records with elementsSeen < 4
    longIndexInfo: number        // canonical records with elementsSeen > 4
  }
}
```

**Every field of `summary` is new in this proposal** (no existing envelope has one). Each is computed by the projection from decoder facts that **already exist** and are already published by `inspect`: the three record arrays, `uniqueness`/`uniquenessToken`, `shape`, `elementsSeen` and `role`. The summary adds counting and no interpretation, and a count the model cannot state is not offered. They are computed from the listed entities only (selection narrows
them).

Arithmetic that a test can re-derive from the fixture text alone (T-32):

- `withRecords + withoutRecords == entities`; `records.canonical + records.legacy + records.legacyOptions`
  equals the sum of the three array lengths over the listed entities.
- `IndexOption` records never enter `unrecognised`: they are always `undocumented`, so they are counted
  in `records.legacyOptions` only.
- The four categories are **not exclusive**. A canonical record is in `uniquenessUnknown` when its flag
  is absent or not `0`/`1`/`2`; it may also be short or long (`IndexInfo="ix"` is both short and
  `uniquenessUnknown`). A legacy `observed` record is in `uniquenessUnknown` when its flag is empty or
  out of range. A legacy `unrecognised` record is in `legacyUnrecognised` **only** (its uniqueness is
  not claimed, so it is not also counted as unknown).
- `unrecognised.records` is the size of the **union**, so
  `max(category) ≤ unrecognised.records ≤ uniquenessUnknown + legacyUnrecognised + shortIndexInfo +
  longIndexInfo`, with equality on the right exactly when no record is in two categories. The text note
  `# unrecognised: R records (…)` prints this `R` and the four category counts.
- Worked example (§7.6 C, the `idx-01` document): lines 12 (flag `7`), 13 (two elements) and 16 (no `=`)
  → `uniquenessUnknown 1`, `shortIndexInfo 1`, `legacyUnrecognised 1`, `longIndexInfo 0`, `records 3`
  (the sum is also 3 because nothing overlaps there). A synthetic `IndexInfo="ix"` alone would give
  `uniquenessUnknown 1`, `shortIndexInfo 1`, `records 1`.

### 8.5 Ordering, determinism, failure arms

- Entities in file order; each record array in file order; no sorting by name; key order is
  construction order; no field optional; no `undefined`; `strictReplacer` throws on anything
  `JSON.stringify` would drop.
- `status` is **not** decided by this command. It is a function of the diagnostics' severities alone
  (`src/validate/index.ts:19-22`, `:541-542`): any `fatal` → `failed` (only through a rejected load);
  otherwise any `error` **or** `warning` → `degraded`; otherwise `ok`. Whole-diagram scope with zero
  entities has `entities: []` and `summary` zeros and is a complete answer (exit `0`), and its status
  follows the rule: a `[Manager]`-only document with only `info` diagnostics is `ok`, the same document
  with one warning would be `degraded`.
- A fatal read is **delegated to the pipeline**, not enumerated here: a fatal diagnostic exists exactly
  exactly when the pipeline returns its **failed arm** — an `IntegrationInput` that carries only `load` with `load.ok === false`, and no scan, classification or semantics (`src/pipeline.ts:69-86,108-111`). That arm is reached **either** by a load-stage fault (`io`, `decode`), **or** by the admission refusal `E_LIMIT_BUDGET`, which happens **after the document was decoded**: the pre-scan refusal (`entityFieldOccurrences`, `contentLineOccurrences`) after decoding and shape measurement and **before** scanning, the post-scan refusal (`composedColumnsUpperBound`, `relationColumnCountUpperBound`, `indexColumnCountUpperBound`) after scanning and before classification (`refusedLoad`, `src/pipeline.ts:118,125`); "not decoded" is therefore wrong for that code. The fatal set is the thirteen
  `E_*` members of `SourceStageCode`, including the admission refusal `E_LIMIT_BUDGET` (listed in §9.2;
  `src/diagnostics/diagnostic.ts:82-98`, `:181-233`; raise sites `src/io/read.ts`, `src/decode/*`,
  `src/pipeline.ts:69-86`); its three `D_*` members are non-fatal. Then `status: "failed"`, `result: null`, exit `1`, document still emitted (as `tables`). **A failed read carries one or more diagnostics**: a primary load failure may be followed by a close failure (`src/io/read.ts:185-195`; `tests/io.test.ts:458-486` pins `E_EMPTY_INPUT, E_IO` and `E_TRUNCATED_INPUT, E_IO`), and the command **relays all of them in their existing order**, without merging, de-duplicating or adding a code. Only the admission refusal produces exactly one `E_LIMIT_BUDGET`. A selection failure writes
  **nothing** to stdout in either format and exits `4` (§9.2); a fatal read wins over the selection
  question.

### 8.6 Why `contractVersion` stays `0.1.0`

`CONTRACT_VERSION` "versions each command's envelope: it moves when a field of an existing command's
envelope is added, removed, renamed or reordered, or when a value's meaning changes. `tables` is a new
command with its own shape, selected by `(command, contractVersion)` … which is additive, so `0.1.0`
stays" (`src/json/envelope.ts:61-70`; same rule in `docs/architecture.md:1252-1263` and
`scripts/lib/version.mjs:7-11`; `tests/json-tables-contract.test.ts:436-445`). `indexes` is the same
case: a new command literal, a new `result` shape, no byte of any existing envelope touched. A new
`BudgetCounter` value inside `E_LIMIT_BUDGET.details.counter` is likewise additive
(`docs/architecture.md:1259-1263`).

**This holds only if** the existing goldens, the 88-run `inspect`/`validate` byte fence (G-10) and the
`tables`/`columns`/`relations` contract tests stay unchanged. If implementation finds that any existing
envelope must change, that is a **separate contract decision requiring approval** (§13.1, D-9), not an
implementation detail.

### 8.7 Example (hand-derived from `val-02`; abbreviated, **not valid JSON as written**)

```json
{"contractVersion":"0.1.0","tool":{"name":"@j1nn0/a5er-cli","version":"0.2.0"},"command":"indexes","status":"ok",
 "source":{"path":"…","sizeBytes":357,"sha256":"…","encoding":{…},"format":{…}},
 "limits":{"maxBytes":67108864,"truncated":false},
 "result":{"selection":null,"objects":{"entity":1,"view":0,"subtype":0},
  "entities":[{"objectIndex":0,"sectionIndex":1,"span":{…},"pname":"users","lname":null,
   "indexes":{"canonical":[
     {"name":{"value":"users_ix1","origin":"declared","raw":"\"users_ix1\"","span":{…}},
      "uniqueness":{"value":"unique","origin":"declared","raw":"1","span":{…}},"uniquenessToken":"1",
      "columns":[{"value":"user_name",…},{"value":"birthday",…}],
      "option":{"value":"","origin":"declared","raw":"\"\"","span":{…}},
      "elementsSeen":4,"raw":"\"users_ix1\",1,\"user_name,birthday\", \"\"","span":{…},"role":"primary"},
     {"name":{"value":"users_ix2",…},"uniqueness":{"value":"unique-constraint",…},"uniquenessToken":"2",
      "columns":[{"value":"user_name",…}],"option":{"value":"UNIQUE",…},"elementsSeen":4,…,"role":"primary"}],
    "legacy":[],"legacyOptions":[],"primarySource":"canonical"}}],
  "summary":{"entities":1,"withRecords":1,"withoutRecords":0,"withBothSources":0,
   "records":{"canonical":2,"legacy":0,"legacyOptions":0},
   "unrecognised":{"records":0,"uniquenessUnknown":0,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}},
 "unsupported":[],"diagnostics":[],"completeness":{…}}
```

(`…` elides members and numbers, and `{…}` stands for a full object, so the snippet must not be parsed.
It fixes shape, not bytes, and the `option`/`name` `raw` values shown follow the shipped decoder. No
expected output exists for `indexes`: any future expectation must be derived independently from the
specification and the fixture text (`docs/json-golden-provenance.md`), never from the command's output.)

### 8.8 JSON serialisation, terminal safety and confidentiality [PROPOSED statement of existing behaviour]

Three different questions, answered separately.

**1. Terminal-control escaping.** None in JSON. The encoder is `JSON.stringify`
(`src/json/stream.ts:65-97`), and `strictReplacer` only refuses lossy *types*
(`src/json/serialize.ts:1480-1497`). It escapes `"`, `\`, C0 controls and lone surrogates, and it does
**not** escape C1 (including U+0085), DEL, U+2028/U+2029, zero-width characters or bidi controls
(U+202A–202E, U+2066–2069). Measured on a synthetic index name containing U+202E, U+0085, U+200B,
U+2028 and U+007F: every one reached stdout as raw bytes. So `--format json` is **not terminal-safe**;
only the text surface escapes these (§7.3). This proposal claims no JSON-side neutralisation and
proposes none (it would change `inspect`'s bytes).

**2. JSON string serialisation.** Output is valid, deterministic JSON; a value round-trips exactly
through a standards-compliant parser. Lone surrogates cannot occur in a decoded file (UTF-8 is decoded
with `fatal: true` and a U+FFFD rejection, `src/decode/decode.ts:174-181`; an unpaired UTF-16
surrogate is `E_UNDECODABLE`, exit `1`), so a lone-surrogate case belongs to renderer/encoder unit
tests (`tests/text-escape.test.ts`, `tests/json-stream.test.ts`), never to a file fixture.

**3. Confidentiality.** Names, columns and option DDL are schema-derived and confidential
(`AGENTS.md:24-26`, `SECURITY.md:66-68`, `:96-101`). The option text is DDL that can name columns and
predicates, and it appears in **several** places, not one. Verified on a synthetic document by walking
the whole `inspect` envelope for a marker string; an `indexes` envelope carries the same paths:

| Where | JSON paths |
|---|---|
| canonical record | `…indexes.canonical[i].name.{value,raw}`, `.columns[k].{value,raw}`, `.option.{value,raw}`, and the whole line value in `.raw` |
| legacy record | `…indexes.legacy[i].name.{value,raw}`, `.columns[k].{value,raw}`, `.payload.{value,raw}`, `.raw` |
| `IndexOption` | `…indexes.legacyOptions[i].payload.{value,raw}`, `.raw` |
| objects | `result.entities[i].pname`, `.lname` |
| **shared `unsupported[]`** | `unsupported[j].raw`: the verbatim line of an index key written inside a `[View]` or `[Subtype]` (including its option DDL). It is **not** a record of this command, yet it is in the envelope |
| diagnostics | `diagnostics[].details.object` (the entity `PName` of `V_INDEX_LEGACY_ONLY`), `details.key` (the key text of `S_LEGACY_KEY`/`S_UNKNOWN_KEY`), `details.view` (the view `PName` of `V_VIEW_COLUMNS_UNKNOWN`) and `details.subtype` (the subtype `PName` of `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP`); the `message` is a fixed sentence and carries no file text |
| source | `source.path` (the operand) |

Handling [PROPOSED, consistent with the repository's existing rules]: **allowed** is the invoking user's
own stdout, memory, and the disposable staged copies of *synthetic* fixtures under the OS temp
directory. **Prohibited** are logs, CI artifacts, caches, error messages, commits, issues, PR text,
evaluation transcripts and external services, for real data and for anything derived from it, including
JSON envelopes. No redaction flag is proposed (D-3): the command prints exactly what `inspect` already
prints, and the confidentiality rule is a rule about where the output may go. All tests use synthetic
data only.

## 9. Diagnostics and exit codes

### 9.1 Diagnostics [PROPOSED: relay, add none]

- The command **relays** the diagnostics list, `unsupported` and `completeness` exactly as the
  pipeline produced them. It emits **no new diagnostic code**. In particular `S_LEGACY_KEY` and
  `V_INDEX_LEGACY_ONLY` appear as they do in `inspect`/`tables`; a record that is unrecognised,
  short or over-long is **counted** in `summary.unrecognised` and kept verbatim, not turned into a
  finding.
- Rationale: the `V_*` set is a closed enum whose every non-fatal member must be produced by a fixture
  (G-3); `docs/architecture.md` §11 deliberately defines no arity code for `IndexInfo`, and the
  decoder's own comment says inventing one "would be a new contract"
  (`src/schema/indexinfo.ts:136-141`). Whether any such finding is wanted was **[DECIDED D-4: no new diagnostics now]** and, if
  yes, is a separate additive decision with its own fixtures.
- `degraded` status follows the pipeline unchanged (a `V_INDEX_LEGACY_ONLY` warning yields `degraded`,
  exit `0`).
- Diagnostic summaries in text are the existing `# diagnostics:` group lines; `details` is never
  printed; every message goes through `escapeText`.

### 9.2 Exit codes and failure output

All codes are the shipped ones (`src/cli.ts:101-112`); `indexes` adds no new code. The read's code comes
from the integration (`exitPolicyOf`, `src/validate/index.ts:311-315`): `1` only when a fatal diagnostic
exists, otherwise `0`. The source of truth for every row below is `src/io/stdout.ts` and the three
existing commands; the new command is a fourth sibling and adds no behaviour of its own.

**Placement of the projection [PROPOSED, identical to `tables`, `columns`, `relations`].**
Phase A is eager and `try`-guarded and sets the exit code before the first byte: load, admission,
`integrate()` and, as in `columns`, the **selection** (`src/columns-command.ts:114-117`, which can end in
exit `4` with no document). The projection itself (`buildIndexesEnvelope`) and the encoder/renderer run
**inside the Phase B iterator factory** (`stdoutChunks`, as `src/tables-command.ts:116-120`,
`src/columns-command.ts:151-158`, `src/relations-command.ts:98-102` do). Consequence: a projection defect
is a **generation failure of the stdout side (exit `70`, with the diagnostics still written)**, not a
Phase A crash; only a pipeline or `integrate()` throw is Phase A.

| Code | When | stdout | stderr |
|---|---|---|---|
| `0` | read `ok` **or `degraded`**; whole-diagram scope with zero entities or zero records; a selected entity with zero records | the document | one `a5er: <severity>: <code>: <message>[ (line N)]` line per **fatal or error** diagnostic, and nothing for warnings and infos. **A `degraded` run can therefore exit `0` and still print `a5er: error:` lines** (committed fixture `sem-08`: `V_DUPLICATE_OBJECT_NAME`, exit `0`) |
| `1` | the read is fatal: a fatal diagnostic exists, i.e. the pipeline returned its failed arm (`load.ok === false`, no scan/classification/semantics in the result; `E_LIMIT_BUDGET` is raised after decoding — before scanning for the pre-scan counters, after scanning for the post-scan ones). The fatal set is the thirteen `E_*` members of `SourceStageCode` (`src/diagnostics/diagnostic.ts:82-98`, severities `:181-233`) — `E_IO`, `E_NOT_A_FILE`, `E_EMPTY_INPUT`, `E_BINARY_INPUT`, `E_TRUNCATED_INPUT`, `E_LIMIT_BYTES`, `E_LIMIT_LINES`, `E_LIMIT_LINE_LENGTH`, `E_LIMIT_BUDGET`, `E_UNDECODABLE`, `E_CODEC_UNAVAILABLE`, `E_UNRECOGNIZED_DOCUMENT`, `E_FILE_CHANGED_DURING_READ` — raised in `src/io/read.ts`, `src/decode/*` and `src/pipeline.ts:69-86`. `D_BOM_MISSING`, `D_ENCODING_ASSUMED` and `D_ENCODING_MISMATCH` are **non-fatal** (info/info/warning) and never produce exit `1` | the failed framing (`# status: failed`, `# indexes: none (status failed)`, `# unsupported: 0`, the diagnostics group, `# completeness: none (status failed)` / `result: null`) | one `a5er: fatal: <code>: <message>` line per fatal diagnostic |
| `2` | argv misuse (§5.1); nothing is read | empty | `a5er: <message>`, usage, `Run 'a5er --help' for details.` |
| `3` | never (reserved for `validate`) | — | — |
| `4` | selection failure (below). The file is read, scanned and classified first; nothing is written to stdout | **empty in both formats** | one escaped line |
| `70` | output-generation failure (below) | what the phase had already accepted | see below |
| `74` | stdout write failure other than `EPIPE`, or an early close | what had already been written | see below |

Notation for the tables below: `D` = the buffered fatal/error diagnostic lines; `GEN` =
`a5er: error: internal error while generating output; the output is incomplete`; `DIAG` =
`a5er: error: internal error while generating diagnostics; the diagnostics are incomplete`; `WR(<CODE>)` =
`a5er: error: cannot write to stdout (<CODE>)` (`<CODE>` is `error.code` when it matches `[A-Z0-9_]+`,
else `UNKNOWN`; a message is never printed); `EC` = `a5er: error: stdout closed before the output was
complete`. Constants: `src/io/stdout.ts:91-96`.

**The writer keeps the first terminal stdout state.** `writeOutput` holds one state
(`'writing' | 'accepted' | 'closed' | 'write-failed' | 'early-close' | 'generation-failed'`,
`src/io/stdout.ts:71-77,182`), and **every** assignment goes through `transition`, which returns at once
unless the state is still `'writing'` (`:203-207`); the error classifiers re-check it (`:221-239`). So
**the first stdout event wins and no later stdout event can replace it**. The pull loop runs only while the
state is `'writing'` and every terminal transition breaks it (`:313,320,330,340`), so after a stdout write
failure `next()` is never called again (a later generation failure is never raised), and after a generation
failure no further write is attempted. A **write callback issued before the failure can still arrive later**. The callback in `writeChunk` runs, decrements `outstanding` (`:293-295`) and then hits its own guard `if (state !== 'writing') return;` (`:296`), so it **never reaches `classify` or `acceptIfSettled`**: the callback is delivered, and the guard inside it stops all further processing, so the settled terminal state is untouched. (`classify` carries the same guard at `:222` as a second line of defence.) A rule of the form "a write
error anywhere means `74`" is therefore **wrong**; the exit code follows the first terminal state
(`:411-415`).

**A. Individual events** (each testable on its own):

| Event | stdout | stderr | exit | Existing pin (`tests/io-stdout.test.ts`) |
|---|---|---|---|---|
| Phase A throws (pipeline/`integrate()`/selection) | empty | the command's `catch` calls `onPhaseACode(70)`, then `writeOutput({ stdoutChunks: () => [], stderrLines: () => [GEN], readCode: 0 })` (`src/tables-command.ts:96-108`): **no document and no diagnostics are generated**, `GEN` is the one stderr *line*, so the writer's stderr rules (including a transport failure that suppresses it) still apply | `70` is returned even if that write fails; `process.exitCode` is assigned **before the first byte** | command level: `tests/pipeline-admission.test.ts:701-720` |
| the iterator **factory** throws | none | `D` + `GEN` | `70` | `:437-447` |
| **iterator acquisition** (`[Symbol.iterator]()`) throws | none | `D` + `GEN` | `70` | same `try` (`:307-311`); **not separately pinned** |
| a later **`next()`** throws (this is where a projection or renderer defect surfaces) | the accepted prefix | `D` + `GEN` | `70` | `:427-435` |
| stdout `write()` fails (non-`EPIPE`), by callback or synchronously | the accepted prefix | `D` + `WR(<CODE>)` | `74` | `:224-257`; real `/dev/full`: `tests/cli-tables-io.test.ts:301-323` |
| stdout closes with no error (early close) | the accepted prefix | `D` + `EC` | `74` | `:394-425` |
| **stdout `EPIPE`** (callback, `'error'`, or `errored` on close) | the accepted prefix | **`D` is still written**; no outcome line | the read's code (`0` or `1`) | `:260-300`, `:669-681` |
| stderr **generation** failure: the line source's factory, `[Symbol.iterator]()` or `next()` throws | complete | `D`-so-far + `DIAG` | `70` | `:460-472`, `:694-743` |
| stderr **transport** failure: the stderr stream errors, closes or `write()` throws | complete | whatever was written before it; **no line is added** | **unchanged** | `:476-489`, `:594-645` |

*Generation* (the line **source** misbehaves; `diagnosticsThrew`, `:351,382,387`) and *transport* (the
stderr **stream** fails; one idempotent `stderrStopped`, `:249-253,264-269,357-381`) are different events
with different exit codes and must never be tested or described as one.

**How the stderr side really pulls its lines** (`src/io/stdout.ts:120-160,350-409`). `bufferedLines` calls
`iterator.next()` and appends to a buffer; it **yields a chunk only when the buffer reaches 65,536 code units
(`STDERR_FLUSH_UNITS`), when a chunk would exceed the 262,143 cap, or at the end**. A throw from `next()`
sets `diagnosticsThrew`, ends the loop and still yields what is buffered. The consumer loop is
`for (chunk of bufferedLines(...)) { if (stderrStopped) break; await writeStderr(chunk); }`: **the stop flag
is tested only when a chunk is delivered**, so after a stderr transport failure the generator is resumed and
keeps pulling the line source **until it yields again, ends or throws**. Consequences, all measured on the
accepted build with the deterministic fake:

- A generation failure that occurs before the next yielded chunk **is observed** even though the transport
  already stopped; the exit is `70` **when stdout ended `accepted`, `closed` or `generation-failed`**. If stdout ended `write-failed` or `early-close`, the exit is `74` even though the stderr generation failure was observed (`:411-415`).
- A generation failure that would occur only after a further yielded chunk is **never observed**: the loop
  breaks at that chunk (`:389`) and the generator is closed.
- Short diagnostics (under 65,536 units in total) are all pulled before the first write, so for them the
  source's throw is always observed before any transport failure can matter.

**B. Ordered combinations.** `stderr` is written **after** stdout has reached its terminal state: the
buffered diagnostic lines, then the single stdout outcome line (if the state has one), then `DIAG` (only if
`diagnosticsThrew` and stderr is not stopped) (`:350-409`). Exit: `74` for `write-failed`/`early-close`,
else `70` for `generation-failed` **or** `diagnosticsThrew`, else the read's code (`:411-415`). `big` below
is one line-source element of exactly 65,536 code units (it forces one yielded chunk); `ok` is a stream that
accepts every write; `sync-throw` is a stream whose `write()` throws synchronously.

| # | Reproducible input (writer unit, `ControlledWritable`) | stdout final state | stderr bytes delivered, in order | exit | Pinned today? |
|---|---|---|---|---|---|
| 1 | stdout chunks `['A']` then the iterator throws; stdout write 0 completes later with `ENOSPC` (a **late callback** for a write issued before the failure) | `generation-failed`; the late write error is **ignored** (`classify` returns unless the state is `'writing'`, `:221-229`) | `D`, `GEN` | `70` | partly: `:427-447`; the late callback is structural |
| 2 | stdout write fails (`ENOSPC`/`EIO`/sync throw) on chunk 1 of a longer stream, the iterator would throw on chunk 2 | `write-failed`; `next()` is never called again (`:313,340`) | `D`, `WR(<CODE>)` | `74` | `:224-257`; structural |
| 3 | stdout `EPIPE`; stderr line source yields `D` then throws; stderr `ok` | `closed` (no outcome line) | `D`, `DIAG` | **`70`** | **no** — add |
| 4 | stdout `ENOSPC`; the same stderr source; `ok` | `write-failed` | `D`, `WR(ENOSPC)`, `DIAG` — **two outcome lines** | **`74`** (write failure outranks the stderr generation failure) | order `:649-667`, `EIO` `:613-621` |
| 5a | stdout completes; stderr source yields `big` **then throws**; the **first** stderr write fails (`sync-throw`) | `accepted` | **0 bytes** (the one write attempt threw); `DIAG` suppressed (`stderrStopped`) | **`70`**: the generator is resumed after the failed write, `next()` throws, `diagnosticsThrew` is set | **no** — add |
| 5b | stdout completes; stderr source yields `big`, `big`, **then throws**; the first stderr write fails | `accepted` | **0 bytes** | the read's code (`0`/`1`): the second `big` is yielded, the loop breaks at `:389`, the throw is **never observed** | **no** — add |
| 5c | stdout completes; stderr source yields `D` then throws (short); the single stderr write fails | `accepted` | 0 bytes; `DIAG` suppressed | **`70`** (observed before the write; the transport failure does not retract it) | **no** — add |
| 5d | stdout completes; stderr source yields `D` then throws; stderr `ok` | `accepted` | `D`, `DIAG` | `70` | `:694-743` |
| 6 | stdout `write-failed`; stderr source yields `D` then throws; the stderr stream's first write throws | `write-failed` | nothing delivered; no outcome line, no `DIAG` | **`74`** (stdout outranks) | **no** — add |
| 7a | the line-source **factory** throws (observed at once, `:378-383`); stdout completed (`accepted`) | `accepted` | `DIAG` | **`70`** | `:694-710` |
| 7b | the line-source factory throws; stdout **write-failed** (`ENOSPC`) | `write-failed` | `WR(ENOSPC)`, then `DIAG` (no `D`: nothing was pulled) | **`74`** | **no** — add; probed |
| 7c | the line-source factory throws; stdout **early close** | `early-close` | `EC`, then `DIAG` | **`74`** | **no** — add; probed |
| 7d | as 7b, but the stderr stream's first write throws (transport stops while `WR` is being written) | `write-failed` | nothing delivered (`DIAG` suppressed by `stderrStopped`) | **`74`** | **no** — add; probed |
| 8 | stderr already `destroyed`/`errored` before the first write (checked inside `writeStderr`, `:357-360`); the source is **still pulled** | any | nothing delivered | the stdout outcome's code (`74`/`70`/read) when the source is not observed to throw; when a short source **does** throw (observed before the first write attempt), **`70` if stdout ended `accepted`, `closed` or `generation-failed`, but still `74` if stdout ended `write-failed` or `early-close`** (a stdout write failure always outranks a stderr generation failure) | `:623-645`; the throwing variant is probed, not pinned |

Rows 3, 5a, 5b, 5c, 6, 7b, 7c and 7d were reproduced by a probe of `dist/io/stdout.js` with a fake stream that records
write attempts; they are **not** pinned by an existing test and the proposal adds them (T-38d, T-38g).
Rows 1 and 2 follow from `transition` returning at once unless the state is `'writing'` (`:203-207`).

**Diagnostics already written to stderr are never suppressed by an `EPIPE` on stdout**: stdout is pulled to
its terminal state first (`:313-348`), then stderr is written (`:350-409`), nothing is interleaved, and
`a5er tables … | head -1` still prints the `a5er: fatal:`/`a5er: error:` lines and exits `0`/`1`, not `74`.

**Where each row is tested [PROPOSED].** *Writer unit* (`tests/io-stdout.test.ts`, the deterministic
`ControlledWritable`, `writeOutput` with injected chunk factories and line sources — the writer is shared
by every command, so these are additions to the existing file that close the gaps marked "no"/"add"
above). *Command wiring* (`runIndexesCommand` with an injected `pipeline` and injected `stdout`/`stderr`
objects, as `runTablesCommand` accepts): Phase A throw; a **projection failure injected through the
`pipeline`**, by returning a real loaded integration whose classification has `decoded.indexes` removed
from one entity section, which makes the projection throw inside the Phase B factory (the same technique
as `tests/tables-command.test.ts:488-532`, which removes a semantic record; `columns` has no Phase B
case at all today, `tests/cli-columns.test.ts:614-638`); and one representative per stdout outcome
(`EPIPE`, `ENOSPC`, early close) and a failing stderr stream. The command's stderr line source is the
shared `tablesDiagnosticLines`, which the command options do not let a test replace, so **stderr
generation failures are writer-unit evidence only**.

**Selection failures** (exit `4`, empty stdout, one line, operand escaped with `quoteArg`) **[PROPOSED,
wording follows `columns`; the rule itself is §5.2]**:

| Cause | stderr line |
|---|---|
| no identity has that `pname` (this includes every entity without a `PName`; an operand beginning with `-` is refused earlier as an unknown option, exit `2`) | `a5er: error: no object is named "<name>"` |
| more than one identity has that `pname` (including two `PName=""` objects) | `a5er: error: N objects are named "<name>"; candidates are sections A, B` (section numbers, never names) |
| the single match is a view | `a5er: error: "<name>" is a view (section S); a view declares no indexes` |
| the single match is a subtype | `a5er: error: "<name>" is a subtype (section S); a subtype declares no indexes` |

A fatal read wins over the selection question (the failed document is emitted, exit `1`). The empty
operand `""` selects an object that declared `PName=""` and is otherwise `none`. Whether a selected view
should instead be an exit-`0` empty answer was **[DECIDED D-2]**: exit `4` is approved, because a
view cannot be asked the question.

## 10. Architecture and resource budgets

### 10.1 A projection over the existing pipeline [PROPOSED]

```text
loadSource → measureSourceShape/admitShape → scanSource → measure/admit → classify → derivePartialSemantics
                                                                      │
                                   IntegrationInput  ─────────────────┘   (src/pipeline.ts:105-129, never re-run)
                                         │
                     view/indexes.ts  ──►  JsonIndexesEnvelope  ──►  text/indexes.ts | json/stream.ts encodeJson
```

- The command is a sibling of `tables`/`columns`/`relations`: `src/indexes-command.ts` (Phase A reads and
  decides the exit code, Phase B streams), `src/view/indexes.ts` (pure projection),
  `src/text/indexes.ts` (lazy text renderer), envelope types in `src/json/envelope.ts`. It never calls
  `serialize()`, never opens the file, never touches `.a5er` text, and never re-runs a stage.
- **Inputs:** each entity section's `decoded.indexes` (`DecodedIndexes`, already role-labelled and
  span-carrying), the section's `PName`/`LName` as `tables` reads them (`declaredText`), the object
  identities only for *selection* (§5.2), and the shared members. Nothing is re-derived from `raw` except
  what the decoder already keeps in `raw`.
- **Reusable today, unchanged** (exported, checked at the baseline): `sharedEnvelopeMembers`,
  `strictReplacer`, `encodeJson`, `renderNamePieces`/`renderedNameWidth`/`quoteArg`/`escapeText`,
  `chunkPieces`, `writeOutput` and its state machine, the stderr line source (`tablesDiagnosticLines`),
  and `selectColumnsObject` (generalised without behaviour change, WU-1).
- **Exported by `export` only, and only what `indexes` actually consumes (WU-1; nothing is moved).**
  All of these are private today; adding the `export` keyword changes no emitted byte, whereas moving or
  generalising the note renderers could change `tables` bytes that are pinned by hand-authored
  expectations. Consumers: `jsonIndexes` with its three record serialisers `jsonIndexInfo`,
  `jsonLegacyIndex`, `jsonIndexOption` (`src/json/serialize.ts:463-508`), because the projection publishes
  the shipped record shape; and the stdout note renderers the new text renderer calls — the
  `# unsupported:`, `# diagnostics:` (with its group-line helper) and `# completeness:` renderers and the
  section-list helper (`sectionListPieces`, `unsupportedNotePieces`, `diagnosticGroupPieces`,
  `diagnosticsNotePieces`, `completenessNotePieces`, `src/text/tables.ts:214-393`). **Not exported, because
  `indexes` has no consumer for them:** `firstBySection` and `requireRecord` (`src/view/tables.ts:195-219`
  and the copy in `src/view/columns.ts:141-148`; the projection reads no per-entity semantic record, §10.1
  table below), the tables-specific notes (`objectsNote`, `omittedNotePieces`, `unknownNotePieces`,
  `effectiveNotePieces`), `appliedLimits` (limits come through `sharedEnvelopeMembers`) and
  `renderTablesText` (it hard-codes the `tables` columns and note order). Only `renderTablesText` and
  `PNAME_ALIGN_CAP` are exported from `src/text/tables.ts` today.
- **New:** the selection arms' wording, the projection (entity rows + `summary`), the text renderer for
  the table of §7, the envelope types, the argv arity rule, and the resource measurement of §10.2.

**What is an internal error and what is not.** `requireRecord` throws a plain `Error`
(`"json envelope: <what> for section <n> is missing from the semantics"`, `src/view/tables.ts:212-219`),
not a `TypeError`; the `TypeError`s are the status/null contradictions (`:352-357`, `:374-378`) and
`assertNever` (`:121-123`). For `indexes`, which needs only each section's decoded indexes and names:

| State | Treatment |
|---|---|
| an `[Entity]` with **no `PName`** (no identity) | **legitimate**: listed with `pname: null`; never an error |
| an entity with zero records | **legitimate**: present with three empty arrays |
| a `[View]`/`[Subtype]` (no `indexes` member in JSON, `decoded.indexes` empty) | **legitimate**: not listed, counted in `objects` |
| `section.decoded.indexes` absent from a classified section | **internal error**: the decoder produces it for every section kind (`src/schema/registry.ts:546-548`), so its absence is a contract violation, not a file property |
| a `classification.sections` entry the projection cannot place, an unknown section-kind in the switch, a `status`/`null` contradiction | **internal error** |
| a section with no semantic record | **not applicable**: the projection reads no semantic record per entity; it does not call `requireRecord` |

An internal error is **never** reported as an envelope diagnostic: a pipeline or `integrate()` throw is Phase A (the command's existing `catch`: exit `70`, empty stdout, `GEN` only, no `D`). A projection error is raised in the Phase B factory and is the "factory throws" row of §9.2 (exit `70`, `D` + `GEN`, nothing on stdout); it is not a Phase A crash.
The projection **fails closed** like its siblings and never substitutes an empty value.

### 10.2 Resource safety

**Position.** Issue #27 (F-4) is **open** and remains an independent open risk. Its 2026-11-30 status says an
input below every ceiling can still exhaust the heap or reach the engine string limit, the thresholds are
uncalibrated, and the build "has not been shown to handle every input within the limits". **This proposal
makes no memory-safety claim, and nothing it adds resolves, narrows or closes #27.**

**Established [SHIPPED].** Read limits `maxBytes` 64 MiB, `maxLines` 2,000,000, `maxLineLength` 4,194,304
code units (`src/io/limits.ts:11-22`). Two admission gates in `src/pipeline.ts`: a pre-scan shape gate
(`entityFieldOccurrences`, `contentLineOccurrences`) before `scanSource`, and a scan-level gate
(`composedColumnsUpperBound`, `relationColumnCountUpperBound` for the `tables` profile) before `classify`
(`src/pipeline.ts:108-129`). A refusal is one `E_LIMIT_BUDGET` fatal with `details {counter, observed,
ceiling}` and exit `1` (`src/budget/admission.ts:150-165`, `src/pipeline.ts:69-95`). The `tables` ceilings
are 4,194,304 / 32,768 / 500,000 / 1,000,000, labelled *tentative operational values*, not heap bounds,
and are reused by `columns` and `relations`. "Exactly at the ceiling is admitted" (`admission.ts:303-310`).
A budget is validated **at construction**: `withResourceBudget` rejects any ceiling that is not a positive
safe integer (`0`, negatives, `NaN`, non-integers, `2**53`, non-numbers all throw
`ResourceAdmissionError`, `admission.ts:191-196`, `:231-284`; `tests/budget-admission.test.ts:262-342`),
and `createPipeline` calls it once (`src/pipeline.ts:105-106`). The production pipelines are
**module-level constants built at import** from `DEFAULT_RESOURCE_BUDGETS.<profile>` (`src/cli.ts:319`,
`src/tables-command.ts:77`, `src/columns-command.ts:69`, `src/relations-command.ts:62`), so a bad shipped
ceiling fails at module load. Each command takes an optional `pipeline` (`src/tables-command.ts:56,87`,
`src/columns-command.ts:57,104`, `src/relations-command.ts:72`) which the tests use to inject tiny
ceilings (`tests/pipeline-admission.test.ts:536-543`); the CLI top level never passes one, so there is
**no flag, environment variable or argv path to a custom budget**. The only object a decision reads is the
validated copy closed over by `createPipeline` (`src/pipeline.ts:106,117,124`).

**What index records cost today [DERIVED, not measured].**

1. Every index line already counts toward `contentLineOccurrences` and `keys.total`; that is the only
   brake on the number of index lines. No counter mentions `IndexInfo`, `Index` or `IndexOption`
   (`src/budget/measure.ts`, `src/budget/admission.ts`, `tests/budget-*.test.ts`).
2. The decode happens in `classify` **for every command** (`decodeSection` → `indexesOf`,
   `src/schema/registry.ts:493-550`), so `tables`, `columns` and `relations` pay it today without printing
   an index, and `inspect` additionally serialises it. An `indexes`-only counter protects `indexes`; it
   does not repair that existing exposure, and adding the counter to the shared `tables` profile would
   change which files the **existing** commands refuse. That is a policy change of its own and is **not**
   made implicitly (D-5b).
3. **Allocations the code performs** (only what `src/syntax/complex.ts`, `src/schema/indexinfo.ts` and
   `src/schema/values.ts` establish). A canonical `IndexInfo` line: `splitComplex` builds a `Slice[]` with
   one object per element and a second array of `ComplexPart`, each holding one `raw.slice(...)`
   (`complex.ts:113-193`); `decodeIndexInfo` makes four small `elementAt` objects and one
   `unescapeEscaped` string each for the name and the option (`indexinfo.ts:142-162`, `values.ts:116-138,
   244-252`); `splitColumns` then does one `split(',')` array of N substrings and builds N `Value<string>`
   objects, each with one `unescapeEscaped` string (`indexinfo.ts:124-132`). A legacy `Index` line: two
   `slice(0, equals)` substrings and one unescape for the name; `slice(equals+1).split(',')` spread into
   `[flag, ...columns]` (one substring, one array, N substrings); `columns.join(',')` (one new string); then
   the same `splitColumns` call as above. `unescapeEscaped` runs **once per column name** on either path,
   and `decodeIndexOption` runs no unescape (`indexinfo.ts:171-206`). So the legacy path performs, **in
   addition** to the canonical work for the same N, one extra array, N extra substrings and one joined
   string. No constant factor between the two paths is claimed beyond that.
4. Phase A retains everything proportional to the input (scan, classification, semantics,
   `src/pipeline.ts:127-128`). Phase B then **builds the whole result object inside its factory before
   encoding** (`buildTablesEnvelope`, `src/view/tables.ts:345-466`; `columns` likewise), so a second copy of
   the N column `Value`s exists in the envelope while it is written. Streaming (`encodeJson`,
   `chunkPieces`) bounds only the **encode/render stage**: no emitted chunk reaches 262,144 code units
   (maximum 262,143; flush at 65,536, `src/json/stream.ts:42-48,208,221`, `src/text/chunks.ts:21-24`).
   "Nothing accumulates beyond one chunk" is true of that stage only.
5. **Diagnostics are amplified by index lines**, and **one line can raise more than one**: an `Index` line
   raises `S_LEGACY_KEY` and, when it is a repeat, `S_DUPLICATE_KEY` (`idx-01` line 16 raises both). An
   `IndexInfo` value with an unterminated quote raises `S_COMPLEX_UNTERMINATED_QUOTE`; an index key inside
   a view/subtype raises `S_UNKNOWN_KEY` plus one `unsupported` entry; `V_INDEX_LEGACY_ONLY` is one per
   object. There is no cap or aggregation in the data (`src/json/serialize.ts:1440` maps every
   diagnostic); only the **text** display groups by `(severity, code)` and then prints every location
   (`src/text/tables.ts:311-373`), as one long line. The index-related codes are `info` (`S_LEGACY_KEY`, `S_UNKNOWN_KEY`) or `warning` (`V_INDEX_LEGACY_ONLY`, `S_DUPLICATE_KEY`, `S_COMPLEX_UNTERMINATED_QUOTE`); none is `error` or `fatal`, so none
   reaches stderr (only `fatal` and `error` do). Their number is bounded by a small multiple of the number of index **lines**, which
   `contentLineOccurrences` caps (400,000 / 1,000,000); no tighter bound is claimed.

**Proposed counter [PROPOSED; value deliberately not chosen].**

`indexColumnCountUpperBound` = Σ over every occurrence of a key `IndexInfo` or `Index` in an `[Entity]`
section of `1 + the number of UTF-16 code units 0x2C in the key's raw value text` (the scanner's
`value: line.text.slice(equals + 1)`, quotes and escapes included). It is computed in `measure(scan)` with
the same character scan, checked arithmetic and published-number assertion as
`relationColumnCountUpperBound` (`src/budget/measure.ts:160-175`, `:543-566`): no split array, a
non-negative-safe-integer proof at every addition (`checkedAdded`, never a clamp), restricted by section
kind and exact key text, every occurrence counted (a repeated key is still decoded). `IndexOption` is not
counted (its payload decodes to one `Value`). Because `measure` always computes it, **every** command's
measurement gains one numeric leaf (§11.2, T-45) although only the `indexes` profile compares it.

**Contract: an upper bound that never under-estimates the decoded column count, nothing more.** For every
key line the observation is `1 + (number of 0x2C code units in the raw value text)` and it is `>=` the
number of `Value<string>` objects the decoder puts in that record's `columns`. No equality is claimed. The
measured table below is a set of examples (each probed on the accepted decoder with `inspect --format
json`), not a formula; **the over-count is not a constant** (it is `0`, `1`, `2`, `3` or more, and a
counter-example exists for every closed-form guess).

| Key value (raw text after `=`) | `1 + raw commas` | decoded columns | note |
|---|---:|---:|---|
| `"ix_a",1,"c1,c2","WITH (x=1)"` (`idx-01` line 11) | 5 | 2 | |
| `"ix_b",7,"c3",""` | 4 | 1 | |
| `"ix_c",0` | 2 | 0 | two elements |
| `"ix",1,"a",` | 4 | 1 | trailing empty slot |
| `"ix",1,"a,b,"` | 5 | 3 | |
| `"ix",1,"",""` | 4 | **0** | a written-empty list is `[]` although the line holds three commas |
| `"ix","7,8","a",""` | 5 | 1 | a comma inside the flag element is counted and decodes to nothing |
| `"ix",1,"c1,c2` (unterminated quote) | 4 | 2 | three elements; the first column keeps its opening quote; `S_COMPLEX_UNTERMINATED_QUOTE` |
| `"ix",1,"a\,b",""` | 5 | 2 | `\,` is not an escape; the comma still splits (`a\`, `b`) |
| `"ix",1,"a\qb,c",""` | 5 | 2 | `\q` decodes to `'`; the comma still splits |
| `"ix"` / `"ix",1` / `"ix",1,"a"` | 1 / 2 / 3 | 0 / 0 / 1 | missing trailing elements (`elementsSeen` 1 / 2 / 3) |
| two `IndexInfo` lines (`"ix1",1,"a",""`, `"ix2",0,"b",""`) and two `Index` lines (`lx1=0,c1`, `lx2=0,c1`) in one entity | 4 + 4 + 2 + 2 = **12** | 1 each | every occurrence is counted and every record is kept (the repeated `Index` also raises `S_DUPLICATE_KEY`) |
| legacy `ix_old=0,c1` / `ix=0` / `ix=7,a,b` | 2 / 1 / 3 | 1 / 0 / 2 | |
| legacy `ix=0,` | **2** | **0** | the trailing empty element collapses to `[]` |
| legacy `Index=ix` (`unrecognised`) | 1 | 0 | no column is claimed |
| `IndexInfo=` (raw value `''`) and `IndexInfo=""` (raw value `""`, two quote characters) | 1 and 1 | 0 and 0 | the name is `declared` and empty in both; its `raw` is `''` in the first and `""` in the second |

Why it is sound, and the only decomposition that holds: the decoded count is the number of `,`-separated
pieces of **one** element's content (`splitColumns`, `src/schema/indexinfo.ts:124-132`; `0` for `""`); that
content is a raw slice of the same line (`complex.ts:159,164`, `values.ts:249-251`); and the escape table
cannot create a comma (`values.ts:101-107`). Every comma of that element is therefore a literal comma of
the raw value, so `commas(element) + 1 <= 1 + raw commas`. Where an element is absent or empty the decoded
count is `0`, still `<=` the observation. The commas that make the observation larger are the separators
between the elements actually present, the commas inside the other elements, and (for an empty list) the
`+1`; none of that is a fixed amount. No counter-example to the bound was found, including an unterminated
quote.

| Quantity | Does `indexColumnCountUpperBound` bound it? |
|---|---|
| the final decoded index-column element count (number of `Value<string>` in every `columns` array) | **Yes, from above only**, and only as the inequality above; it is **not** a decoded count and no fixed over-count is claimed |
| temporary allocation count (item 3) | **No.** Proportional to the same order of work, but no constant is asserted and the counter does not bound it |
| input and intermediate string lengths | **No.** Bounded by `maxBytes`/`maxLineLength`, not by a column count (a long name costs one column) |
| diagnostic multiplicity | **No.** See item 5 |
| JSON projection allocations | **No.** The envelope is a second materialised copy (item 4) |
| total text/JSON output bytes | **No.** On the order of 10² bytes of JSON per column **[estimate]**, one envelope, and no existing command bounds rows or bytes (a 987,502,548-byte stdout with exit `0` is recorded in `docs/test-strategy.md:628-641`) |
| peak heap and RSS | **No, and no claim is made.** Whether a ceiling keeps the process inside any heap is a calibration question and, per #27, currently unanswered |

**Pre-scan versus post-scan, and refusal precedence.** The counter needs the scan product, so it is
post-scan. Pre-scan `entityFieldOccurrences` then `contentLineOccurrences` still run first and may refuse a
document before the counter exists (`admission.ts:399-410`). In the post-scan gate **all three
observations — `composedColumnsUpperBound`, `relationColumnCountUpperBound` and
`indexColumnCountUpperBound` — are proved comparable (`checkedObserved`, a non-negative safe integer)
before the first comparison**, exactly as the shipped gate proves its two before comparing either
(`admission.ts:362-381`); then the comparisons run in the fixed order composed, relation columns, index
columns. The new counter is **last**, so a document refused today under the `tables` profile is refused
for the same counter under the `indexes` profile (which keeps the `tables` ceilings, because `classify`
runs the same decoding for every command). `observed > ceiling` refuses; exactly at the ceiling is
admitted. `E_LIMIT_BUDGET.details.counter` takes one new value, which is additive
(`docs/architecture.md:1259-1263`).

**Construction-time faults, call-time faults and refusals are three different things.** A bad ceiling is rejected **at construction** by `withResourceBudget` (`ResourceAdmissionError`, at module load for a shipped constant). **During a call**, an unprovable figure is a `ResourceMeasureError` (measure side) or a `ResourceAdmissionError` (comparison side), i.e. an internal numeric fault. Only an observation above a valid ceiling is a **refusal**, and only a refusal becomes `E_LIMIT_BUDGET`.

**Internal numeric faults are not refusals.** `ResourceMeasureError` (`src/budget/measure.ts:77-83`:
"this tool cannot prove its own figure"; thrown by `checkedCount`/`checkedProduct`/`checkedSum`/
`checkedAdded`, `assertSectionKind` and the final published-number assertion) and `ResourceAdmissionError`
(`admission.ts:182-188`: "a ceiling or observation is not comparable"; thrown by `withResourceBudget`,
`checkedCeiling`, `checkedObserved`, with a message that never carries a figure or file text) are
**different classes raised at different points**, and **neither is an `E_LIMIT_BUDGET` refusal**:
`E_LIMIT_BUDGET` is produced only by `refusedLoad` from an `Admission` with `admitted === false`
(`src/pipeline.ts:69-86,118,125`). Nothing in `src/` catches either (`src/pipeline.ts:35-38`); for
`tables`/`columns`/`relations` (and so for `indexes`) the Phase A `catch` turns a throw into exit `70`
with `GEN` on stderr and no code or message (`tests/pipeline-admission.test.ts:689-720`), and for
`inspect`/`validate` it is an uncaught throw. The new counter inherits exactly this and adds no catch.

**Dark execution, the real dispatch, and the approval gate [PROPOSED; no numerical ceiling is chosen here].**

*What the repository gives today (facts that constrain the design).* `createPipeline` closes over the
validated copy of its budget, so nothing outside can read which ceilings a pipeline applies
(`src/pipeline.ts:105-124`). `src/cli.ts` has **no `export`** and runs everything at import: it builds its
own `inputFor` pipeline (`:319`), calls `main(process.argv…)` (`:424`) and awaits the commands with
top-level `await` (`:425-469`); importing it would parse the importer's argv and set its `exitCode`, so
**no test imports it** — all twelve CLI test files spawn `dist/cli.js`. `COMMANDS` (`:137`) is private,
and the CLI never passes a `pipeline`: each command falls back to a module-private constant
(`tables-command.ts:77,87`, `columns-command.ts:69,104`, `relations-command.ts:62,72`). The only way to
observe the production wiring today is from outside, by running the built CLI on a document that one
profile refuses and the other admits (`tests/pipeline-admission.test.ts:1108-1150`, whose docstring at
`:266-271` says exactly that). A bad ceiling is rejected at construction (positive safe integers only,
`0`/negatives cannot exist), so **a zero or negative "unapproved" marker is impossible and a positive
unapproved value is indistinguishable from an approved one by numeric validation alone.**

*Design.*

1. **A side-effect-free command table whose frozen entries are the only thing dispatch can call (WU-1,
   behaviour-neutral).** A new module `src/commands.ts` — no argv parsing, no `process` access, no I/O;
   importing it only runs `createPipeline`, which performs no I/O (`src/pipeline.ts:108-129`) — builds each
   view-command entry with **one factory**, `entry(name, run, budget)`, which creates
   `pipeline = createPipeline(budget)` and returns a **frozen** object `{ name, budget, pipeline, execute }`
   where `execute(options)` is a closure over **that** `run` and **that** `pipeline` and its option type is
   `Omit<…Options, 'pipeline'>`. `COMMAND_TABLE` is a frozen record of those entries and
   `resolveCommand(name)` is a pure function returning **the table's own entry object** (never a copy).
   `cli.ts` dispatches the three view commands at **one** call site,
   `await resolveCommand(name).execute({ path, format, stdout, stderr, onPhaseACode, … })`. Because
   `execute` takes no `pipeline`, the CLI **cannot** supply or replace one; a copied or rebuilt entry still
   executes with the original closure; and the only way to run a command with a different pipeline is to
   import a `run*Command` directly, which the static check of item 2 forbids in `cli.ts`. `inspect` and
   `validate` stay exactly as today (their `inputFor` pipeline, `src/cli.ts:319`), so their bytes are
   untouched. `cli.ts` keeps its import-time `main()`, so it remains untestable in-process; `commands.ts`
   is the part a test can import. The refactor leaves every existing byte unchanged and is proved by the
   existing suites and the 88-run fence; it does not depend on any later unit.
2. **What is guaranteed, by which check, and what is not.**
   - *Type level* (compiler): `execute` has no `pipeline` option; `runIndexesCommand`'s own `pipeline`
     option is **required** and has no default, so no code path reaches a default for `indexes`; the
     `?? defaultPipeline` fallback of the three existing commands is unchanged for their in-process callers.
   - *Static dispatch-binding check* (a pure test helper `checkCliDispatch(sourceText): string[]` returning
     violations, applied to the real `src/cli.ts` and to inline PASS/FAIL sources; the repository already
     has guard tests of this kind, `docs/test-strategy.md` G-4/G-5). **Why not the TypeScript Compiler
     API:** with the pinned `typescript` 7.0.2 the ordinary root import (`import('typescript')`, whose
     `exports` map points `.` at `lib/version.cjs`) exposes `version` and `versionMajorMinor` but **not**
     the classic `createSourceFile` / `createProgram` (checked). The package does export `./unstable/*`
     entry points (an AST and a client API), which this proposal neither relies on nor rules out; they are
     unstable, and the `tsc` command's execution path is a separate matter from the library exports. The
     decision stands: use a small dependency-free lexer, and propose no TypeScript-related dependency change.
     The check is therefore a **narrow token rule** over a small lexer in the
     test helper (no dependency): it drops comments, ignores the literal text of strings and templates
     (lexing the `${…}` parts of templates as code), and **fails closed** on anything it cannot lex (for
     example a regular-expression literal, which `src/cli.ts` does not contain today). Over the resulting
     token stream, `src/cli.ts` must satisfy **all** of:
     1. **the runtime imports of `src/cli.ts` are exactly this set, as (module specifier, exported name)
        pairs, each as a plain named import `import { name } from 'specifier'` with no alias, no `type`
        modifier inside the braces, no default, no namespace (`* as`), no side-effect-only `import '…'`, no
        dynamic `import(` and no `require(`**:

        | Specifier | Allowed runtime export(s) |
        |---|---|
        | `./budget/index.js` | `DEFAULT_RESOURCE_BUDGETS` |
        | `./index.js` | `VERSION` |
        | `./json/index.js` | `serialize`, `toJsonString` |
        | `./pipeline.js` | `createPipeline` |
        | `./validate/index.js` | `integrate` |
        | `./text/index.js` | `quoteArg` |
        | `./commands.js` | `resolveCommand` |

        This is the present import list of `src/cli.ts` (`:45-63`) with the three `run*Command` imports
        (`./columns-command.js`, `./relations-command.js`, `./tables-command.js`) **replaced** by the one
        `./commands.js` import in WU-1; it is the table the WU-1 refactor must produce and **WU-8 must not
        enlarge** (publishing `indexes` adds a table entry in `commands.ts`, not an import in `cli.ts`).
        An import from any other specifier, a name outside its row (including an extra name from an allowed
        module), any other import form, or a repeated declaration of a specifier is a violation, so a
        second dispatcher (`import { executeView } from './view-dispatch.js'`) fails here even though the
        canonical `resolveCommand(name).execute(…)` call is still present. **Type-only imports are
        erased and are not runtime imports:** `import type { … }` is allowed only from `./json/index.js`
        (`JsonColumnsCommand`, `JsonCommand`, `JsonRelationsCommand`, `JsonTablesCommand`) and
        `./validate/index.js` (`Integration`) — the current set — so existing type references keep working,
        and any other type import is a visible edit of this table;
     2. the identifier `resolveCommand` occurs **exactly twice**: in that import and in the dispatch.
        Any function, `const`/`let`/`var`, parameter, destructuring or member named `resolveCommand` would
        be a third occurrence, so **local shadowing is rejected**; a name imported from another module is
        rejected by (1);
     3. there is **exactly one** `. execute (` token sequence, its receiver is exactly
        `resolveCommand ( <balanced arguments> )` immediately preceded by `await`, so the result is neither
        stored, spread, copied nor re-bound, and `.execute` appears nowhere else — text in comments and
        strings is not counted;
     4. no identifier matches `run…Command`, `COMMAND_TABLE`, `entry` or `pipeline` (the entry cannot be
        rebuilt or given a pipeline), and no imported name outside rule 1's table appears as an
        identifier;
     5. `createPipeline` and `DEFAULT_RESOURCE_BUDGETS` each occur exactly twice — their import and the one
        existing call `createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope)` of `inspect`/`validate`
        (`src/cli.ts:319`, **explicitly allowed**); any other pipeline construction in `cli.ts`, and any
        `DEFAULT_RESOURCE_BUDGETS.tables` or `.indexes`, fails.
     **What it guarantees together with `tsc`:** the typecheck/build gate (`NodeNext`, `.js` specifiers)
     proves that `./commands.js` resolves to `src/commands.ts` and that `resolveCommand` is one of its real
     exports with `execute` taking no `pipeline`; the token rule proves that the one remaining occurrence
     of the identifier is that import's binding and is the receiver of the one `execute`. **What it does
     not guarantee:** computed or dynamic access (`globalThis['resolve' + 'Command']`, `eval`), anything
     outside `src/cli.ts` (`commands.ts` itself is covered by `tsc` and the in-process tests below), and
     which command name is passed (argv tests). It does not claim to prove every possible future execution
     path.
   - *In-process identity and wiring tests* (import `commands.ts`, no spawn): `resolveCommand(n) ===
     COMMAND_TABLE[n]` for every entry; the table and every entry are frozen (assignments throw); an entry
     built by the factory from a probe budget **refuses and admits according to that budget** when its
     `execute` runs on a document with an injected `ControlledWritable` (so `entry.budget` and
     `entry.pipeline` are demonstrably the same configuration); the real `COMMAND_TABLE.indexes.budget` is
     the object the enable guard compares (item 6). These are what T-39c's registered state checks.
   - *Spawned boundary* (WU-8, the only check that runs the **built** CLI): a run at the approved ceiling
     `K` and at `K + 1`, under item 10 (same method as `pipeline-admission.test.ts:1108-1150`). It proves
     **only** the boundary of the one counter it observes through the built binary. It does **not** prove
     the other ceilings, the other commands' wiring or the completeness of dispatch; the first is covered
     by the existing `tables`/`envelope` pins, the second by the existing byte fence, the third by (static)
     and (in-process) above. None of these checks is a runtime monitor.
3. **Dark means four absences, each asserted by a test while WU-5…WU-7 are merged:** `COMMAND_TABLE` has no
   `indexes` entry and `resolveCommand('indexes')` is not defined (so the published command list, help and usage cannot name it — the existing byte
   tests `cli-argv.test.ts:68-133`, `cli.test.ts:156-168` already pin those); `DEFAULT_RESOURCE_BUDGETS`
   has exactly the keys `['envelope', 'tables']` with unchanged values (`budget-admission.test.ts:148-149,
   :258`, untouched); no module-level pipeline for `indexes` exists; and `src/cli.ts` does not reference
   the command. WU-5 tests the command through an **injected pipeline**: either
   `createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)` (the existing profile, available today) or a
   controlled `IntegrationPipeline` returning a hand-built integration, exactly as
   `tests/tables-command.test.ts:493-515` does. The `indexes` profile does not exist until WU-6.
4. **WU-6 widens types without touching the shipped defaults.** `BudgetProfile` gains `'indexes'`,
   `ResourceBudget` gains an `IndexesResourceBudget` member (the five `tables` members plus
   `indexColumnCountUpperBound`) and `withResourceBudget` gains its arm, while
   `DEFAULT_RESOURCE_BUDGETS` keeps an **explicitly written two-key type**
   (`{ envelope, tables }`), so it cannot acquire an `indexes` member by inference and its keys and values
   are byte-for-byte what `budget-admission.test.ts:148-149,:258` pin today. Tests and the WU-7 harness
   inject `createPipeline(withResourceBudget({ profile: 'indexes', … }))` with explicit values; the
   test-local literals are labelled non-production and live only in test files.
5. **The approval record (WU-7), specified but not filled.** `docs/calibration/indexes-budget.json`:

   ```text
   { "schema": 1,
     "profile": "indexes",
     "ceilings": { "composedColumnsUpperBound": <n>, "relationColumnCountUpperBound": <n>,
                   "entityFieldOccurrences": <n>, "contentLineOccurrences": <n>,
                   "indexColumnCountUpperBound": <n> },
     "calibration": { "report": "<repository path of the calibration report>",
                      "sha256": "<64 hex digits>" },
     "approval": { "decision": "approved", "approver": "<person>", "date": "<date>",
                   "url": "<URL of the approving review or comment in the WU-7 change>" } }
   ```

   *What identifies what.* The **budget** is identified by `profile` and the five `ceilings`; the **approved
   report version** by `calibration.sha256`, the SHA-256 of the **report file's actual content bytes** as
   stored in the repository (no newline conversion; **not** the path, **not** a Git commit id, **not** a
   serialisation of this JSON). The **approval URL** must point to a statement that names that same
   digest and quotes the five ceilings, so the approval is content-addressed and identifies the approved
   version without a commit id (a commit id cannot be written into the file it is part of). CI cannot
   fetch the URL; it checks only that `approval` is complete and `decision` is `approved`. **This document
   sets no value in the record**, and the record is the only place the approved numbers are written: test
   code carries none.
6. **The enable guard (WU-6 writes it, WU-8 first exercises the registered state).** A pure function
   `indexesEnableViolations({ table, defaults, record, readReportBytes })` over the **imported**
   `COMMAND_TABLE`, `DEFAULT_RESOURCE_BUDGETS` and the parsed record. `ResourceBudget`'s shape is kept; the
   **canonical comparison form** is `{ profile: record.profile, ...record.ceilings }`. If `table.indexes`
   exists it reports a violation unless all of: the record exists, parses, has `schema` 1, `profile`
   `"indexes"`, all five ceilings and a complete `approval` with `decision` `approved`; the report at
   `calibration.report` exists and `sha256(readReportBytes(report))` equals `calibration.sha256`;
   `table.indexes.budget` passes `withResourceBudget` and is deep-equal (`toEqual`) to the canonical form;
   and `defaults.indexes` is the **same object** as `table.indexes.budget` (the entry's `execute` is bound by the one factory of item 1 to the pipeline built from exactly that
   budget, and `resolveCommand('indexes')` returns that same frozen entry, so what the guard compares is
   what the dispatch executes). If `table.indexes` does **not** exist it reports a violation when `defaults.indexes` exists (no
   default before registration). A missing, unreadable, unapproved or mismatching record therefore fails
   closed. The production assertion calls it with the real imports in every CI run from WU-6, where it
   passes because nothing is registered.
7. **Both states are tested** (T-39c; these are **in-process, static checks**, not spawned runs): allowed —
   (i) not registered, no default, record absent; (ii) not registered, record present (WU-7 merged, WU-8
   not yet); (iii) registered, default deep-equal to the canonical form of the record, same object, digest
   matching; rejected — (iv) registered, record absent; (v) registered, record `decision` not `approved`;
   (vi) registered, digest mismatch (report bytes changed); (vii) registered, default differing in any
   ceiling or in `profile`; (viii) registered, table budget a copy (`!==` the default); (ix) default
   present, not registered. (i)–(ix) run on injected inputs; the production assertion runs on the real ones.
8. **What is guaranteed by what.** *At construction, at runtime*: a ceiling that is not a positive safe
   integer, a missing or extra member, an unknown profile (module load fails). *Guaranteed by CI* (the
   **configuration is internally consistent**): registration without a complete approved record, a record
   whose report digest or values disagree with the code, a default before registration, a dispatch that
   bypasses the table, and — spawned, item 10 — that the budget in force at `K`/`K + 1` is the recorded one.
   *Guaranteed only by humans* (the **approval is independent and the change scope is right**): that the
   approver is not the WU-8 author, that the approving statement exists and names the digest and values, and
   that the WU-8 change did not touch the record or the report. A same-change edit of both the record and
   the constants passes every automated check, and an unapproved positive value cannot be rejected by
   numeric validation. Protecting `docs/calibration/` with a required independent reviewer (e.g.
   CODEOWNERS) is a repository-setting decision that this document **recommends but does not make**.
9. **One rule for WU-7 and WU-8, no exception.** WU-7 is its **own** change: the calibration report and the
   record are reviewed, approved by someone other than the WU-8 author, and **merged into `main` first**.
   WU-8 starts from that merged state, must **not modify** the record or the report (its diff is checked in
   review for exactly that), and reads the approved values from the record. There is **no** variant in which
   WU-7 and WU-8 share a pull request. No intermediate merge exposes the command: WU-5, WU-6 and WU-7 add no
   table entry, no default budget, no help text and no dispatch, and WU-5 and WU-6 may be reviewed as one
   **dark** unit (no registration).
10. **The `K` / `K + 1` boundary probe is a conditional requirement, not an assumption.** A spawned run at
    a numeric value does not necessarily reach the new counter: the read limits (`maxBytes` 67,108,864,
    `maxLines` 2,000,000, `maxLineLength` 4,194,304 code units), the pre-scan ceilings
    (`entityFieldOccurrences` 500,000, `contentLineOccurrences` 1,000,000) and the other post-scan counters
    are all checked **before** it (`src/pipeline.ts:108-129`, `admission.ts:362-381,399-410`). Each
    observation costs at least one byte (a comma), so **an observation `K` can only be produced by a
    document of at least about `K` bytes: a candidate `K` close to or above 64 MiB cannot be tested by a
    spawned run and must not be approved.**
    - **WU-6** (no product ceiling exists): small injected budgets, exact admit/refuse, and the structure
      checks of items 2-3 and 6-7; **no spawned test depends on an undecided value**.
    - **WU-7** (the candidate `K` exists): for each candidate record, in the calibration report, (a) the
      generation recipe of a document with observation exactly `K` and one with `K + 1`; (b) each
      observation **computed independently** from the recipe (the sum over occurrences of `1 + commas`) and
      checked against the measured figure; (c) the proof that each document satisfies the earlier limits:
      size `<=` `maxBytes`, lines `<=` `maxLines`, every line `<=` `maxLineLength` (so a large `K` needs
      several `IndexInfo` lines), `contentLineOccurrences <= 1,000,000`, `entityFieldOccurrences <=
      500,000`, and `composedColumnsUpperBound`/`relationColumnCountUpperBound` below their ceilings;
      (d) the CI cost of the two runs (wall time, peak memory, bytes written) is recorded and found
      acceptable. In WU-7 each run is the **dark runner called from a separate process** (a small script
      that imports `runIndexesCommand` and an injected `createPipeline(withResourceBudget({ profile:
      'indexes', … K … }))`); the public `dist/cli.js` does not know the command yet, and **it is first
      spawned in WU-8**. **A candidate for which (a)-(d) cannot be satisfied is not an approvable value.**
    - **WU-8** (the approved `K`): spawned CLI on the two documents of the report. `K` is **admitted**
      (exit by the read's code, a document, no `E_LIMIT_BUDGET`); `K + 1` is **refused by exactly one
      `E_LIMIT_BUDGET`** whose `details` are `counter: "indexColumnCountUpperBound"`, `observed: K + 1` and
      `ceiling: K`. A refusal by any other counter or by a read limit, or a document that is not refused,
      **fails** the test and is **never** counted as success. If a faithful boundary run cannot be
      produced, the command is **not enabled and WU-8 is not merged**.

**Two separate kinds of test, which must not be conflated** (T-39):

- *Small-budget correctness tests* (WU-6, no calibration): inject tiny ceilings and assert, from
  hand-computed figures, the exact `observed`, the counter name, the order when two counters are exceeded,
  at-ceiling admission (an observation `1` is admitted at the smallest valid ceiling `1`; only observations above `1` can be refused), the measured figures of the table above, and the numeric-fault path (an internal error,
  never a diagnostic). They prove the mechanism and prove nothing about any real ceiling.
- *Empirical calibration* (WU-7, separately authorised): generated index-heavy inputs (one huge column
  list, very many index lines, many entities, a legacy-heavy variant) run through the real candidate
  command (`runIndexesCommand`, the real Phase A/B and writer) with injected budgets, measuring peak heap, RSS and output bytes, each measured run being the dark runner in its **own process** (never `dist/cli.js`, which is first spawned in WU-8), producing a **recorded**
  calibration and a proposed ceiling. The ceiling is operational policy, not a memory bound, and its
  approval is a separate decision (D-5). **No ceiling value is chosen by this document.** Renderer
  and encoder stress tests (T-25) are independent of any budget: they feed a hand-built envelope straight
  to `encodeJson` / the renderer, bypassing the pipeline.

**Existing commands unchanged.** The `tables` and `envelope` profiles, their ceilings and their refusal
behaviour are not touched by any unit; `indexes` is a new profile (D-5b is the only route to change an
existing one).

### 10.3 Broken pipe and output-generation failure

Inherited, not redesigned; the complete event and precedence tables are §9.2 (A and B). Phase A decides
the exit code before the first byte; the projection and the renderer run in the Phase B factory as a lazy
generator consumed in bounded chunks; stdout `EPIPE` closes quietly with the read's exit code **and the
diagnostic lines are still written to stderr**; any other stdout write error → `74`; a throw from the
factory, the iterator or the projection → `70`; a throw from the stderr line source → `70` even when
stdout ended in `EPIPE`; a stderr transport failure changes no exit code. Error messages are discarded and
only `error.code` is printed (`src/io/stdout.ts:120-126`).

## 11. Test and acceptance matrix

The suite follows `docs/test-strategy.md` §13.1's `tables`-family template and its rules: synthetic
fixtures only, each registered with its own exact-path `.gitignore` negation; tests stage a disposable
copy through `tests/helpers/stage.ts` and never open `tests/fixtures/**` directly; goldens are derived
independently from the specification and fixture evidence (`docs/json-golden-provenance.md`), never
copied from serializer output; no inline snapshots, no `vitest -u`; T1–T9 assertion rules; G-7
immutability for the new command; G-10 byte fence for `inspect`/`validate` unchanged; G-11 for the new
counter; deterministic (`TZ=UTC LC_ALL=C`).

### 11.1 Existing evidence that can be reused

| Fixture | Index content | Serves rows |
|---|---|---|
| `fmt-01` | `IndexInfo` flags `1` (two columns) and `0`; CRLF + BOM; second entity | T-01 (`orders_ix1`), T-03, T-05 |
| `val-02` | two canonical indexes: multi-column in one quoted element, flags `1` and `2`, option text `UNIQUE`, empty option | T-02, T-03, T-04a, T-14, T-28 |
| `fmt-02` | `FORMAT:19`, only legacy `Index` (observed), `S_LEGACY_KEY` + `V_INDEX_LEGACY_ONLY` | T-08, T-14, T-17, T-28 |
| `sem-04` | `FORMAT:21`, only legacy `Index`, two columns (`compatibility` role) | T-09, T-17 |
| `fmt-03` / `fmt-05` | canonical under absent / `99` FORMAT (`primarySource: legacy`, canonical `compatibility`) | T-10 |
| `fmt-04` | `FORMAT:20`, **no** index keys: an entity with no record and `primarySource: "legacy"` | T-06, T-10 (`primarySource` only) |
| `txt-01` | three entities (one with no index), two views, hand-checkable multi-object listing | T-05, T-06, T-07, T-14, T-15, T-16, T-28 |
| `sem-05` (subtype `unknown_membership`), `sem-06` (views), `sem-08` (two objects named `twin`) | selection arms and views/subtypes | T-07 (`sem-05`, `sem-06`), T-18; `sem-08` also T-33a (error-severity diagnostic, exit `0`) |
| inline cases already in unit tests | `IndexOption` addressable, unrecognised payload, flag outside `0`–`2`, both spellings, no referential validation (`tests/schema-indexinfo.test.ts:89-99`, `:138-165`, `:181-189`; `tests/semantic-indexes.test.ts:95-118`) | decoder facts only; **not** command evidence |

Confirmed gaps (no committed fixture and no golden): `IndexOption`; unrecognised legacy payload; flag
outside `0`–`2`; canonical and legacy on one entity; short, long or trailing-empty `IndexInfo`; index
keys inside `[View]`/`[Subtype]` (covered by the proposed `idx-05`); hostile index/column names; duplicate index names; legacy `Index` +
`IndexOption` together under `FORMAT:19`.

### 11.2 Matrix

**Reading the table.** "Inline" means a staged, disposable, generated synthetic document (the existing
`generated`/`injected` pattern: a per-test helper writes a `.a5er` into an OS temp directory, which can be
spawned or passed to the in-process seam; nothing is committed). Fixture ids are the proposals of §11.3.
Every expectation is derived from the fixture text and the specification, never from the output. The
**Owner** column names the work unit at which that facet is first accepted, using only evidence that
exists at that unit (§14); a row with several owners is checked once per facet, with the means available
there: **JSON** = in-process projection and encoder, **text** = the renderer, **seam** = `runIndexesCommand`
with an injected pipeline and an injected `ControlledWritable` (dark), **CLI** = the spawned, registered
command. Linux-only tests are marked and are distinct from portable ones. Real-pipe tests are not
acceptance evidence for failure semantics (one existing real-pipe test, R-1 of `tests/cli-tables-io.test.ts`,
failed once in a full run during r2 validation, passed 3/3 in isolation and in a rerun, and the cause is
**not established**); the deterministic injected tests are.

| ID | Case | Evidence / fixture | Assertion (exact) | Owner |
|---|---|---|---|---|
| T-01 | canonical single-column | `fmt-01` (`orders_ix1`) | one row, `IndexInfo`/`primary`, column `user_id`, JSON `columns.length == 1` | WU-2 JSON · WU-4 text |
| T-02 | canonical multi-column, comma inside one quoted element | `val-02` | two column names, **not** three fragments; declared order | WU-2 · WU-4 |
| T-03 | uniqueness `0`, `1`, `2` | `fmt-01` (`orders_ix1` flag 0, `users_ix1` flag 1), `val-02` (`users_ix1` 1, `users_ix2` 2) | text `non-unique` / `unique` / `unique-constraint`; JSON `uniqueness.value` and `uniquenessToken` | WU-2 · WU-4 |
| T-04a | option text | `val-02` (`UNIQUE`, `""`) | text shows `UNIQUE` and `""`; JSON `option.value` and `option.raw` (the quoted element) | WU-2 · WU-4 |
| T-04b | absent option | `idx-03` lines 10 (`IndexInfo="ix_two",1`, two elements) and 14 (`IndexInfo="ix_noopt",1,"c1"`, three elements) | text `-`; JSON `option` `origin: "defaulted"`, `raw: ""`, `span: null`; `elementsSeen` 2 and 3 | WU-3 · WU-4 |
| T-05 | file order across entities | `fmt-01`, `txt-01` | rows follow section order, then line order | WU-2 · WU-4 |
| T-06 | entity without records | `txt-01` (`audit_log`), `fmt-04` | whole-diagram: no row, `# no records: entities in sections …`; JSON: entity present with three empty arrays; selected: `# indexes: 0`, exit `0` | WU-2 · WU-4 · WU-5 (exit) |
| T-07 | views and subtypes ineligible | `txt-01`, `sem-05`, `sem-06` | not listed; `# omitted:` counts and JSON `objects` agree with `inspect` | WU-2 · WU-4 |
| T-08 | legacy, `FORMAT:19` | `fmt-02` | `Index`/`primary`; `degraded`; `S_LEGACY_KEY` + `V_INDEX_LEGACY_ONLY` relayed | WU-2 · WU-4 |
| T-09 | legacy under `FORMAT:21` | `sem-04` | `Index`/`compatibility`, two columns in order; same two diagnostics | WU-2 · WU-4 |
| T-10 | profile rows | `fmt-03`, `fmt-05` (roles and `primarySource`); `fmt-04` (`primarySource` only: no record, so no role) | `primarySource` and `role` per row of §6.4 | WU-2 · WU-4 |
| T-11a | canonical + legacy `Index` on one entity (mixed spellings) | inline (the `idx-01` bytes of §11.3), or `idx-01` if D-10a | both lists whole, no merge or dedupe, `# both sources:`, `withBothSources` counts it, **no** `V_INDEX_LEGACY_ONLY`, `S_LEGACY_KEY` per legacy line | WU-2 · WU-4 · WU-8 |
| T-11b | canonical + `IndexOption` **only** (case e of §6.3) | inline, independent of T-11a | `withBothSources` counts it; `S_LEGACY_KEY` only; status `ok`; no `V_INDEX_LEGACY_ONLY` | WU-2 · WU-4 |
| T-12a | `IndexOption` rows | `idx-02` | own row, payload is the **raw** text (quotes included if written), never attached to an `Index` | WU-3 · WU-4 |
| T-12b | `IndexOption`-only entity inside a degraded document | `idx-02` entity `ent_b` | selecting `ent_b` lists its `IndexOption` row and **no definition**; there is **no** `V_INDEX_LEGACY_ONLY` whose `details.object` is `ent_b`; the document status stays **`degraded`** and the diagnostics are unchanged by the selection, because `ent_a` and `ent_c` (legacy-only) carry the warnings | WU-3 · WU-4 |
| T-12c | `IndexOption`-only entity alone | inline: a document holding only that entity (`FORMAT:19` and `FORMAT:21`) | status **`ok`**; `S_LEGACY_KEY` ×1 (info); no `V_INDEX_LEGACY_ONLY` | WU-2 |
| T-13 | `FORMAT:19` `Index` + `IndexOption` | `idx-02` | `V_INDEX_LEGACY_ONLY` once **per object that has an `Index` and no `IndexInfo`** (`ent_a`, `ent_c`; not per line, not `ent_b`) | WU-3 |
| T-14 | whole-output text oracles | **every registered fixture** (`idx-02`…`idx-06`, and `idx-01` under D-10a), the existing `val-02`, `fmt-02`, `txt-01` used by this suite, and the inline `idx-01` document | one complete hand-authored block per fixture, **all lines** (status, table, every note, the three legend lines, `# unsupported:`, `# diagnostics:` with its group lines, `# completeness:`), in `tests/helpers/indexes-text-expectations.ts`, derived from the fixture text and §7, never from the renderer; the blocks of §7.6 A, B, C are three of them | WU-4 |
| T-15 | selection by exact name | `txt-01` | one entity listed; `# object:` line; JSON `selection`, one entity | WU-2 · WU-4 |
| T-16 | selection is case-sensitive | `txt-01` (`USERS`) | exit `4`, stdout empty | WU-5 seam · WU-8 CLI |
| T-17 | `V_INDEX_LEGACY_ONLY` relayed, not duplicated | `fmt-02`, `sem-04` | same code multiset as `inspect` for the same bytes (T2 `assertCodes`) | WU-2 |
| T-18 | selection failures | `txt-01`, `sem-05`, `sem-06`, `sem-08` | no match, view, subtype, ambiguous: exit `4`, **empty stdout in both formats**, one stderr line each with the §9.2 wording; operand escaped by `quoteArg` | WU-5 seam · WU-8 CLI |
| T-19a | declared-empty `PName` | inline (`PName=""`) | the operand `""` selects it (`# object: entity "" …`, exit `0`); two such objects: `ambiguous`, exit `4` | WU-2 · WU-5 |
| T-19b | absent `PName` | inline | whole-diagram lists the entity (`pname: null`, text `-`) while any operand gives `none`; never selectable | WU-2 · WU-5 |
| T-19c1 | repeated `PName`; escapes — **JSON and selection values** | inline | the **last** `PName` wins; `PName="a\qb"` is selected by the operand `a\qb` and not by `aqb`; the index name written `a\qb` has JSON `name.value` `a'b` and `name.raw` the quoted element, so the two are not interchangeable | WU-2 |
| T-19c2 | the same document — **text display** | inline | the entity name `a\qb` and the index name `a'b` render through the §7.3 rules (a name containing `\` or `'` is quoted only if the rule requires it), one record per line | WU-4 |
| T-19d | operand count (pure function) | the command module's operand function | one file and at most one name; a third operand → `extra operand "<x>"; at most one file and one name are read` (escaped); a missing file → `missing the file operand for indexes`; an empty file operand → `the file operand is empty` | WU-5 |
| T-20a | short / long `IndexInfo`, absent flag, empty list | `idx-03` | `-` for absent values, `""` for a written `""`; `elementsSeen`; `shortIndexInfo`/`longIndexInfo`; no diagnostic | WU-3 · WU-4 |
| T-20b | trailing empty slot (`IndexInfo="ix",1,"a",`) and a list ending in a comma (`"a,"`) | **inline only** | the option/column is `declared` with `raw: ""` **and a real span** (so a golden would violate `json-provenance.test.ts:420-425`); text `""`; `shortIndexInfo`/`longIndexInfo` unchanged; no diagnostic | WU-2 · WU-4 |
| T-21 | flag outside `0`–`2`, absent flag | `idx-03` (canonical), `idx-04` (legacy) | `unrecognised`; canonical `uniquenessToken` kept in JSON; legacy flag only inside `payload`/`raw`; `uniquenessUnknown` counts both | WU-3 · WU-4 |
| T-22a | unrecognised legacy payloads | `idx-04` (one entity per `Index` line, avoiding `S_DUPLICATE_KEY`) | `Index=ix` and `Index==0,a` are `unrecognised`: only the payload is claimed, `legacyUnrecognised` counted; `Index=ix=7,a,b`, `Index=ix=,a`, `Index=ix=0` are **`observed`** (null uniqueness, columns kept / no columns), **not** counted in `legacyUnrecognised` | WU-3 · WU-4 |
| T-22b | repeated `Index` line | inline | both records kept, `S_DUPLICATE_KEY` (warning) relayed, status `degraded` on that alone | WU-2 |
| T-23 | index keys inside `[View]` / `[Subtype]` | registered `idx-05` | not listed; `S_UNKNOWN_KEY`×2, `V_VIEW_COLUMNS_UNKNOWN`×1, `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP`×1 (all `info`, status `ok`); `unsupported` has 3 entries (`unknown-key`×2 with the verbatim key lines, `subtype-membership`×1); `keys` 15 = parsed 13 + `preservedRaw` 2; `objects` 1 / 1 / 1; the real entity's own `IndexInfo` is listed | WU-3 (JSON) · WU-4 (text) |
| T-24a | hostile names, **text** | `idx-06` | quote, backslash, newline, tab, C1, bidi U+202E, `-`, `""`, leading/trailing space, 4 KiB name: escaped by the existing rules, one record per line, no raw control or bidi code point reaches the terminal; `-` renders `"-"` | WU-4 |
| T-24b | hostile names, **JSON bytes** | `idx-06` for U+202E (line 16), U+0085 (line 18), U+200B (line 20), `\Q`, `\\`, `\t`, `\n` (lines 8-14), 4096-character names; **an inline document** for **DEL (U+007F) and U+2028**, which `idx-06` does not contain (an index name `ix` + U+2028 + `del` + U+007F, as in the measured probe) | valid JSON that round-trips exactly; `"`, `\` and C0 escaped; the **C1, zero-width, bidi, DEL and U+2028 code points stay raw bytes** (asserted on the emitted bytes, documenting that JSON is not terminal-safe) | WU-3 (encoder, in-process, `idx-06`) · WU-2 (inline DEL/U+2028) · WU-8 (spawned CLI, both inputs) |
| T-24c | lone surrogate | renderer/encoder unit tests only | a file cannot carry one (an unpaired UTF-16 surrogate is `E_UNDECODABLE`, exit `1`, asserted as the file-level counterpart) | WU-4 · WU-8 |
| T-25a | 200,001-character index name and a 200,001-name column list — **encoder** | a hand-built envelope fed straight to `encodeJson` (no pipeline, no budget, no generated helper) | no emitted chunk reaches 262,144 code units (maximum 262,143); the output equals `JSON.stringify(document, strictReplacer) + "\n"` | WU-2 |
| T-25b | the same — **renderer** | a hand-built envelope fed straight to the text renderer | no padding cost beyond the 48-cell cap; the same chunk bound; no joined row | WU-4 |
| T-25c | the same through the command | `runIndexesCommand` with an injected `createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)` (an existing profile) on a document built by a **per-test inline builder**, not a registered `GENERATED_BUILDERS` entry (registering one would change the catalog counts of §11.3) | exit `0`, output identical to the oracle, within the `tables` ceilings | WU-5 |
| T-26 | duplicate index names; same column twice; index over an undeclared column | inline (the fixture guard forbids the last, `fixtures-content.test.ts:274-283`) | shown as written; no new diagnostic; `diagnostics` equal to `inspect`'s | WU-2 |
| T-27a | ordering, **text** | `idx-01` document (inline) | rows are in ascending `span.startLine` within each entity (lines 11, 12, 13, 14, 15, 16: the file's own interleaving of `IndexInfo`, `IndexOption` and `Index`), entities in section order | WU-4 |
| T-27b | ordering, **JSON** | the same document | the arrays are grouped by source kind and each is in file order: `canonical` lines 11, 12, 13; `legacy` lines 14, 16; `legacyOptions` line 15. **The text and JSON orders are different by design and are not asserted to equal one flat order**; T-31 checks one-to-one agreement instead | WU-2 |
| T-27c | determinism | all of the above | two runs byte-equal in each format; independent of `TZ`, `LC_ALL` and the working directory (the spawned runs use the **same absolute path operand**, because `source.path` echoes the operand) | WU-2 (in-process, JSON) · WU-4 (text) · WU-8 (spawned, two cwds, same absolute path) |
| T-28 | JSON key sets and types | emitted bytes of `val-02`, `fmt-02`, `txt-01` | exact ten-key order, `command == "indexes"`, `contractVersion == "0.1.0"`, `readonly schema?: never` type test, no `undefined` | WU-2 · WU-8 |
| T-29a | shared members vs `inspect` | each existing fixture; same path string, same limits, **the same admission outcome under the profiles in use** | `source`, `limits`, `unsupported`, `diagnostics`, `completeness`, `status` deep-equal (the projection is built from the same integration, so this checks that it neither adds nor drops a member) | WU-2 |
| T-29b | shared members differ when profiles disagree | inline document + injected tiny `indexes` ceilings vs the `envelope` profile | `inspect` and `indexes` envelopes differ in `status`/`source`/`diagnostics`/`completeness`, as §8.1 states | WU-6 |
| T-30 | records deep-equal `inspect` | existing fixtures and inline docs; `idx-*` once registered | `result.entities[i].indexes` deep-equals `inspect`'s `schema.objects[objectIndex].indexes` | WU-2 · WU-3 |
| T-31 | text/JSON agreement (needs the renderer) | every fixture used by T-01…T-24 | for each JSON record exactly one text row; in whole-diagram scope the note counts equal `summary` (a selection prints no `# entities:` note) | WU-4 |
| T-32 | `summary` arithmetic | existing fixtures and inline docs (WU-2); `idx-02`, `idx-03`, `idx-04` (WU-3) | §8.4 identities; `IndexInfo="ix"` alone: `uniquenessUnknown 1`, `shortIndexInfo 1`, `records 1`; `IndexOption` never in `unrecognised`; `objects` sum equals `inspect`'s object count | WU-2 · WU-3 |
| T-33a | exit `0` cases | seam; sem-08 | `ok`, `degraded`, zero entities, zero records, and a `degraded` run that prints a stderr `a5er: error:` line (`sem-08`) all exit `0`; the three `D_*` codes (info/info/warning) never produce exit `1` | WU-5 seam · WU-8 CLI |
| T-33b1 | every fatal code has a framing case | the thirteen `E_*` of `SourceStageCode` | a `Record<FatalCode, 'seam' \| 'spawn' \| 'seam-only'>` over the union type, so a new `E_*` member without a case fails `typecheck`; the three severities `D_*` are asserted non-fatal | WU-5 |
| T-33b2 | fatal framing for **all thirteen**, without reproducing the cause | `runIndexesCommand` with an injected pipeline returning a hand-built failed arm: `{ load: { ok: false, limits, diagnostics: [one or more fatal diagnostics, in order] } }`, the shape `refusedLoad` and `readSource` produce (`src/pipeline.ts:69-86`; **`limits` is a required member**) | **a fatal read relays one or more existing diagnostics, in their existing order, without merging, de-duplicating or adding any**: exit `1`, `status: failed`, `result: null`, the failed framing in both formats, and one `a5er: fatal: <code>: <message>` stderr line **per** fatal diagnostic, none lost and none repeated; for each code including `E_CODEC_UNAVAILABLE`, `E_TRUNCATED_INPUT`, `E_FILE_CHANGED_DURING_READ` and the three `E_LIMIT_*` size codes, which no ordinary run can reproduce. The admission refusal contributes exactly **one** `E_LIMIT_BUDGET` | WU-5 |
| T-33b2b | multiple diagnostics in one failed read | the same injected failed arm carrying `E_TRUNCATED_INPUT` then `E_IO` (a short read followed by a close failure, the existing evidence of `tests/io.test.ts:458-486` and `src/io/read.ts:185-195`), and `E_EMPTY_INPUT` then `E_IO` | stderr is exactly two `a5er: fatal:` lines in that order; JSON `diagnostics` has exactly those two entries in that order (second `details.op` `"close"`); the text `# diagnostics:` note groups them as `fatal 2` with both codes present once each; exit `1`, `status: failed`, `result: null` | WU-5 |
| T-33b3 | fatal conditions reproducible by a **spawned** CLI in the ordinary CI | `E_IO` (absent path, `tests/cli.test.ts:399-420`), `E_EMPTY_INPUT` (zero-byte file), `E_BINARY_INPUT` (`hst-02`), `E_UNDECODABLE` (`enc-04`), `E_UNRECOGNIZED_DOCUMENT` (plain bytes without a header, inline) | the same framing and exit code through the real process; **`E_LIMIT_BUDGET` is not in this row**: its spawned boundary is T-39e and exists only after WU-7; **excluded** because they need a seam or an unreasonable file: `E_TRUNCATED_INPUT`, `E_FILE_CHANGED_DURING_READ`, `E_CODEC_UNAVAILABLE` (needs a Node without full ICU), `E_LIMIT_BYTES` / `E_LIMIT_LINES` / `E_LIMIT_LINE_LENGTH` (64 MiB, 2,000,001 lines, a 4 MiB line); `E_NOT_A_FILE` by FIFO is POSIX-only (T-33b4) | WU-8 |
| T-33b4 | `E_NOT_A_FILE` | spawned CLI on a FIFO; **POSIX only** (`tests/io-fifo.test.ts:133-145`) | exit `1`, failed framing | WU-8 |
| T-33c1 | selection failures and operand arity — **pure and seam** | `runIndexesCommand` with an injected pipeline; the operand-count function | every selection failure of §9.2 → exit `4`, empty stdout, the §9.2 line; the arity cases of T-19d; **no** shared-scanner behaviour | WU-5 |
| T-33c2 | misuse through the shared scanner — **spawned** | the built CLI | exit `2`, empty stdout, `a5er: <message>`, usage, `Run 'a5er --help' for details.` for every misuse case of §5.1 and T-34, because those messages are produced by `src/cli.ts`'s scanner, which exists in `indexes`' form only at WU-8 | WU-8 |
| T-34 | scanner behaviour end to end | the shared scanner, spawned CLI | `--format` before/after operands; `--format` last; conflicting and bad values; `--format --help` is a bad value (the next token is consumed); `=` form; `--`; `--help`/`-h`/`--version`/`-v` as their own token; a misuse returned inside the loop beats a help/version already seen (`tables -x --help` and `tables --help -x`); help over version; `-x` as a name operand; empty file operand; the end-to-end operand-count cases of T-19d | **WU-8** |
| T-35 | fatal read wins over selection | missing file with an operand | exit `1`, failed document emitted, no `4` | WU-5 seam · WU-8 |
| T-36a | stdout `EPIPE`, deterministic | `ControlledWritable` | the read's code (`0` and `1` both); **`D` still written**, no outcome line; for a `degraded` run with an error-severity diagnostic and for a fatal read | WU-5 |
| T-36b | stdout `EPIPE`, real pipe | spawned CLI, reader closes early; POSIX | exit stays the read's code, no stack trace, `D` still on stderr; **supplementary, not acceptance evidence** (see above) | WU-8 |
| T-37a | stdout write failure, deterministic | `ControlledWritable` (`ENOSPC`, `EIO`, synchronous throw) and early close | `74`; `D` first, then exactly one `WR(<CODE>)` (or `EC`) | WU-5 |
| T-37b | stdout write failure, real | `/dev/full`; **Linux only** | `74`; stderr exactly `a5er: error: cannot write to stdout (ENOSPC)\n` | WU-8 |
| T-38a | Phase A failure — **command wiring** | `runIndexesCommand` with an injected throwing pipeline | `70`, empty stdout, `GEN` only, `process.exitCode`/`onPhaseACode` assigned before the first byte | WU-5 |
| T-38b | projection failure inside the Phase B factory — **command wiring** | injected pipeline returning a real loaded integration whose classification has `decoded.indexes` removed from one entity section (technique of `tests/tables-command.test.ts:488-532`) | `70`, nothing on stdout (the factory throws on first pull), `D` + `GEN`; Phase A reported the read's code first | WU-5 |
| T-38c | iterator factory, iterator acquisition, iterator advancement throw — **writer unit** | `writeOutput` with injected chunk factories (`tests/io-stdout.test.ts`) | `70`; nothing / nothing / the accepted prefix on stdout; `D` + `GEN` in each case (acquisition is not pinned today; add) | WU-5 |
| T-38d | first stdout event wins, late callbacks — **writer unit** | `ControlledWritable` with an iterator that throws on `next()` 2 while write 0's callback is completed later with `ENOSPC`; and a write error on chunk 1 with an iterator that would throw on chunk 2 | rows 1 and 2 of §9.2 B: `70`, `D` + `GEN`, the late write error ignored; `74`, `D` + `WR`, `next()` not called again; later events ignored after `EPIPE`/early close (pinned `:746-810`) | WU-5 |
| T-38e | stderr **generation** failure (line-source factory, `[Symbol.iterator]()`, `next()`) — **writer unit only** | injected line source | `70`, complete stdout, `D`-so-far + `DIAG`; the command's own line source cannot be replaced, so there is no command-wiring variant | WU-5 |
| T-38f | stderr **transport** failure (`EPIPE` and another code; error, close, synchronous throw) — **writer unit** and **command wiring** (injected failing stderr stream) | injected | exit unchanged, no line added, lines already written stay | WU-5 |
| T-38g | combined failures — **writer unit** | `ControlledWritable` and injected line sources: `big` = one 65,536-unit element; `sync-throw` = a stream whose `write()` throws; rows 3, 4, 5a, 5b, 5c, 5d, 6, 7a, 7b, 7c, 7d, 8 of §9.2 B | exactly the exit codes and delivered stderr bytes of §9.2 B, **including 5a (exit `70`, 0 bytes) versus 5b (the read's code, 0 bytes)**, which differ only in whether a second chunk is yielded before the throw ; **factory-throw rows, exact bytes:** 7a → `DIAG`, exit `70`; 7b → `WR(ENOSPC)` then `DIAG`, exit `74`; 7c → `EC` then `DIAG`, exit `74`; 7d → no bytes, exit `74` (the stdout outcome outranks the stderr generation failure in every case) | WU-5 |
| T-38h | one representative per stdout outcome — **command wiring** | `runIndexesCommand` with an injected `ControlledWritable` as `stdout` (`EPIPE`, `ENOSPC`, early close) | the §9.2 A rows through the command (exit, stderr bytes, `D` still written on `EPIPE`) | WU-5 |
| T-39a1 | the measured observation, **directly** | `measure(scan)` on a document built from each row of the §10.2 table (and `idx-01` line 11) | `counters.indexColumnCountUpperBound` equals the hand-computed sum exactly (`5` for `idx-01` line 11, `4` for `"ix",1,"",""`, `5` for `"ix","7,8","a",""`, `2` for `Index=ix=0,`, `4` for the unterminated quote, `5` for each escape case, `1`/`2`/`3` for the one-, two- and three-element records, `12` for the two-`IndexInfo`-plus-two-`Index` entity, `1` for `IndexInfo=`, `Index=ix=0` and `Index=ix`); `IndexOption` and keys in `[View]`/`[Subtype]` contribute `0`; the document is also decoded and each real column count is asserted `<=` its observation (the bound, never equality) | WU-6 |
| T-39a2 | admission with a valid small budget | `createPipeline(withResourceBudget({ profile: 'indexes', … }))` with **test-local** ceilings (every ceiling a positive safe integer; the other four set permissively) | **`observed = 1` documents are admitted at ceiling `1`** (exactly-at-ceiling is admitted; a ceiling of `0` is not a usable budget, so a `1` can never be refused by this counter); **every `observed > 1` document is refused at ceiling `observed − 1`** by exactly one `E_LIMIT_BUDGET` whose `details` are `counter: "indexColumnCountUpperBound"`, `observed` and `ceiling` (all three asserted), exit `1`, `limits` preserved, `unsupported []`, `truncated false`, per-format failure framing; and admitted at ceiling `observed` | WU-6 |
| T-39a3 | precedence and validation | the same injected pipelines | all three post-scan observations are proved comparable before any comparison; when several counters are exceeded the order is composed → relation → index; a ceiling of `0`, a negative, a non-integer or a missing member is rejected **at construction** with `ResourceAdmissionError` (it never becomes `E_LIMIT_BUDGET`); an unprovable figure during a call is an internal `ResourceMeasureError`/`ResourceAdmissionError`, exit `70` with `GEN`, never an `E_LIMIT_BUDGET` | WU-6 |
| T-39b | empirical ceiling calibration | **not a test**: the real candidate command with injected candidate budgets; separately authorised | a recorded measurement of peak heap, RSS and output bytes on generated index-heavy inputs and the approved ceiling; no assertion about memory safety | WU-7 |
| T-39d | boundary-input feasibility for the candidate `K` | **not a test**: the WU-7 report | the recipe, the independently computed observations `K` and `K + 1`, the proof of §10.2 item 10 (c), and the CI cost (d); a candidate that fails is not approvable | WU-7 |
| T-39c | enable guard | `indexesEnableViolations` over injected inputs, and over the real `COMMAND_TABLE`/`DEFAULT_RESOURCE_BUDGETS`/record | the nine allowed/rejected states of §10.2 item 7; the production assertion with the real imports; the `resolveCommand` identity and frozen-entry tests and the budget-wiring test of §10.2 item 2 (the static binding check is T-39f). **In-process and static: no spawned run** | WU-6 (function, its nine states, production assertion while dark) · WU-8 (production assertion with the approved record) |
| T-39e | boundary through the real dispatch | spawned `dist/cli.js` on the two documents of the WU-7 report | `K` admitted; `K + 1` refused by exactly one `E_LIMIT_BUDGET` with `counter`, `observed: K + 1`, `ceiling: K`; any other outcome fails; if the run cannot be produced the command stays disabled | WU-8 |
| T-39f | CLI dispatch binding (static) | `checkCliDispatch` on inline sources and on the real `src/cli.ts` | **PASS:** (1) the canonical form (`import { resolveCommand } from './commands.js'` and `await resolveCommand(name).execute({ … })`); (2) the same code reformatted with line breaks, extra spaces and comments between tokens, plus `// resolveCommand(x).execute(` in a comment and the text `"…resolveCommand(x).execute(…"` in a string and a template; (3) the existing envelope pipeline `createPipeline(DEFAULT_RESOURCE_BUDGETS.envelope)` of `inspect`/`validate`; (4) the real `src/cli.ts` after WU-1 and again after WU-8 (its runtime import set is exactly the rule 1 table, unchanged by WU-8); (5) the rule 1 import set together with the canonical dispatch **and** the envelope pipeline in one file; (6) the existing `import type { … }` declarations from `./json/index.js` and `./validate/index.js`. **FAIL, each independently:** (a) the **same text** `await resolveCommand(name).execute(…)` with the import changed to `from './view-dispatch.js'` — the earlier string check passes this, the token rule fails it (rule 1); (b) a local `function resolveCommand(…)` or `const resolveCommand = …` (rule 2, third occurrence); (c) `import { resolveCommand as pick }` or `import { pickCommand }` with `pick(name).execute(…)` (rules 1-2); (d) a direct `import { runTablesCommand } from './tables-command.js'` used to dispatch (rule 4); (e) the entry bound or rebuilt: `const e = resolveCommand(name); await e.execute(…)`, `await { ...resolveCommand(name), pipeline: p }.execute(…)` (rule 3 and rule 4); (f) a second `.execute(` call (rule 3); (g) `createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)` or any `.indexes` in `cli.ts` (rule 5); (i) **the reviewed counter-example:** the canonical `resolveCommand` import and the `else` branch `process.exitCode = await resolveCommand(name).execute(options)` kept, plus `import { executeView } from './view-dispatch.js'` and `if (name === 'indexes') { process.exitCode = await executeView(options); }` — the five earlier rules accept this file, rule 1 rejects it (unlisted specifier and name); (j) an extra runtime name from an allowed module, e.g. `import { createPipeline, createOtherPipeline } from './pipeline.js'` or `import { serialize, toJsonString, serializeView } from './json/index.js'`; (k) a side-effect-only `import './view-dispatch.js'`; (l) `import * as dispatch from './commands.js'`, `import dispatch from './commands.js'`, `import { resolveCommand as pick } from './commands.js'`, `import { type resolveCommand } …`; (m) `import type { X } from './view-dispatch.js'` (an unlisted type import); (h) a regular-expression literal or an unterminated template (fail closed) | WU-1 · WU-8 |
| T-40 | other commands unaffected | existing `tables`/`columns`/`relations`/`inspect`/`validate` suites | identical bytes and identical refusals under their own profiles | WU-6 · WU-8 |
| T-41 | immutability | `imm-01` style, **both formats**, success and selection-failure | staged file hash and mtime unchanged after `indexes` | WU-8 |
| T-42 | regression baseline preserved | the existing G-10 fence, goldens and expectation entries | the 44 pre-existing fixtures' **88 runs stay byte-identical**: the WU-3 diff shows only additions (`A`) under `tests/fixtures/` and the edits listed in §11.3, no modification (`M`) or deletion of an existing fixture, golden, `cli-expectations` or `TABLE_EXPECTATIONS` entry; with D-10c's freeze, every pre-existing distribution literal keeps its value over `ORIGINAL_CORPUS`, and `ORIGINAL_CORPUS` ∩ new ids = ∅ and `ORIGINAL_CORPUS` ∪ new ids = the registered committed-byte set = the golden directory; the new fixtures add 10 runs (D-10b) or 12 (D-10a) | WU-3 (guards) · WU-8 (spawned byte fence) |
| T-43a | no index text in stderr or diagnostic messages, **diagnostics present** | one inline document that carries file markers `FM_*` in index names, columns and options **and** triggers an `error`-severity diagnostic (two objects with the same `PName`, as `sem-08` does: `V_DUPLICATE_OBJECT_NAME`), so stderr is **not** empty | stderr equals exactly `a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line N)\n` (positive: the line is there); no `FM_*` appears in it, in any `diagnostics[].message`, in any `code`, or in `details` except `details.object` (the entity `PName`), `details.view`, `details.subtype` and `details.key`; `details` values ≤ 200 chars; both formats, exit `0` | WU-2 (JSON) · WU-4 (text) · WU-8 (spawned) |
| T-43b | argv-derived echo is distinguished from file text | the same document, operand `ARGM_x` that matches no object | exit `4`, stdout empty, stderr exactly `a5er: error: no object is named "ARGM_x"\n` (the operand, escaped by `quoteArg`); no `FM_*` file marker appears; the test names this echo as argv text, not as schema text | WU-5 (seam) · WU-8 |
| T-44 | where each marker may and may not appear | the **T-44 document** and oracle of §11.2 (below the table) | the exact present-and-absent path tables for JSON, text and stderr given there | WU-2 (JSON) · WU-4 (text) · WU-8 (spawned, both formats and stderr) |
| T-45a | measurement guard | `tests/budget-measure.test.ts:976-993` | the numeric-leaf count moves from `29` to `30` for every synthetic fixture and **one explicit assertion** names exactly one leaf `counters.indexColumnCountUpperBound` (beside the existing `relationValueLengthSquares` and `relationColumnCountUpperBound` ones) | WU-6 |
| T-45b | profile guards | `tests/budget-admission.test.ts`, `tests/pipeline-admission.test.ts` | new, separate assertions: `withResourceBudget` accepts `'indexes'` with exactly its six members and rejects a missing/extra member and a ceiling `<= 0`; the accepted/rejected profile lists gain `'indexes'` and still reject every existing bad value; the existing `envelope`/`tables` member sets (`:200-222`), exact values (`:148-149`, `:152-197`), freeze/mutation (`:225-259`), `withResourceBudget` contract (`:262-342`) and **the key list `['envelope', 'tables']` (`:258`)** are **untouched** while the command is dark; refusal priority tests prove the previous order | WU-6 |
| T-45c | default-budget guard | `tests/budget-admission.test.ts:258`, `:148-149` style | in the enabling change only: `['envelope', 'indexes', 'tables']`, and `DEFAULT_RESOURCE_BUDGETS.indexes` `toEqual` the canonical form of the record (read from the file, no number in test code). **In-process, no spawn** | WU-8 |
| T-46 | example C end to end | inline `idx-01` bytes of §11.3 | **text**: the complete output block of §7.6 C, every line, byte for byte (the block has no elision); **JSON**: the six records with the fields listed in §11.3, `status degraded`, the four diagnostics (`S_LEGACY_KEY` lines 14, 15, 16; `S_DUPLICATE_KEY` line 16), and `summary` (`records` 3 / 2 / 1, `withBothSources 1`, `withRecords 1`, `withoutRecords 1`, `unrecognised` 3 / 1 / 1 / 1 / 0 for `records` / `uniquenessUnknown` / `legacyUnrecognised` / `shortIndexInfo` / `longIndexInfo`) | WU-2 (JSON, summary, diagnostics) · WU-4 (text) · WU-8 (CLI, both) |

**The T-44 document and oracle.** One inline document with **distinct** synthetic markers, chosen so that
every diagnostic that is expected to fire does fire, and so that a correct preservation of raw text is not
mistaken for a leak (UTF-8 BOM, LF, 32 lines, a final LF; all line numbers below are those of this text):

```text
# A5:ER FORMAT:21

[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"

[Entity]
PName="ENT_M0"
Field="col","COL_M2","Integer","NOT NULL",0,"","",$FFFFFFFF,""
IndexInfo="NAME_M1",1,"COL_M2","OPT_M3\qX"
Index=LEGN_M4=0,COL_M2
IndexOption=IXOP_M5
Position="Main",10,10

[Entity]
PName="ENT_L"
Field="col","COL_M2","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Index=LEGL_M8=0,COL_M2
Position="Main",20,20

[View]
PName="v_m6"
Query="SELECT 1"
IndexInfo="VIEWIX_M6",0,"COL_M2","VIEWOPT_M6"
Position="Main",30,30

[Subtype]
PName="s_m7"
SharedMode=0
CompleteCategory=0
Index=SUBIX_M7=0,COL_M2
Position="Main",40,40
ZOrder=1
```

Measured on the accepted build (`inspect`): status `degraded`, exit `0`; sections 1 `[Manager]`, 2 `ENT_M0`
(header line 6, `PName` line 7), 3 `ENT_L` (`PName` line 15), 4 `v_m6` (line 21), 5 `s_m7` (line 27); records:
`ENT_M0` `canonical[0]` at line 9 (`role primary`), `legacy[0]` at line 10, `legacyOptions[0]` at line 11 (both
`compatibility`), `primarySource canonical`; `ENT_L` `legacy[0]` at line 17. Diagnostics, in integration
order: `S_LEGACY_KEY` 10, 11, 17; **`V_INDEX_LEGACY_ONLY` at line 17, `details.object` `ENT_L` (and none for
`ENT_M0`, because it has a canonical record)**; `V_VIEW_COLUMNS_UNKNOWN` 21; `S_UNKNOWN_KEY` 23 and 30;
`V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` 27. `unsupported`: `unknown-key` (section 4, line 23, raw the `IndexInfo`
line), `subtype-membership` (section 5, line 26, raw `[Subtype]`), `unknown-key` (section 5, line 30, raw the
`Index` line). Completeness: sections 5, keys 21 (parsed 19, `preservedRaw` 2), lines 32. The expected values
are re-derived by counting the lines of the text above, not copied from output.

Paths are given for the **`indexes` envelope** (`E0` = `result.entities[0]` = `ENT_M0`, `E1` =
`result.entities[1]` = `ENT_L`); `inspect` additionally shows `COL_M2` under `fields`, `primaryKey` and
`effectiveColumns`, which the `indexes` envelope does not contain.

| Marker | **Must appear at exactly these JSON paths** | **Must not appear at** |
|---|---|---|
| `NAME_M1` | `E0.indexes.canonical[0].name.value`; `….name.raw` (`"NAME_M1"`, with quotes); `….raw` (the whole line value) | any `legacy`, `legacyOptions`, `unsupported`, `diagnostics`, `E1` |
| `COL_M2` | `E0.indexes.canonical[0].columns[0].value` and `.raw`; `E0.indexes.canonical[0].raw`; `E0.indexes.legacy[0]`: the same **five** paths (`columns[0].value`, `columns[0].raw`, `payload.value`, `payload.raw`, the record `raw`); the same **five** paths under `E1.indexes.legacy[0]` (`columns[0].value`, `columns[0].raw`, `payload.value`, `payload.raw`, and the record `raw`); `unsupported[0].raw` and `unsupported[2].raw` (the view and subtype key lines name it) | `diagnostics`, `legacyOptions`, any `name` |
| `OPT_M3` | **decoded** `OPT_M3'X` only at `E0.indexes.canonical[0].option.value`; **written** `OPT_M3\qX` at `….option.raw` (`"OPT_M3\qX"`, quoted) and `E0.indexes.canonical[0].raw` | `option.value` must **not** contain `\q`; `legacy`, `legacyOptions`, `unsupported`, `diagnostics` |
| `LEGN_M4` | `E0.indexes.legacy[0].name.value` and `.name.raw` (both `LEGN_M4`, no quotes); `….payload.value`, `….payload.raw`, `….raw` (`LEGN_M4=0,COL_M2`) | `canonical`, `legacyOptions`, `E1`, `unsupported`, `diagnostics` |
| `IXOP_M5` | `E0.indexes.legacyOptions[0].payload.value`, `.payload.raw`, `.raw` (all `IXOP_M5`, unquoted as written) | `canonical`, `legacy`, `unsupported`, `diagnostics` |
| `LEGL_M8` | `E1.indexes.legacy[0].name.value`, `.name.raw`, `.payload.value`, `.payload.raw`, `.raw` | `E0`, `unsupported`, `diagnostics` |
| `VIEWIX_M6`, `VIEWOPT_M6` | `unsupported[0].raw` only (`IndexInfo="VIEWIX_M6",0,"COL_M2","VIEWOPT_M6"`, section 4, line 23) | **everywhere in `result`**, `diagnostics` (the message and the details carry `v_m6` and the key name `IndexInfo`, not these) |
| `SUBIX_M7` | `unsupported[2].raw` only (`Index=SUBIX_M7=0,COL_M2`, section 5, line 30) | **everywhere in `result`**, `diagnostics` |
| `ENT_M0` | `E0.pname` (a string, the decoded `PName`) | `diagnostics` (it has no finding) |
| `ENT_L` | `E1.pname`; `diagnostics[3].details.object` (the `V_INDEX_LEGACY_ONLY` finding, line 17, section 3) | `E0`; any `message` |
| `v_m6`, `s_m7` | `diagnostics[].details.view` / `.details.subtype` (JSON only) | the text output, stderr, any `message` |

Spans, derived from the text (not from output): `E0.span` `{sectionIndex 2, startLine 7, endLine 7, keyLine
7}`; `E1.span` `{3, 15, 15, 15}`; `E0.indexes.canonical[0].span` line 9 section 2; `legacy[0]` line 10;
`legacyOptions[0]` line 11; `E1.indexes.legacy[0].span` line 17 section 3; `unsupported[0].span` `{4, 23, 23,
23}`, `unsupported[1].span` `{5, 26, 26, 26}`, `unsupported[2].span` `{5, 30, 30, 30}`;
`diagnostics[3].span` `{3, 17, 17, 17}`.

**Text**: `ENT_M0`, `NAME_M1`, `COL_M2`, `OPT_M3'X` (the decoded form; the written `\q` form **never**),
`LEGN_M4`, `IXOP_M5`, `ENT_L` and `LEGL_M8` appear **only in table rows** (`ENTITY`, `INDEX`, `COLUMNS`,
`TEXT` cells); `VIEWIX_M6`, `VIEWOPT_M6`, `SUBIX_M7` appear **nowhere** (the text prints only the
`# unsupported: 3 (unknown-key 2, subtype-membership 1); kept verbatim, not interpreted` note, complete with its suffix); `v_m6`, `s_m7` appear nowhere (the group
lines print fixed messages and line numbers, never `details`). **stderr** is **empty** and exit is `0`
here, *by design of this document*: the diagnostics that fire are `info` and `warning`, so nothing reaches
stderr; **the stderr no-leak check is T-43a**, whose document carries an `error`-severity diagnostic, so
that stderr is positively non-empty and a leak would be visible.

### 11.3 Proposed new synthetic fixtures, the guard inventory, and what is genuinely registerable

Nothing here is created by this proposal. The inventory below was obtained by **registering the candidate
fixtures in a throwaway scratch copy of the repository and running the whole suite** (goldens there were
generated from the CLI purely to make the guards react, which is *not* how a real golden may be derived;
no repository file was touched). Every edit site and every total below is a measured fact of that
experiment, and the real change must still derive each golden and each hand table independently from the
fixture text (`docs/json-golden-provenance.md`).

**What one registered fixture needs** (the minimum the tests themselves demand): the fixture file with an
exact-file `.gitignore` negation (no wildcard); a registry entry in `tests/helpers/fixture-registry.ts`
(`id` matching `/^[a-z]{3,4}-\d{2}$/`, `purpose`, `specRefs`, `expectation` with status, exit code, **sorted**
code multiset, section/key counts, spans, `sourceFacts` — at least one, `fixtures-content.test.ts:340`;
`field.N.*` and `index.N.M.*` fact paths address the N-th **`[Entity]`**, not a section index); the registry
**order** must equal the id list at `fixtures-content.test.ts:100-151`; an `inspect` golden
(`tool.version` the literal `<package-version>`, `source.path` `<tmp>/<id>.a5er`); an entry in each
per-fixture hand-written table — `tests/helpers/cli-expectations.ts:39` (`expectationFor` throws
`no hand-written CLI expectation`), `tests/helpers/tables-expectations.ts:62` `TABLE_EXPECTATIONS`
(`tests/json-tables-contract.test.ts:741-752` fails with `no hand-derived expectation`) and the page/domain
`review` table at `tests/json-goldens.test.ts:1275-…` (one row per schema-bearing golden; a relation-less
fixture needs **no** row in the relation table at `:1043+`); a row in the provenance inventory
(`docs/json-golden-provenance.md`) with counts re-derivable by `tests/helpers/source-counts.ts`; and, **for
this proposal's own purposes**, a complete hand-authored text oracle for `indexes` in a new
`tests/helpers/indexes-text-expectations.ts` (keyed by id, like `tables-text-expectations.ts`, which no
existing test requires for every fixture) whose whole output — every note and legend line, none elided — is
derived from the fixture text (WU-4, T-14). The construct statement of `test-strategy.md:184-192` is carried,
for all 39 existing fixtures, by the registry `purpose`/`specRefs`; no existing fixture has a file comment
and no test checks one (a comment line would also change comment counts and provenance). Whether `purpose`
satisfies the rule for the new fixtures is **D-10d**, and **no comment line is proposed**. Every `IndexInfo`
and legacy `Index` column must be declared by an `[Entity]` of the same fixture, **also inside a `[View]`
or `[Subtype]`**; the check trims each name, skips empty ones, and compares the **undecoded** text
(`fixtures-content.test.ts:274-294`; a quoted legacy payload would fail it).

**Reproducibility convention.** Every fixture is UTF-8 **with** a BOM (EF BB BF before the first `#`), LF
line endings (no CR), and the exact lines below; "line N" counts the BOM line as line 1. The reference bytes
of each were built in the scratch experiment, and the byte length and SHA-256 are given so that a reviewer
can rebuild the file from the listing and compare digests. Blank lines (including the doubled blank lines
in `idx-02` and `idx-04` and after every `Field`/`IndexInfo` of `idx-06`) are part of the bytes and of every
line number quoted. The expected values in the registry and goldens must still be **derived from these
texts**, not copied from the scratch output.

**`idx-01`** — mixed spellings; **inline under D-10b, registered under D-10a**; the document whose measured
output §7.6 C reproduces. 532 bytes, SHA-256 `e2f02d5c28ab5910e4d9ae554e6002f0074c3a20a48578f5af23e698d7424f56`, no final LF; `PageInfo` line 4, `PName="t_one"` 7, `IndexInfo` 11-13, `Index=` 14,
`IndexOption` 15, `Index=` 16, `Position` 17, `PName="t_two"` 20, `Position` 22.

```text
# A5:ER FORMAT:21

[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"

[Entity]
PName="t_one"
Field="col one","c1","Integer","",,"","",$FFFFFFFF,""
Field="col two","c2","Integer","",,"","",$FFFFFFFF,""
Field="col three","c3","Integer","",,"","",$FFFFFFFF,""
IndexInfo="ix_a",1,"c1,c2","WITH (x=1)"
IndexInfo="ix_b",7,"c3",""
IndexInfo="ix_c",0
Index=ix_old=0,c1
IndexOption=IXOP_MARKER
Index=not-a-known-shape
Position="Main",10,10

[Entity]
PName="t_two"
Field="only","c9","Integer","",,"","",$FFFFFFFF,""
Position="Main",20,20
```

*Measured:* `status degraded`, exit `0`; `S_LEGACY_KEY` (info) at lines 14, 15, 16 and `S_DUPLICATE_KEY`
(warning) at 16 (integration order `S_LEGACY_KEY` 14, 15, `S_DUPLICATE_KEY` 16, `S_LEGACY_KEY` 16), no
`D_BOM_MISSING`, no `V_INDEX_LEGACY_ONLY`; sections 3 (parsed 3), keys 15 (parsed 15), lines 22; records
`t_one`: canonical 11, 12, 13, legacy 14 (`observed`), 16 (`unrecognised`), option 15, `primarySource
canonical`; `t_two`: none. Decoded: line 11 `unique`, columns `c1`,`c2`, option `WITH (x=1)` `declared`; line 12
`uniqueness null`, token `"7"`, option `""` `declared` (raw `"\"\""`); line 13 `non-unique`, `elementsSeen 2`,
option `defaulted`; line 14 `ix_old`, `non-unique`, `c1`; line 15 payload `IXOP_MARKER`; line 16 payload
`not-a-known-shape`. Tallies (declared/defaulted/inferred/positions/page refs): 73 / 7 / 0 / 2 / 2.
`TABLE_EXPECTATIONS`: `(2,7,'entity','t_one',null,3,0,3,null)`, `(3,20,'entity','t_two',null,1,0,1,null)`.
*Why the existing guards pass, except one:* every column is declared; no empty raw has a span; the file has
`^IndexInfo=` **and** `S_LEGACY_KEY`, so `fixtures-content.test.ts:350-353` fails (D-10a).

**`idx-02`** — `FORMAT:19`: a legacy `Index` + `IndexOption`, an `IndexOption`-only entity, an out-of-range
legacy flag. 551 bytes, SHA-256 `cfd5f57bf17041f479e21d458d3c872b95e3a1432b65fdedcdab97f4f1c33aa8`, final LF.

```text
# A5:ER FORMAT:19
# A5:ER ENCODING:UTF8

[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"

[Entity]
PName="ent_a"
Field="col one","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Index=ix1=0,c1
IndexOption="OPT1"
Position="Main",10,10


[Entity]
PName="ent_b"
Field="col two","b1","Integer","NOT NULL",0,"","",$FFFFFFFF,""
IndexOption="OPT2"
Position="Main",20,20


[Entity]
PName="ent_c"
Field="col a","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Field="col b","b","Integer","NOT NULL",1,"","",$FFFFFFFF,""
Index=ix3=7,a,b
Position="Main",30,30
```

*Expected:* `degraded`, exit `0`; `S_LEGACY_KEY` at lines 10, 11, 18, 26 (info) and `V_INDEX_LEGACY_ONLY` at
**10** (`details.object` `ent_a`) and **26** (`ent_c`) — none for `ent_b` (line 16 `PName`, `IndexOption` at
18); sections 4 (parsed 4), keys 15 (parsed 15), lines 27. Records: `ent_a` legacy 10 (`observed`), option 11;
`ent_b` option 18; `ent_c` legacy 26 (`observed`, `uniqueness null`, columns `a`,`b`); `primarySource
legacy`; **every record has `role: "primary"`** — lines 10, 11, 18 and 26 alike (`Index` and `IndexOption` share the single legacy role, `src/schema/indexinfo.ts:215-228`; under `FORMAT:19` that role is `primary`). The inspect golden and the T-14 text oracle (`ROLE` column `primary` on all four rows) carry the same value. Tallies: 76 / 7 / 3 / 3 / 3. Rows:
`(2,8,'entity','ent_a',null,1,0,1,null)`, `(3,16,…'ent_b',null,1,0,1,null)`, `(4,23,…'ent_c',null,2,0,2,null)`.
Page-review row: `[[2,12,'resolved Main@5'],[3,19,…@5],[4,27,…@5]]` (`PageInfo` is line 5 because there are two
header comment lines). *Guards:* `^Index=` present, no `^IndexInfo=`; columns declared; no empty raw with a span.

**`idx-03`** — `FORMAT:21` canonical oddities. 412 bytes, SHA-256 `4f94711cd4c213234110bf3216ef246bfd94a6bded3717c3f4ae87a21229a327`, final LF.

```text
# A5:ER FORMAT:21

[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"

[Entity]
PName="t_odd"
Field="col one","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Field="col two","c2","Integer","NOT NULL",1,"","",$FFFFFFFF,""
IndexInfo="ix_two",1
IndexInfo="ix_five",1,"c1","","extra"
IndexInfo="ix"
IndexInfo="ix_empty",0,"",""
IndexInfo="ix_noopt",1,"c1"
IndexInfo="ix_space",1,"c1, c2",""
Position="Main",10,10
```

*Expected:* `ok`, no diagnostic; sections 2, keys 11, lines 16; records at lines 10-15 with `elementsSeen`
2, 5, 1, 4, 3, 4; `ix_two` (2 elements) and `ix_noopt` (3 elements) have a `defaulted` option (`raw ""`,
`span null`); `ix` has `uniqueness null` and `uniquenessToken null`; `ix_empty` has `columns []` and a
`declared` option `raw "\"\""`; `ix_five` keeps `"extra"` only in the record `raw`; `ix_space`'s second
column is the decoded name ` c2` (leading space). Tallies: 52 / 6 / 1 / 1 / 1. Row `(2,7,'entity','t_odd',null,2,0,2,null)`.
*Guards:* every column declared (the check trims each name); the only empty `raw` values are absent slots
(`span null`, `defaulted`) and a written `""` (`raw` is the two quote characters, with a span, `declared`);
**no** unquoted empty slot exists, which is why the trailing-slot and empty-column shapes are excluded.

**`idx-04`** — `FORMAT:19` legacy oddities, one entity per `Index` line. 749 bytes, SHA-256 `a0a21ec09ef1e69a12d49d1700568ec95c8aff0df7764c4c8af0b5d1a7ab8b8f`, final LF.

```text
# A5:ER FORMAT:19
# A5:ER ENCODING:UTF8

[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"

[Entity]
PName="ent_1"
Field="col a","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""

Field="col b","b","Integer","NOT NULL",1,"","",$FFFFFFFF,""
Index=ix=7,a,b
Position="Main",10,10


[Entity]
PName="ent_2"
Field="col a","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Index=ix=,a
Position="Main",20,20


[Entity]
PName="ent_3"
Field="col a","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Index=ix=0
Position="Main",30,30


[Entity]
PName="ent_4"
Field="col a","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Index=ix
Position="Main",40,40


[Entity]
PName="ent_5"
Field="col a","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""
Index==0,a
Position="Main",50,50
```

*Expected:* `degraded`; `S_LEGACY_KEY` and `V_INDEX_LEGACY_ONLY` at each of lines 12, 19, 26, 33, 40
(ten diagnostics, no `S_DUPLICATE_KEY`); sections 6, keys 22, lines 41; records `ent_1`…`ent_5` at 12, 19,
26, 33, 40: `observed` ×3 (`ix=7,a,b`: `uniqueness null`, columns `a`,`b`; `ix=,a`: `null`, `a`; `ix=0`:
`non-unique`, no columns) and `unrecognised` ×2 (`ix`, `=0,a`: payload only). Tallies: 113 / 11 / 5 / 5 / 5.
Rows `(2,8,…'ent_1',2…)`, `(3,17,…'ent_2',1…)`, `(4,24,…)`, `(5,31,…)`, `(6,38,…)`. *Guards:* `Index==0,a`
passes the column check because `split('=').at(-1)` is `0,a`.

**`idx-05`** — `FORMAT:21`, index keys outside `[Entity]`. 426 bytes, SHA-256 `b9a9e233830fc93bb5310e238b3b5a1c5641b2f037c6b1eb792a497c1a8cdf6d`, no final LF.

```text
# A5:ER FORMAT:21

[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"

[Entity]
PName="t_real"
Field="col one","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""
IndexInfo="t_real_ix",1,"c1","OPT"
Position="Main",10,10

[View]
PName="v_idx"
Query="SELECT c1 FROM t_real"
IndexInfo="v_ix",0,"c1","OPT"
Position="Main",20,20

[Subtype]
PName="s_idx"
SharedMode=0
CompleteCategory=0
Index=s_ix=0,c1
Position="Main",30,30
ZOrder=1
```

*Expected, per section kind:*

| Item | `[View] v_idx` | `[Subtype] s_idx` |
|---|---|---|
| section index; header / `PName` line | 3; 12 / 13 | 4; 18 / 19 |
| the offending key | line 15 `IndexInfo="v_ix",0,"c1","OPT"` | line 22 `Index=s_ix=0,c1` |
| diagnostic | `S_UNKNOWN_KEY` at line 15 (`details.key` `IndexInfo`, `section` `View`) | `S_UNKNOWN_KEY` at line 22 (`key` `Index`, `section` `Subtype`) |
| `unsupported` entry | `unknown-key`, span `{3,15,15,15}`, `raw` the key line verbatim | `unknown-key`, span `{4,22,22,22}`, `raw` the key line verbatim |
| source-counts reason | `15:no-registry-entry:IndexInfo` | `22:no-registry-entry:Index` |
| the object's own finding | `V_VIEW_COLUMNS_UNKNOWN` at 13 | `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` at 19, and the `unsupported` entry `subtype-membership`, span `{4,18,18,18}`, `raw` `[Subtype]` |
| decoded index records | none (`indexes` is absent from a view) | none |

Totals: status `ok`, exit `0`; four diagnostics in the order `V_VIEW_COLUMNS_UNKNOWN` 13, `S_UNKNOWN_KEY` 15,
`V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` 19, `S_UNKNOWN_KEY` 22; `unsupported` 3; sections 4 (parsed 4), keys 15
(parsed **13**, `preservedRaw` **2**), lines 24; the real entity `t_real` has `canonical` record at line 9;
tallies 47 / 3 / 1 / 3 / 3. Rows `(2,7,'entity','t_real',null,1,0,1,null)`,
`(3,13,'view','v_idx',null,null,null,null,'view-columns-not-stored')`, `subtypes: [4]`. The `preserving` entry
is below. *Guards, and the dependence that must be verified independently:* every index column (`c1`) is
declared by the real entity, **including those inside the view and the subtype** (the check covers every
`IndexInfo`/`Index` line, `fixtures-content.test.ts:274-294`); and `fixtures-content.test.ts:398-401` demands
a section header outside `KNOWN_SECTIONS` for `S_UNKNOWN_KEY` — which holds **only because `[Subtype]` is not
in that list** (`:60`; a view-only variant fails). The fixture therefore satisfies that guard by a
**coincidence**, not by design. WU-3 must add an **independent assertion in the new fixture's own tests**
that the fixture contains a `[Subtype]` section and that the subtype key line is the `unknown-key` raw above,
so that a later extension of `KNOWN_SECTIONS` fails loudly on this fixture; it must not edit the existing
guard.

**`idx-06`** — `FORMAT:21`, one entity `t_hostile`, hostile names. 9630 bytes, SHA-256 `73679f74954f9a9d4d63aecb37911347535134268ad50c66a40cd8f68ac894b6`, final LF. The layout is: line 1 BOM
+ `# A5:ER FORMAT:21`; 2 blank; 3 `[Manager]`; 4 `PageInfo="Main",3,"A4Landscape","$FFFFFF"`; 5 blank; 6 `[Entity]`;
7 `PName="t_hostile"`; then 15 `Field` lines, **each followed by one blank line**, at lines 8, 10, …, 36;
then 8 `IndexInfo` lines, **each followed by one blank line**, at lines 38, 40, …, 52; line 54
`Position="Main",10,10`; the file ends with a final LF after line 54. Each `Field` line is
`Field="col","<name>","Integer","NOT NULL",<n>,"","",$FFFFFFFF,""` with `<n>` the 0-based ordinal 0…14.

| Line | `Field` physical name `<name>` (code points) |
|---|---|
| 8, 10, 12, 14 | `a\Qb` (U+0061 U+005C U+0051 U+0062), `a\\b` (a, backslash, backslash, b), `a\tb`, `a\nb` |
| 16, 18, 20 | `rlo` + U+202E + `end`; `nx` + U+0085 + `ln`; `zw` + U+200B + `sp` |
| 22, 24, 26 | `名前カラム` (U+540D U+524D U+30AB U+30E9 U+30E0); `-` (U+002D); ` pad ` (U+0020, `pad`, U+0020) |
| 28 | `n` repeated 4096 times (U+006E) |
| 30, 32, 34, 36 | `pad`; ` pad ` (**a second copy**, as in the reference file; it makes `tables` print an `# effective:` note); the empty string `""`; `plain` |

| Line | `IndexInfo` (flag; columns; option) |
|---|---|
| 38 | `"ix_escapes\Qand\\slashes"`, 1, `"a\Qb,a\\b,a\tb,a\nb"`, `""` |
| 40 | `"ix_controls"` + U+202E U+0085 U+200B, 0, `"rlo`U+202E`end,nx`U+0085`ln,zw`U+200B`sp"`, `""` |
| 42 | `"ix_japanese名前"`, 0, `"名前カラム"`, `""` |
| 44 | `"-"`, 0, `"-"`, `""` |
| 46 | `""` (written-empty name), 0, `""` (empty list), `""` |
| 48 | `" ix_spaced "`, 0, `" pad "` (**no trailing comma**), `""` |
| 50 | `"ix_long"`, 0, `"` + `n`×4096 + `"`, `""` |
| 52 | `"ix_option"`, 0, `"a\Qb,plain"`, `"opt (\qquoted\q) and \\ slash"` |

*Expected:* `ok`, no diagnostic; sections 2, keys 26, lines 54; records at lines 38, 40, 42, 44, 46, 48, 50, 52,
all `canonical`, `elementsSeen 4`; `tables` shows the `# effective:` note (the repeated ` pad ` physical name).
Tallies 203 / 16 / 1 / 1 / 1. Row `(2,7,'entity','t_hostile',null,15,0,15,null)`. The measured first version failed
the provenance guard **only** on a trailing comma (`" pad ,"`), which this reference omits; every other
construct passed. *Not present*, hence not asserted from `idx-06`: DEL (U+007F) and U+2028 (inline, T-24b).

**Fixture count.** Registerable without relaxing any guard: `idx-02`, `idx-03`, `idx-04`, `idx-05`, `idx-06`
= **five (D-10b)**; with `idx-01` and the one relaxation of D-10a = **six**. Inline under D-10b: mixed
spelling, canonical + option-only, the empty-slot family (`IndexInfo="ix",1,"c1",`, `",c1"`, `"c1,,c1"`,
`"c1,"`), DEL/U+2028 names and example C. (Of the empty shapes only a **written** `""` and an **absent** slot
are golden-safe; legacy `Index=ix=0,` folds to `columns: []` and passes.)

**The `preserving` entry that `idx-05` adds** (`tests/json-source-counts.test.ts:185-216`, between `hst-04`
and `txt-04`; the list is of fixtures that preserve a key, today exactly `hst-04`, `txt-04`, `txt-07`):
`{ id: 'idx-05', parsed: 13, preserved: 2, reasons: ['15:no-registry-entry:IndexInfo',
'22:no-registry-entry:Index'] }`. No other candidate preserves a key.

**Complete inventory of fixed counts, lists, tables and distributions** (every site below reacted in the
scratch run; "derived" sites iterate the registry and need nothing). `+5` = D-10b, `+6` = D-10a.

| Guard (file:line) | Today | +5 | +6 | Kind |
|---|---|---|---|---|
| `tests/catalog.test.ts:37` `CATALOG_SIZE` (asserted `:133`); `tests/fixtures-content.test.ts:99` | 51 | 56 | 57 | count |
| `tests/fixtures-content.test.ts:100-151` ordered id list | 51 ids | 5 ids, **in registry order** | 6 | list |
| `tests/budget-measure.test.ts:921`; `tests/schema-coverage.test.ts:597` (synthetic) | 39 | 44 | 45 | count |
| `tests/cli-byte-regression.test.ts:159` (committed-byte fixtures; 2 commands each); `:160-161` set-equal to the golden directory | 44 (**88 runs**) | 49 (**98**) | 50 (**100**) | count; the goldens must exist |
| `tests/json-golden-guards.test.ts:136`; `tests/json-goldens.test.ts:597`, `:1596`; `tests/json-source-counts.test.ts:114` | 44 | 49 | 50 | count (+ `GOLDEN_IDS`) |
| `tests/json-goldens.test.ts:1663-1664` `projected` / `rejected` (derived from each golden's `schema`, then pinned) | 42 / 2 | **47** / 2 | **48** / 2 | count |
| `tests/json-source-counts.test.ts:157-158` `counted` / `fatal` | 42 / 2 | **47** / 2 | **48** / 2 | count |
| `tests/json-source-counts.test.ts:185-216` `preserving` list | 3 entries | 4 (`idx-05`) | 4 | list |
| `tests/json-provenance.test.ts:732`, `:745` `schemaBearing`, `audited` | 42 | 47 | 48 | count |
| `:753-758` `declared` / `defaulted` / total / `inferred` / `keyRaw` | 1380 / 65 / 1445 / 40 / 144 | **1871 / 108 / 1979 / 51 / 161** | **1944 / 115 / 2059 / 51 / 163** | distribution |
| `:761` `rawElements`; `:763` `resolvedPageRefs` (dangling 3, ambiguous 1, domains 1/0 unchanged) | 391; 56 | **450; 69** | **460; 71** | distribution |
| `:779-789` classes A–G and their sum | A16 B462 C879 D8 E10 F4 G1 = 1380 | **A19 B575 C1229 D8 E28 F11 G1 = 1871** | **A19 B595 C1277 D8 E31 F13 G1 = 1944** | distribution |
| `:862` object `positions` (`distinct` 16, `undecoded` 0 unchanged) | 53 | **66** | **68** | distribution |
| `:913` `sharedLines`; `:916-917` `headerClaims` / `rawClaims` | 254; 6 / 2 | **335**; **7** / 2 | **349**; 7 / 2 | distribution |
| `tests/helpers/cli-expectations.ts:39`; `tests/helpers/tables-expectations.ts:62`; `tests/json-goldens.test.ts:1275-…` (the `review` array) page review table; `.gitignore:165-203`; `tests/helpers/fixture-registry.ts` | 44 / 44 / 42 rows / 39 lines / 51 entries | +5 each | +6 | per-fixture entries |
| derived, no edit: `catalog.test.ts:199-200`, `cli-tables-differential.test.ts:223-243`, `json-tables-contract.test.ts:450,833,955,1060`, `cli-byte-regression.test.ts:64-66`, `immutability.test.ts` and `io-fifo.test.ts` (only `inspect`/`validate`), `schema-registry.test.ts:101`, `validate-integration.test.ts:389`, `semantic-partial.test.ts:52`, `syntax.test.ts:520` | — | exercised automatically | same | none |
| prose only: `cli-byte-regression.test.ts:2,5,63`, `json-goldens.test.ts:4-5,50-51,163,414`, `json-tables-contract.test.ts:775,830`, `tests/helpers/*:21,38,61`; `validate-integration.test.ts:380` is `>= 39` | — | optional wording | same | none |
| `docs/test-strategy.md:413,423,506,580`; `docs/json-golden-provenance.md` inventory (one row per golden) | "39"; 44 rows | 44; 49 rows | 45; 50 rows | documentation |

The five-fixture totals are the sum of the per-fixture tallies and were re-derived by arithmetic: `declared`
`1380 + (76+52+113+47+203) = 1871`, `defaulted` `65 + (7+6+11+3+16) = 108`, `inferred` `40 + (3+1+5+1+1) = 51`,
`positions` `53 + (3+1+5+3+1) = 66`, `resolvedPageRefs` `56 + 13 = 69`, `rawElements` `391 + (13×3 + 5×4) = 450`
(three elements per `Position`, four per `PageInfo`); the sixth adds `73 / 7 / 0 / 2 / 2` and `2×3 + 4 = 10`. A
fixture with no `Position` would add nothing to `positions`, `resolvedPageRefs` and `rawElements`, but
`Position` is `required: true` for `[Entity]` (`src/schema/registry.ts:143`), so omitting it adds the
warning `V_MISSING_REQUIRED_KEY` and a `degraded` status (`sem-10`'s shape): not proposed.

**Updating a count versus weakening an assertion.** The count, list, table and distribution rows above
keep their equality form (`toHaveLength(N)`, `toBe(N)`, `toEqual([...])`, set equality) and move by exactly
what the new fixtures contribute, keeping the exhaustive one-to-one comparison between registry,
committed bytes, goldens and `.gitignore`. It would be a **weakening** to replace a literal by `>=`, to drop
an id list, to skip a fixture, to let `expectationFor` default, to relax a marker guard, or to edit an
existing golden, expected diagnostic or expectation entry to make a test pass. The only relaxation in the
whole plan would have been D-10a's one assertion, which was **not adopted** (§13.1): for `S_LEGACY_KEY` it replaces
"`^Index=` and no `^IndexInfo=`" by "`^Index=` or `^IndexOption=`" (`V_INDEX_LEGACY_ONLY` keeps both
original assertions, so "legacy only" still excludes canonical data), measured green with six fixtures.

**Protecting the original corpus and its distributions (D-10c).** The distribution literals are sums over
*all* goldens, so registering a fixture necessarily changes them. The original baseline is protected in
two parts:

1. *Recommended:* introduce a literal `ORIGINAL_CORPUS` (the 44 ids) and evaluate every **existing**
   literal assertion over that subset **unchanged in value** (`declared 1380`, `A16 B462 C879 D8 E10 F4 G1`,
   `positions 53`, `sharedLines 254`, `headerClaims 6`, …), add parallel assertions for the new fixtures
   whose literals are derived **independently** by hand from the new fixture text and
   `tests/helpers/source-counts.ts`, and add reconciliations: `ORIGINAL_CORPUS` and the new ids are
   **disjoint** and their union **equals the registered committed-byte set** (and the golden directory),
   and each sum `all == original + new`. This edits existing test files, so it needs approval.
2. *Alternative:* raise each literal by the independently derived delta in the table above. Smaller diff,
   but the original distribution is no longer separately visible.

Either way the 44 pre-existing fixtures, goldens and expectation entries are **not touched**: the PR for
WU-3 shows only additions (`A`) plus the listed edits, and the 88 pre-existing runs stay byte-identical
(T-42). **Independent coverage of every new fixture:** its independently derived `inspect` golden and
source counts (`tests/helpers/source-counts.ts`), the raw/span/provenance audit, its diagnostics (registry
expectation), the byte-regression run (both commands), the `tables` rows (`TABLE_EXPECTATIONS`), the
complete hand-authored `indexes` text oracle, the JSON projection compared with `inspect`'s records
(T-30) and the `summary` arithmetic (T-32). There are **no** committed goldens for
`tables`/`columns`/`relations` and none is proposed for `indexes`.

Index over a non-existent column stays an inline test: the committed-fixture guard forbids it, and
relaxing that guard is outside this proposal.

## 12. Compatibility and migration impact

### 12.1 What stays byte-identical [PROPOSED claim, to be proved by T-29a, T-40, T-42]

`inspect`, `validate`, `tables`, `columns` and `relations` stdout and exit codes; every committed
golden; `CONTRACT_VERSION` (`0.1.0`) and the `<package-version>` placeholder; the argv grammar of the
existing commands; every existing diagnostic code and message, and the admission decisions of the existing profiles. The one existing surface that changes is the internal measurement: `measure()` gains one numeric leaf for every command (T-45a), which no existing profile compares. The package version is **not** changed
by this proposal or by an implementation PR; a version bump is a separate `pnpm release:prepare`
authorisation.

### 12.2 Shared surfaces an implementation must touch (each is a decision, not a detail)

| Surface | Change | Why it needs approval |
|---|---|---|
| `src/cli.ts` dispatch (`:319`, `:346-356`, `:385-469`) and a new `src/commands.ts` (§10.2) | WU-1: dispatch through the side-effect-free `COMMAND_TABLE`; WU-8: `COMMANDS`, `CliCommand`, USAGE and `--help` (`:69-137`) gain `indexes` | A refactor of the CLI's entry point (behaviour-neutral, proved by the existing suites and the 88-run fence); the help text is user-visible and pinned by tests. |
| The misuse sentence `missing a command (inspect, validate, tables, columns or relations)` (`src/cli.ts:260-265`) and the exit-code block that names `tables, columns or relations` (`:108-111`) | list `indexes`, or leave the sentence stale | Either edits pinned expectations (`tests/cli-argv.test.ts:68-133` `HELP_LINES`/`USAGE_LINES`, `:194-242` byte equality and the misuse sentence; `tests/cli-relations.test.ts:619`; `tests/cli.test.ts:156-168`) or ships an inaccurate message; the Skill (`skills/a5er-cli/SKILL.md:9,87`, `evals/evals.json:105`: "five commands") and the proposals repeat the list. **D-6.** AGENTS.md forbids editing expectations to make a test pass; here the expectation change is a deliberate contract change that must be approved first. |
| `JsonDocument` union and `JsonIndexesCommand` (`src/json/envelope.ts:938-942`) | add a fourth view envelope | Type-level, additive; consumers that switch exhaustively on `command` need a new arm. |
| `selectColumnsObject` | generalise into a neutral selection helper with a per-command eligibility policy | Behaviour-neutral refactor of `columns`; must be proved by the existing `columns` tests unchanged. |
| `jsonIndexes` (+ its three record serialisers) and the five note renderers/helpers of §10.1 | add `export` only (nothing is moved); all are private today | Must be proved by `inspect` byte fence and the `tables` text tests unchanged. |
| `BudgetProfile`, `BudgetCounter`, `DEFAULT_RESOURCE_BUDGETS` | new profile `'indexes'` and one counter (§10.2); the `tables` and `envelope` profiles are **not** touched | Admission policy; the ceiling needs a recorded calibration and its own approval, and the command may not be enabled before it (§10.2 integration gate, D-5). |
| Fixture registry, `.gitignore`, G-8/G-9 and the count, list, distribution and provenance guards of §11.3 | five (D-10b) or six (D-10a) new fixtures | Each new `.a5er` is a registry entry plus an exact-file negation; every fixed count moves by the number of new fixtures. |
| `tests/json-provenance.test.ts` and `tests/json-source-counts.test.ts` corpus-wide literals | freeze the original 44-id corpus and add parallel assertions (recommended) or raise by derived deltas | Edits existing guard files; **D-10c** needs approval. |
| `tests/fixtures-content.test.ts:350-353` | **none: D-10a was not adopted** | The guard stays exactly as it is (§11.3, §13.1). |
| `tests/budget-measure.test.ts:976-993` and `tests/budget-admission.test.ts`, `tests/pipeline-admission.test.ts` | WU-6: leaf count `29 → 30` plus an explicit leaf assertion; new, separate profile assertions; the existing profile members, values and key list untouched while dark. WU-8: key list and pinned approved record | Narrow, additive, independently justified (T-45a/b/c); never loosened. |

### 12.3 Stale statements found while writing this proposal (not fixed here; evidence only)

- `docs/proposals/human-cli.md:3-14` still says `tables` is not implemented and the package is `0.1.2`;
  it never mentions an `indexes` command (§10 of that document outlines only `columns` and `relations`).
- `docs/architecture.md:246`, `:312-319`, `:420`, `:1376-1380` and `docs/test-strategy.md:331`
  describe `indexes` as a flat `ResolvedIndex[]` with an `origin` field and one bundled `Value` for the
  column list. The shipped shape is `{canonical, legacy, legacyOptions, primarySource}` with per-column
  `Value`s and a `role` (§3.2). **This proposal is based on the shipped shape.**
- `src/cli.ts:31-38` (comment) still lists only exit codes `0`–`3` and says some commands are "not part
  of this build"; the help text and `src/io/stdout.ts` are current.

None of these is changed by this branch; correcting them is a separate documentation task.

### 12.4 Consumers

- **Agent Skill / README.** Unchanged. Until `indexes` ships, the only supported way to see indexes is
  `inspect`'s `schema.objects[].indexes`; the Skill must not mention `indexes`. A Skill/README update
  after a shipped, verified release is a separate change (AGENTS.md: document only shipped, verified
  behaviour).
- **JSON consumers** select on `(command, contractVersion)`; a new `command` literal is additive.
- **Existing scripts** that pipe `tables` or `columns` are unaffected.

### 12.5 Risks

| # | Risk | Mitigation |
|---|---|---|
| R-1 | Optional second operand makes `indexes` the only variable-arity command | One explicit arity rule, tested (T-34); A is a strict subset if the approver prefers it |
| R-2 | Text interleaves records by line, JSON groups by source | Stated in §7.4/§8.3; T-31 checks one-to-one agreement |
| R-3 | Readers take `ROLE`/`primarySource` as a statement about the file | Legend line; JSON relays the decoder's own caveat (`src/schema/indexinfo.ts:98-105`) |
| R-4 | Counts in `unrecognised` read as validation findings | They are counts of decoder facts; no diagnostic is added; D-4 decides otherwise |
| R-5 | Option text is file text and may be sensitive; it reaches the JSON in several paths (`value`, `raw`, record `raw`, and `unsupported[].raw` for view/subtype keys), and JSON does not escape bidi/C1 | §7.3, §8.8, D-3: shown verbatim, escaped in text only; never in diagnostic messages or stderr; handling rules and prohibited sinks in §8.8; T-24b, T-43, T-44 |
| R-6 | Resource exposure (F-4 open): index-heavy input amplifies in `classify`, in diagnostics and in output; a column-count bound is not a memory bound | §10.2: a new counter with stated semantics, the integration gate (dark until enabled, no sentinel ceiling can enable), calibration separately authorised, no memory-safety claim |
| R-7 | `indexes` and `inspect` share `JsonIndexes`, so a decoder change moves both | Intended; T-30 catches drift |
| R-8 | Changing misuse/help text edits pinned expectations | D-6; approve first |
| R-9 | The committed-fixture guard forbids an index over a missing column | The case stays inline (T-26) |
| R-10 | Fixture guards (`fixtures-content.test.ts:350-353`, `:398-401`; `json-provenance.test.ts:420-425`; corpus-wide literals) block `idx-01` and the empty-slot goldens (and make `idx-05` depend on `[Subtype]` being outside `KNOWN_SECTIONS`) | §11.3: five registerable fixtures under D-10b (`idx-02`…`idx-06`; six with `idx-01` under D-10a), the rest inline; D-10a/c/d are user decisions |
| R-11 | Selection inherits `columns`' limits (no absent-`PName` selection, no operand starting with `-`) | §5.2 states them; changing them is D-1b and affects `columns` too |
| R-12 | An `IndexOption`-only entity raises no warning | §6.3 case c; shown and counted, no diagnostic (D-4); in a degraded document it has no local finding (T-12b) |
| R-14 | One author can change the approval record and the constants in the same change and pass every automated check | the process control of §10.2 item 8 (record in its own approved change, WU-8 diff must not touch it, CODEOWNERS-style protection recommended and **not** made here); numeric validation cannot reject an unapproved positive value |
| R-13 | An existing real-pipe test failed once in a full run (cause not established) | real-pipe tests are supplementary (T-36b); failure semantics are accepted on deterministic injected tests |

## 13. Decisions (approved) and the authorisations that remain separate

**Record of approval.** The independent design review of this proposal passed (r8, HEAD `b9042ee`), and on
2026-12-02 the user formally approved **every recommended option of D-1…D-11, including the sub-decisions
D-1b, D-5a, D-5b, D-10a/b/c/d**, as written in the table below. A *decision* approves a design choice; it
does **not** authorise implementing any work unit, running the calibration, choosing a ceiling value,
merging, enabling the command or publishing — those stay separate (§13.2). No decision below changes the
specification, the T-series, the work-unit dependencies or the fixture bytes that the review accepted. On 2026-12-02 the user **also formally accepted the design as a whole** (HEAD `8e4606c`), a decision separate from the D-series approvals; it makes WU-0 complete and authorises nothing in §13.2.

### 13.1 Decisions

| ID | Question | **Approved decision** | Alternatives (not adopted) |
|---|---|---|---|
| D-1 | Interface | **B** `indexes <file> [<entity>]` (§5) | A (whole-diagram only, add the operand later); C/D/E rejected (§4) |
| D-1b | The selection rule itself (§5.2): inherit `columns`' limits (empty and absent `PName`, no `--`, `PName` not unescaped), or change them | inherit unchanged, state them, add `indexes` tests | add a `--` terminator, allow selecting an entity by section number, unescape `PName`: each changes the argv grammar and `columns`, so a separate proposal |
| D-2 | A selected view or subtype | exit `4` with a specific message (§9.2) | exit `0` with an empty answer |
| D-3 | Show option / payload text in the default text output and JSON. What is shown differs by source: a canonical `IndexInfo` option is the **decoded** value (element content, unescaped; `raw` is the quoted element); a legacy `IndexOption` or unrecognised `Index` is the **raw payload** (quotes and escapes untouched, no decoding); an absent option is a `defaulted` empty value | yes, as just described; escaped in text only; the confidentiality rules of §8.8 govern where the output may go | omit `TEXT` in text and keep it in JSON only; a `--no-options` style flag (rejected: first boolean option) |
| D-4 | New diagnostics for flag outside `0`–`2`, short/long `IndexInfo`, duplicate names, unknown column, `IndexOption`-only entity | none now; relay existing codes; count in `summary` | additive diagnostic codes with fixtures (G-3), as a separate proposal |
| D-5 | Admission for index columns (§10.2). **D-5a**: a new `indexes` profile (the `tables` ceilings plus `indexColumnCountUpperBound`, compared last); no default budget and no default pipeline exist until WU-8; dark-stage testing and calibration use explicit injected budgets; the dispatch takes its pipeline only from a side-effect-free command table built by one factory from the budget stored beside it, and an enable guard compares that budget with the independently approved, digest-checked record `docs/calibration/indexes-budget.json` (§10.2);  a ceiling chosen **only** after a separately authorised, recorded calibration. **D-5b**: whether the existing shared profiles should ever count index columns | **Approved: D-5a as stated, and D-5b: the existing profiles are not changed.** **The ceiling value itself is NOT decided**: it stays undetermined until a separately authorised WU-7 calibration is recorded and independently approved and merged before WU-8. **No placeholder or uncalibrated ceiling may enable the command** (a `0`/negative sentinel cannot be constructed and a positive placeholder would be a real ceiling, so none exists); D-5b: do not change `tables`/`envelope` implicitly | extend the shared `tables` profile (changes existing refusals; needs its own approval and tests) |
| D-6 | Command list in the misuse sentence and help | extend both, and update the pinned expectations of §12.2 in the same approved change (WU-8) | leave the sentence unchanged |
| D-7 | Show roles per record and per-entity `primarySource` | yes, relayed as decoded | hide roles in text |
| D-8 | Resolve index column names against declared columns | not in this design | a later proposal with its own diagnostic, fixtures and budget |
| D-9 | `contractVersion` | stay `0.1.0` (additive, §8.6) | bump only if any existing envelope must change (separate approval) |
| D-10 | Fixtures and goldens. **D-10a**: register `idx-01` too by relaxing exactly one assertion of `tests/fixtures-content.test.ts:350-353`; six fixtures. **D-10b**: no existing guard is relaxed; five fixtures (`idx-02`…`idx-06`); mixed spelling, canonical + option-only, the empty-slot family and example C are inline. **D-10c**: freeze the original 44-id corpus and add parallel assertions, or raise literals by derived deltas. **D-10d**: whether registry `purpose`/`specRefs` carry the construct statement of `test-strategy.md:184-192` (no comment line) | **Approved: D-10b (five fixtures, no existing guard relaxed); D-10c: freeze the original 44 fixtures (`ORIGINAL_CORPUS`) and add parallel assertions for the new ones; D-10d: the registry `purpose`/`specRefs` are the construct statement.** **D-10a is NOT adopted: no existing guard is relaxed.** | D-10a (rejected); raising the corpus literals by deltas; inline-only tests |
| D-11 | Text order: by line (interleaved) or grouped by source | by line | grouped canonical → legacy → options |

### 13.2 Separate authorisations (none is granted by the approvals above)

*(Formal acceptance of the design as a whole was given on 2026-12-02 and is no longer outstanding; it grants none of the following.)* Implementation of any work unit (each WU needs its own explicit approval) · the calibration run and the choice of a ceiling value ·
every change to the shared surfaces of §12.2 · relaxing or restructuring any existing guard (§11.3, D-10a/c) · enabling the command
(WU-8) · merge into `main` · version bump, tag, npm publication, GitHub Release.

### 13.3 Out of scope: follow-ups from the preceding Agent Skill evaluation

Recorded so that they are not lost and **not** fixed or designed here; no GitHub issue was created for
them. They are Skill / evaluation-quality items, all non-blocking (P2): (1) an agent response that
omitted the exit code; (2) a misreading of a dangling-page diagnostic; (3) conclusions inferred from
index or subtype names without evidence; (4) one evaluation that did not state that stdout was empty;
(5) suggestions to read the raw `.a5er` text as an alternative to the CLI. They must not widen the
design of `indexes`.

## 14. Proposed implementation work units

Each unit is a bounded, independently reviewable change on its own branch and PR, with its own approval;
none starts without an explicit implementation authorisation. **Integration rule (§10.2): `indexes` is
unreachable from `main` — not in `COMMANDS`, help, dispatch or `DEFAULT_RESOURCE_BUDGETS` — until WU-8, and
WU-8 may merge only after WU-6 and WU-7 have.** The chain is strictly linear, so no unit's acceptance refers
to something a later unit creates:

```text
WU-0 → WU-1 → WU-2 → WU-3 → WU-4 → WU-5 → WU-6 → WU-7 → WU-8 → WU-9
```

Every acceptance criterion below uses only evidence that exists at that unit: *existing fixtures* and
*inline documents* from WU-2; the *registered fixtures* from WU-3; the *renderer* from WU-4; the *dark
command module* (in-process seam, injected pipeline and writers) from WU-5; the *`indexes` profile* from
WU-6; the *calibration record* from WU-7; the *registered command* only at WU-8. Test ids are those of
§11.2 and each facet has exactly one owner there.

| Unit | Content | Depends on | Acceptance (owned facets) |
|---|---|---|---|
| WU-0 | Approve this design; decide D-1…D-11 (incl. D-1b, D-5a/b, D-10a/b/c/d) | — | **Done 2026-12-02**: independent design review PASS, D-series approved (§13.1) and the design as a whole formally accepted by the user; no code. Implementation, calibration, ceiling and integration remain separately authorised (§13.2) |
| WU-1 | Behaviour-neutral refactor: the side-effect-free `src/commands.ts` of §10.2 (frozen entries from one `entry(name, run, budget)` factory, `resolveCommand`, no `pipeline` option on `execute`) and `cli.ts` dispatching the view commands through `resolveCommand(name).execute(…)` at one call site (`inspect`/`validate` untouched); neutral object-selection helper (eligibility per command); `export` (only) of `jsonIndexes` + its three serialisers and of the note renderers/helpers listed in §10.1 | WU-0 | all existing suites and the 88-run byte fence unchanged; no golden edit; no emitted byte changes; the table lists exactly `tables`, `columns`, `relations` and **no** `indexes` entry; the static binding check (T-39f, including the exact runtime-import table of §10.2 rule 1) and the in-process identity/wiring tests of §10.2 item 2 |
| WU-2 | Envelope types, the pure projection `src/view/indexes.ts`, the type-level test; `encodeJson` accepts the new envelope type; confirm `startLine == keyLine`. Evidence: existing fixtures and inline documents only | WU-1 | JSON facets, in-process: T-01, T-02, T-03, T-04a, T-05, T-06, T-07, T-08, T-09, T-10, T-11a, T-11b, T-12c, T-15, T-17, T-19a, T-19b, T-19c1, T-20b, T-22b, T-24b, T-25a, T-26, T-27b, T-27c, T-28, T-29a, T-30, T-32, T-43a, T-44, T-46; `contractVersion` `0.1.0`; `readonly schema?: never`. **Not** text, **not** `indexes`-profile behaviour, **not** the registered `idx-*` fixtures, **no** generated helper |
| WU-3 | The registered fixtures per D-10 (`idx-02`…`idx-06`; `idx-01` under D-10a), their registry entries, `.gitignore` negations, independently derived `inspect` goldens, `cli-expectations`, `TABLE_EXPECTATIONS` and page-review entries, provenance rows, every count/list/distribution edit of §11.3 (and D-10c), and the independent `idx-05` assertion | WU-2, D-10 | T-04b, T-12a, T-12b, T-13, T-20a, T-21, T-22a, T-23, T-24b, T-30, T-32, T-42; G-8/G-9, the fixtures-content and provenance guards; the `preserving` entry of `idx-05` |
| WU-4 | The text renderer `src/text/indexes.ts`, `tests/helpers/indexes-text-expectations.ts` (a complete hand-authored block per registered fixture and per inline example) | WU-3 | text facets, with hand-built envelopes or the registered/inline documents: T-01, T-02, T-03, T-04a, T-04b, T-05, T-06, T-07, T-08, T-09, T-10, T-11a, T-11b, T-12a, T-12b, T-14, T-15, T-19c2, T-20a, T-20b, T-21, T-22a, T-23, T-24a, T-24c, T-25b, T-27a, T-27c, T-31, T-43a, T-44, T-46 |
| WU-5 | The dark command module (Phase A/B, operand-count function, writer wiring, failure phases): **required `pipeline` option, no default pipeline, not registered**, reachable only through the in-process seam with an injected `createPipeline(DEFAULT_RESOURCE_BUDGETS.tables)` or a controlled `IntegrationPipeline`; the additional `tests/io-stdout.test.ts` pins of §9.2 | WU-4 | T-06, T-16, T-18, T-19a, T-19b, T-19d, T-25c, T-33a, T-33b1, T-33b2, T-33b2b, T-33c1, T-35, T-36a, T-37a, T-38a, T-38b, T-38c, T-38d, T-38e, T-38f, T-38g, T-38h, T-43b; all portable, **in-process**, with injected pipelines and `ControlledWritable`; the existing commands' suites unchanged; the module is unreachable from the built CLI and `src/cli.ts` does not reference it |
| WU-6 | Admission, dark: `indexColumnCountUpperBound` in `measure`, the `indexes` profile type and `withResourceBudget` arm, the post-scan comparison **last**, `E_LIMIT_BUDGET` for the counter, `indexesEnableViolations` and its production assertion, the approval-record schema. `DEFAULT_RESOURCE_BUDGETS` keeps its explicit two-key type and **no** `indexes` member, no default pipeline. **No spawned test depends on an undecided value** | WU-5 | T-29b, T-39a1, T-39a2, T-39a3, T-39c, T-40, T-45a, T-45b; the `tables`/`envelope` profiles and `DEFAULT_RESOURCE_BUDGETS` byte-for-byte unchanged; the production assertion passes because nothing is registered |
| WU-7 | **Calibration and ceiling approval — separately authorised, its own change.** Run the empirical calibration against the real candidate command (`runIndexesCommand`) with injected candidate budgets; verify the `K`/`K + 1` boundary inputs (§10.2 item 10); merge **the calibration report and `docs/calibration/indexes-budget.json`** after review and approval by someone other than the WU-8 author, **into `main` before WU-8 starts**. No `src/` or test change | WU-6 | T-39b, T-39d: a recorded calibration, the report digest in the record equal to the SHA-256 of the report's content bytes, an approval statement naming the digest and the five ceilings; operational policy, not a memory bound; issue #27 updated by its owner and **not** closed by this work |
| WU-8 | **Enable, one change, after WU-7 is merged:** the `indexes` table entry (`entry('indexes', runIndexesCommand, DEFAULT_RESOURCE_BUDGETS.indexes)`), `DEFAULT_RESOURCE_BUDGETS.indexes` with the values **read from the merged record** (canonical form `{ profile, ...ceilings }`), `COMMANDS`/help/USAGE/misuse sentence (D-6), the pinned expectations of §12.2; the diff must **not** touch the record or the report | WU-6, WU-7 | T-11a, T-16, T-18, T-24b, T-24c, T-27c, T-28, T-33a, T-33b3, T-33b4, T-33c2, T-34, T-35, T-36b, T-37b, T-39c, T-39e, T-40, T-41, T-42, T-43a, T-43b, T-44, T-45c, T-46. **In-process / static** (no spawn): T-39c, T-39f (re-run on the published `src/cli.ts`, which must still satisfy every rule with an **unchanged** runtime-import table), T-45c. **Spawned**, both formats where the row says so: the CLI-facet rows (T-39e, T-33a, T-33b3, T-33b4, T-33c2, T-34, T-36b, T-37b …). `build`, `typecheck`, `lint`, `format:check`, `test` green on the full CI matrix. If the `K`/`K + 1` run cannot be produced, WU-8 is not merged. **No earlier merge makes `indexes` reachable** |
| WU-9 | README, help examples, `docs/architecture.md` / `test-strategy.md` / `human-cli.md` corrections, Agent Skill update | a verified, released `indexes` | documents only shipped, verified behaviour; separate PR |

In every plan the order is fixed: **WU-7 is approved and merged first, WU-8 afterwards and in its own
change**; WU-5 and WU-6 may be reviewed as **one dark unit** (it adds no registration and no default, so it
exposes nothing). There is **no** variant in which WU-7 and WU-8 share a pull request, and any plan that
exposes the command with the gate missing, partial or uncalibrated is outside this design.

Implementation must not be started, and no unit above is authorised, by merging or approving this
document.
