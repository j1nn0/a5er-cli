# Proposal — `a5er indexes`: a human-friendly view of index definitions

## 1. Status and baseline

> **Status: draft design proposal. Not implemented. No syntax, output shape, exit code or budget is approved.**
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
| **[OPEN]** | Unresolved; listed in §13.1 for a decision. |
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
| A `[Subtype]` registers no index key: the key is an unknown key there. (The format document says nothing about `[Subtype]` and `Index`.) | [IMPL] | `src/schema/registry.ts:223-229` |

### 3.2 What the accepted code already does with indexes

All of it is **[SHIPPED]**; citations are `file:line` at the baseline.

| Topic | Behaviour | Where |
|---|---|---|
| Decoders | One file decodes all three spellings: `decodeIndexInfo`, `decodeLegacyIndex`, `decodeIndexOption`, assembled by `indexesOf` into `DecodedIndexes {canonical[], legacy[], legacyOptions[], primarySource}`. | `src/schema/indexinfo.ts:142-230` |
| Canonical record | `name` (`Value<string>`), `uniqueness` (`'non-unique' \| 'unique' \| 'unique-constraint' \| null`), `uniquenessToken` (the flag text, kept next to a `null`), `columns` (`Value<string>[]` in declared order), `option` (`Value<string>`, DDL text, never parsed), `elementsSeen`, `raw`, `span`. | `src/schema/indexinfo.ts:37-59` |
| Legacy record | `shape: 'observed' \| 'unrecognised'`, nullable `name`/`uniqueness`, `columns`, always-present `payload`, `raw`, `span`. `observed` means the payload matched `<name>=<flag>,<cols…>` with a non-empty name; otherwise only `payload` is claimed. There is no `uniquenessToken`: an out-of-range legacy flag survives only inside `payload`/`raw`. | `src/schema/indexinfo.ts:64-78`, `:171-196` |
| `IndexOption` | `shape: 'undocumented'`, `payload`, `raw`, `span`; nothing is decoded and no link to an `Index` record is inferred. | `src/schema/indexinfo.ts:81-91`, `:199-206` |
| Missing / malformed elements | Decoders are **total**: there is no failure arm. An absent element 1 or 4 is an empty `defaulted` value, an absent flag or one that is not `0`, `1` or `2` is `uniqueness: null`, an absent or empty column list is `[]`; fewer than four elements raises no diagnostic (`elementsSeen < 4` is the only evidence); elements beyond four are kept only in `raw` (`elementsSeen > 4`). A trailing empty slot (`"ix",1,"a",`) is `declared` with `raw: ''`, **not** `defaulted`, because `decodeIndexInfo` ignores `trailingElementsOmitted` (unlike `src/schema/field.ts:220-233`). | `src/schema/indexinfo.ts:136-162` |
| Profiles and roles | Both spellings are decoded under **every** profile. `FORMAT:21` → `primarySource: 'canonical'`, canonical `role: 'primary'`, legacy `role: 'compatibility'`; `FORMAT:19`, `20`, absent, `99` → `primarySource: 'legacy'` with the roles swapped. `primarySource` is the *profile's* preference, not a statement about the file. The absent/`99`/future row is this project's assumption, not specification. | `src/schema/profiles.ts:52-86`, `src/schema/indexinfo.ts:94-107`, `:215-230`; `tests/json-contract.test.ts:2055-2096` |
| Carrier | Only `[Entity]` registers the three keys (`ENTITY_KEYS`); `[View]` and `[Subtype]` do not, so an index key there is `S_UNKNOWN_KEY` plus a preserved `unknown-key` entry in `unsupported`, and the section's `indexes` is empty. | `src/schema/registry.ts:137-160`, `:193-229`, `:300-304` |
| Diagnostics | `S_LEGACY_KEY` (info, per `Index`/`IndexOption` key) and `V_INDEX_LEGACY_ONLY` (warning, **one per object** whose only index data is legacy, span = first legacy line; rule is deliberately profile-free). `S_COMPLEX_UNTERMINATED_QUOTE` can reach a broken `IndexInfo`. No index arity, flag, duplicate-name or column-existence diagnostic exists, and the `V_*` set is a closed enum. | `src/diagnostics/diagnostic.ts:283-286`, `:313-316`; `src/semantic/indexes.ts:48-76`; `src/semantic/partial.ts:217-229` |
| Coexistence | When canonical and legacy records coexist on one object nothing is compared, reconciled or reported; both lists stay whole. | `src/semantic/indexes.ts:59-60`; `tests/semantic-indexes.test.ts:74-81`; `tests/schema-profiles.test.ts:23-35` |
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
| Match rule | exact and case-sensitive on decoded `PName` · case-insensitive · prefix/glob | `columns` is exact and case-sensitive (`src/view/columns.ts:73-89`); the file operand is an argv token and the project refuses fuzzy matching. Exact keeps one rule across commands. |
| Eligible objects | entity only · entity + view · entity + view + subtype | Only entities carry index records: the format says so for views [DOC] and the registry registers the keys only in `[Entity]` [IMPL] (`src/schema/registry.ts:137-160`, `:193-229`). A name that matches a view or subtype is a *different failure* from "no such name" and deserves its own message (the `columns` subtype arm is the precedent). |
| Selection of a view/subtype | exit `4` with a specific message · exit `0` with an empty answer | A view "has no indexes" is a statement about the *format*, not about this file; exit `0` with an empty list would read as a complete negative for an object that cannot be answered. |
| Failure channel | exit `4`, empty stdout, one escaped stderr line · a diagnostic in the envelope | `columns` precedent: selection failure is not a diagnostic (`src/columns-command.ts:131-144`). |

## 5. Recommended interface [PROPOSED]

**Alternative B**, with exact selection and the `columns` failure semantics.

```text
a5er indexes [--format text|json] <file> [<entity>]
```

- `a5er indexes <file>` lists every `[Entity]`'s index records, in file order.
- `a5er indexes <file> <entity>` lists one entity. The operand is matched **exactly and
  case-sensitively** against the decoded `PName` using the same rule as `columns`
  (`selectColumnsObject`); the empty string is an operand like any other and matches nothing.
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

**Cost of B [OPEN → D-1]:** the optional operand makes `indexes` the only command with a variable
operand count, so its misuse messages differ in wording from `columns`; and if the project prefers to
ship the smallest possible first increment, A is a strict subset of B (adding the operand later is
additive). §13 asks the approver to choose.

### 5.1 Argument errors (all exit `2`, stdout empty, stderr `a5er: <message>` + usage) [PROPOSED]

| Case | Message |
|---|---|
| no file operand | `missing the file operand for indexes` |
| empty file operand | `the file operand is empty` (existing) |
| third operand | `extra operand "<x>"; at most one file and one name are read` (`<x>` escaped with `quoteArg`) |
| unknown option / `--format` problems | existing wording, unchanged |

The existing sentences that enumerate commands (`missing a command (inspect, validate, tables,
columns or relations)`, the help text) must be extended to name `indexes`; see §12.2 for why that is a
decision, not a detail.

## 6. Index semantics and compatibility

This section states **what each record means to `a5er indexes`**. It adds no decoding rule: every
field below is already produced by the decoder (§3.2). Each rule is tagged by origin.

### 6.1 Canonical `IndexInfo` records

| Element | Meaning shown | Missing / malformed | Origin |
|---|---|---|---|
| name | the index name, escaped for display (§7.3) | element absent → `defaulted` empty value, shown as `-`; present but `""` → declared empty, shown as `""`. Neither raises a diagnostic. | [SHIPPED] decode; [PROPOSED] display |
| uniqueness | `non-unique` (0), `unique` (1), `unique-constraint` (2) | absent or any other token → `null`; text shows `unrecognised`; JSON keeps `uniquenessToken` | [DOC] values; [SHIPPED] decode |
| columns | the ordered list of names, one `Value<string>` each | absent or `""` → empty list, shown as `-`; a name that matches no declared column is shown as written (§6.6) | [SHIPPED] |
| option | the `CREATE INDEX` option text, verbatim, never parsed | element absent → `defaulted` empty, shown as `-`; a written `""` or a trailing empty slot → `declared` empty, shown as `""` | [DOC]; [SHIPPED] |
| shape facts | `elementsSeen` (documented shape = 4), `raw` | fewer than 4 or more than 4 elements raises no diagnostic; elements beyond the fourth are visible only in `raw` | [SHIPPED] |
| provenance | `span` of the key line, `role` | — | [SHIPPED] |

### 6.2 Legacy `Index` and `IndexOption` records

| Record | Meaning shown | Origin |
|---|---|---|
| `Index`, shape `observed` | `<name>=<flag>,<cols…>` interpreted: name, uniqueness (`0`/`1`/`2` or `unrecognised`), ordered columns; no option element exists in this spelling | [OBS] shape, [SHIPPED] decode |
| `Index`, shape `unrecognised` | **no field is claimed**: only the undecoded `payload` (and `raw`, `span`) is shown; name, uniqueness and columns are shown as `-` | [SHIPPED] decode, [PROPOSED] display |
| `IndexOption`, shape `undocumented` | only the undecoded `payload`; it is **not** attached to any `Index` record, because no document says which record it belongs to | [SHIPPED] decode, [PROPOSED] display |
| an `Index` flag outside `0`/`1`/`2` | uniqueness `unrecognised`; the flag text exists only inside `payload`/`raw` (the legacy record has no `uniquenessToken`) | [SHIPPED] |

Both record kinds are decoded and shown under every `FORMAT` (§3.2). The command **never filters by
profile**: it does not apply the 2.21 instruction "ignore `Index`/`IndexOption`", which
`docs/format-coverage.md:275-281` classifies as a data-loss bug.

### 6.3 Source roles and coexistence [PROPOSED]

- Every record row carries its **source** (`IndexInfo`, `Index`, `IndexOption`) and its **role**
  (`primary` / `compatibility`) exactly as the decoder assigned it (§3.2). The role is *which
  spelling the profile prefers*, not a claim about the file.
- The command **never merges, deduplicates, orders by preference, or declares two records equivalent**.
  A canonical `IndexInfo` and a legacy `Index` with the same name and columns are two records. No
  document says they describe the same database object, and the code deliberately does not compare
  them.
- An entity that has **both** canonical and legacy records is *reported as a fact* (a count and a note,
  §7.5 / §8.4), not as a warning and not as a diagnostic.
- `primarySource` is shown per entity in JSON (it is already part of `JsonIndexes`) and never
  interpreted: for a `FORMAT:21` file with only a legacy `Index`, `primarySource` is `canonical` while
  all data is legacy, and `V_INDEX_LEGACY_ONLY` is what says so. The command relays that diagnostic
  unchanged.

### 6.4 FORMAT 19 versus FORMAT 21 [SHIPPED, relayed]

| Declaration | `primarySource` | canonical role | legacy role | Fixture evidence |
|---|---|---|---|---|
| `FORMAT:21` | `canonical` | `primary` | `compatibility` | `fmt-01`, `val-02`, `txt-01` (canonical); `sem-04` (legacy only, `V_INDEX_LEGACY_ONLY`) |
| `FORMAT:19` | `legacy` | `compatibility` | `primary` | `fmt-02` (legacy only, `V_INDEX_LEGACY_ONLY`) |
| `FORMAT:20`, absent, `99` | `legacy` (`20`: the "treat as `< 21`" policy of the version map, K2; absent and future values: this project's assumption, not specification) | `compatibility` | `primary` | `fmt-03` (absent), `fmt-05` (`99`); `fmt-04` (`20`, no index keys) |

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

- **Column resolution [OPEN → D-8].** Whether an index names a column the entity declares is not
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
tag characters, lone surrogates, noncharacters), `\"`, `\\`, `\u{XXXX}`, slices of 16,384 code points.
No new escaping rule is introduced. File text appears **only** in name-cells; diagnostics `message`
text is escaped with `escapeText`; `details` is never printed. The selection operand is argv text and
is rendered in stderr with `quoteArg` (as `columns` does, `src/columns-command.ts:74-93`).

Hostile examples (invented): an index name `a"b\c` → `"a\"b\\c"`; a name containing a newline →
`"x\u{000A}y"`; a name containing U+202E → `"\u{202E}…"`; a 200,001-character name costs no padding and is
emitted in slices.

### 7.4 Ordering and determinism

- Entities: file order (`classification.sections`). Records of one entity: ascending `span.startLine`,
  i.e. the file's own interleaving of `IndexInfo`, `Index` and `IndexOption` lines, so an `IndexOption`
  appears next to the lines it follows without the tool claiming a link. Ties (impossible for distinct
  lines) break canonical, legacy, option. **[OPEN → D-11]:** the alternative is to group by source.
- Output is a pure function of the bytes of the file and the operands: no wall clock, no environment,
  no randomness, no map iteration order. `LC_ALL`/`TZ` have no effect.

### 7.5 Notes

| Note | Printed when | Meaning |
|---|---|---|
| `# indexes: N (IndexInfo a, Index b, IndexOption c)` | status ok/degraded | record counts of the listed scope; `# indexes: 0` when none; `# indexes: none (status failed)` otherwise. `Index b` counts **both** `observed` and `unrecognised` shapes. |
| `# entities: E (with indexes W, without indexes X)` | whole-diagram scope | counts `[Entity]` sections; an entity "has indexes" if it has at least one record of any of the three kinds |
| `# no indexes: entities in sections 4, 9` | whole-diagram scope and X > 0 | section numbers only (never names), as `tables` lists section numbers for omitted/unknown objects; a selected entity with none prints `# indexes: 0` |
| `# both sources: entities in sections 2` | at least one entity has canonical **and** legacy records | a fact, not a warning; the two spellings are listed separately and **not compared** |
| `# unrecognised: R records (uniqueness U, legacy payload L, short IndexInfo S, long IndexInfo G)` | R > 0 | counts only: `uniquenessUnknown`, `legacyUnrecognised`, `shortIndexInfo`, `longIndexInfo` (§8.4); raw text is in JSON |
| `# omitted: views and subtypes declare no indexes (view V, subtype T)` | status ok/degraded | accounting of objects not listed; an index key inside a view is `unsupported`/`S_UNKNOWN_KEY` evidence, not an index |
| `# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise` | status ok/degraded | legend |
| `# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record` | status ok/degraded | legend |
| `# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here` | status ok/degraded | legend; wording to be confirmed with the Skill owner (§13.3) |
| `# unsupported:`, `# diagnostics:`, `# completeness:` | as in `tables` | the existing note renderers; `details` never printed |

### 7.6 Examples (hand-derived, illustrative)

**A. Canonical, two flags, one option — from `val-02`** (`FORMAT:21`; lines 7 and 8 of the fixture;
keys/lines totals are those the shipped `tables --format json` reports for this fixture):

```text
# status: ok
SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX      UNIQUENESS         COLUMNS             TEXT
      1     7  users   IndexInfo  primary  users_ix1  unique             user_name,birthday  ""
      1     8  users   IndexInfo  primary  users_ix2  unique-constraint  user_name           UNIQUE
# indexes: 2 (IndexInfo 2, Index 0, IndexOption 0)
# entities: 1 (with indexes 1, without indexes 0)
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
# entities: 1 (with indexes 1, without indexes 0)
# omitted: views and subtypes declare no indexes (view 0, subtype 0)
# source: …                      (legend lines as in A)
# unsupported: 0
# diagnostics: 2 (fatal 0, error 0, warning 1, info 1)
#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 7)
#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 7)
# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 5 (parsed 5, preservedRaw 0); lines 11 (accounted 11, dropped 0); dropped 0
```

**C. Coexistence and unrecognised records — an invented document (proposed fixture `idx-01`, §11.3)**
(`FORMAT:21`; both spellings on one entity; an `IndexOption`, an unrecognised legacy payload, a flag
`7`, a short `IndexInfo`; every name synthetic):

```text
# status: degraded
SECTION  LINE  ENTITY  SOURCE              ROLE           INDEX   UNIQUENESS    COLUMNS  TEXT
      1     6  t_one   IndexInfo           primary        ix_a    unique        c1,c2    "WITH (fillfactor=70)"
      1     7  t_one   IndexInfo           primary        ix_b    unrecognised  c3       ""
      1     8  t_one   IndexInfo           primary        ix_c    non-unique    -        -
      1     9  t_one   Index               compatibility  ix_old  non-unique    c1       -
      1    10  t_one   IndexOption         compatibility  -       -             -        "WITH (fillfactor=70)"
      1    11  t_one   Index:unrecognised  compatibility  -       -             -        not-a-known-shape
# indexes: 6 (IndexInfo 3, Index 2, IndexOption 1)
# entities: 2 (with indexes 1, without indexes 1)
# no indexes: entities in sections 2
# both sources: entities in sections 1
# unrecognised: 3 records (uniqueness 1, legacy payload 1, short IndexInfo 1, long IndexInfo 0)
# …                      (the `# omitted:`, legend, `# unsupported:`, `# diagnostics:` and `# completeness:` notes follow, as in A)
```

(The row `ix_c` was written `IndexInfo="ix_c",0`: two elements, so `elementsSeen` is 2, the column list
and the option are absent and render `-`. The row `ix_b` carries the flag `7`. In a real run the
`# diagnostics:` note would also carry `S_LEGACY_KEY` for each legacy line; the `IndexOption` row is
shown next to the lines it follows without claiming a link to any `Index` record.)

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
  `completeness` are the shared members, byte-for-byte what `inspect`/`tables` report for the same
  bytes (a test compares them, as `tests/json-tables-contract.test.ts:384-434` does for `tables`).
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
| `entities` | array | every `[Entity]` in file order (whole-diagram scope), or exactly the selected one. **Entities with no index records are present**, with three empty arrays, so "none declared" is an explicit answer and not an absence. |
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
  withIndexes: number,           // entities with >= 1 record of any kind
  withoutIndexes: number,        // entities - withIndexes
  withBothSources: number,       // entities with >= 1 canonical AND >= 1 legacy record
  records: { canonical: number, legacy: number, legacyOptions: number },
  unrecognised: {
    uniquenessUnknown: number,   // records whose uniqueness is null (canonical, and legacy observed)
    legacyUnrecognised: number,  // legacy records with shape "unrecognised"
    shortIndexInfo: number,      // canonical records with elementsSeen < 4
    longIndexInfo: number        // canonical records with elementsSeen > 4
  }
}
```

Each figure is a count of facts the decoder already records; none is an interpretation. They are
computed from the listed entities only (selection narrows them). `withIndexes + withoutIndexes ==
entities`. No count is ever inferred: a count the model cannot state is not offered.

### 8.5 Ordering, determinism, failure arms

- Entities in file order; each record array in file order; no sorting by name; key order is
  construction order; no field optional; no `undefined`; `strictReplacer` throws on anything
  `JSON.stringify` would drop.
- Whole-diagram scope with zero entities is `status` `ok`, `entities: []`, `summary` zeros: a complete
  answer, exit `0` (as `tables` with zero objects).
- Fatal read (`E_IO`, `E_EMPTY_INPUT`, `E_LIMIT_*`, `E_LIMIT_BUDGET`): `status: "failed"`, `result: null`,
  one fatal diagnostic, exit `1`, document still emitted (as `tables`). A selection failure writes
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

### 8.7 Example (hand-derived from `val-02`; trimmed with `…`)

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
  "summary":{"entities":1,"withIndexes":1,"withoutIndexes":0,"withBothSources":0,
   "records":{"canonical":2,"legacy":0,"legacyOptions":0},
   "unrecognised":{"uniquenessUnknown":0,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}},
 "unsupported":[],"diagnostics":[],"completeness":{…}}
```

(The exact `JsonValue` members and `span` numbers are whatever the shipped serializer emits for this
fixture; the example fixes shape, not bytes. The golden for the implementation is derived
independently per `docs/json-golden-provenance.md`.)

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
  (`src/schema/indexinfo.ts:136-141`). Whether any such finding is wanted is **[OPEN → D-4]** and, if
  yes, is a separate additive decision with its own fixtures.
- `degraded` status follows the pipeline unchanged (a `V_INDEX_LEGACY_ONLY` warning yields `degraded`,
  exit `0`).
- Diagnostic summaries in text are the existing `# diagnostics:` group lines; `details` is never
  printed; every message goes through `escapeText`.

### 9.2 Exit codes and failure output

All codes are the shipped ones (`src/cli.ts:101-112`); `indexes` adds no new code.

| Code | When | stdout | stderr |
|---|---|---|---|
| `0` | read ok or `degraded`; whole-diagram scope with zero entities or zero indexes; a selected entity with zero index records | the document | fatal/error diagnostic lines only: none for `ok` and none for `degraded` (warnings and infos never reach stderr) |
| `1` | fatal read: `E_IO`, `E_EMPTY_INPUT`, `E_LIMIT_*`, `E_LIMIT_BUDGET` refusal | the failed framing (`# status: failed`, `# indexes: none (status failed)`, … / `result: null`) | one `a5er: fatal: <code>: <message>` line per fatal/error diagnostic |
| `2` | argv misuse (§5.1); nothing is read | empty | `a5er: <message>`, usage, `Run 'a5er --help' for details.` |
| `3` | never (reserved for `validate`) | — | — |
| `4` | selection failure (below); the file is read, scanned and classified first, because the name is matched against decoded `PName`s, but nothing is written to stdout | **empty in both formats** | one escaped line |
| `70` | output-generation failure | partial, then stop | `a5er: error: internal error while generating output; the output is incomplete` |
| `74` | stdout write failure other than `EPIPE`, or early close | partial | `a5er: error: cannot write to stdout (<CODE>)` / `stdout closed before the output was complete` |

`EPIPE` (the reader closed early, e.g. when piped to `head`) is **not** a failure: the exit stays the read's code.
Precedence is `74 > 70 > the read's code`; exit `4` is returned whatever the stderr write does.

Selection failures (exit `4`, empty stdout, one line, operand escaped with `quoteArg`) **[PROPOSED,
wording follows `columns`]**:

| Cause | stderr line |
|---|---|
| no object has that name | `a5er: error: no object is named "<name>"` |
| more than one object has that name | `a5er: error: N objects are named "<name>"; candidates are sections A, B` (section numbers, never names) |
| the single match is a view | `a5er: error: "<name>" is a view (section S); a view declares no indexes` |
| the single match is a subtype | `a5er: error: "<name>" is a subtype (section S); a subtype declares no indexes` |

Selection is on the decoded `PName`, exact and case-sensitive; an entity with no `PName` can only be
discovered through whole-diagram scope. Whether a selected view should instead be an exit-`0` empty
answer is **[OPEN → D-2]**; the proposal chooses exit `4` because a view cannot be asked the question.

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
- **Inputs:** the entity sections' `decoded.indexes` (`DecodedIndexes`, already role-labelled and
  span-carrying), the entities' identities (`pname`, `lname`, section/span) the other projections use,
  and the shared members. Nothing is re-derived from `raw` except what the decoder already keeps in
  `raw`.
- **Reuse unchanged:** `sharedEnvelopeMembers`, `strictReplacer`, `encodeJson`, `renderNamePieces`/`quoteArg`/`escapeText`,
  `chunkPieces`, `writeOutput` and its state machine, the stderr line source (`tablesDiagnosticLines`),
  and the `selectColumnsObject` rule (already exported; generalised without behaviour change, WU-1).
  These are exported today (checked at the baseline).
- **Reusable only after a behaviour-neutral export or move (WU-1/WU-2):** `jsonIndexes` and its three
  record serializers (private in `src/json/serialize.ts`), `firstBySection` and `requireRecord` (private
  in `src/view/tables.ts`), and the stdout note renderers for `# diagnostics:`, `# unsupported:` and
  `# completeness:` (private in `src/text/tables.ts`; only `renderTablesText` and `PNAME_ALIGN_CAP` are
  exported).
- **New:** the selection arm for views/subtypes' wording, the projection (entity rows + `summary`),
  the text renderer for the table of §7, the envelope types, the argv arity rule, and the resource
  measurement of §10.2.
- The projection **fails closed** like its siblings: a missing semantic record for an entity throws a
  `TypeError` naming it (identical wording to `requireRecord`), which Phase A turns into exit `70`; it
  never substitutes an empty value.

### 10.2 Resource safety

**What is established [SHIPPED].** Read limits `maxBytes` 64 MiB, `maxLines` 2,000,000, `maxLineLength`
4,194,304 code units (`src/io/limits.ts:11-22`); two admission gates in `src/pipeline.ts` (a pre-scan
shape gate before `scanSource`, a scan-level gate before `classify`) with the `envelope` and `tables`
profiles; a refusal is one `E_LIMIT_BUDGET` fatal with `details {counter, observed, ceiling}` and exit
`1` (`src/budget/admission.ts:150-165`, `src/pipeline.ts:69-95`); the `tables` profile has four ceilings
(`composedColumnsUpperBound` 4,194,304; `relationColumnCountUpperBound` 32,768;
`entityFieldOccurrences` 500,000; `contentLineOccurrences` 1,000,000) and is reused by `columns` and
`relations`. The ceilings are labelled *tentative operational values*, not heap bounds. Issue #27 is
**open**; its 2026-11-30 status says an input below every ceiling can still exhaust the heap or reach
the engine string limit, the thresholds are uncalibrated, and the build "has not been shown to handle
every input within the limits". **This proposal makes no memory-safety claim and a command that follows
it must not either.**

**What index records multiply [DERIVED; not measured].**

1. Every `IndexInfo`/`Index`/`IndexOption` line is a `key=value` line, so it already counts toward
   `contentLineOccurrences` (and `keys.total`); that is the only brake on the *number of index lines*.
2. Per line, `splitColumns` builds one `Value<string>` per name: `1 + literal commas` objects, with
   **no counter and no ceiling today**. A line may be up to 4,194,304 code units, so one line of commas
   can describe about 4.2 million empty names, and `maxBytes` bounds the whole file at about one name per
   input byte, i.e. tens of millions of objects. This has the same shape F4-D1 found for relation columns
   (`docs/proposals/f4-amplification-admission.md`). The physical heap cost is a **hypothesis** until
   measured.
3. **The decode already happens in `classify` for every command** (`decodeSection` →
   `indexesOf`, `src/schema/registry.ts:493-550`): `tables`, `columns` and `relations` pay the same
   per-name cost today even though they never print indexes, and no budget member covers it. So an
   `indexes`-only budget protects `indexes` but does not repair that existing exposure, and putting the
   counter into the shared `tables` profile would change which files the **existing** commands refuse.
   That is a policy change requiring its own approval (D-5), not a side effect of adding a command.
4. Output amplification: each listed name becomes a name cell in text and a `JsonValue` (`value`,
   `origin`, `raw`, four-number `span`) in JSON, on the order of 10² bytes of JSON per name
   **[estimate]**, all inside one envelope. No command bounds the number of rows or bytes it emits;
   the repository records a 987,502,548-byte stdout with exit `0` for another shape
   (`docs/test-strategy.md:628-641`).
5. Diagnostics cannot be amplified by indexes: `V_INDEX_LEGACY_ONLY` is one finding per object
   (`src/semantic/indexes.ts:48-53`).
6. `relationValueLengthSquares`, `composedColumnsUpperBound` and `relationColumnCountUpperBound` do not
   apply to index data; **no existing measure or counter mentions index records or indexed columns**
   (`grep` over `src/budget/*`; `tests/budget-*.test.ts`).

**Reusable without change:** `Limits` and the fail-closed read path; both gates and their wiring; the
`E_LIMIT_BUDGET` refusal framing in both formats (G-11); the bounded writer (chunk bounds 65,536 /
262,144 code units, `EPIPE` = closed, `74 > 70 > read code`); the lazy-generator discipline (nothing
accumulates beyond one chunk) and the 48-cell alignment cap.

**Proposed new measurement [PROPOSED, no value chosen]:**

| Item | Proposal |
|---|---|
| `indexColumnCountUpperBound` | Σ over every `IndexInfo` value and legacy `Index` payload of `1 + the number of literal commas`, measured in `measure(scan)` before `classify`, like `relationColumnCountUpperBound` (`src/budget/measure.ts:342-377`). It is a sound **upper bound** (never under-counts), because every name boundary is a literal comma of the raw value; it may over-count by the element separators and need not be exact. Condition to document: the figure must be re-derived whenever `splitColumns` changes. |
| New budget profile | `'indexes'` = the `tables` profile plus `indexColumnCountUpperBound`, so the three shipped commands keep their exact refusal behaviour. The alternative (extend `tables`) is D-5. |
| `indexInfoOccurrences` (pre-scan) | **Not recommended initially:** the number of index lines is already bounded by `contentLineOccurrences`; add it only if calibration shows the per-line fixed cost matters. |
| `indexValueLengthSquares` | **Not proposed:** `splitColumns` is linear; the proxy would buy nothing. |
| Ceiling value | **None chosen here.** Following F4, a value needs a recorded calibration (measure on generated index-heavy inputs, peak heap and bytes out), a separate authorisation, and a statement that it is operational policy, not a memory bound. Until then the command **must not ship**; implementation may land behind the gate only if the approver accepts shipping with an explicitly uncalibrated ceiling (D-5). |
| Output bound | No new output bound is proposed; the F-4 residue (no row/byte bound) is inherited and must be stated in the command's documentation. |

### 10.3 Broken pipe and output-generation failure

Inherited, not redesigned: Phase A decides the exit code before the first byte; the renderer is a lazy
generator consumed in bounded chunks; `EPIPE` closes quietly with the read's exit code; any other write
error → `74`; a throw from the renderer, the stderr source or the projection → `70`; error messages are
discarded and only `error.code` is printed (`src/io/stdout.ts:120-126`).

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
| `fmt-01` | `IndexInfo` flags `1` (two columns) and `0`; CRLF + BOM; second entity | T-01, T-03, T-05, T-30 |
| `val-02` | two canonical indexes: multi-column in one quoted element, flags `1` and `2`, option text `UNIQUE`, empty option | T-02, T-03, T-04 |
| `fmt-02` | `FORMAT:19`, only legacy `Index` (observed), `S_LEGACY_KEY` + `V_INDEX_LEGACY_ONLY` | T-08, T-17 |
| `sem-04` | `FORMAT:21`, only legacy `Index`, two columns (`compatibility` role) | T-09, T-17 |
| `fmt-03` / `fmt-05` | canonical under absent / `99` FORMAT (`primarySource: legacy`, canonical `compatibility`) | T-10 |
| `fmt-04` | `FORMAT:20`, **no** index keys | T-06, T-10 |
| `txt-01` | three entities (one with no index), two views, hand-checkable multi-object listing | T-06, T-07, T-14 |
| `sem-05` (subtype `unknown_membership`), `sem-06` (views), `sem-08` (two objects named `twin`) | selection arms | T-15, T-16, T-18 |
| inline cases already in unit tests | `IndexOption` addressable, unrecognised payload, flag outside `0`–`2`, both spellings, no referential validation (`tests/schema-indexinfo.test.ts:89-99`, `:138-165`, `:181-189`; `tests/semantic-indexes.test.ts:95-118`) | decoder facts only; **not** command evidence |

Confirmed gaps (no committed fixture and no golden): `IndexOption`; unrecognised legacy payload; flag
outside `0`–`2`; canonical and legacy on one entity; short, long or trailing-empty `IndexInfo`; index
keys inside `[View]`/`[Subtype]`; hostile index/column names; duplicate index names; legacy `Index` +
`IndexOption` together under `FORMAT:19`.

### 11.2 Matrix

| ID | Case | Evidence / fixture | Assertion (exact) |
|---|---|---|---|
| T-01 | canonical single-column | `fmt-01` (`orders_ix1`) | one row, `IndexInfo`/`primary`, columns `user_id`, JSON `columns.length == 1` |
| T-02 | canonical multi-column, comma inside one quoted element | `val-02` | two column names, **not** three fragments; names in declared order |
| T-03 | uniqueness `0`, `1`, `2` | `fmt-01` (0, 1), `val-02` (1, 2) | text `non-unique` / `unique` / `unique-constraint`; JSON `uniqueness.value` and `uniquenessToken` |
| T-04 | option text | `val-02` (`UNIQUE`, empty) | text shows `UNIQUE` and `""`; JSON `option.raw`; absent option shows `-` (needs T-20) |
| T-05 | file order across entities | `fmt-01`, `txt-01` | rows follow section order, then line order |
| T-06 | entity without indexes | `txt-01` (`audit_log`), `fmt-04` | whole-diagram: no row, `# no indexes: entities in sections …`; JSON: entity present with three empty arrays; selected: `# indexes: 0`, exit `0` |
| T-07 | views and subtypes ineligible | `txt-01`, `sem-05`, `sem-06` | not listed; `# omitted:` counts and JSON `objects` agree with `inspect` |
| T-08 | legacy, `FORMAT:19` | `fmt-02` | `Index`/`primary`; `degraded`; `S_LEGACY_KEY` + `V_INDEX_LEGACY_ONLY` relayed |
| T-09 | legacy under `FORMAT:21` | `sem-04` | `Index`/`compatibility`, two columns in order; same two diagnostics |
| T-10 | profile rows | `fmt-03`, `fmt-04`, `fmt-05` | `primarySource` and `role` per row of §6.4 |
| T-11 | canonical + legacy on one entity | **new `idx-01`** | both lists whole, no merge or dedupe, `# both sources:`, `withBothSources == 1`, **no** extra diagnostic |
| T-12 | `IndexOption` | **new `idx-01` / `idx-02`** | own row, undecoded payload, no link to an `Index` |
| T-13 | `FORMAT:19` `Index` + `IndexOption` | **new `idx-02`** | one `V_INDEX_LEGACY_ONLY` per object (not per line) |
| T-14 | whole-output hand-authored text expectations | `val-02`, `fmt-02`, `txt-01` | byte-exact expected text derived from the fixture, not from the renderer |
| T-15 | selection by exact name | `txt-01` | one entity listed; `# object:` line; JSON `selection`, one entity |
| T-16 | selection is case-sensitive | `txt-01` (`USERS`) | exit `4`, stdout empty |
| T-17 | `V_INDEX_LEGACY_ONLY` relayed, not duplicated | `fmt-02`, `sem-04` | same code multiset as `inspect` for the same bytes (T2 `assertCodes`) |
| T-18 | selection failures | `txt-01`, `sem-05`, `sem-08` | no match, view, subtype, ambiguous: exit `4`, **empty stdout in both formats**, one stderr line each with the §9.2 wording; operand escaped by `quoteArg` |
| T-19 | selection of the empty string; entity with no `PName` | inline | `no object is named ""` exit `4`; unnamed entity listed in whole-diagram scope with `pname: null`, text `-` |
| T-20 | short / long / trailing-empty `IndexInfo` | **new `idx-03`** | `-` for absent values, `""` for declared empty; `elementsSeen`; `summary.unrecognised.shortIndexInfo`/`longIndexInfo`; no diagnostic |
| T-21 | flag outside `0`–`2`, absent flag | **new `idx-03`** | `unrecognised`; `uniquenessToken` kept in JSON; `uniquenessUnknown` counted |
| T-22 | unrecognised legacy payloads (`not-a-known-shape`, empty name `=0,id`, out-of-range legacy flag) | **new `idx-04`** | `Index:unrecognised` rows carry only the payload; `legacyUnrecognised` counted; nothing dropped |
| T-23 | index keys inside `[View]` / `[Subtype]` | **new `idx-05`** | not listed; present in `unsupported` (`unknown-key`) and `S_UNKNOWN_KEY`; `objects` counts unchanged |
| T-24 | hostile names (index, column, entity, option): quote, backslash, newline, tab, C1, bidi U+202E, lone surrogate, `-`, `""`, leading/trailing space, 4 KiB name | **new `idx-06`** | text escaped by the existing rules, one record per line, no raw control or bidi code point reaches the terminal; JSON strings escaped; `-` renders `"-"` |
| T-25 | 200,001-character index name and a 200,001-name column list | generated (`tests/fixtures-generated` pattern, never committed) | no padding cost beyond the cap; chunk bound respected; output identical to the oracle |
| T-26 | duplicate index names; same column twice; index over a column the entity does not declare | inline staged documents (the committed-fixture guard at `tests/fixtures-content.test.ts:274-283` forbids the last in fixtures) | shown as written; no new diagnostic; `diagnostics` equal to `inspect`'s |
| T-27 | determinism | all above | two runs byte-equal; independent of `TZ`, `LC_ALL`, cwd; text order == projection order |
| T-28 | JSON key sets and types | emitted bytes of `val-02`, `fmt-02`, `txt-01` | exact ten-key order, `command == "indexes"`, `contractVersion == "0.1.0"`, `readonly schema?: never` type test, no `undefined` |
| T-29 | shared members equal `inspect` | every non-failed fixture | `source`, `limits`, `unsupported`, `diagnostics`, `completeness` deep-equal |
| T-30 | records deep-equal `inspect` | every fixture with indexes | `result.entities[i].indexes` deep-equals `inspect`'s `schema.objects[objectIndex].indexes` |
| T-31 | text/JSON agreement | every fixture | for each JSON record there is exactly one text row (`IndexOption`/unrecognised included); in whole-diagram scope the counts in the notes equal `summary` (a selection prints no `# entities:` note, so only `# indexes:` and `# unrecognised:` are compared there) |
| T-32 | `summary` arithmetic | all | `withIndexes + withoutIndexes == entities`; `records` equal array lengths; `objects` sum equals `inspect`'s object count |
| T-33 | exit codes | per §9.2 | `0` (ok, degraded, zero entities, zero indexes), `1` (missing file, empty input, `E_LIMIT_*`, `E_LIMIT_BUDGET`), `2` (every misuse case of §5.1), `4`, `70`, `74` |
| T-34 | argv | inherited scanner | `--format` before/after operands; `--format` last; conflicting values; `=` form; `--`; `--help` precedence; third operand; empty file operand |
| T-35 | fatal read wins over selection | missing file with an operand | exit `1`, failed document emitted, no `4` |
| T-36 | broken pipe | real pipe, reader closes early (for example when piped to `head -1`) | exit stays the read's code, no stack trace, stderr silent for `EPIPE` |
| T-37 | write failure | `/dev/full` (Linux), `ControlledWritable` | exit `74`, one stderr outcome line, exit-code precedence `74 > 70 > read` |
| T-38 | output-generation failure | pipeline seam / throwing projection / throwing stderr source | exit `70`; Phase A code assigned before the first byte |
| T-39 | resource: index-heavy admission | generated inputs: one line with N names; many lines; many entities | refusal is one `E_LIMIT_BUDGET` with `counter: "indexColumnCountUpperBound"`, `observed`, `ceiling`, exit `1`, `limits` preserved, `unsupported []`, `truncated false`; exactly-at-ceiling admitted; ceiling chosen only after calibration (D-5) |
| T-40 | other commands unaffected | existing `tables`/`columns`/`relations` suites | identical bytes and refusals (when D-5 chooses the separate profile) |
| T-41 | immutability | `imm-01` style | staged file hash and mtime unchanged after `indexes` |
| T-42 | G-10 byte fence | existing 88-run fence | unchanged and green; existing goldens untouched |
| T-43 | stderr safety | hostile file text | no file text in `code`/`message`; `details` values ≤ 200 chars; stderr lines escaped |
| T-44 | sensitive option text | `idx-06` option with control characters | option text appears only in a name cell (text) or a `JsonValue` (JSON), never in a diagnostic, stderr line or error message |

### 11.3 Proposed new synthetic fixtures (described only; none is created by this proposal)

Each needs a registry entry, its own exact-file `.gitignore` negation, a leading comment naming the
construct it exercises (L4), and an independently derived golden.

| ID | Content |
|---|---|
| `idx-01` | `FORMAT:21`; entity `t_one` with canonical `IndexInfo` (one unique multi-column index with an option, one with flag `7`, one two-element record) **and** legacy `Index` + `IndexOption`; entity `t_two` with no index key |
| `idx-02` | `FORMAT:19`; legacy `Index` and `IndexOption` together, two entities |
| `idx-03` | canonical oddities: two-element, five-element, trailing empty slot, absent flag, empty column list, declared-empty vs absent option |
| `idx-04` | legacy oddities: unrecognised payload, empty name (`=0,id`), out-of-range flag, two columns; single entity |
| `idx-05` | an `IndexInfo` and an `Index` line inside a `[View]` and a `[Subtype]` (unknown-key evidence), next to one real entity |
| `idx-06` | hostile index, column, entity and option text (§7.3 list), all synthetic |

Index over a non-existent column stays an inline test: the committed-fixture guard forbids it, and
relaxing that guard is outside this proposal.

## 12. Compatibility and migration impact

### 12.1 What stays byte-identical [PROPOSED claim, to be proved by T-29, T-40, T-42]

`inspect`, `validate`, `tables`, `columns` and `relations` stdout and exit codes; every committed
golden; `CONTRACT_VERSION` (`0.1.0`) and the `<package-version>` placeholder; the argv grammar of the
existing commands; every existing diagnostic code and message. The package version is **not** changed
by this proposal or by an implementation PR; a version bump is a separate `pnpm release:prepare`
authorisation.

### 12.2 Shared surfaces an implementation must touch (each is a decision, not a detail)

| Surface | Change | Why it needs approval |
|---|---|---|
| `COMMANDS`, `CliCommand`, USAGE and `--help` text (`src/cli.ts:69-137`) | add `indexes` | The help text is user-visible and pinned by tests. |
| The misuse sentence `missing a command (inspect, validate, tables, columns or relations)` (`src/cli.ts:260-265`) | list `indexes`, or leave the sentence stale | Either edits an existing pinned message in `tests/cli-argv.test.ts` or ships an inaccurate message. **D-6.** AGENTS.md forbids editing expectations to make a test pass; here the expectation change is a deliberate contract change that must be approved first. |
| `JsonDocument` union and `JsonIndexesCommand` (`src/json/envelope.ts:938-942`) | add a fourth view envelope | Type-level, additive; consumers that switch exhaustively on `command` need a new arm. |
| `selectColumnsObject` | generalise into a neutral selection helper with a per-command eligibility policy | Behaviour-neutral refactor of `columns`; must be proved by the existing `columns` tests unchanged. |
| `jsonIndexes` (+ its record serializers), `firstBySection`, `requireRecord` and the stdout note renderers | export (or move) without behaviour change; all are private today | Must be proved by `inspect` byte fence and the `tables` text tests unchanged. |
| `BudgetProfile`, `BudgetCounter`, `DEFAULT_RESOURCE_BUDGETS` | new profile `'indexes'` and one counter (§10.2) | Admission policy; ceiling value needs calibration and its own approval. |
| Fixture registry, `.gitignore`, G-8/G-9 allowlist, `tests/fixtures-content.test.ts` | six new fixtures | Each new `.a5er` is a registry entry plus an exact-file negation; the fixtures guard counts change. |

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
| R-5 | Option text is file text and may be sensitive | §6.1 / D-3: shown verbatim and escaped, like names; never in diagnostics or stderr |
| R-6 | Resource exposure (F-4 open): index-heavy input amplifies in `classify` and in output | §10.2; new counter, calibration before shipping, no memory-safety claim |
| R-7 | `indexes` and `inspect` share `JsonIndexes`, so a decoder change moves both | Intended; T-30 catches drift |
| R-8 | Changing misuse/help text edits pinned expectations | D-6; approve first |
| R-9 | The committed-fixture guard forbids an index over a missing column | The case stays inline (T-26) |

## 13. Open questions and decisions requiring approval

### 13.1 Decisions

| ID | Question | Recommendation | Alternatives |
|---|---|---|---|
| D-1 | Interface | **B** `indexes <file> [<entity>]` (§5) | A (whole-diagram only, add operand later); C/D/E rejected (§4) |
| D-2 | A selected view or subtype | exit `4` with a specific message (§9.2) | exit `0` with an empty answer |
| D-3 | Show option / payload text in the default text output | yes, verbatim and escaped like names; no redaction flag | omit `TEXT` in text and keep it in JSON only; add a `--no-options` style flag (rejected: first boolean option) |
| D-4 | New diagnostics for flag outside `0`–`2`, short/long `IndexInfo`, duplicate names, unknown column | none now; relay existing codes; count in `summary` | additive diagnostic codes with fixtures (G-3), as a separate proposal |
| D-5 | Admission for index columns | new profile `indexes` (tables profile + `indexColumnCountUpperBound`); ceiling by calibration only; whether a command with an uncalibrated ceiling may ship | extend the shared `tables` profile (changes existing refusals) |
| D-6 | Command list in the misuse sentence and help | extend both, update the pinned expectations in the same approved change | leave the sentence unchanged |
| D-7 | Show roles per record and per-entity `primarySource` | yes, relayed as decoded | hide roles in text |
| D-8 | Resolve index column names against declared columns | not in this design | a later proposal with its own diagnostic, fixtures and budget |
| D-9 | `contractVersion` | stay `0.1.0` (additive, §8.6) | bump only if any existing envelope must change (separate approval) |
| D-10 | New fixtures `idx-01`…`idx-06` and the golden derivations | authorise as part of implementation | inline-only tests (weaker: no goldens) |
| D-11 | Text order: by line (interleaved) or grouped by source | by line | grouped canonical → legacy → options |

### 13.2 Separate authorisations (none is granted by this document)

Design acceptance · implementation of any work unit · calibration of a ceiling value · every change to
the shared surfaces of §12.2 · merge into `main` · version bump, tag, npm publication, GitHub Release.

### 13.3 Out of scope: follow-ups from the preceding Agent Skill evaluation

Recorded so that they are not lost and **not** fixed or designed here; no GitHub issue was created for
them. They are Skill / evaluation-quality items, all non-blocking (P2): (1) an agent response that
omitted the exit code; (2) a misreading of a dangling-page diagnostic; (3) conclusions inferred from
index or subtype names without evidence; (4) one evaluation that did not state that stdout was empty;
(5) suggestions to read the raw `.a5er` text as an alternative to the CLI. They must not widen the
design of `indexes`.

## 14. Proposed implementation work units

Each unit is a bounded, independently reviewable change on its own branch and PR, with its own
approval; none starts without an explicit implementation authorisation. Dependency order is
`WU-0 → WU-1 → WU-2 → WU-3 → WU-4 → WU-5`, with WU-6 gated on a calibration decision and WU-7 after
a verified release.

| Unit | Content | Depends on | Acceptance |
|---|---|---|---|
| WU-0 | Approve this design; decide D-1…D-11 | — | recorded decisions; no code |
| WU-1 | Behaviour-neutral refactor: neutral object-selection helper (eligibility per command); export `jsonIndexes` and the shared note renderers if needed | WU-0 | all existing suites and the 88-run byte fence unchanged; no golden edit |
| WU-2 | Envelope types (`JsonIndexesEnvelope`, `JsonIndexesResult`), projection `src/view/indexes.ts`, type-level test; confirm `startLine == keyLine` for single-line records | WU-1 | T-28…T-32 in-process; contract version `0.1.0`; `readonly schema?: never` |
| WU-3 | Fixtures `idx-01`…`idx-06` (registry, negations), independently derived goldens, generated large-input helpers | WU-0 (D-10) | G-8/G-9, fixtures-content guards, golden provenance doc entry |
| WU-4 | Text renderer `src/text/indexes.ts` with hand-authored whole-output expectations | WU-2, WU-3 | T-14, T-24, T-25, T-27, T-31, T-44 |
| WU-5 | Command, argv arity rule, help text, exit codes, writer wiring, Phase A/B guard | WU-2, WU-4, D-6 | T-15…T-19, T-33…T-38, T-41, T-42; `build`, `typecheck`, `lint`, `format:check`, `test` green on the full CI matrix |
| WU-6 | Admission: `indexColumnCountUpperBound` measure, `'indexes'` profile, refusal tests; **ceiling value only after a separately authorised calibration** | WU-5 (can land with a placeholder only if D-5 allows) | T-39, T-40; calibration record; issue #27 status updated by its owner |
| WU-7 | README, help examples, `docs/architecture.md`/`test-strategy.md`/`human-cli.md` corrections, Agent Skill update | a verified, released `indexes` | documents only shipped behaviour; separate PR |

Implementation must not be started, and no unit above is authorised, by merging or approving this
document.
