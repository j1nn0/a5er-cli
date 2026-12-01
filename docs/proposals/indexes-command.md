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
| Revision | r3: corrections after the r2 re-review of PR #58 (remaining P1-1, P1-2, P1-4, P1-5, P1-8 and three new P1 findings, plus P2). r2 corrected the original P1-1…P1-8. **Pending independent re-review; not accepted.** |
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
| A `[Subtype]` registers no index key: the key is an unknown key there. (The format document says nothing about `[Subtype]` and `Index`.) | [SHIPPED] | `src/schema/registry.ts:223-229` |

### 3.2 What the accepted code already does with indexes

All of it is **[SHIPPED]**; citations are `file:line` at the baseline.

| Topic | Behaviour | Where |
|---|---|---|
| Decoders | One file decodes all three spellings: `decodeIndexInfo`, `decodeLegacyIndex`, `decodeIndexOption`, assembled by `indexesOf` into `DecodedIndexes {canonical[], legacy[], legacyOptions[], primarySource}`. | `src/schema/indexinfo.ts:142-230` |
| Canonical record | `name` (`Value<string>`), `uniqueness` (`'non-unique' \| 'unique' \| 'unique-constraint' \| null`), `uniquenessToken` (the flag text, kept next to a `null`), `columns` (`Value<string>[]` in declared order), `option` (`Value<string>`: `value` is the element content **unescaped**, `raw` the element with its quotes restored; DDL text, never parsed), `elementsSeen`, `raw`, `span`. | `src/schema/indexinfo.ts:37-59` |
| Legacy record | `shape: 'observed' \| 'unrecognised'`, nullable `name`/`uniqueness`, `columns`, always-present `payload`, `raw`, `span`. `observed` means the payload has a first `=` at index ≥ 1 (a non-empty name before it); everything after it is read as `<flag>,<col>,<col>…`. The flag is **not** part of the shape test: `Index=ix=7,a,b` and `Index=ix=,a` are `observed` with `uniqueness: null` and their columns kept, and `Index=ix=0` is `observed` with no columns. `unrecognised` is only the case with no `=` or an empty name (`Index=ix`, `Index==0,a`); then only `payload` is claimed. There is no `uniquenessToken`: an out-of-range legacy flag survives only inside `payload`/`raw`. The legacy `payload` is the raw value text, quotes and escapes untouched (`Index="lx=0,c1"` is `observed` with the name `"lx` and the column `c1"`: the legacy decoder never unquotes). | `src/schema/indexinfo.ts:64-78`, `:171-196` |
| `IndexOption` | `shape: 'undocumented'`, `payload` (raw value text, quotes included), `raw`, `span`; nothing is decoded and no link to an `Index` record is inferred. | `src/schema/indexinfo.ts:81-91`, `:199-206` |
| Missing / malformed elements | Decoders are **total**: there is no failure arm. An absent element 1 or 4 is an empty `defaulted` value (JSON publishes `origin: "defaulted"`, `raw: ""`, `span: null`; a written `""` is `declared` with `raw: "\"\""`), an absent flag or one that is not `0`, `1` or `2` is `uniqueness: null`, an absent or empty column list is `[]`; fewer than four elements raises no diagnostic (`elementsSeen < 4` is the only evidence); elements beyond four are kept only in `raw` (`elementsSeen > 4`). A trailing empty slot (`"ix",1,"a",`) is `declared` with `raw: ''`, **not** `defaulted`, because `decodeIndexInfo` ignores `trailingElementsOmitted` (unlike `src/schema/field.ts:220-233`). | `src/schema/indexinfo.ts:136-162` |
| Profiles and roles | Both spellings are decoded under **every** profile. `FORMAT:21` → `primarySource: 'canonical'`, canonical `role: 'primary'`, legacy `role: 'compatibility'`; `FORMAT:19`, `20`, absent, `99` → `primarySource: 'legacy'` with the roles swapped. `primarySource` is the *profile's* preference, not a statement about the file. The absent/`99`/future row is this project's assumption, not specification. | `src/schema/profiles.ts:52-86`, `src/schema/indexinfo.ts:94-107`, `:215-230`; `tests/json-contract.test.ts:2055-2096` |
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
| a name operand beginning with `-` | `unknown option "<token>"` (existing; see §5.2). The four tokens `--help`, `-h`, `--version`, `-v` are **flags in every position**, consumed and remembered by the scanner (`src/cli.ts:127-128`, `:220-226`), not unknown options and not errors: they short-circuit to help or version, so they can never be a file or name operand either |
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
| an operand beginning with `-` | **unreachable**: `--help`/`-h`/`--version`/`-v` are consumed as flags (help/version win, exit `0`), and the scanner has no `--` terminator and treats every other `-`-leading token as an unknown option (exit `2`), for the name operand as for the file. An entity named `-x` cannot be selected by argv; whole-diagram listing still shows it | `src/cli.ts:210-255` (`:251-253`) |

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
| name | the index name (`value` is **unescaped** by the canonical decoder; `raw` keeps the quotes), escaped for display (§7.3) | element absent → `defaulted` empty value, shown as `-`; written `""` → `declared` empty, shown as `""`. Neither raises a diagnostic. | [SHIPPED] decode; [PROPOSED] display |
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
- *Both sources* (`withBothSources`) = an entity with **at least one canonical `IndexInfo` and at least
  one record of the legacy spelling (`Index` or `IndexOption`)**. It is a statement about the file's
  spellings, not about equivalence, and it is not a diagnostic.

**The five coexistence cases, separately** (all [SHIPPED], measured on synthetic documents under
`FORMAT:21`; the diagnostics are relayed, never produced, by this command):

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
  lines) break canonical, legacy, option. **[OPEN → D-11]:** the alternative is to group by source.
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
# source: …                      (legend lines as in A)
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
# source: …                      (the three legend lines as in A)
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
  when the read did not produce a decoded source (`src/pipeline.ts:108-111`). The fatal set is the thirteen
  `E_*` members of `SourceStageCode`, including the admission refusal `E_LIMIT_BUDGET` (listed in §9.2;
  `src/diagnostics/diagnostic.ts:82-98`, `:181-233`; raise sites `src/io/read.ts`, `src/decode/*`,
  `src/pipeline.ts:69-86`); its three `D_*` members are non-fatal. Then `status: "failed"`, `result: null`, one fatal diagnostic, exit `1`,
  document still emitted (as `tables`). A selection failure writes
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
| diagnostics | `diagnostics[].details.object` (the entity `PName` of `V_INDEX_LEGACY_ONLY`) and `details.key` (the key text); the `message` is a fixed sentence and carries no file text |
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
  (`src/schema/indexinfo.ts:136-141`). Whether any such finding is wanted is **[OPEN → D-4]** and, if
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
| `1` | the read is fatal: a fatal diagnostic exists, i.e. no `DecodedSource` was produced. The fatal set is the thirteen `E_*` members of `SourceStageCode` (`src/diagnostics/diagnostic.ts:82-98`, severities `:181-233`) — `E_IO`, `E_NOT_A_FILE`, `E_EMPTY_INPUT`, `E_BINARY_INPUT`, `E_TRUNCATED_INPUT`, `E_LIMIT_BYTES`, `E_LIMIT_LINES`, `E_LIMIT_LINE_LENGTH`, `E_LIMIT_BUDGET`, `E_UNDECODABLE`, `E_CODEC_UNAVAILABLE`, `E_UNRECOGNIZED_DOCUMENT`, `E_FILE_CHANGED_DURING_READ` — raised in `src/io/read.ts`, `src/decode/*` and `src/pipeline.ts:69-86`. `D_BOM_MISSING`, `D_ENCODING_ASSUMED` and `D_ENCODING_MISMATCH` are **non-fatal** (info/info/warning) and never produce exit `1` | the failed framing (`# status: failed`, `# indexes: none (status failed)`, `# unsupported: 0`, the diagnostics group, `# completeness: none (status failed)` / `result: null`) | one `a5er: fatal: <code>: <message>` line per fatal diagnostic |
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

**A. Individual failures** (each is testable on its own; every row is pinned for the existing commands by
the deterministic `ControlledWritable`, `tests/io-stdout.test.ts`):

| Event | stdout | stderr | exit | Existing pin |
|---|---|---|---|---|
| Phase A throws (pipeline/`integrate()`/selection) | empty | `GEN` only (no `D`; no outcome machinery runs) | `70`, assigned to `process.exitCode` **before the first byte** | `tests/pipeline-admission.test.ts:701-720` |
| the iterator **factory** throws | none | `D` + `GEN` | `70` | `io-stdout.test.ts:437-447` |
| **iterator acquisition** (`[Symbol.iterator]()`) throws | none | `D` + `GEN` | `70` | same `try` (`stdout.ts:307-311`); **not separately pinned today** |
| a later **`next()`** throws | the accepted prefix | `D` + `GEN` | `70` | `:427-435` |
| stdout `write()` fails (non-`EPIPE`), by callback or synchronously | the accepted prefix | `D` + `WR(<CODE>)` | `74` | `:224-257`; real `/dev/full` in `tests/cli-tables-io.test.ts:301-323` |
| stdout closes with no error (early close) | the accepted prefix | `D` + `EC` | `74` | `:394-425` |
| **stdout `EPIPE`** (callback, `'error'`, or `errored` on close) | the accepted prefix | **`D` is still written**; no outcome line | the read's code (`0` or `1`) | `:260-300`, `:669-681` |
| stderr **generation** failure: the line source's factory, `[Symbol.iterator]()` or `next()` throws | complete | `D`-so-far + `DIAG` | `70` | `:460-472`, `:694-743` |
| stderr **transport** failure: the stderr stream errors, closes or `write()` throws (`EPIPE` or other) | complete | whatever was written before it; **no line is added** | **unchanged** (the read's code, or whatever stdout decided) | `:476-489`, `:594-645` |

*Generation* (the line **source** misbehaves, tracked by `diagnosticsThrew`, `stdout.ts:351,382,387`) and
*transport* (the stderr **stream** fails, one idempotent `stderrStopped` flag, `:249-253,264-269,357-381`)
are different events with different exit codes and must never be tested or described as one.

**B. Combined failures and precedence** (`stdout.ts:394-415`: outcome line first, then `DIAG`; exit
`74 > 70 > the read's code`; `DIAG` is written only if stderr is not stopped):

| Combination | stderr | exit | Existing pin |
|---|---|---|---|
| stdout `EPIPE` + stderr generation failure | `D`-so-far + `DIAG`; the `closed` state has no outcome line | **`70`** (`diagnosticsThrew`, `:414`) | not directly pinned: `closed` at `:669-681`, generation failure at `:694-743`; add |
| stdout `ENOSPC`/`EIO` + stderr generation failure | `D` + `WR(<CODE>)` + `DIAG` — **two outcome lines** when stderr is writable | **`74`** | `:613-621`, order `:649-667` |
| stdout generation failure + stderr generation failure | `D` + `GEN` + `DIAG` | `70` | derived from the same chain; add |
| stdout write failure + stdout generation failure | only `WR(<CODE>)`: the outcome chain is single-armed (`:395-404`), so `GEN` is not written | `74` | **not pinned**; add |
| any stdout outcome + stderr transport failure | lines already written stay; nothing after the stop | the stdout outcome's code (`74`/`70`/read) | `:476-489`, `:623-645` |
| stderr already stopped + stderr generation failure | nothing | the stdout outcome's code | `:623-645` |

**Diagnostics already written to stderr are never suppressed by an `EPIPE` on stdout**: stdout is pulled
to its terminal state first, then stderr is written (`:313-348`, `:350-409`), nothing is interleaved, and
`a5er tables … | head -1` still prints the `a5er: fatal:`/`a5er: error:` lines and exits `0`/`1`, not
`74`.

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
should instead be an exit-`0` empty answer is **[OPEN → D-2]**; the proposal chooses exit `4` because a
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

A pipeline or `integrate()` throw is Phase A (exit `70`, empty stdout, `GEN` only). A projection error is raised in the Phase B factory and is the "factory throws" row of §9.2 (exit `70`, `D` + `GEN`, nothing on stdout); it is not a Phase A crash.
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
   (`src/text/tables.ts:311-373`), as one long line. These codes are `info` except two `warning`s, so none
   reaches stderr. Their number is bounded by a small multiple of the number of index **lines**, which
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

**It is an upper bound, never an exact count.** Measured on the accepted decoder:

| Key value (raw text after `=`) | `1 + raw commas` | decoded columns |
|---|---|---|
| `"ix_a",1,"c1,c2","WITH (x=1)"` (`idx-01` line 11) | **5** | **2** |
| `"ix_b",7,"c3",""` | 4 | 1 |
| `"ix_c",0` | 2 | 0 |
| `"ix",1,"a",` (trailing empty slot) | 4 | 1 |
| `"ix",1,"a,b,"` | 5 | 3 |
| legacy `ix_old=0,c1` | 2 | 1 |
| legacy `ix=0` | 1 | 0 |
| legacy `ix=7,a,b` | 3 | 2 |

For a canonical record with all four elements present, `1 + raw commas = decoded + 3 + (commas in the
name element) + (commas in the option element)`: the three element separators are in the raw value but not
in the column list, so **the counter never equals the decoded count for a canonical `IndexInfo`** with a
non-empty list. With fewer than four elements the decoded count can be `0` while the counter is `≥ 1`. For
a legacy `observed` payload whose name holds no comma the counter is `decoded + 1`; for an `unrecognised`
payload the decoded count is `0` while the counter counts whatever commas were written. The bound is
sound because the decoded count is the commas of one element's content plus one (or `0` for `""`), that
content is a raw slice of the same line (`complex.ts:159,164`, `values.ts:249-251`), and the escape table
cannot create a comma (`values.ts:101-107`); no counter-example was found, including an unterminated quote.

| Quantity | Does `indexColumnCountUpperBound` bound it? |
|---|---|
| the final decoded index-column element count (number of `Value<string>` in every `columns` array) | **Yes, from above only**, with the over-count shown above (constant 3 plus name/option commas per canonical line; `+1` per legacy line) |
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

**Dark execution, calibration and the enable guard [PROPOSED; no numerical ceiling is chosen here].**
The design must work with the validation rules above: a sentinel ceiling of `0` or a negative number
**cannot be constructed**, and a positive placeholder constant would pass construction and so would
silently be a real ceiling. The design therefore never puts a placeholder into production code.

1. *Dark stage = injected configuration only.* `BudgetProfile` gains `'indexes'` and `withResourceBudget`
   accepts it (the five `tables` members plus `indexColumnCountUpperBound`, every ceiling still a positive
   safe integer). **`DEFAULT_RESOURCE_BUDGETS` gains no `indexes` member and no default constant exists
   anywhere** until WU-8. The dark command module has **no default pipeline**: `runIndexesCommand`
   requires its `pipeline` option (a call without it does not type-check), and nothing in `src/cli.ts`
   refers to it. Tests inject `createPipeline(withResourceBudget({ profile: 'indexes', … }))` with
   test-local literals that are labelled non-production. The existing seam is the proof that this works
   with the real Phase A/B and the real writer (`tests/pipeline-admission.test.ts:536-543`).
2. *Calibration runs against the real candidate implementation, still unreachable from the CLI.* The
   WU-7 harness calls `runIndexesCommand` with a candidate budget it constructs and injects; candidates
   are inputs of the harness and of the calibration record, **not repository constants**, and the public
   CLI has no path to them (no flag, no environment variable, no argv).
3. *Enable = one change.* WU-8 adds `DEFAULT_RESOURCE_BUDGETS.indexes` with the approved values, the
   module-level `createPipeline(DEFAULT_RESOURCE_BUDGETS.indexes)` as the command's default, the entry in
   `COMMANDS` and the dispatch. The approved values are pinned **exactly** in `tests/budget-admission.test.ts`
   next to the existing pinned ceilings (`:56-90`, `:148-149`, `:182-197`), and the approval record
   (calibration record, approver, decision) is cited by the PR; `:258` becomes
   `['envelope', 'indexes', 'tables']` in that same change and not before.
4. *The enable guard checks the effective configuration the dispatch consumes.* A pure function
   `indexesEnableViolations({ commands, defaults, dispatchBudget, approved })` returns a list of
   violations, where `commands` is the **actual `COMMANDS` array**, `defaults` is the actual
   `DEFAULT_RESOURCE_BUDGETS`, `dispatchBudget` is the budget object the `indexes` dispatch passes to
   `createPipeline` (exported by the command module as the same object that built its default pipeline),
   and `approved` is the exact record pinned in the test. It reports a violation when `indexes` is in
   `commands` **and** any of: `defaults.indexes` is absent; it does not pass `withResourceBudget` or is not
   profile `'indexes'`; it is not deep-equal to `approved`; `approved` is absent or empty;
   `dispatchBudget !== defaults.indexes` (the dispatch consumes something other than the default, e.g. a
   copy or an injected one).
   It also reports a violation when `defaults.indexes` is present but `indexes` is **not** in `commands`
   with no `approved` record (a default must not appear before its approval). Anything missing, placeholder
   or unapproved therefore **fails closed**: the build fails and the command cannot be registered. The
   production assertion calls the function with the real values in every CI run, from WU-6 onward (where
   it passes because the command is not registered and no default exists).
5. *Both states are tested* (T-39c): allowed — (i) not registered, no default, no `approved`; (ii)
   registered, default deep-equal to `approved`, dispatch budget identical to the default; rejected — (iii)
   registered with no default; (iv) registered with a default that differs from `approved` in any ceiling;
   (v) registered with a dispatch budget that is a looser copy; (vi) registered with `approved` absent;
   (vii) a default present without `approved`. A ceiling of `0` is not testable as a "default" because
   construction rejects it, which is itself the fail-closed behaviour for a zero placeholder. The guard
   cannot verify *human* approval; it verifies that production equals the pinned record, so changing the
   record is a visible edit of a test file in the enabling PR, reviewed as the approval.
6. *No intermediate merge exposes the command.* WU-5, WU-6 and WU-7 add no `COMMANDS` entry, no help text,
   no default budget and no dispatch. **Combined integration** of WU-5 and WU-6 as one reviewed unit stays
   **dark** for the same reason; it does not include public registration. The only alternative on offer
   merges the approved constant and the registration together (WU-7's outcome inside WU-8's change); in
   every plan registration and the approved default arrive in the same change and never earlier.

**Two separate kinds of test, which must not be conflated** (T-39):

- *Small-budget correctness tests* (WU-6, no calibration): inject tiny ceilings and assert, from
  hand-computed figures, the exact `observed`, the counter name, the order when two counters are exceeded,
  at-ceiling admission, the figures of the table above, and the numeric-fault path (an internal error,
  never a diagnostic). They prove the mechanism and prove nothing about any real ceiling.
- *Empirical calibration* (WU-7, separately authorised): generated index-heavy inputs (one huge column
  list, very many index lines, many entities, a legacy-heavy variant) run through the real candidate
  command with injected budgets, measuring peak heap, RSS and output bytes, producing a **recorded**
  calibration and a proposed ceiling. The ceiling is operational policy, not a memory bound, and its
  approval is a separate decision (D-5). **No ceiling value is chosen by this document.** Renderer
  stress tests (T-25) are independent of any production ceiling: they inject a permissive budget.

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
| T-03 | uniqueness `0`, `1`, `2` | `fmt-01` (0, 1), `val-02` (1, 2) | text `non-unique` / `unique` / `unique-constraint`; JSON `uniqueness.value` and `uniquenessToken` | WU-2 · WU-4 |
| T-04a | option text | `val-02` (`UNIQUE`, `""`) | text shows `UNIQUE` and `""`; JSON `option.value` and `option.raw` (the quoted element) | WU-2 · WU-4 |
| T-04b | absent option | `idx-03` (`IndexInfo="ix",0`) | text `-`; JSON `origin: "defaulted"`, `raw: ""`, `span: null` | WU-3 · WU-4 |
| T-05 | file order across entities | `fmt-01`, `txt-01` | rows follow section order, then line order | WU-2 · WU-4 |
| T-06 | entity without records | `txt-01` (`audit_log`), `fmt-04` | whole-diagram: no row, `# no records: entities in sections …`; JSON: entity present with three empty arrays; selected: `# indexes: 0`, exit `0` | WU-2 · WU-4 · WU-5 (exit) |
| T-07 | views and subtypes ineligible | `txt-01`, `sem-05`, `sem-06` | not listed; `# omitted:` counts and JSON `objects` agree with `inspect` | WU-2 · WU-4 |
| T-08 | legacy, `FORMAT:19` | `fmt-02` | `Index`/`primary`; `degraded`; `S_LEGACY_KEY` + `V_INDEX_LEGACY_ONLY` relayed | WU-2 · WU-4 |
| T-09 | legacy under `FORMAT:21` | `sem-04` | `Index`/`compatibility`, two columns in order; same two diagnostics | WU-2 · WU-4 |
| T-10 | profile rows | `fmt-03`, `fmt-04`, `fmt-05` | `primarySource` and `role` per row of §6.4 | WU-2 · WU-4 |
| T-11a | canonical + legacy `Index` on one entity (mixed spellings) | inline (the `idx-01` bytes of §11.3), or `idx-01` if D-10a | both lists whole, no merge or dedupe, `# both sources:`, `withBothSources` counts it, **no** `V_INDEX_LEGACY_ONLY`, `S_LEGACY_KEY` per legacy line | WU-2 · WU-4 · WU-8 |
| T-11b | canonical + `IndexOption` **only** (case e of §6.3) | inline, independent of T-11a | `withBothSources` counts it; `S_LEGACY_KEY` only; status `ok`; no `V_INDEX_LEGACY_ONLY` | WU-2 · WU-4 |
| T-12a | `IndexOption` rows | `idx-02` | own row, payload is the **raw** text (quotes included if written), never attached to an `Index` | WU-3 · WU-4 |
| T-12b | `IndexOption`-only entity inside a degraded document | `idx-02` entity `ent_b` | selecting `ent_b` lists its `IndexOption` row and **no definition**; there is **no** `V_INDEX_LEGACY_ONLY` whose `details.object` is `ent_b`; the document status stays **`degraded`** and the diagnostics are unchanged by the selection, because `ent_a` and `ent_c` (legacy-only) carry the warnings | WU-3 · WU-4 |
| T-12c | `IndexOption`-only entity alone | inline: a document holding only that entity (`FORMAT:19` and `FORMAT:21`) | status **`ok`**; `S_LEGACY_KEY` ×1 (info); no `V_INDEX_LEGACY_ONLY` | WU-2 |
| T-13 | `FORMAT:19` `Index` + `IndexOption` | `idx-02` | `V_INDEX_LEGACY_ONLY` once **per object that has an `Index` and no `IndexInfo`** (`ent_a`, `ent_c`; not per line, not `ent_b`) | WU-3 |
| T-14 | whole-output text expectations | `val-02`, `fmt-02`, `txt-01`, `idx-01` inline | byte-exact expected text derived from the fixture, not from the renderer | WU-4 |
| T-15 | selection by exact name | `txt-01` | one entity listed; `# object:` line; JSON `selection`, one entity | WU-2 · WU-4 |
| T-16 | selection is case-sensitive | `txt-01` (`USERS`) | exit `4`, stdout empty | WU-5 seam · WU-8 CLI |
| T-17 | `V_INDEX_LEGACY_ONLY` relayed, not duplicated | `fmt-02`, `sem-04` | same code multiset as `inspect` for the same bytes (T2 `assertCodes`) | WU-2 |
| T-18 | selection failures | `txt-01`, `sem-05`, `sem-06`, `sem-08` | no match, view, subtype, ambiguous: exit `4`, **empty stdout in both formats**, one stderr line each with the §9.2 wording; operand escaped by `quoteArg` | WU-5 seam · WU-8 CLI |
| T-19a | declared-empty `PName` | inline (`PName=""`) | the operand `""` selects it (`# object: entity "" …`, exit `0`); two such objects: `ambiguous`, exit `4` | WU-2 · WU-5 |
| T-19b | absent `PName` | inline | whole-diagram lists the entity (`pname: null`, text `-`) while any operand gives `none`; never selectable | WU-2 · WU-5 |
| T-19c | repeated `PName`; escapes | inline | the **last** `PName` wins; `PName="a\qb"` is selected by `a\qb` and not by `aqb`; an index name written `\q` renders unescaped, so the two are not interchangeable | WU-2 |
| T-19d | operand beginning with `-`; flags | inline | `-x` as name operand → `unknown option "-x"`, exit `2`, stdout empty; `--help`/`-h`/`--version`/`-v` in any position are flags (help/version, exit `0`), not unknown options; whole-diagram still lists the entity | WU-5 (operand function) · WU-8 (CLI) |
| T-20a | short / long `IndexInfo`, absent flag, empty list | `idx-03` | `-` for absent values, `""` for a written `""`; `elementsSeen`; `shortIndexInfo`/`longIndexInfo`; no diagnostic | WU-3 · WU-4 |
| T-20b | trailing empty slot (`IndexInfo="ix",1,"a",`) and a list ending in a comma (`"a,"`) | **inline only** | the option/column is `declared` with `raw: ""` **and a real span** (so a golden would violate `json-provenance.test.ts:420-425`); text `""`; `shortIndexInfo`/`longIndexInfo` unchanged; no diagnostic | WU-2 · WU-4 |
| T-21 | flag outside `0`–`2`, absent flag | `idx-03` (canonical), `idx-04` (legacy) | `unrecognised`; canonical `uniquenessToken` kept in JSON; legacy flag only inside `payload`/`raw`; `uniquenessUnknown` counts both | WU-3 · WU-4 |
| T-22a | unrecognised legacy payloads | `idx-04` (one entity per `Index` line, avoiding `S_DUPLICATE_KEY`) | `Index=ix` and `Index==0,a` are `unrecognised`: only the payload is claimed, `legacyUnrecognised` counted; `Index=ix=7,a,b`, `Index=ix=,a`, `Index=ix=0` are **`observed`** (null uniqueness, columns kept / no columns), **not** counted in `legacyUnrecognised` | WU-3 · WU-4 |
| T-22b | repeated `Index` line | inline | both records kept, `S_DUPLICATE_KEY` (warning) relayed, status `degraded` on that alone | WU-2 |
| T-23 | index keys inside `[View]` / `[Subtype]` | inline (`idx-05`, §11.3) | not listed; `S_UNKNOWN_KEY`×2, `V_VIEW_COLUMNS_UNKNOWN`×1, `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP`×1 (all `info`, status `ok`); `unsupported` has 3 entries (`unknown-key`×2 with the verbatim key lines, `subtype-membership`×1); `keys.preservedRaw` 2; `objects` counts unchanged | WU-2 · WU-4 |
| T-24a | hostile names, **text** | `idx-06` | quote, backslash, newline, tab, C1, bidi U+202E, `-`, `""`, leading/trailing space, 4 KiB name: escaped by the existing rules, one record per line, no raw control or bidi code point reaches the terminal; `-` renders `"-"` | WU-4 |
| T-24b | hostile names, **JSON bytes** | `idx-06` | valid JSON that round-trips exactly; `"`, `\` and C0 escaped; **C1, DEL, U+2028, zero-width and bidi stay raw bytes** (asserted on the emitted bytes, documenting that JSON is not terminal-safe) | WU-3 (encoder, in-process) · WU-8 (spawned CLI) |
| T-24c | lone surrogate | renderer/encoder unit tests only | a file cannot carry one (an unpaired UTF-16 surrogate is `E_UNDECODABLE`, exit `1`, asserted as the file-level counterpart) | WU-4 · WU-8 |
| T-25 | 200,001-character index name and a 200,001-name column list | generated, never committed; **permissive injected budget** | no padding cost beyond the cap; no emitted chunk reaches 262,144 code units; output identical to the oracle; independent of any production ceiling | WU-4 (text) · WU-2 (encoder) |
| T-26 | duplicate index names; same column twice; index over an undeclared column | inline (the fixture guard forbids the last, `fixtures-content.test.ts:274-283`) | shown as written; no new diagnostic; `diagnostics` equal to `inspect`'s | WU-2 |
| T-27 | determinism | all above | two runs byte-equal; independent of `TZ`, `LC_ALL`, cwd; text order == projection order | WU-2 JSON · WU-4 text · WU-8 spawned |
| T-28 | JSON key sets and types | emitted bytes of `val-02`, `fmt-02`, `txt-01` | exact ten-key order, `command == "indexes"`, `contractVersion == "0.1.0"`, `readonly schema?: never` type test, no `undefined` | WU-2 · WU-8 |
| T-29a | shared members vs `inspect` | each existing fixture; same path string, same limits, **the same admission outcome under the profiles in use** | `source`, `limits`, `unsupported`, `diagnostics`, `completeness`, `status` deep-equal (the projection is built from the same integration, so this checks that it neither adds nor drops a member) | WU-2 |
| T-29b | shared members differ when profiles disagree | inline document + injected tiny `indexes` ceilings vs the `envelope` profile | `inspect` and `indexes` envelopes differ in `status`/`source`/`diagnostics`/`completeness`, as §8.1 states | WU-6 |
| T-30 | records deep-equal `inspect` | existing fixtures and inline docs; `idx-*` once registered | `result.entities[i].indexes` deep-equals `inspect`'s `schema.objects[objectIndex].indexes` | WU-2 · WU-3 |
| T-31 | text/JSON agreement (needs the renderer) | every fixture used by T-01…T-24 | for each JSON record exactly one text row; in whole-diagram scope the note counts equal `summary` (a selection prints no `# entities:` note) | WU-4 |
| T-32 | `summary` arithmetic | existing fixtures and inline docs (WU-2); `idx-02`, `idx-03`, `idx-04` (WU-3) | §8.4 identities; `IndexInfo="ix"` alone: `uniquenessUnknown 1`, `shortIndexInfo 1`, `records 1`; `IndexOption` never in `unrecognised`; `objects` sum equals `inspect`'s object count | WU-2 · WU-3 |
| T-33a | exit `0` cases | seam; sem-08 | `ok`, `degraded`, zero entities, zero records, and a `degraded` run that prints a stderr `a5er: error:` line (`sem-08`) all exit `0`; the three `D_*` codes (info/info/warning) never produce exit `1` | WU-5 seam · WU-8 CLI |
| T-33b | fatal load conditions | the fatal set only: the thirteen `E_*` of §9.2; constructed through the existing builders and fixtures (`tests/helpers/generated.ts`, `res-*`, `enc-*`) and injected limits; the test **iterates the severity table** so a new `E_*` code without a case fails visibly | exit `1`, the failed framing in both formats, one fatal line per diagnostic on stderr | WU-5 seam (those constructible in-process; `E_LIMIT_BUDGET` at WU-6) · WU-8 CLI |
| T-33c | misuse and selection | §5.1, §9.2 | `2` for every misuse case, `4` for every selection failure | WU-5 · WU-8 |
| T-34 | argv | the scanner end to end | `--format` before/after operands; `--format` last; conflicting values; `=` form; `--`; flags in any position; third operand; empty file operand; `-x` name operand | WU-5 (operand function) · **WU-8** (dispatch) |
| T-35 | fatal read wins over selection | missing file with an operand | exit `1`, failed document emitted, no `4` | WU-5 seam · WU-8 |
| T-36a | stdout `EPIPE`, deterministic | `ControlledWritable` | the read's code (`0` and `1` both); **`D` still written**, no outcome line; for a `degraded` run with an error-severity diagnostic and for a fatal read | WU-5 |
| T-36b | stdout `EPIPE`, real pipe | spawned CLI, reader closes early; POSIX | exit stays the read's code, no stack trace, `D` still on stderr; **supplementary, not acceptance evidence** (see above) | WU-8 |
| T-37a | stdout write failure, deterministic | `ControlledWritable` (`ENOSPC`, `EIO`, synchronous throw) and early close | `74`; `D` first, then exactly one `WR(<CODE>)` (or `EC`) | WU-5 |
| T-37b | stdout write failure, real | `/dev/full`; **Linux only** | `74`; stderr exactly `a5er: error: cannot write to stdout (ENOSPC)\n` | WU-8 |
| T-38a | Phase A failure | injected throwing pipeline | `70`, empty stdout, `GEN` only, `process.exitCode` assigned before the first byte | WU-5 |
| T-38b | iterator factory throws | injected | `70`, nothing on stdout, `D` + `GEN` | WU-5 |
| T-38c | iterator acquisition (`[Symbol.iterator]()`) throws | injected | `70`, `D` + `GEN` (not pinned for the existing commands; add) | WU-5 |
| T-38d | iterator advancement (`next()`) throws after a prefix | injected | `70`, the accepted prefix on stdout, `D` + `GEN` | WU-5 |
| T-38e | stderr **generation** failure (line-source factory, `[Symbol.iterator]()`, `next()`) | injected | `70`, complete stdout, `D`-so-far + `DIAG` | WU-5 |
| T-38f | stderr **transport** failure (`EPIPE` and another code, error/close/synchronous throw) | injected | exit unchanged, no line added, lines already written stay | WU-5 |
| T-38g | combined failures | injected; every row of §9.2 B | exactly the exit codes and stderr bytes of §9.2 B, including `EPIPE` + stderr generation failure → `70` and `ENOSPC` + stderr generation failure → `74` with two outcome lines | WU-5 |
| T-39a | small-budget correctness | injected tiny `indexes` ceilings, hand-computed figures | one `E_LIMIT_BUDGET` with `counter: "indexColumnCountUpperBound"` and the exact `observed` (the table of §10.2: `5`, `4`, `2`, `4`, `5`, `2`, `1`, `3`; `IndexOption` not counted; repeated keys all counted; keys in views/subtypes not counted); exactly-at-ceiling admitted; all three post-scan observations proved before any comparison; precedence composed → relation → index when several are exceeded; a numeric fault is an internal error (`ResourceMeasureError`/`ResourceAdmissionError`, exit `70` with `GEN`), never an `E_LIMIT_BUDGET`; `limits` preserved, `unsupported []`, `truncated false`, exit `1`, per-format failure framing | WU-6 |
| T-39b | empirical ceiling calibration | **not a test**: the real candidate command with injected candidate budgets; separately authorised | a recorded measurement of peak heap, RSS and output bytes on generated index-heavy inputs and the approved ceiling; no assertion about memory safety | WU-7 |
| T-39c | enable guard | `indexesEnableViolations` (§10.2) | the seven allowed/rejected states listed in §10.2; the production assertion runs with the real `COMMANDS`/`DEFAULT_RESOURCE_BUDGETS` | WU-6 (function, rejected and allowed states, production assertion while dark) · WU-8 (production assertion with the approved record) |
| T-40 | other commands unaffected | existing `tables`/`columns`/`relations`/`inspect`/`validate` suites | identical bytes and identical refusals under their own profiles | WU-6 · WU-8 |
| T-41 | immutability | `imm-01` style, **both formats**, success and selection-failure | staged file hash and mtime unchanged after `indexes` | WU-8 |
| T-42 | regression baseline preserved | existing G-10 fence and goldens | the 44 pre-existing fixtures' 88 runs stay byte-identical; the only changes are additions and the count updates of §11.3, each justified by the registry delta | WU-3 · WU-8 |
| T-43 | no index text in stderr or diagnostic messages | hostile + marker fixture, **both formats** | no index name, column name or option text in any `diagnostics[].message`, any stderr line or any `code`; `diagnostics[].details` may carry the entity `PName` (`V_INDEX_LEGACY_ONLY`) and key names (JSON only, never printed in text); `details` values ≤ 200 chars; the operand may be echoed in an exit-`4` line (escaped) | WU-2 (JSON) · WU-4 (text) · WU-8 (spawned, both formats) |
| T-44 | where option text appears | marker fixture (synthetic marker) | JSON: the marker occurs at exactly the paths of §8.8 and nowhere else; text: only in the `TEXT` column; never on stderr | WU-2 (JSON) · WU-4 (text) · WU-8 (spawned) |
| T-45a | measurement guard | `tests/budget-measure.test.ts:976-993` | the numeric-leaf count moves from `29` to `30` for every synthetic fixture and **one explicit assertion** names exactly one leaf `counters.indexColumnCountUpperBound` (beside the existing `relationValueLengthSquares` and `relationColumnCountUpperBound` ones) | WU-6 |
| T-45b | profile guards | `tests/budget-admission.test.ts`, `tests/pipeline-admission.test.ts` | new, separate assertions: `withResourceBudget` accepts `'indexes'` with exactly its six members and rejects a missing/extra member and a ceiling `<= 0`; the accepted/rejected profile lists gain `'indexes'` and still reject every existing bad value; the existing `envelope`/`tables` member sets (`:200-222`), exact values (`:148-149`, `:152-197`), freeze/mutation (`:225-259`), `withResourceBudget` contract (`:262-342`) and **the key list `['envelope', 'tables']` (`:258`)** are **untouched** while the command is dark; refusal priority tests prove the previous order | WU-6 |
| T-45c | default-budget guard | `tests/budget-admission.test.ts:258`, `:148-149` style | in the enabling change only: `['envelope', 'indexes', 'tables']` and an exact `toEqual` of `DEFAULT_RESOURCE_BUDGETS.indexes` against the pinned approved record | WU-8 |
| T-46 | example C end to end | inline `idx-01` bytes of §11.3 | the full text output of §7.6 C byte for byte; the JSON records (six records, fields as listed in §11.3); the diagnostic grouping (`S_LEGACY_KEY` lines 14, 15, 16; `S_DUPLICATE_KEY` line 16; status `degraded`); the `summary` (`records` 3/2/1, `withBothSources 1`, `withRecords 1`, `withoutRecords 1`, `unrecognised.records 3`) | WU-2 (JSON, summary, diagnostics) · WU-4 (text) · WU-8 (CLI) |

### 11.3 Proposed new synthetic fixtures, the guard inventory, and what is genuinely registerable

Nothing here is created by this proposal. A committed fixture needs: a registry entry (id, file, class
`synthetic`, purpose, `specRefs`, semantic `expectation`: status, exit code, exact code multiset, counts,
spans, source facts — at least one source fact, `fixtures-content.test.ts:340`), its own **exact-file**
`.gitignore` negation (no directory wildcard), an `inspect` golden derived independently from the
specification and the fixture text (never from output), an entry in `tests/helpers/cli-expectations.ts`
(`expectationFor` throws when it is missing), and a row in the inventory of
`docs/json-golden-provenance.md` whose counts are re-derivable from the bytes
(`tests/helpers/source-counts.ts`, which imports nothing from `src/`). Every `IndexInfo` and legacy
`Index` column must be **declared** by an entity of the same fixture (`fixtures-content.test.ts:274-294`).
The construct statement required by `docs/test-strategy.md:184-192` is carried, for all 39 existing
fixtures, by the registry `purpose` and `specRefs` (no existing fixture has a file comment and no test
checks one); a comment line would also change the fixture's comment count and provenance. Whether the
registry `purpose` satisfies that rule for the new fixtures is part of D-10d.

**Verdict per proposed fixture** (each checked against every guard of the inventory below):

| ID | Content | Registerable without relaxing any existing guard? |
|---|---|---|
| `idx-01` | the exact 22-line mixed-spelling document below | **No.** `fixtures-content.test.ts:350-353` requires `^Index=` and **no** `^IndexInfo=` whenever the codes include `S_LEGACY_KEY`/`V_INDEX_LEGACY_ONLY`. **Inline** unless D-10a |
| `idx-02` | `FORMAT:19`: `ent_a` with `Index=ix1=0,c1` and `IndexOption="OPT1"`; `ent_b` with `IndexOption="OPT2"` **only**; `ent_c` with `Index=ix3=7,a,b` (out-of-range flag, `observed`). Measured: `degraded`; `S_LEGACY_KEY` lines 10, 11, 17, 24; `V_INDEX_LEGACY_ONLY` for `ent_a` (line 10) and `ent_c` (line 24) only | **Yes**, with count updates only |
| `idx-03` | `FORMAT:21` canonical oddities, one entity: a two-element record, a five-element record, an absent flag (`IndexInfo="ix"`), an empty column list `""`, a written-empty option `""` next to an absent option, a space after a comma. **No trailing empty slot and no list ending in a comma**: those decode to `raw: ""` with a real span and `origin: "declared"`, which `json-provenance.test.ts:420-425` forbids (a quoted `""` passes); they are the inline test T-20b | **Yes**, after that removal; each remaining construct is verified against the provenance classes in WU-3, not assumed |
| `idx-04` | `FORMAT:19` legacy oddities, **one entity per `Index` line** (no `S_DUPLICATE_KEY`): `Index=ix=7,a,b`, `Index=ix=,a`, `Index=ix=0`, `Index=ix`, `Index==0,a` | **Yes**, with count updates only |
| `idx-05` | an `IndexInfo` with option DDL inside a `[View]` and an `Index` inside a `[Subtype]`, next to one real entity. Measured: `S_UNKNOWN_KEY`×2, `V_VIEW_COLUMNS_UNKNOWN`×1, `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP`×1 (all `info`, status `ok`); `unsupported` 3; `keys.preservedRaw` 2 | **No.** `fixtures-content.test.ts:398-401` requires an *unknown section header* whenever `S_UNKNOWN_KEY` is expected, and `json-source-counts.test.ts:185-216` pins that exactly three fixtures preserve a key. **Inline** (T-23); it would need two further guard relaxations, which are not proposed |
| `idx-06` | hostile index, column, entity and option text (§7.3 list, every name synthetic, every column declared) | **Conditionally yes.** Each raw must remain a single-line slice of its own line (`json-provenance.test.ts:386-397`); a construct that fails the classification moves inline, which lowers the count |

**The number of genuinely registerable fixtures is therefore four** (`idx-02`, `idx-03` reduced,
`idx-04`, `idx-06`) **under D-10b**, and **five under D-10a** (adding `idx-01`). `idx-05` is inline under
both, and the trailing-empty-slot, mixed-spelling, canonical + option-only and example C cases are inline
under D-10b. Neither "five" nor "six" of earlier revisions is supported.

**`idx-01`, exact bytes** (UTF-8 BOM, LF; the document whose measured output §7.6 C reproduces; inline
under D-10b, registered under D-10a):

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

Measured with the accepted build: `status degraded`, exit `0`; diagnostics `S_LEGACY_KEY` (info) at lines
14, 15 and 16 and `S_DUPLICATE_KEY` (warning) at line 16 (four diagnostics, no `D_BOM_MISSING`, no
`V_INDEX_LEGACY_ONLY`); completeness sections 3, keys 15, lines 22. Decoded records: line 11 canonical
`unique`, columns `c1`,`c2`, option `WITH (x=1)` `declared`; line 12 canonical `uniqueness null`, token
`"7"`, option `""` `declared` (raw `"\"\""`); line 13 canonical `non-unique`, `elementsSeen 2`, option
`defaulted`; line 14 legacy `observed`, `ix_old`, `non-unique`, `c1`; line 15 `IndexOption` payload
`IXOP_MARKER`; line 16 legacy `unrecognised`, payload `not-a-known-shape`.

**Complete inventory of fixed-count, list, distribution and provenance guards** (verified at the
baseline; "derived" rows iterate the registry and need no edit). "+4" = D-10b, "+5" = D-10a.

| Guard (file:line) | Today | +4 | +5 | Kind of change |
|---|---|---|---|---|
| `tests/cli-byte-regression.test.ts:159` `toHaveLength(44)` (44 × 2 = **88 runs**); `:160-161` golden dir names set-equal to the case list; `:64-66` set = registry | 44 | 48 (**96 runs**) | 49 (**98 runs**) | count for newly registered fixtures; the new goldens must exist |
| `tests/helpers/cli-expectations.ts:39-…` hand-written exit/stderr table | 44 entries | +4 | +5 | additive entries |
| `tests/catalog.test.ts:37`, `:133` `CATALOG_SIZE = 51`; `:199-200` and `cli-tables-differential.test.ts:223-243` | 51; derived | 55 | 56 | count; the derived ones need nothing |
| `tests/fixtures-content.test.ts:99` `toHaveLength(51)`; `:100-151` ordered id list | 51 | 55 ids | 56 | count and list |
| `tests/fixtures-content.test.ts:274-294` columns declared; `:340` ≥1 source fact | rules | satisfied by construction | same | none |
| `tests/fixtures-content.test.ts:346-405` per-code raw markers: `:350-353` (legacy codes ⇒ `^Index=` and no `^IndexInfo=`), `:398-401` (`S_UNKNOWN_KEY` ⇒ unknown section) | rules | `idx-02`, `idx-03`, `idx-04`, `idx-06` satisfy them | `idx-01` needs D-10a | none, or D-10a |
| `tests/budget-measure.test.ts:921`, `tests/schema-coverage.test.ts:597` synthetic `toHaveLength(39)` | 39 | 43 | 44 | count |
| `tests/json-golden-guards.test.ts:136`, `tests/json-goldens.test.ts:597`, `:1596` `toHaveLength(44)` + `GOLDEN_IDS` | 44 | 48 | 49 | count and id list |
| `tests/json-source-counts.test.ts:114` (44), `:157-158` (`counted` 42, `fatal` 2), `:183` (non-vacuity), `:185-216` (the `preserving` list: exactly `hst-04`, `txt-04`, `txt-07`), `:222` (`['fmt-02','sem-04']`) | literals | 48; `counted` 46; list unchanged (the new fixtures preserve nothing, to be verified in WU-3) | 49; 47 | corpus-wide literals, see D-10c |
| `tests/json-provenance.test.ts:732,733,745` (`schemaBearing` 42, fatal `['enc-04','hst-02']`, `audited` 42); `:753-758` (`declared` 1380, `defaulted` 65, total 1445, `inferred` 40, `keyRaw` 144); `:761-768` (`rawElements` 391, positions 215, pages 164, domains 4, commonFields 8, page refs 56/3/1, domain refs 1/0); `:779-789` (classes A16 B462 C879 D8 E10 F4 G1 = 1380); `:797-802` (four multi-line spans); `:884-917` (`maxClaims` 11, shared lines 254, header claims 6, raw claims 2, unclaimed) | literals over the whole corpus | every population total and the class counts (E for index columns, C for elements, F for legacy slices) change | same | corpus-wide literals, see D-10c |
| `tests/json-provenance.test.ts:365-371`, `:386-397`, `:420-425` (the rule: non-empty raw ⇒ declared with a real single-line span whose class is not `null`; **empty raw ⇒ `span: null` and `defaulted`/`absent`**) | rule | all new goldens must satisfy it | same | none; this is what removes the trailing-empty-slot case |
| `.gitignore:165-203` exact negations (G-8/G-9) | 39 lines | +4 exact lines | +5 | additive, one file per line, no wildcard |
| `docs/test-strategy.md:413,423,506,580`; `docs/json-golden-provenance.md` inventory | "39" / 44 rows | 43 / 48 | 44 / 49 | documentation; one independent derivation row per golden |

**Updating a count versus weakening an assertion.** The count-for-new-fixtures rows keep their equality
form (`toHaveLength(N)`, `toEqual([...])`, set equality) and move by exactly the number of newly
registered fixtures, keeping the exhaustive one-to-one comparison between registry, committed bytes,
goldens and `.gitignore`. It would be a **weakening** to replace a literal by `>=`, to drop an id list, to
skip a fixture, to let `expectationFor` default, or to edit an existing golden, expected diagnostic or
expectation entry to make a test pass; none of those is proposed.

**Protecting the original corpus and its distributions (D-10c).** The corpus-wide provenance and
source-count literals are sums over *all* goldens, so registering a fixture necessarily changes them. The
proposal protects the original 44-fixture / 88-run baseline in two parts:

1. *Recommended:* introduce a literal `ORIGINAL_CORPUS` (the 44 ids) and evaluate every **existing**
   literal assertion over that subset, **unchanged in value** (so `declared 1380`, the classes
   `A16 B462 C879 D8 E10 F4 G1`, `shared lines 254`, … keep meaning exactly what they mean today); add
   parallel assertions for the new fixtures whose literals are derived **independently** by hand from the
   new fixture text and `tests/helpers/source-counts.ts`; add one reconciliation `all == original + new`
   for the schema-bearing and audited counts. This edits existing test files, so it needs approval.
2. *Alternative:* raise each corpus-wide literal by the independently derived delta. The diff is smaller
   but the original distribution is no longer separately visible.

Either way the 44 pre-existing fixtures, their 44 goldens and their 44 expectation entries are **not
touched** (T-42: the PR shows only additions and the listed count/list edits). Optionally an additive
assertion pins the 44 original ids as a subset of the registry so the baseline survives later additions.

**Independent coverage of the new fixtures.** Each registered fixture is covered by: its independently
derived `inspect` golden (G-10 and the provenance guards), the hand-authored whole-output text expectation
(T-14), the JSON projection compared with `inspect`'s records (T-30), the `summary` arithmetic (T-32) and
its row in the provenance inventory. There are **no** committed goldens for `tables`/`columns`/`relations`
and none is proposed for `indexes`: the new goldens are `inspect` goldens of the new fixtures, and the
command's own output is covered by the hand-authored expectations and the in-process oracle comparison.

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
| `COMMANDS`, `CliCommand`, USAGE and `--help` text (`src/cli.ts:69-137`) | add `indexes` | The help text is user-visible and pinned by tests. |
| The misuse sentence `missing a command (inspect, validate, tables, columns or relations)` (`src/cli.ts:260-265`) and the exit-code block that names `tables, columns or relations` (`:108-111`) | list `indexes`, or leave the sentence stale | Either edits pinned expectations (`tests/cli-argv.test.ts:68-133` `HELP_LINES`/`USAGE_LINES`, `:194-242` byte equality and the misuse sentence; `tests/cli-relations.test.ts:619`; `tests/cli.test.ts:156-168`) or ships an inaccurate message; the Skill (`skills/a5er-cli/SKILL.md:9,87`, `evals/evals.json:105`: "five commands") and the proposals repeat the list. **D-6.** AGENTS.md forbids editing expectations to make a test pass; here the expectation change is a deliberate contract change that must be approved first. |
| `JsonDocument` union and `JsonIndexesCommand` (`src/json/envelope.ts:938-942`) | add a fourth view envelope | Type-level, additive; consumers that switch exhaustively on `command` need a new arm. |
| `selectColumnsObject` | generalise into a neutral selection helper with a per-command eligibility policy | Behaviour-neutral refactor of `columns`; must be proved by the existing `columns` tests unchanged. |
| `jsonIndexes` (+ its three record serialisers) and the five note renderers/helpers of §10.1 | add `export` only (nothing is moved); all are private today | Must be proved by `inspect` byte fence and the `tables` text tests unchanged. |
| `BudgetProfile`, `BudgetCounter`, `DEFAULT_RESOURCE_BUDGETS` | new profile `'indexes'` and one counter (§10.2); the `tables` and `envelope` profiles are **not** touched | Admission policy; the ceiling needs a recorded calibration and its own approval, and the command may not be enabled before it (§10.2 integration gate, D-5). |
| Fixture registry, `.gitignore`, G-8/G-9 and the count, list, distribution and provenance guards of §11.3 | four (D-10b) or five (D-10a) new fixtures | Each new `.a5er` is a registry entry plus an exact-file negation; every fixed count moves by the number of new fixtures. |
| `tests/json-provenance.test.ts` and `tests/json-source-counts.test.ts` corpus-wide literals | freeze the original 44-id corpus and add parallel assertions (recommended) or raise by derived deltas | Edits existing guard files; **D-10c** needs approval. |
| `tests/fixtures-content.test.ts:350-353` | only if D-10a is chosen | Relaxes one existing assertion; needs explicit approval (§11.3). |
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
| R-10 | Fixture guards (`fixtures-content.test.ts:350-353`, `:398-401`; `json-provenance.test.ts:420-425`; corpus-wide literals) block `idx-01`, `idx-05` and trailing-empty-slot goldens | §11.3: four registerable fixtures, the rest inline; D-10a/c/d are user decisions |
| R-11 | Selection inherits `columns`' limits (no absent-`PName` selection, no operand starting with `-`) | §5.2 states them; changing them is D-1b and affects `columns` too |
| R-12 | An `IndexOption`-only entity raises no warning | §6.3 case c; shown and counted, no diagnostic (D-4); in a degraded document it has no local finding (T-12b) |
| R-13 | An existing real-pipe test failed once in a full run (cause not established) | real-pipe tests are supplementary (T-36b); failure semantics are accepted on deterministic injected tests |

## 13. Open questions and decisions requiring approval

Nothing in this section is approved. A recommendation below is the author's, not the user's approval,
and a reviewer's agreement with it is not approval either.

### 13.1 Decisions

| ID | Question | Recommendation (not approval) | Alternatives |
|---|---|---|---|
| D-1 | Interface | **B** `indexes <file> [<entity>]` (§5) | A (whole-diagram only, add the operand later); C/D/E rejected (§4) |
| D-1b | The selection rule itself (§5.2): inherit `columns`' limits (empty and absent `PName`, no `--`, `PName` not unescaped), or change them | inherit unchanged, state them, add `indexes` tests | add a `--` terminator, allow selecting an entity by section number, unescape `PName`: each changes the argv grammar and `columns`, so a separate proposal |
| D-2 | A selected view or subtype | exit `4` with a specific message (§9.2) | exit `0` with an empty answer |
| D-3 | Show option / payload text in the default text output and JSON. What is shown differs by source: a canonical `IndexInfo` option is the **decoded** value (element content, unescaped; `raw` is the quoted element); a legacy `IndexOption` or unrecognised `Index` is the **raw payload** (quotes and escapes untouched, no decoding); an absent option is a `defaulted` empty value | yes, as just described; escaped in text only; the confidentiality rules of §8.8 govern where the output may go | omit `TEXT` in text and keep it in JSON only; a `--no-options` style flag (rejected: first boolean option) |
| D-4 | New diagnostics for flag outside `0`–`2`, short/long `IndexInfo`, duplicate names, unknown column, `IndexOption`-only entity | none now; relay existing codes; count in `summary` | additive diagnostic codes with fixtures (G-3), as a separate proposal |
| D-5 | Admission for index columns (§10.2). **D-5a**: a new `indexes` profile (the `tables` ceilings plus `indexColumnCountUpperBound`, compared last); no default budget and no default pipeline exist until WU-8; dark-stage testing and calibration use explicit injected budgets; the enable guard compares the budget the dispatch consumes with an exactly pinned approved record; a ceiling chosen **only** after a separately authorised, recorded calibration. **D-5b**: whether the existing shared profiles should ever count index columns | D-5a as stated; **no placeholder or uncalibrated ceiling may enable the command** (a `0`/negative sentinel cannot be constructed and a positive placeholder would be a real ceiling, so none exists); D-5b: do not change `tables`/`envelope` implicitly | extend the shared `tables` profile (changes existing refusals; needs its own approval and tests) |
| D-6 | Command list in the misuse sentence and help | extend both, and update the pinned expectations of §12.2 in the same approved change (WU-8) | leave the sentence unchanged |
| D-7 | Show roles per record and per-entity `primarySource` | yes, relayed as decoded | hide roles in text |
| D-8 | Resolve index column names against declared columns | not in this design | a later proposal with its own diagnostic, fixtures and budget |
| D-9 | `contractVersion` | stay `0.1.0` (additive, §8.6) | bump only if any existing envelope must change (separate approval) |
| D-10 | Fixtures and goldens. **D-10a**: register `idx-01` too (requires amending `fixtures-content.test.ts:350-353` so that `S_LEGACY_KEY` needs `^Index=` or `^IndexOption=` while `V_INDEX_LEGACY_ONLY` keeps both assertions; five fixtures). **D-10b**: no existing guard is relaxed; four fixtures (`idx-02`, `idx-03` reduced, `idx-04`, `idx-06`); mixed spelling, canonical + option-only, trailing-empty slots and view/subtype keys are inline. **D-10c**: how the corpus-wide provenance and source-count literals are extended (freeze the original 44-id corpus and add parallel assertions, or raise by derived deltas). **D-10d**: confirm that the registry `purpose`/`specRefs` satisfy the construct-statement rule of `test-strategy.md:184-192` as they do for the existing 39 | D-10b, with D-10c's freeze; D-10a only on explicit approval of the guard change | inline-only tests (weaker: no goldens) |
| D-11 | Text order: by line (interleaved) or grouped by source | by line | grouped canonical → legacy → options |

### 13.2 Separate authorisations (none is granted by this document)

Design acceptance · implementation of any work unit · the calibration run and the choice of a ceiling value ·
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
| WU-0 | Approve this design; decide D-1…D-11 (incl. D-1b, D-5a/b, D-10a/b/c/d) | — | recorded decisions; no code |
| WU-1 | Behaviour-neutral refactor: neutral object-selection helper (eligibility per command); `export` (only) of `jsonIndexes` + its three serialisers and the note renderers/helpers listed in §10.1 | WU-0 | all existing suites and the 88-run byte fence unchanged; no golden edit; no emitted byte changes |
| WU-2 | Envelope types, the pure projection `src/view/indexes.ts`, the type-level test; confirm `startLine == keyLine` for single-line records. Evidence: existing fixtures and inline documents only | WU-1 | JSON facets: T-01, T-02, T-03, T-04a, T-05, T-06, T-07, T-08, T-09, T-10, T-11a, T-11b, T-12c, T-15, T-17, T-19a, T-19b, T-19c, T-20b, T-22b, T-23, T-26, T-27, T-28, T-29a, T-30, T-32, T-43/T-44 (JSON), T-46 (JSON, summary, diagnostics), T-25 (encoder); `contractVersion` `0.1.0`; `readonly schema?: never`. **Not** text, **not** `indexes`-profile behaviour, **not** registered fixtures |
| WU-3 | The registered fixtures per D-10, their registry entries, `.gitignore` negations, independently derived `inspect` goldens, `cli-expectations` entries, provenance rows, the count/list updates of §11.3 (and D-10c); generated large-input helpers | WU-2, D-10 | T-04b, T-12a, T-12b (JSON), T-13, T-20a, T-21, T-22a (JSON), T-30 and T-32 over the new fixtures, T-24b (encoder bytes), T-42 (only additions; the 88 pre-existing runs byte-identical); G-8/G-9, the fixtures-content and provenance guards |
| WU-4 | The text renderer `src/text/indexes.ts` with hand-authored whole-output expectations | WU-3 | text facets: T-01, T-02, T-03, T-04a, T-04b, T-05, T-06, T-07, T-08, T-09, T-10, T-11a, T-11b, T-12a, T-12b, T-14, T-15, T-20a, T-20b, T-21, T-22a, T-23, T-24a, T-24c, T-25 (renderer stress, permissive injected budget), T-27, T-31, T-43, T-44, T-46 |
| WU-5 | The dark command module (Phase A/B, argv operand function, writer wiring, failure phases): **no default pipeline, not registered**, reachable only through the in-process seam | WU-4 | T-06 (exit), T-16, T-18, T-19a, T-19b (exit), T-19d and T-34 (operand function only), T-33a, T-33b (in-process-constructible fatal conditions), T-33c, T-35, T-36a, T-37a, T-38a…T-38g — all with injected pipelines and `ControlledWritable`, portable; the existing commands' suites unchanged; the module is unreachable from the built CLI |
| WU-6 | Admission, dark: `indexColumnCountUpperBound` in `measure`, the `indexes` profile in `withResourceBudget`, comparison last in the post-scan gate, `E_LIMIT_BUDGET` for the new counter, `indexesEnableViolations` and its production assertion. **No** `DEFAULT_RESOURCE_BUDGETS.indexes`, no default pipeline | WU-5 | T-39a, T-39c (function with its allowed and rejected states; production assertion passing because nothing is registered), T-29b, T-33b (`E_LIMIT_BUDGET`), T-40, T-45a, T-45b; the `tables`/`envelope` profiles and `DEFAULT_RESOURCE_BUDGETS` byte-for-byte unchanged |
| WU-7 | **Calibration and ceiling approval — separately authorised.** Run the empirical calibration (T-39b) against the real candidate command with injected candidate budgets, record it, propose a ceiling; the approver decides and records the approved values | WU-6 | T-39b: a recorded calibration and an explicit ceiling approval; stated as operational policy, not a memory bound; issue #27 updated by its owner and **not** closed by this work. No repository constant changes |
| WU-8 | **Enable, one change:** add `DEFAULT_RESOURCE_BUDGETS.indexes` with the approved values, the command's default pipeline and `COMMANDS`/dispatch/help/USAGE/misuse sentence (D-6), update the pinned expectations of §12.2 | WU-6, WU-7 | T-39c (production assertion with the approved record, allowed state), T-45c, the CLI facets: T-11a, T-16, T-18, T-19d, T-24b, T-24c, T-27, T-28, T-33a, T-33b, T-33c, T-34, T-35, T-36b (POSIX, supplementary), T-37b (**Linux only**), T-40, T-41, T-42, T-43, T-44, T-46 (all spawned, both formats where the row says so); `build`, `typecheck`, `lint`, `format:check`, `test` green on the full CI matrix. **No earlier merge makes `indexes` reachable** |
| WU-9 | README, help examples, `docs/architecture.md` / `test-strategy.md` / `human-cli.md` corrections, Agent Skill update | a verified, released `indexes` | documents only shipped, verified behaviour; separate PR |

The alternatives that satisfy the same rule: WU-5 and WU-6 reviewed as **one dark unit** (it adds no
registration and no default, so it exposes nothing), and WU-7's approved record merged **together with**
WU-8 as one change. In every plan, registration and the approved default budget arrive in the same change
and never earlier; any plan that exposes the command with the gate missing, partial or uncalibrated is
outside this design.

Implementation must not be started, and no unit above is authorised, by merging or approving this
document.
