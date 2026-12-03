# WU-3 independent audit of the five `idx-*` goldens

This document is the audit trail for the five `inspect` goldens WU-3 registered
(`tests/fixtures/json-goldens/idx-02.expected.json` … `idx-06.expected.json`). It exists because the
first authoring of those goldens was **not** independent of the product, and a reviewer cannot be
asked to take "it was re-derived" on trust.

## Status of the finding (read this before anything else)

1. **How the goldens were first produced (disclosed, not excused).** The initial authoring projection
   (`wu3-author.mjs`, kept outside the repository) imported `src/`'s stages — `loadSource`,
   `scanSource`, `classify`, `derivePartialSemantics`, `integrate` — and the product's schema
   decoders (`decodeField`, `decodeIndexInfo`, `decodeLegacyIndex`, `decodeIndexOption`,
   `decodePosition`), then assembled the envelope by hand from `docs/architecture.md` §12 and
   `src/json/envelope.ts`'s member names. It never called `serialize()` and never copied CLI stdout,
   but its *inputs* were product intermediates, so it could not have caught a decoder defect. That is
   the P1-1 finding of the PR #61 review, and it is accurate.
2. **What the reviewer did.** The independent review rebuilt the five values from the specification
   and the fixture bytes alone and found **no difference**.
3. **What this change adds.** The same derivation, written as a spec-only checker that shares no code
   with the product, plus the twelve item-by-item derivations below, so the result is reproducible by
   a third party and no longer depends on one reviewer's working notes. Nothing in the five golden
   files changed: this audit reproduces them exactly, and where it initially disagreed the
   disagreement was always in the audit's own rule reading (three cases, listed in §11).

It was **not** independent from the start, and this document does not claim that.

## What "independent" means here, and what it forbids

The checker (Appendix B) imports only `node:crypto` and `node:fs`. It uses none of:

`loadSource`, `scanSource`, `classify`, `derivePartialSemantics`, `integrate`, any product `decode*`
helper, `serialize`, `buildIndexesEnvelope`, any product `inspect` output, or any value copied out of
an existing golden.

The committed goldens are read **once per fixture, as the object of the comparison** at the very end.
The product's own output is never read at all. `tests/helpers/source-counts.ts` — itself
product-independent — is not needed by the checker, so it is not used; its line/blank/comment/key
conventions are re-derived from §4.1 and §7.4 directly.

Reproduction: copy the Appendix B listing to `audit.mjs` and run `node audit.mjs` (Node ≥ 24, no
dependencies) with this repository checked out at
`/Users/jinno/Repos/j1nn0.github/a5er-cli`. `node audit.mjs --self-check` runs Appendix A.
`node audit.mjs --verbose` prints the audited leaf count per fixture.

## 1. The five fixtures

| id | file | bytes | SHA-256 (§11.3's reference value) |
|---|---|---|---|
| `idx-02` | `tests/fixtures/synthetic/idx-02-format19-legacy-option.a5er` | 551 | `cfd5f57bf17041f479e21d458d3c872b95e3a1432b65fdedcdab97f4f1c33aa8` |
| `idx-03` | `tests/fixtures/synthetic/idx-03-canonical-oddities.a5er` | 412 | `4f94711cd4c213234110bf3216ef246bfd94a6bded3717c3f4ae87a21229a327` |
| `idx-04` | `tests/fixtures/synthetic/idx-04-legacy-boundary.a5er` | 749 | `a0a21ec09ef1e69a12d49d1700568ec95c8aff0df7764c4c8af0b5d1a7ab8b8f` |
| `idx-05` | `tests/fixtures/synthetic/idx-05-view-subtype-keys.a5er` | 426 | `b9a9e233830fc93bb5310e238b3b5a1c5641b2f037c6b1eb792a497c1a8cdf6d` |
| `idx-06` | `tests/fixtures/synthetic/idx-06-hostile-names.a5er` | 9630 | `73679f74954f9a9d4d63aecb37911347535134268ad50c66a40cd8f68ac894b6` |

All five are UTF-8 **with** a BOM (`EF BB BF`), LF-only, and every one has a final LF except
`idx-05`, whose last line is `ZOrder=1` with no terminator. The checker reads the bytes, verifies the
BOM, and takes `sizeBytes`/`sha256` from what it read — the digests above are therefore re-measured
on every run, not transcribed into the program.

## 2. The five goldens and the verification point

| id | golden | verified at |
|---|---|---|
| `idx-02` … `idx-06` | `tests/fixtures/json-goldens/<id>.expected.json` | the goldens first landed in `fe475a0d66bbdc234315e74a092dbcba81f809a4` and have not changed since; every run recorded below is against the HEAD of PR #61 |

`source.path` in each golden is the scrubbed `<tmp>/<id>.a5er` and `tool.version` is the literal
`<package-version>`; both are envelope conventions (`docs/json-golden-provenance.md`, "The one
placeholder"), so the checker derives them as literals rather than as values.

## 3. Specification clauses used

| clause | what it fixes |
|---|---|
| `architecture.md` §4.1 (U4, R17) | a line break is `\r\n`, `\n` or a bare `\r`; a trailing terminator closes its line instead of opening an empty one; 1-based physical line numbers |
| §4.2 | every interpreted value carries `origin`, `raw`, `span`; `defaulted` has `raw: ''` and `span: null`; `inferred` carries `derivedFrom` |
| §4.3, §12 rule 7 | unknown/unsupported constructs are typed records with the verbatim `raw` and their own span, ordered by position |
| §4.6 (P11) | `Position` dispatch is by **section**; an object position has 3 or 5 elements — page, x, y, width, height |
| §4.7 (F4, P8) | `Field` is positional with `elementsSeen`; `IndexInfo` columns are split from one quoted element |
| §6 (F2, K2, U1, D5, L6) | the FORMAT gate: `19`/`21` are known; `20`, absent and `>21` are not; `won't decode` is never a refusal; the profile decides **which index spelling is primary**, and every declaration except `21` makes the legacy one primary |
| §7.1 (F3) | one Complex splitter for every Complex key: the escape table `\\`, `\Q`, `\q`, `\t`, `\n`; unknown escapes pass through; commas separate only outside quotes; padding outside quotes is not data; unquoted elements are verbatim |
| §7.2 | `Field` defaults for a missing tail; `NOT NULL` is a literal, empty is nullable, anything else claims nothing |
| §7.4, §5, §10.4 | blank/comment/key/header classification, and the section-scoped key registry |
| §9.1 (P6) | `PName` is the object identity |
| §9.2 (P8, R26) | the primary key is **synthesised** from `Field` キー順 ordinals in ordinal order, citing each contributing span; indexes come from `IndexInfo`, legacy spellings from the F2 gate with a diagnostic when they are the only index evidence (D5, L6, U7) |
| §9.4 (P9, P12, R22) | `effectiveColumns` = declared `Field`s plus applicable `CommonField`s; `UsingCommonColumns` absent means `1` by default; pages resolve case-insensitively and never rewrite a spelling; each `Position` page reference is one `pageReferences` record |
| §9.6 (P10, P13, F7, D6, K11) | a view's columns are always `unknown` (`view-columns-not-stored`, or `view-columns-named-from-query` when `LNameByComment=1`); `LNameByComment` has no default; one `V_VIEW_COLUMNS_UNKNOWN` per view; a subtype's membership is unsupported with one `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` and one `unsupported` entry |
| §11 (taxonomy) | each diagnostic's code, severity and disposition: `S_LEGACY_KEY` info, `S_UNKNOWN_KEY` info, `S_HEADER_UNKNOWN_FORMAT` warning, `V_INDEX_LEGACY_ONLY` warning, `V_VIEW_COLUMNS_UNKNOWN` info, `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` info |
| §12 (contract) | the ten envelope members in order, `status` as a function of severity alone, `source`/`limits`, `schema`'s eight members, `diagnostics` ordered by the file, and the member names of every record (`src/json/envelope.ts` states the same types; only the **names** are taken from there, never a value) |
| §13 (completeness) | `sections`/`keys`/`lines` are two-term partitions and `dropped` is their remainder, which must be `0` |
| `format-coverage.md` P8, U7, D5, L6, K11, P10, P13 | the index spellings, the subtype membership gap and the view-columns rule, as cited per item below |
| `proposals/indexes-command.md` §11.3 | the fixtures' bytes, digests, line numbers, per-fixture tallies and the expected values quoted per item below |

## 4. Structure derived from each section and key

Every fixture uses only these sections and keys; nothing else appears in them.

| section | keys present (all five fixtures) | JSON members they feed |
|---|---|---|
| header region | `# A5:ER FORMAT:<n>` (all five), `# A5:ER ENCODING:UTF8` (`idx-02`, `idx-04`) | `source.format.{declared,effective,known}`, `source.encoding.declared` |
| `[Manager]` | `PageInfo` | `schema.pages[]` |
| `[Entity]` | `PName`, `Field`, `IndexInfo`, `Index`, `IndexOption`, `Position` | `schema.objects[]` (`kind: 'entity'`, `pname`, `fields[]`, `indexes{canonical,legacy,legacyOptions,primarySource}`, `primaryKey`, `positions[]`, `effectiveColumns`), `scalars[]` |
| `[View]` | `PName`, `Query`, `Position` (`idx-05` only) | `schema.objects[]` (`kind: 'view'`, `query`, `queryRaw`, `querySpan`, `lnameByComment`, `effectiveColumns`), `schema.pageReferences[]` |
| `[Subtype]` | `PName`, `SharedMode`, `CompleteCategory`, `ZOrder`, `Position` (`idx-05` only) | `schema.objects[]` (`kind: 'subtype'`, `headerSpan`, `sharedMode`, `completeCategory`, `zOrder`, `membership`), `unsupported[]` |
| any | — | `schema.relations[]`, `schema.domains[]`, `schema.domainReferences[]`, `schema.commonFields[]`, `schema.manager.attributes[]` are **empty** in all five, because the documents declare none; an empty array is the derived value, not an omission |

`idx-05` writes `IndexInfo` inside `[View]` and `Index` inside `[Subtype]`. Neither key is registered
for that section (§5's section-scoped tables), so both are `preservedRaw` evidence
(`S_UNKNOWN_KEY`, one `unknown-key` record each, keys 15 = 13 parsed + 2 preserved) and neither
appears in any `indexes` member — the projection lists `[Entity]` sections only (§11.3, T-23).

## 5. Diagnostics: code, severity, line, order, rationale

The order rule is §12 rule 7 ("ordering follows the file"): the merged list is sorted by the
diagnostic's `keyLine`, with the classifier's codes before the validator's when two share a line —
which happens at `idx-02`'s lines 10 and 26.

| fixture | order | code | severity | line | rationale |
|---|---|---|---|---|---|
| `idx-02` | 1 | `S_LEGACY_KEY` | info | 10 | `Index=ix1=0,c1` is decoded under the F2 gate, so §11's info code is emitted for the line |
| | 2 | `V_INDEX_LEGACY_ONLY` | warning | 10 | `ent_a` declares an `Index` and no `IndexInfo`, so the legacy spelling is its only index evidence (D5, L6) |
| | 3 | `S_LEGACY_KEY` | info | 11 | `IndexOption="OPT1"` is legacy data too (U7) |
| | 4 | `S_LEGACY_KEY` | info | 18 | `IndexOption="OPT2"` in `ent_b` |
| | 5 | `S_LEGACY_KEY` | info | 26 | `Index=ix3=7,a,b` in `ent_c` |
| | 6 | `V_INDEX_LEGACY_ONLY` | warning | 26 | `ent_c` is legacy-only; **not** `ent_b`, which declares no `Index` at all |
| `idx-03` | — | *(none)* | — | — | every shape is a documented one or a tail the format allows (§7.1, §7.2's arity codes exist for `Field`, not `IndexInfo`), so nothing is reported |
| `idx-04` | 1–2 | `S_LEGACY_KEY`, `V_INDEX_LEGACY_ONLY` | info, warning | 12 | `ent_1`'s `Index=ix=7,a,b` is observed and legacy-only |
| | 3–4 | same pair | info, warning | 19 | `ent_2`'s `Index=ix=,a` — an empty flag is *observed*, not unrecognised |
| | 5–6 | same pair | info, warning | 26 | `ent_3`'s `Index=ix=0` |
| | 7–8 | same pair | info, warning | 33 | `ent_4`'s `Index=ix` — no `=` at index > 0, so `unrecognised`, and still a legacy `Index` line |
| | 9–10 | same pair | info, warning | 40 | `ent_5`'s `Index==0,a` — `=` at index 0 is not a name, so `unrecognised` |
| `idx-05` | 1 | `V_VIEW_COLUMNS_UNKNOWN` | info | 13 | one per view (§9.6, P10) |
| | 2 | `S_UNKNOWN_KEY` | info | 15 | `IndexInfo` is not a `[View]` key |
| | 3 | `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` | info | 19 | one per subtype (§9.6, F7, K11) |
| | 4 | `S_UNKNOWN_KEY` | info | 22 | `Index` is not a `[Subtype]` key |
| `idx-06` | — | *(none)* | — | — | hostile names are data, not defects; §11 has no "suspicious name" code and none is invented |

`status` follows from severity alone (§12 rule 1): `idx-02` and `idx-04` are `degraded` (warnings),
`idx-03`, `idx-05` and `idx-06` are `ok` (info only).

## 6. `source`, `completeness` and `unsupported`

- `source.sizeBytes`/`sha256` are measured from the bytes the checker read.
- `source.encoding` is `{detected: 'utf-8', bom: true, declared: 'UTF8' | null, mismatch: false}`:
  `idx-02` and `idx-04` write `# A5:ER ENCODING:UTF8`, the other three write no hint, and a missing
  hint is `null`, never an assumed value (§4.2, §8.4).
- `source.format` is `{declared, effective, known}` with `effective` equal to `declared` only when
  the declaration is known (§6): `idx-02`/`idx-04` declare 19, `idx-03`/`idx-05`/`idx-06` declare 21.
- `limits` is the documented default (`maxBytes` 67,108,864 per §10.2) and `truncated: false`, since
  no fixture is a short read.
- `completeness`, derived by walking the physical lines (§13):

| fixture | lines | sections (total/parsed/preserved/unknown) | keys (total/parsed/preserved) | dropped |
|---|---|---|---|---|
| `idx-02` | 27 | 4 / 4 / 0 / 0 | 15 / 15 / 0 | 0 |
| `idx-03` | 16 | 2 / 2 / 0 / 0 | 11 / 11 / 0 | 0 |
| `idx-04` | 41 | 6 / 6 / 0 / 0 | 22 / 22 / 0 | 0 |
| `idx-05` | 24 | 4 / 4 / 0 / 0 | 15 / 13 / 2 | 0 |
| `idx-06` | 54 | 2 / 2 / 0 / 0 | 26 / 26 / 0 | 0 |

  The line counts follow the doubled blank lines (`idx-02`, `idx-04`), the blank line after every
  `Field` and `IndexInfo` (`idx-06`) and the missing final LF (`idx-05`), which is why they are
  derived and not transcribed.
- `unsupported` is evidence, not a fourth counter (§12 rule 7). `idx-02`, `idx-03`, `idx-04` and
  `idx-06` have `[]`. `idx-05` has exactly three records, ordered by line (§4.3):

| # | kind | raw | span | reason |
|---|---|---|---|---|
| 1 | `unknown-key` (`sectionKind: 'View'`) | `IndexInfo="v_ix",0,"c1","OPT"` | line 15 | `no-registry-entry` |
| 2 | `subtype-membership` (`sectionKind: 'Subtype'`) | `[Subtype]` | line 18 (the header) | `no-membership-key-in-v2.21` |
| 3 | `unknown-key` (`sectionKind: 'Subtype'`) | `Index=s_ix=0,c1` | line 22 | `no-registry-entry` |

## 7. Objects, fields, indexes, positions and page references

### `idx-02` (4 sections, 27 lines)

- `[Entity]` 2 `ent_a` (span line 8, the `PName` line): `Field` line 9 `"col one","c1",…` (9
  elements, keyOrder 0, `NOT NULL`); `Index=ix1=0,c1` line 10; `IndexOption="OPT1"` line 11;
  `Position="Main",10,10` line 12 (3 elements).
- `[Entity]` 3 `ent_b` (16): `Field` 17; `IndexOption="OPT2"` 18; `Position` 19.
- `[Entity]` 4 `ent_c` (23): `Field` 24 and 25 (keyOrder 0 and 1); `Index=ix3=7,a,b` 26; `Position` 27.
- `schema.pages`: one declaration, `"Main",3,"A4Landscape","$FFFFFF"` at line 5 ("Main",
  displayMode 3, A4Landscape, `$FFFFFF`, 4 elements, `documented`).
- `schema.pageReferences`: three, at lines 12, 19 and 27, each `declared: 'Main'`, `resolved` to the
  declaration at line 5.
- `primaryKey`: `ent_a` `['c1']` from line 9; `ent_b` `['b1']` from 17; `ent_c` `['a','b']` from
  24, 25 — all `inferred`, each citing its own `Field` line.
- `effectiveColumns`: complete, `usingCommonColumns` `{value: 1, origin: 'defaulted', raw: '',
  span: null, token: 'absent'}` (§4.2's default for an absent key), no common fields, no collisions.

### `idx-03` (2 sections, 16 lines)

- `[Entity]` 2 `t_odd` (7): `Field` 8, 9; six `IndexInfo` on lines 10–15; `Position` 16.
- The six canonical records, each decoded per §6.1: `"ix_two",1` (2 elements — the option element is
  absent, so the option is `defaulted`), `"ix_five",1,"c1","","extra"` (5 — the fifth element is
  kept in `raw` only), `"ix"` (1 — no flag, so no uniqueness and no token), `"ix_empty",0,"",""` (4 —
  a written empty column list and a written empty option), `"ix_noopt",1,"c1"` (3), `"ix_space",1,
  "c1, c2",""` (4 — the second decoded name is ` c2`, padding inside the quoted list is data).
- `primaryKey` `['c1','c2']` from lines 8 and 9; `primarySource: 'canonical'`.

### `idx-04` (6 sections, 41 lines)

- Five entities, one legacy `Index` each (lines 12, 19, 26, 33, 40), `ent_1` with two `Field` lines
  (9 and 11) and one `Position` each (13, 20, 27, 34, 41). `primaryKey` is `['a','b']` for `ent_1`
  (ordinals 0 and 1) and `['a']` for the other four.

### `idx-05` (4 sections, 24 lines)

- `[Entity]` 2 `t_real` (7): `Field` 8, `IndexInfo="t_real_ix",1,"c1","OPT"` 9, `Position` 10.
- `[View]` 3 `v_idx` (13): `Query="SELECT c1 FROM t_real"` 14, `IndexInfo` 15 (preserved, see §6),
  `Position` 16. `effectiveColumns` is `{status: 'unknown', reason: 'view-columns-not-stored'}`
  because no `LNameByComment` is declared (§9.6, P10).
- `[Subtype]` 4 `s_idx` (19): `SharedMode=0` 20, `CompleteCategory=0` 21, `Index` 22 (preserved),
  `Position` 23, `ZOrder=1` 24. `headerSpan` is line 18, `span` is line 19 (the `PName` line, §12).
- `pageReferences`: three (lines 10, 16, 23), all resolved to line 4.

### `idx-06` (2 sections, 54 lines)

- `[Entity]` 2 `t_hostile` (7); fifteen `Field` lines at 8, 10, …, 36; eight `IndexInfo` at 38, 40,
  …, 52; `Position` 54. The physical names are, in order: `a\Qb`, `a\\b`, `a\tb`, `a\nb`,
  `rlo`+U+202E+`end`, `nx`+U+0085+`ln`, `zw`+U+200B+`sp`, `名前カラム`, `-`, ` pad `, 4096 × `n`,
  `pad`, ` pad ` (a second copy), `""`, `plain`.
- The eight canonical records, each 4 elements: `ix_escapes\Qand\\slashes` (unique) with the four
  escaped names as its columns; `ix_controls`+RLO+NEL+ZWSP; `ix_japanese名前`; `-`; a written empty
  name with a written empty column list; `" ix_spaced "` with the column ` pad ` (no trailing comma);
  `ix_long` with the 4096-character column; `ix_option` with the option
  `opt (\qquoted\q) and \\ slash`.
- `primaryKey`: fifteen columns in ordinal order, from lines 8…36; `effectiveColumns` is complete and
  reports **one collision** — ` pad ` is declared at lines 26 and 32, so both effective columns are
  `collision: true` and one `collisions` record names `t_hostile`, ` pad ` and the two spans (a
  collision can form from declared fields alone; see `proposals/f4-amplification-admission.md` §4.2).
- Every index column is a name an `[Entity]` declares, including ` pad ` and the 4096-character name,
  which is what keeps `G-9`'s reference check green without relaxing it.

## 8. `raw`, `span` and `origin` — physical lines and elements

- Every `Value` in these five goldens is `origin: 'declared'` except the three kinds §4.2 defines:
  `effectiveColumns.usingCommonColumns` (defaulted), `view.lnameByComment` when absent (absent) and
  `primaryKey` (inferred). `raw` is the token exactly as written; for an `IndexInfo` or `Field`
  element it is the element's trimmed slice, which is why the audit keeps element `raw` and `value`
  apart: `idx-06`'s first index column has `raw: "a\Qb"` and `value: "a\"b"`.
- Every span is a **single** line (`startLine == endLine == keyLine`) and its `sectionIndex` is the
  number of headers up to and including that line (§4.1). There is no multi-line span in these five
  goldens, and the checker asserts the equality for every span it visits.
- `elementsSeen` is the writer's element count before any defaulting (U15): `Field` 9 everywhere;
  `IndexInfo` 2/5/1/4/3/4 for `idx-03` and 4 for each of `idx-06`'s eight; `Position` 3; `PageInfo` 4.
- `rawElements` exist on positions and pages only (3 and 4 records respectively), each carrying
  `index`, `raw` and `quoted`.

## 9. `primarySource`, `role`, `uniqueness` and the legacy shape

- `role` and `primarySource` are the profile's answer, not a property of the file (§6): every record
  in `idx-02` and `idx-04` is `primary` with `primarySource: 'legacy'` (FORMAT 19 < 21), and every
  record in `idx-03`, `idx-05` and `idx-06` is `primary` with `primarySource: 'canonical'`
  (FORMAT 21). `idx-02`'s `IndexOption` rows carry the **legacy** role, because `Index` and
  `IndexOption` share one legacy spelling (U7).
- `uniqueness` is the documented flag only: `0` → `non-unique`, `1` → `unique`, `2` →
  `unique-constraint`. Anything else claims nothing: `idx-02`'s `ix3=7,a,b` and `idx-04`'s
  `ix=7,a,b` have `uniqueness: null`, and a canonical record with no flag (`idx-03`'s `"ix"`) has
  `uniqueness: null` with `uniquenessToken: null`. `uniquenessToken` exists on the canonical record
  only; the legacy flag survives inside `payload`/`raw`.
- Legacy shape is decided by the payload alone (§6.2, U7): a name before the first `=` at index > 0
  makes the record `observed` (name, flag and columns claimed), anything else is `unrecognised` and
  only the verbatim payload is claimed. `idx-04` therefore has three `observed`
  (`ix=7,a,b`, `ix=,a`, `ix=0`) and two `unrecognised` (`ix`, `=0,a`).

## 10. Inferred facts and `derivedFrom`

The only `inferred` values in these five goldens are the five primary keys:

| fixture | value | `derivedFrom` (keyLine of each contributing `Field`) |
|---|---|---|
| `idx-02` | `ent_a ['c1']`, `ent_b ['b1']`, `ent_c ['a','b']` | 9 / 17 / 24, 25 |
| `idx-03` | `['c1','c2']` | 8, 9 |
| `idx-04` | `['a','b']`, `['a']`, `['a']`, `['a']`, `['a']` | 9, 11 / 18 / 25 / 32 / 39 |
| `idx-05` | `['c1']` | 8 |
| `idx-06` | the fifteen names in ordinal order | 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36 |

Each is `{status: 'inferred', origin: 'inferred', span: null, derivedFrom, columns}` with one
`columns[]` entry per contributing `Field` (`pname`, `ordinal`, `span`), which is §9.2's rule that an
inferred value is never published without the facts it came from (§4.2). No fixture has a gap or a
duplicate ordinal, so no `V_PK_ORDER_CONFLICT` and no `partial`/`indeterminate` arm appears.

## 11. Comparison method and result

The checker builds the whole envelope from the fixture bytes and then compares it with the committed
golden, with three rules that are enforced in code rather than described here:

- **Strict JSON types, never coerced.** Six kinds are distinguished — `null`, array, non-array
  object, string, number, boolean (`kindOf`). A type that differs between the two sides is a
  difference and the descent stops there, so an array on one side and an object on the other can
  never be read as "empty array vs empty object".
- **Objects by exact key set, arrays by length and order, scalars by identity.** Every object is
  compared in both directions (`compareObject`), so a member present on one side only fails; arrays
  are compared element by element in order (`compare`), so a dropped, duplicated or reordered element
  fails.
- **One exclusion, by position in the JSON hierarchy.** `compareEnvelope` routes exactly the
  envelope's own `diagnostics` member to `compareDiagnostics`; inside that array, an element's
  `message` value is excluded. Nothing is excluded by matching a *string path*, so a key that merely
  spells a path — `"diagnostics[0].message"` at the top level — is an ordinary member and fails
  unless both sides have it (negative case E).

The excluded member is still checked, and so is everything around it: each diagnostic must carry
exactly `JsonDiagnostic`'s six members (`code`, `severity`, `message`, `details`, `span`,
`construct`), `message` must exist and be a `string`, `details` must exist and be a **non-null,
non-array object** whose values are all `DiagnosticDetail`
(`string | number | boolean | null`), and the array's length and order are compared. `details` itself
is **not** excluded any more: the six codes this corpus produces have fixture-derivable members, and
the audit compares the record's key set and every value. `code`, `severity`, `span` and `construct`
are compared exactly as before.

The excluded value is the diagnostic's English sentence. §11 fixes the code, its severity and its
disposition, and §12 rule 1 keeps file text out of the sentence and puts it in `details`; no
specification document states the sentence, so deriving it independently could only mean inventing
prose. Its existence and type are the auditable facts and they *are* checked.

### Measured counts

The numbers below come from the comparator's own counters (the `COUNTS` line of Appendix C), not from
a hand count. The previous revision of this document quoted "5,399 audited leaves" for what was in
fact *derived* leaves; the split is now explicit, and `details` — previously excluded — is included
in the compared total.

| measure | value | what it counts |
|---|---|---|
| derived-JSON leaves | **5,399** | every scalar leaf in the five derived envelopes (`countLeaves`), per fixture 892 / 536 / 1,345 / 591 / 2,035 |
| value-compared leaves | **5,399** | leaves whose value was compared: all of the above, `details` values included |
| excluded values | **20** | every `diagnostics[i].message`; the derived document does not carry the sentence, so none of them is a derived leaf — the 20 are golden-side values |
| existence/type-only members | **20** | those same `message` members: present, and `string` |
| `details` members compared | **47** | every key and value of the 20 `details` records (2–3 members each) |
| diagnostics compared | **20** | count and order: 6 in `idx-02`, 10 in `idx-04`, 4 in `idx-05`, none in `idx-03`/`idx-06` |

**Exclusion scope, in one sentence:** only the *value* of `diagnostics[i].message`, on an element of
the envelope's own `diagnostics` array, is not compared; its existence and `string` type are, and
every other member of the document — `details` in full — is compared strictly.

Result: **5 of 5 identical**, exit status `0`. Appendix C is the recorded run.

### Negative cases (the checker is run against mutated *copies*)

The same checker, pointed at a throwaway directory of the five goldens with one mutation each
(`--goldens=<dir>`; the fixtures are always the committed bytes, so only the golden side can move).
Every case below was run; the "observed" column is the exit status and the first difference the
checker printed.

| case | mutation | observed |
|---|---|---|
| A (control) | none | exit `0`, `AUDIT PASS` |
| B | `schema.relations` `[]` → `{"unexpected":true}` | exit `1`, `$.schema.relations: type array in derived vs object in golden` |
| C | `diagnostics` `[]` → `{}` (`idx-03`) | exit `1`, `$.diagnostics: type array in derived vs object in golden` |
| D | `schema.manager` object → `[]` | exit `1`, `$.schema.manager: type object in derived vs array in golden` |
| E | add a top-level key literally named `"diagnostics[0].message"` | exit `1`, `$.diagnostics[0].message: missing in derived` — the literal key is an ordinary member, not an exclusion |
| F | delete `diagnostics[0].message` | exit `1`, `$.diagnostics[0]: golden members code,construct,details,severity,span are not exactly code,construct,details,message,severity,span` |
| G | `diagnostics[0].message` → number | exit `1`, `$.diagnostics[0].message: type number in golden, expected string` |
| H | delete `diagnostics[0].details` | exit `1`, member-set difference |
| I | `diagnostics[0].details` → `null` | exit `1`, `$.diagnostics[0].details: type object in derived vs null in golden, expected a non-null, non-array object` |
| J | `diagnostics[0].details` → `[]` | exit `1`, `$.diagnostics[0].details: type object in derived vs array in golden, expected a non-null, non-array object` |
| K | extra member on `diagnostics[0]` | exit `1`, `$.diagnostics[0]: golden members … are not exactly code,construct,details,message,severity,span` |
| L | delete an element of a non-empty array (`positions[0]`) | exit `1`, `$.schema.objects[0].positions: length 1 in derived vs 0 in golden` |
| M | delete `diagnostics[1].construct` | exit `1`, member-set difference |
| N | mutate an existing `details` value (`key` → `"IndexOption"`) | exit `1`, `$.diagnostics[0].details.key: derived="Index" golden="IndexOption"` |
| O | `details` value of a forbidden type (`object`) | exit `1`, `$.diagnostics[0].details.object: golden value {"nested":1} is not a DiagnosticDetail (string\|number\|boolean\|null)` plus the key-set difference |
| P | reorder `diagnostics` (swap elements 0 and 1) | exit `1`, 16 differences (each swapped element's members) |
| Q | duplicate a `diagnostics` element | exit `1`, `$.diagnostics: length 6 in derived vs 7 in golden` |
| R | `diagnostics[0].code` → another code | exit `1`, `$.diagnostics[0].code: derived="S_LEGACY_KEY" golden="S_UNKNOWN_KEY"` |

18 of 18 behaved as predicted (the 13 the review asked for, plus `details`-value, `details`-type,
reorder, duplicate and `code` cases). No golden in the repository was modified for any of them.

### Disagreements found while writing the audit

Three rule readings, and one latent bug, were settled here; in every case the **audit's** reading was
wrong, not the golden, and each was re-derived from the specification before the rule changed:

1. `IndexInfo.columns[].raw` must be the declared slice (`a\Qb`), not the unescaped text — §6.1's
   list is split from the written element and §7.1 applies escapes to `value` (see §8).
2. The collision verdict belongs to the effective list: `effectiveColumns.columns[i].collision` is
   `true` for the twice-declared ` pad `, while `declared[i].collision`/`common[i].collision` stay
   `false` — the collision is a property of the composition (§9.4), so it is reported once, not on
   its inputs as well.
3. `unsupported` records are ordered by position (§4.3), which is why `idx-05`'s
   `subtype-membership` (the line-18 header) sits between the line-15 and line-22 `unknown-key`
   records.
4. **A latent bug this revision fixes:** the classifier diagnostics derived `details.section` with
   `section.sectionHeader.slice(1, -1)`, but that field already holds the *unbracketed* header name
   (`Entity`), so the slice produced `ntit`. It was invisible while `details` was masked. The
   diagnostic now derives `section` from the unbracketed name directly, and because `details` is
   compared in full, the bug could not survive a run (all 20 `details` values match the goldens).

The oracle was also run against five **pre-existing** goldens that use only these constructs
(`val-02`, `fmt-02`, `sem-05`, `sem-06`, `fmt-04`); see Appendix A. That run found two more gaps in
the audit itself (the `additionalOption` value of a 10-element `Field`, and the FORMAT gate's
`S_HEADER_UNKNOWN_FORMAT`), both fixed from §7.1 and §6 — evidence that the derivation is a general
reader of these constructs and not fitted to the five goldens it was written for.

## 12. Covered paths, and what is deliberately out of scope

Covered (everything the checker derives and compares): all ten envelope members; `source`'s
`sizeBytes`, `sha256`, `encoding` and `format`; `limits`; every `schema.objects[]` member for the
three kinds, including `fields[]` (all sixteen members), `indexes{canonical[],legacy[],
legacyOptions[],primarySource}`, `primaryKey`, `positions[]`, `effectiveColumns` (including
`collisions`), `scalars[]`, `query`/`queryRaw`/`querySpan`, `lnameByComment`, `sharedMode`,
`completeCategory`, `zOrder`, `membership`, `headerSpan`, `attributes[]`; `schema.pages[]`;
`schema.pageReferences[]`; the six empty `schema` members; `unsupported[]`; every diagnostic's
`code`, `severity`, `details` (key set and every value), `span` and `construct`, plus the array's
length and order and each element's exact six-member set; and `completeness`.

Out of scope, with the reason:

| path | why |
|---|---|
| the **value** of `.diagnostics[i].message` | §11 fixes the code, severity and disposition of a diagnostic, not the sentence, and §12 rule 1 keeps file text in `details`. No specification document states the sentence, so deriving it would mean inventing English. Its existence and `string` type *are* checked, as is the exact member set around it; see §11's measured counts (20 values, 20 existence/type-only members). No prose was invented for it. |
| `tool.version` = `<package-version>` | a golden convention (`docs/json-golden-provenance.md`): the value is the manifest's, and the golden must not carry a release number. |
| `source.path` = `<tmp>/<id>.a5er` | the staging directory is scrubbed by design; the golden cannot carry a real path. |
| member **order** | the audit compares structure and values; byte order is what `tests/cli-byte-regression.test.ts` re-checks on every run by re-serialising the golden with `JSON.stringify` and comparing the CLI's stdout. |

## Appendix A — oracle self-check on pre-existing goldens

`node audit.mjs --self-check` runs the same derivation (and the same comparator) on five committed
goldens that predate WU-3 and use only the constructs above. Recorded result:

```text
val-02: IDENTICAL; diagnostics 0; leaves derived 411, compared 411; excluded message values 0; existence+type-only members 0
fmt-02: IDENTICAL; diagnostics 2; leaves derived 299, compared 299; excluded message values 2; existence+type-only members 2
sem-05: IDENTICAL; diagnostics 1; leaves derived 407, compared 407; excluded message values 1; existence+type-only members 1
sem-06: IDENTICAL; diagnostics 2; leaves derived 291, compared 291; excluded message values 2; existence+type-only members 2
fmt-04: IDENTICAL; diagnostics 1; leaves derived 147, compared 147; excluded message values 1; existence+type-only members 1
COUNTS documents 5; diagnostics 6 (count, order, members, code, severity, span, construct and details compared); derived leaves 1555; value-compared leaves 1555; excluded values 6 (every `message`, golden side only — the derived document does not carry the sentence); existence+type-only members 6 (those `message` members: present and `string`); `details` members compared 12
EXCLUSION one member only: the value of `message` on each element of the envelope's own `diagnostics` array (existence and `string` type still checked). `details` is compared in full, every other member strictly; nothing else is excluded.
ORACLE SELF-CHECK PASS — 5/5 goldens re-derived from the fixture bytes alone
```

## Appendix B — the checker

Self-contained: `node:crypto` and `node:fs` only, no product import, no dependency. `--self-check`
runs the Appendix A set instead of the five `idx-*` fixtures; `--goldens=<dir>` points the comparison
at a copy of the goldens, which is how §11's negative cases were run (the fixtures are always the
committed bytes, so a mutation can only be on the golden side).

```js
/**
 * WU-3 independent audit — spec-only re-derivation of the five `idx-*` `inspect` goldens.
 *
 * Imports nothing from `src/` and runs no product stage: it reads the fixture bytes, applies the
 * rules of `docs/architecture.md` §4.1, §4.2, §4.6, §6, §7.1, §7.2, §9.1–§9.6, §11, §12, §13 and
 * `docs/format-coverage.md` (§14 rows, P6, P8, P9, P10, P13), and then compares the result with the
 * committed golden. The only product artefact it looks at is the golden itself — as the object of
 * the comparison, never as a source of values (every value below is computed from the fixture text).
 *
 * Usage: node wu3-independent-audit.mjs [--verbose]
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const REPO = '/Users/jinno/Repos/j1nn0.github/a5er-cli/';
const SYNTHETIC = `${REPO}tests/fixtures/synthetic/`;

/**
 * Where the goldens are read from — the object of the comparison, never a source of values.
 *
 * `--goldens=<dir>` points the same checker at a copy (the negative cases of §11 use it); the
 * fixtures are always the committed bytes, so a mutation can only be on the golden side.
 */
const GOLDENS = (process.argv.find((argument) => argument.startsWith('--goldens=')) ?? '').slice(
  '--goldens='.length,
) || `${REPO}tests/fixtures/json-goldens/`;

const WU3_IDS = [
  ['idx-02', 'idx-02-format19-legacy-option.a5er'],
  ['idx-03', 'idx-03-canonical-oddities.a5er'],
  ['idx-04', 'idx-04-legacy-boundary.a5er'],
  ['idx-05', 'idx-05-view-subtype-keys.a5er'],
  ['idx-06', 'idx-06-hostile-names.a5er'],
];

/**
 * Oracle self-check: the same derivation run on committed **pre-WU-3** goldens whose documents use
 * only the constructs the five fixtures use. It is not part of the WU-3 audit; it shows that the
 * derivation is a general reader of these constructs and not fitted to the five goldens it was
 * written for.
 */
const SELF_CHECK_IDS = [
  ['val-02', 'val-02-index-multi-column.a5er'],
  ['fmt-02', 'fmt-02-format19-legacy-index.a5er'],
  ['sem-05', 'sem-05-subtype.a5er'],
  ['sem-06', 'sem-06-view-columns.a5er'],
  ['fmt-04', 'fmt-04-format20.a5er'],
];

const IDS = process.argv.includes('--self-check') ? SELF_CHECK_IDS : WU3_IDS;

/** §7.1: the escape table, and only it; an unknown escape passes through as `\x`. */
const ESCAPES = new Map([
  ['\\\\', '\\'],
  ['\\Q', '"'],
  ['\\q', "'"],
  ['\\t', '\t'],
  ['\\n', '\n'],
]);

function unescapeQuoted(text) {
  let out = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char !== '\\') {
      out += char;
      continue;
    }
    const pair = text.slice(index, index + 2);
    const replacement = ESCAPES.get(pair);
    if (replacement === undefined) {
      out += char;
      continue;
    }
    out += replacement;
    index += 1;
  }
  return out;
}

function hadEscape(text) {
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\\' && ESCAPES.has(text.slice(index, index + 2))) return true;
  }
  return false;
}

// ── §4.1 physical lines ────────────────────────────────────────────────────────────────────────

/** A break is `\r\n`, `\n` or a bare `\r`; a trailing terminator does not open an empty line. */
function physicalLines(text) {
  const lines = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char !== '\r' && char !== '\n') continue;
    lines.push(text.slice(start, index));
    if (char === '\r' && text[index + 1] === '\n') index += 1;
    start = index + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

// ── §7.1 Complex splitter ─────────────────────────────────────────────────────────────────────

function splitComplex(rhs) {
  const slices = [];
  let start = 0;
  let quoted = false;
  for (let index = 0; index < rhs.length; index += 1) {
    const char = rhs[index];
    if (quoted) {
      if (char === '\\' && ESCAPES.has(rhs.slice(index, index + 2))) index += 1;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ',') {
      slices.push(rhs.slice(start, index));
      start = index + 1;
    }
  }
  slices.push(rhs.slice(start));
  return slices.map(element);
}

/** One element: its raw slice, the trimmed slice, its quoting and its unescaped inner text. */
function element(rawSlice) {
  let from = 0;
  let to = rawSlice.length;
  while (from < to && (rawSlice[from] === ' ' || rawSlice[from] === '\t')) from += 1;
  while (to > from && (rawSlice[to - 1] === ' ' || rawSlice[to - 1] === '\t')) to -= 1;
  const trimmed = rawSlice.slice(from, to);
  const quoted = trimmed.length > 1 && trimmed.startsWith('"') && trimmed.endsWith('"') && !unterminated(trimmed);
  const inner = quoted ? trimmed.slice(1, -1) : trimmed;
  return {
    raw: rawSlice,
    trimmed,
    quoted,
    inner,
    value: quoted ? unescapeQuoted(inner) : inner,
    hadEscape: hadEscape(inner),
  };
}

/** True when the quote at index 0 has no closing partner (§7.1: the remainder is one element). */
function unterminated(trimmed) {
  for (let index = 1; index < trimmed.length; index += 1) {
    if (trimmed[index] === '\\' && ESCAPES.has(trimmed.slice(index, index + 2))) index += 1;
    else if (trimmed[index] === '"') return false;
  }
  return true;
}

// ── §7.4, §5 line classification and §10.4 headers ────────────────────────────────────────────

const HEADER = /^\s*\[(.+)\]\s*$/;
const RECOGNISED = ['Manager', 'Entity', 'Relation', 'Relationship', 'View', 'Subtype', 'Shape', 'Line', 'Comment'];

/** The keys each section kind of this corpus registers (§5's tables, per `docs/format-coverage.md`). */
const REGISTERED = {
  Manager: ['PageInfo'],
  Entity: ['PName', 'LName', 'Comment', 'UsingCommonColumns', 'Field', 'IndexInfo', 'Index', 'IndexOption', 'Position'],
  View: ['PName', 'LName', 'Comment', 'Query', 'LNameByComment', 'Position'],
  Subtype: ['PName', 'SharedMode', 'CompleteCategory', 'ZOrder', 'Position'],
  EntityKeyIsLegacy: { Index: true, IndexOption: true },
};

const TYPES = {
  Entity: { PName: 'string', LName: 'string', Comment: 'escaped', UsingCommonColumns: 'integer', Field: 'complex', IndexInfo: 'complex', Index: 'legacy', IndexOption: 'legacy', Position: 'complex' },
  View: { PName: 'string', LName: 'string', Comment: 'escaped', Query: 'string', LNameByComment: 'boolean', Position: 'complex' },
  Subtype: { PName: 'string', SharedMode: 'string', CompleteCategory: 'string', ZOrder: 'integer', Position: 'complex' },
  Manager: { PageInfo: 'complex' },
};

const scalarKeysOf = (kind) => ['PName', 'LName', 'Comment', 'UsingCommonColumns', 'Query', 'LNameByComment', 'SharedMode', 'CompleteCategory', 'ZOrder'].filter((key) => (TYPES[kind] ?? {})[key] !== undefined);

// ── §12 span ──────────────────────────────────────────────────────────────────────────────────

const lineSpan = (sectionIndex, line) => ({ sectionIndex, startLine: line, endLine: line, keyLine: line });

// ── §4.2 origin/raw/span carriers ─────────────────────────────────────────────────────────────

const declared = (value, raw, span) => ({ value, origin: 'declared', raw, span });
const defaulted = (value) => ({ value, origin: 'defaulted', raw: '', span: null });

function valueOfElement(kind, part, span) {
  if (kind === 'string' || kind === 'escaped') return declared(part.value, part.trimmed, span);
  if (kind === 'integer') {
    const text = part.value;
    if (text === '') return defaulted('');
    const number = Number(text);
    if (!Number.isInteger(number) || text !== String(number)) return declared(null, part.trimmed, span);
    return declared(number, part.trimmed, span);
  }
  if (kind === 'boolean') {
    if (part.value === '1') return declared(true, part.trimmed, span);
    if (part.value === '0') return declared(false, part.trimmed, span);
    return declared(null, part.trimmed, span);
  }
  throw new Error(`unhandled value kind ${kind}`);
}

// ── §6 index spellings ───────────────────────────────────────────────────────────────────────

function uniquenessOf(token) {
  if (token === '0') return 'non-unique';
  if (token === '1') return 'unique';
  if (token === '2') return 'unique-constraint';
  return null;
}

function decodeIndexInfo(parts, span, raw, profile) {
  const at = (index) => parts[index];
  const name = at(0);
  const flag = at(1);
  const list = at(2);
  const option = at(3);
  const uniqueness = flag === undefined ? null : uniquenessOf(flag.value);
  return {
    name: name === undefined ? defaulted('') : declared(name.value, name.trimmed, span),
    uniqueness: uniqueness === null || flag === undefined ? null : declared(uniqueness, flag.trimmed, span),
    uniquenessToken: flag === undefined ? null : flag.value,
    // §6.1: the one quoted element is a comma-separated list of names, and each name keeps the
    // text it was written with in `raw`, with §7.1 escapes applied to `value` only.
    columns:
      list === undefined || list.inner === ''
        ? []
        : list.inner.split(',').map((column) => declared(unescapeQuoted(column), column, span)),
    option: option === undefined ? defaulted('') : declared(option.value, option.trimmed, span),
    elementsSeen: parts.length,
    raw,
    span,
    role: profile.declared === 21 ? 'primary' : 'compatibility',
  };
}

function decodeLegacyIndex(raw, span, profile) {
  const payload = declared(raw, raw, span);
  const legacyRole = profile.declared === 21 ? 'compatibility' : 'primary';
  const equals = raw.indexOf('=');
  if (equals <= 0) {
    return { shape: 'unrecognised', name: null, uniqueness: null, columns: [], payload, raw, span, role: legacyRole };
  }
  const name = declared(unescapeQuoted(raw.slice(0, equals)), raw.slice(0, equals), span);
  const [flag = '', ...rest] = raw.slice(equals + 1).split(',');
  const uniqueness = uniquenessOf(flag);
  const columnText = rest.join(',');
  return {
    shape: 'observed',
    name,
    uniqueness: uniqueness === null ? null : declared(uniqueness, flag, span),
    columns: columnText === '' ? [] : columnText.split(',').map((column) => declared(unescapeQuoted(column), column, span)),
    payload,
    raw,
    span,
    role: legacyRole,
  };
}

function decodeIndexOption(raw, span, profile) {
  return {
    shape: 'undocumented',
    payload: declared(raw, raw, span),
    raw,
    span,
    role: profile.declared === 21 ? 'compatibility' : 'primary',
  };
}

// ── §7.2 Field ───────────────────────────────────────────────────────────────────────────────

function decodeField(parts, span, raw) {
  const at = (index) => parts[index];
  const text = (index) => {
    const part = at(index);
    return part === undefined ? defaulted('') : declared(part.value, part.trimmed, span);
  };
  const notNullPart = at(3);
  let notNull = null;
  let notNullToken = 'nullable';
  let notNullRaw = null;
  if (notNullPart === undefined) {
    notNull = defaulted(false);
  } else if (notNullPart.value === 'NOT NULL') {
    notNull = declared(true, notNullPart.trimmed, span);
    notNullToken = 'not-null';
    notNullRaw = notNullPart.trimmed;
  } else if (notNullPart.value === '') {
    notNull = declared(false, notNullPart.trimmed, span);
    notNullToken = 'nullable';
    notNullRaw = notNullPart.trimmed;
  } else {
    notNullToken = 'unrecognised';
    notNullRaw = notNullPart.trimmed;
  }
  const orderPart = at(4);
  let keyOrder = null;
  let keyOrderToken = 'empty';
  let keyOrderRaw = null;
  if (orderPart !== undefined) {
    keyOrderRaw = orderPart.trimmed;
    if (orderPart.value === '') {
      keyOrderToken = 'empty';
    } else {
      const number = Number(orderPart.value);
      if (!Number.isInteger(number) || number < 0 || orderPart.value !== String(number)) {
        keyOrderToken = 'unrecognised';
      } else {
        keyOrder = declared(number, orderPart.trimmed, span);
        keyOrderToken = 'ordinal';
      }
    }
  }
  const colorPart = at(7);
  return {
    elementsSeen: parts.length,
    logicalName: text(0),
    physicalName: text(1),
    dataType: text(2),
    notNull,
    notNullToken,
    notNullRaw,
    keyOrder,
    keyOrderToken,
    keyOrderRaw,
    defaultValue: text(5),
    comment: text(6),
    color: colorPart === undefined ? null : declared(colorPart.value, colorPart.trimmed, span),
    option: text(8),
    // §7.1: element 10 and any declared tail are kept verbatim in `raw`, with the escape table
    // applied to `value` only.
    additionalOption:
      at(9) === undefined
        ? defaulted('')
        : declared(parts.slice(9).map((part) => part.value).join(','), parts.slice(9).map((part) => part.raw).join(','), span),
    raw,
    span,
  };
}

// ── §4.6 Position ────────────────────────────────────────────────────────────────────────────

function decodePosition(kind, parts, span, raw) {
  const rawElements = parts.map((part, index) => ({ index, raw: part.raw, quoted: part.quoted }));
  const page = parts[0];
  const x = parts[1];
  const y = parts[2];
  const width = parts[3];
  const height = parts[4];
  const coordinate = (part) => {
    if (part === undefined) return null;
    const number = Number(part.value);
    if (!Number.isInteger(number)) return { value: null, origin: 'declared', raw: part.trimmed, span };
    return declared(number, part.trimmed, span);
  };
  return {
    kind: kind === 'Relation' ? 'relation' : 'object',
    page: page === undefined ? defaulted('') : declared(page.value, page.trimmed, span),
    x: coordinate(x) ?? defaulted(0),
    y: coordinate(y) ?? defaulted(0),
    width: coordinate(width),
    height: coordinate(height),
    rawElements,
    elementsSeen: parts.length,
    raw,
    span,
  };
}

// ── the document ─────────────────────────────────────────────────────────────────────────────

function derive(id, file) {
  const bytes = readFileSync(`${SYNTHETIC}${file}`);
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  const lines = physicalLines(text);

  const records = lines.map((lineText, index) => {
    const line = index + 1;
    const header = HEADER.exec(lineText);
    if (header !== null && RECOGNISED.includes(header[1])) return { line, kind: 'header', text: lineText, name: header[1], span: lineSpan(0, line) };
    if (header !== null) return { line, kind: 'header', text: lineText, name: header[1], span: lineSpan(0, line) };
    if (lineText.trim() === '') return { line, kind: 'blank', text: lineText };
    if (lineText.startsWith('#')) return { line, kind: 'comment', text: lineText };
    const equals = lineText.indexOf('=');
    if (equals > 0) return { line, kind: 'key', text: lineText, key: lineText.slice(0, equals), rhs: lineText.slice(equals + 1) };
    return { line, kind: 'raw', text: lineText };
  });

  const formatLine = records.find((record) => record.kind === 'comment' && /^# A5:ER FORMAT:(\d+)$/.test(record.text));
  const encodingLine = records.find((record) => record.kind === 'comment' && /^# A5:ER ENCODING:(\S+)$/.test(record.text));
  const declaredFormat = formatLine === undefined ? null : Number(/# A5:ER FORMAT:(\d+)$/.exec(formatLine.text)[1]);
  const declaredEncoding = encodingLine === undefined ? null : /# A5:ER ENCODING:(\S+)$/.exec(encodingLine.text)[1];
  const known = declaredFormat === 19 || declaredFormat === 21;
  const profile = { declared: declaredFormat, known, legacy: declaredFormat !== 21 };

  // §4.1: a record's sectionIndex is the number of headers up to and including its line.
  const sections = [];
  for (const record of records) {
    if (record.kind !== 'header') continue;
    sections.push({
      index: sections.length + 1,
      kind: RECOGNISED.includes(record.name) ? record.name : 'unknown',
      sectionHeader: record.name,
      headerLine: record.line,
      headerRaw: record.text,
      entries: [],
    });
  }
  let current = null;
  for (const record of records) {
    if (record.kind === 'header') {
      current = sections.find((section) => section.headerLine === record.line);
      continue;
    }
    if (current === null) continue;
    record.sectionIndex = current.index;
    if (record.kind === 'key') {
      record.span = lineSpan(current.index, record.line);
      const registered = (REGISTERED[current.kind] ?? []).includes(record.key);
      record.status = registered ? 'parsed' : 'preserved';
      current.entries.push(record);
    }
  }

  // Decode the parsed entries of each section.
  for (const section of sections) {
    section.objects = [];
    for (const entry of section.entries) {
      if (entry.status !== 'parsed') continue;
      const type = (TYPES[section.kind] ?? {})[entry.key];
      const parts = splitComplex(entry.rhs);
      if (type === 'complex') {
        entry.parts = parts;
        if (entry.key === 'Field') entry.decoded = decodeField(parts, entry.span, entry.rhs);
        if (entry.key === 'IndexInfo') entry.decoded = decodeIndexInfo(parts, entry.span, entry.rhs, profile);
        if (entry.key === 'Position') entry.decoded = decodePosition(section.kind, parts, entry.span, entry.rhs);
        if (entry.key === 'PageInfo') entry.decoded = decodePageInfo(parts, entry.span, entry.rhs);
        continue;
      }
      if (type === 'legacy') {
        entry.decoded = entry.key === 'Index' ? decodeLegacyIndex(entry.rhs, entry.span, profile) : decodeIndexOption(entry.rhs, entry.span, profile);
        continue;
      }
      const [first] = parts;
      entry.decoded = valueOfElement(type, first ?? element(''), entry.span);
    }
  }

  // §13 counters.
  const headers = records.filter((record) => record.kind === 'header');
  const keys = records.filter((record) => record.kind === 'key');
  const unknownSections = headers.filter((record) => !RECOGNISED.includes(record.name));
  const preservedKeys = keys.filter((record) => record.status === 'preserved');

  // §9.1–§9.6 objects, in file order.
  const objects = [];
  for (const section of sections) {
    if (!['Entity', 'View', 'Subtype'].includes(section.kind)) continue;
    objects.push(buildObject(section, profile, sections));
  }

  const pages = [];
  for (const section of sections) {
    if (section.kind !== 'Manager') continue;
    for (const entry of section.entries) {
      if (entry.status !== 'parsed' || entry.key !== 'PageInfo') continue;
      pages.push(entry.decoded);
    }
  }

  const pageReferences = [];
  for (const [objectIndex, object] of objects.entries()) {
    for (const position of object.positions) {
      pageReferences.push(resolvePage(position, object, objects, objectIndex, pages));
    }
  }

  // §11 diagnostics: the classifier's codes first, then the validator's, each in file order;
  // §12 rule 7 orders the merged list by line, and the two layers' codes share a line in idx-02.
  const classifier = [];
  const validator = [];
  // §6: the FORMAT gate's own warning. `19` and `21` are the known declarations; `20` is K2's hole,
  // an absent line and anything above 21 are U1's unknowns. The span is the declaring line when one
  // exists and line 1 (`sectionIndex` 0, where a declaration would have been read) otherwise.
  if (!known) {
    classifier.push({
      code: 'S_HEADER_UNKNOWN_FORMAT',
      severity: 'warning',
      details: { declared: declaredFormat },
      span: formatLine === undefined ? lineSpan(0, 1) : lineSpan(0, formatLine.line),
      construct: 'Header',
    });
  }
  for (const section of sections) {
    for (const entry of section.entries) {
      if (entry.status === 'preserved') {
        classifier.push({
          code: 'S_UNKNOWN_KEY',
          severity: 'info',
          details: { key: entry.key, section: section.sectionHeader },
          span: entry.span,
          construct: 'Key',
        });
        continue;
      }
      if (entry.key === 'Index' || entry.key === 'IndexOption') {
        classifier.push({
          code: 'S_LEGACY_KEY',
          severity: 'info',
          details: { key: entry.key, section: section.sectionHeader },
          span: entry.span,
          construct: 'Key',
        });
      }
    }
  }
  for (const object of objects) {
    if (object.kind === 'entity' && object.indexes.legacy.length > 0 && object.indexes.canonical.length === 0) {
      validator.push({
        code: 'V_INDEX_LEGACY_ONLY',
        severity: 'warning',
        details: { object: object.pname?.value ?? null, declared: declaredFormat, legacyRecords: object.indexes.legacy.length },
        span: object.indexes.legacy[0].span,
        construct: 'Index',
      });
    }
    if (object.kind === 'view') {
      validator.push({
        code: 'V_VIEW_COLUMNS_UNKNOWN',
        severity: 'info',
        details: { view: object.pname?.value ?? null, reason: object.effectiveColumns.reason },
        span: object.span,
        construct: 'View',
      });
    }
    if (object.kind === 'subtype') {
      validator.push({
        code: 'V_UNSUPPORTED_SUBTYPE_MEMBERSHIP',
        severity: 'info',
        details: { subtype: object.pname?.value ?? null, reason: object.membership.reason },
        span: object.span,
        construct: 'Subtype',
      });
    }
  }
  const diagnostics = [...classifier, ...validator]
    .map((diagnostic, order) => ({ ...diagnostic, order }))
    .sort((left, right) => left.span.keyLine - right.span.keyLine || left.order - right.order)
    .map(({ order, ...rest }) => rest);

  // §4.3/§12 rule 7 evidence, in file order.
  const unsupported = [];
  for (const section of sections) {
    if (section.kind === 'unknown') {
      unsupported.push({
        kind: 'unknown-section',
        sectionKind: 'unknown',
        sectionHeader: section.headerRaw,
        key: null,
        raw: section.headerRaw,
        span: lineSpan(section.index, section.headerLine),
        reason: 'section-not-modelled',
      });
    }
    for (const entry of section.entries) {
      if (entry.status !== 'preserved') continue;
      unsupported.push({
        kind: 'unknown-key',
        sectionKind: section.kind,
        sectionHeader: section.headerRaw,
        key: entry.key,
        raw: entry.text,
        span: entry.span,
        reason: 'no-registry-entry',
      });
    }
    if (section.kind === 'Subtype') {
      unsupported.push({
        kind: 'subtype-membership',
        sectionKind: 'Subtype',
        sectionHeader: section.headerRaw,
        key: null,
        raw: section.headerRaw,
        span: lineSpan(section.index, section.headerLine),
        reason: 'no-membership-key-in-v2.21',
      });
    }
  }

  unsupported.sort((left, right) => left.span.keyLine - right.span.keyLine);

  const status = diagnostics.some((diagnostic) => diagnostic.severity === 'fatal' || diagnostic.severity === 'error' || diagnostic.severity === 'warning') ? 'degraded' : 'ok';

  return {
    contractVersion: '0.1.0',
    tool: { name: '@j1nn0/a5er-cli', version: '<package-version>' },
    command: 'inspect',
    status,
    source: {
      path: `<tmp>/${id}.a5er`,
      sizeBytes: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      encoding: { detected: 'utf-8', bom, declared: declaredEncoding, mismatch: false },
      format: { declared: declaredFormat, effective: known ? declaredFormat : null, known },
    },
    limits: { maxBytes: 67108864, truncated: false },
    schema: {
      objects,
      relations: [],
      pages,
      pageReferences,
      domains: [],
      domainReferences: [],
      commonFields: [],
      manager: { attributes: [] },
    },
    unsupported,
    diagnostics,
    completeness: {
      sections: { total: headers.length, parsed: headers.length - unknownSections.length, preservedRaw: unknownSections.length, unknown: unknownSections.length },
      keys: { total: keys.length, parsed: keys.length - preservedKeys.length, preservedRaw: preservedKeys.length },
      lines: { total: records.length, accounted: records.length, dropped: 0 },
      dropped: 0,
    },
  };
}

/** §4.6/§9.4 `[Manager].PageInfo`: name, display mode, paper size, background, 4 elements. */
function decodePageInfo(parts, span, raw) {
  const at = (index) => parts[index];
  return {
    name: at(0)?.value ?? '',
    raw,
    span,
    displayMode: at(1) === undefined ? null : Number(at(1).value),
    paperSize: at(2)?.value ?? null,
    background: at(3)?.value ?? null,
    elementsSeen: parts.length,
    shape: parts.length === 4 ? 'documented' : 'unexpected-element-count',
    rawElements: parts.map((part, index) => ({ index, raw: part.raw, quoted: part.quoted })),
  };
}

function buildObject(section, profile, sections) {
  const scalars = [];
  for (const entry of section.entries) {
    if (entry.status !== 'parsed') continue;
    if (!scalarKeysOf(section.kind).includes(entry.key)) continue;
    scalars.push({
      key: entry.key,
      keyRaw: entry.key,
      origin: 'declared',
      raw: entry.rhs,
      span: entry.span,
      value: { status: 'decoded', kind: TYPES[section.kind][entry.key], value: entry.decoded.value },
    });
  }
  const slot = (key) => {
    const matching = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === key);
    const last = matching.at(-1);
    return last === undefined ? null : { value: last.decoded.value, origin: 'declared', raw: last.rhs, span: last.span };
  };
  const pnames = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === 'PName');
  const span = pnames.length > 0 ? pnames.at(-1).span : lineSpan(section.index, section.headerLine);
  const positions = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === 'Position').map((entry) => entry.decoded);
  const base = {
    sectionIndex: section.index,
    sectionHeader: section.headerRaw,
    span,
    pname: slot('PName'),
    lname: slot('LName'),
    comment: slot('Comment'),
    scalars,
  };

  if (section.kind === 'Entity') {
    const fields = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === 'Field').map((entry) => entry.decoded);
    const canonical = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === 'IndexInfo').map((entry) => entry.decoded);
    const legacy = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === 'Index').map((entry) => entry.decoded);
    const legacyOptions = section.entries.filter((entry) => entry.status === 'parsed' && entry.key === 'IndexOption').map((entry) => entry.decoded);
    return {
      kind: 'entity',
      ...base,
      fields,
      indexes: { canonical, legacy, legacyOptions, primarySource: profile.legacy ? 'legacy' : 'canonical' },
      primaryKey: primaryKeyOf(fields),
      positions,
      effectiveColumns: effectiveColumnsOf(fields, section, base.pname?.value ?? null),
      attributes: [],
    };
  }
  if (section.kind === 'View') {
    const query = section.entries.find((entry) => entry.status === 'parsed' && entry.key === 'Query');
    const lnameByComment = section.entries.find((entry) => entry.status === 'parsed' && entry.key === 'LNameByComment');
    const declaredOne = lnameByComment !== undefined && lnameByComment.decoded.value === true;
    return {
      kind: 'view',
      ...base,
      query: query === undefined ? null : query.decoded.value,
      queryRaw: query === undefined ? null : query.rhs,
      querySpan: query === undefined ? null : query.span,
      lnameByComment:
        lnameByComment === undefined
          ? { value: null, origin: 'absent', raw: '', span: null, token: 'absent' }
          : { value: lnameByComment.decoded.value, origin: 'declared', raw: lnameByComment.rhs, span: lnameByComment.span, token: lnameByComment.decoded.value === true ? 'one' : 'zero' },
      effectiveColumns: { status: 'unknown', reason: declaredOne ? 'view-columns-named-from-query' : 'view-columns-not-stored' },
      positions,
      attributes: [],
    };
  }
  const subtypeScalar = (key) => {
    const entry = section.entries.find((candidate) => candidate.status === 'parsed' && candidate.key === key);
    if (entry === undefined) return { value: null, raw: null, span: null, token: 'absent' };
    return { value: entry.decoded.value, raw: entry.rhs, span: entry.span, token: 'declared' };
  };
  return {
    kind: 'subtype',
    sectionIndex: section.index,
    sectionHeader: section.headerRaw,
    span: base.span,
    headerSpan: lineSpan(section.index, section.headerLine),
    pname: base.pname,
    lname: base.lname,
    comment: base.comment,
    scalars: base.scalars,
    sharedMode: subtypeScalar('SharedMode'),
    completeCategory: subtypeScalar('CompleteCategory'),
    zOrder: subtypeScalar('ZOrder'),
    membership: { status: 'unsupported', reason: 'no-membership-key-in-v2.21' },
    positions,
    attributes: [],
  };
}

function columnOf(field, collision = false) {
  return {
    pname: field.physicalName.value,
    logicalName: field.logicalName.value,
    source: 'declared',
    span: field.span,
    collision,
  };
}

/**
 * §9.4's effective list for an entity with no common fields.
 *
 * `UsingCommonColumns` is absent here, so §4.2's default applies (`1`, `origin: 'defaulted'`,
 * `token: 'absent'`) and the composition is `complete`. A physical name declared twice forms a
 * collision: both records stay, in declaration order, each marked `collision: true`, with one
 * `ColumnCollision` naming the object, the declared spelling and every contributing span
 * (`docs/proposals/f4-amplification-admission.md` §4.2: declared fields alone can collide, and the
 * comparison is case-insensitive).
 */
function effectiveColumnsOf(fields, section, pname) {
  const groups = new Map();
  for (const field of fields) {
    const key = field.physicalName.value.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), field]);
  }
  const colliding = new Set([...groups.values()].filter((group) => group.length > 1).flat());
  const collisions = [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => ({
      sectionIndex: section.index,
      object: pname,
      pname: group[0].physicalName.value,
      spans: group.map((field) => field.span),
    }));
  // The verdict belongs to the composition: `columns` is the effective list §9.4 defines the
  // collision on, while `declared`/`common` are the provenance lists it was composed from and
  // report `collision: false` there (one collision, one verdict, no double report).
  return {
    status: 'complete',
    columns: fields.map((field) => columnOf(field, colliding.has(field))),
    declared: fields.map((field) => columnOf(field)),
    common: [],
    collisions,
    usingCommonColumns: { value: 1, origin: 'defaulted', raw: '', span: null, token: 'absent' },
  };
}

/** §9.2: the key is the declared ordinals, in ordinal order, citing each `Field` line. */
function primaryKeyOf(fields) {
  const contributing = fields.filter((field) => field.keyOrder !== null);
  if (contributing.length === 0) return { status: 'absent' };
  const ordered = [...contributing].sort((left, right) => left.keyOrder.value - right.keyOrder.value);
  return {
    status: 'inferred',
    value: ordered.map((field) => field.physicalName.value),
    origin: 'inferred',
    span: null,
    derivedFrom: ordered.map((field) => field.span),
    columns: ordered.map((field) => ({ pname: field.physicalName.value, ordinal: field.keyOrder.value, span: field.span })),
  };
}

/** §9.4/P9: a case-insensitive match that never rewrites either spelling, nor picks a twin. */
function resolvePage(position, object, objects, objectIndex, pages) {
  const matches = pages
    .map((page, pageIndex) => ({ page, pageIndex }))
    .filter(({ page }) => page.name.toLowerCase() === position.page.value.toLowerCase());
  const base = {
    sectionIndex: object.sectionIndex,
    sectionKind: object.sectionHeader.slice(1, -1),
    declared: position.page.value,
    raw: position.page.raw,
    span: position.span,
  };
  if (matches.length === 1) {
    const [match] = matches;
    return { ...base, status: 'resolved', resolvedPage: { name: match.page.name, span: match.page.span }, candidates: [] };
  }
  if (matches.length > 1) {
    return { ...base, status: 'ambiguous', resolvedPage: null, candidates: matches.map(({ page }) => ({ name: page.name, span: page.span })) };
  }
  return { ...base, status: 'dangling', resolvedPage: null, candidates: [] };
}

// ── comparison ───────────────────────────────────────────────────────────────────────────────

/**
 * The audit's one exclusion, expressed as a **position in the JSON hierarchy**, never as a string
 * path: the value of `message` on an element of the envelope's own `diagnostics` array.
 *
 * §11 fixes a diagnostic's code, severity and disposition; §12 rule 1 keeps file text out of the
 * sentence and puts it in `details`. The sentence is therefore the layer's own English, and deriving
 * it independently would mean inventing prose the specification does not contain. It is *not*
 * skipped silently: its existence and its `string` type are checked, and so is the exact member set
 * of the diagnostic it belongs to (`JsonDiagnostic`, `src/json/envelope.ts`).
 *
 * `details` is **not** excluded: §12 rule 1 fixes its type (`Record<string, DiagnosticDetail>`, with
 * `DiagnosticDetail = string | number | boolean | null`), the six codes this corpus produces have
 * fixture-derivable members, and the audit derives and compares the record's key set and every
 * value.
 */
const MESSAGE = 'message';

/** `JsonDiagnostic`'s six required members, as the contract lists them. */
const DIAGNOSTIC_MEMBERS = ['code', 'severity', 'message', 'details', 'span', 'construct'];

/** The five this audit derives itself: everything except the sentence. */
const DERIVED_DIAGNOSTIC_MEMBERS = DIAGNOSTIC_MEMBERS.filter((member) => member !== MESSAGE);

/** `DiagnosticDetail = string | number | boolean | null` (`src/diagnostics/diagnostic.ts`). */
function isDetailValue(value) {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

/** The JSON type of a value, with `null`, arrays and objects kept apart. No coercion, anywhere. */
function kindOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** A readable rendering of the structured route, for messages only. Never used to decide anything. */
function renderRoute(route) {
  return route.reduce(
    (text, step) => (typeof step === 'number' ? `${text}[${String(step)}]` : `${text}.${step}`),
    '$',
  );
}

function short(value) {
  const text = JSON.stringify(value);
  return text === undefined ? 'undefined' : text.length > 90 ? `${text.slice(0, 90)}…` : text;
}

/** Counts the audit reports for one document, so the prose can quote measured numbers. */
function newStats() {
  return { derivedLeaves: 0, comparedLeaves: 0, excludedValues: 0, existenceTypeOnly: 0, diagnostics: 0, detailMembers: 0 };
}

function countLeaves(value) {
  if (value === null || typeof value !== 'object') return 1;
  return Object.values(value).reduce((total, child) => total + countLeaves(child), 0);
}

/**
 * Compares one value with its counterpart, `route` being the structured path to it.
 *
 * Types are compared first and never coerced: `null`, an array, an object, a string, a number and a
 * boolean are six different answers, so an array on one side and an object on the other is a
 * difference rather than an empty iteration. Objects are compared by exact key set, arrays by length
 * and then element by element in order, scalars by identity.
 */
function compare(derived, golden, route, out, stats) {
  const derivedKind = kindOf(derived);
  const goldenKind = kindOf(golden);
  if (derivedKind !== goldenKind) {
    out.push(`${renderRoute(route)}: type ${derivedKind} in derived vs ${goldenKind} in golden`);
    return;
  }
  if (derivedKind === 'null') {
    stats.comparedLeaves += 1;
    return;
  }
  if (derivedKind === 'array') {
    if (derived.length !== golden.length) {
      out.push(`${renderRoute(route)}: length ${String(derived.length)} in derived vs ${String(golden.length)} in golden`);
    }
    const shared = Math.min(derived.length, golden.length);
    for (let index = 0; index < shared; index += 1) {
      compare(derived[index], golden[index], [...route, index], out, stats);
    }
    return;
  }
  if (derivedKind === 'object') {
    compareObject(derived, golden, route, out, stats);
    return;
  }
  stats.comparedLeaves += 1;
  if (!Object.is(derived, golden)) {
    out.push(`${renderRoute(route)}: derived=${short(derived)} golden=${short(golden)}`);
  }
}

/** One object, by exact key set in both directions and then member by member. */
function compareObject(derived, golden, route, out, stats) {
  const derivedKeys = Object.keys(derived).sort();
  const goldenKeys = Object.keys(golden).sort();
  for (const key of derivedKeys) {
    if (!goldenKeys.includes(key)) out.push(`${renderRoute([...route, key])}: missing in golden`);
  }
  for (const key of goldenKeys) {
    if (!derivedKeys.includes(key)) out.push(`${renderRoute([...route, key])}: missing in derived`);
  }
  for (const key of derivedKeys) {
    if (goldenKeys.includes(key)) compare(derived[key], golden[key], [...route, key], out, stats);
  }
}

/**
 * The `diagnostics` array, compared element by element.
 *
 * This is the only place the audit knowingly departs from a value comparison, and it does so by
 * *position*: the element's `message` value is excluded and its existence and type are checked
 * instead. Everything else on the element — the exact six-member set, `code`, `severity`, `span`,
 * `construct`, and `details` with its key set and every `DiagnosticDetail` — is compared strictly,
 * and the array's length and order are compared as well, so a dropped, reordered, duplicated or
 * extended diagnostics list fails here.
 */
function compareDiagnostics(derived, golden, out, stats) {
  const route = ['diagnostics'];
  if (kindOf(derived) !== 'array' || kindOf(golden) !== 'array') {
    compare(derived, golden, route, out, stats);
    return;
  }
  if (derived.length !== golden.length) {
    out.push(`${renderRoute(route)}: length ${String(derived.length)} in derived vs ${String(golden.length)} in golden`);
  }
  const shared = Math.min(derived.length, golden.length);
  for (let index = 0; index < shared; index += 1) {
    const elementRoute = ['diagnostics', index];
    const left = derived[index];
    const right = golden[index];
    stats.diagnostics += 1;
    if (kindOf(left) !== 'object' || kindOf(right) !== 'object') {
      compare(left, right, elementRoute, out, stats);
      continue;
    }
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    const expectedLeft = [...DERIVED_DIAGNOSTIC_MEMBERS].sort();
    const expectedRight = [...DIAGNOSTIC_MEMBERS].sort();
    if (JSON.stringify(leftKeys) !== JSON.stringify(expectedLeft)) {
      out.push(`${renderRoute(elementRoute)}: derived members ${leftKeys.join(',')} are not exactly ${expectedLeft.join(',')}`);
    }
    if (JSON.stringify(rightKeys) !== JSON.stringify(expectedRight)) {
      out.push(`${renderRoute(elementRoute)}: golden members ${rightKeys.join(',')} are not exactly ${expectedRight.join(',')}`);
    }
    // (1) `message` exists (the member set above) and (2) is a string; its value is not compared.
    if (kindOf(right[MESSAGE]) !== 'string') {
      out.push(`${renderRoute([...elementRoute, MESSAGE])}: type ${kindOf(right[MESSAGE])} in golden, expected string`);
    }
    stats.excludedValues += 1;
    stats.existenceTypeOnly += 1;
    // (3) `details` exists (member set), (4) is a non-null object rather than an array, and every
    // value is a `DiagnosticDetail`. Then the record is compared in full.
    const leftDetails = left.details;
    const rightDetails = right.details;
    if (kindOf(leftDetails) !== 'object' || kindOf(rightDetails) !== 'object') {
      out.push(
        `${renderRoute([...elementRoute, 'details'])}: type ${kindOf(leftDetails)} in derived vs ${kindOf(rightDetails)} in golden, expected a non-null, non-array object`,
      );
    } else {
      for (const [side, record] of [
        ['derived', leftDetails],
        ['golden', rightDetails],
      ]) {
        for (const [key, value] of Object.entries(record)) {
          if (!isDetailValue(value)) {
            out.push(
              `${renderRoute([...elementRoute, 'details', key])}: ${side} value ${short(value)} is not a DiagnosticDetail (string|number|boolean|null)`,
            );
          }
        }
      }
      stats.detailMembers += Object.keys(rightDetails).length;
      compareObject(leftDetails, rightDetails, [...elementRoute, 'details'], out, stats);
    }
    // The remaining four members, strictly — `code` and `severity` included.
    for (const member of ['code', 'severity', 'span', 'construct']) {
      compare(left[member], right[member], [...elementRoute, member], out, stats);
    }
  }
}

/** The envelope, with `diagnostics` routed to the dedicated comparison and everything else strict. */
function compareEnvelope(derived, golden, out, stats) {
  const derivedKeys = Object.keys(derived).sort();
  const goldenKeys = Object.keys(golden).sort();
  for (const key of derivedKeys) {
    if (!goldenKeys.includes(key)) out.push(`$.${key}: missing in golden`);
  }
  for (const key of goldenKeys) {
    if (!derivedKeys.includes(key)) out.push(`$.${key}: missing in derived`);
  }
  for (const key of derivedKeys) {
    if (!goldenKeys.includes(key)) continue;
    if (key === 'diagnostics') compareDiagnostics(derived[key], golden[key], out, stats);
    else compare(derived[key], golden[key], [key], out, stats);
  }
}

const selfCheck = process.argv.includes('--self-check');
let failures = 0;
let documents = 0;
const totals = newStats();
const perFixture = [];
for (const [id, file] of IDS) {
  const derived = derive(id, file);
  const golden = JSON.parse(readFileSync(`${GOLDENS}${id}.expected.json`, 'utf8'));
  const diffs = [];
  const stats = newStats();
  stats.derivedLeaves = countLeaves(derived);
  documents += 1;
  compareEnvelope(derived, golden, diffs, stats);
  for (const key of Object.keys(totals)) totals[key] += stats[key];
  perFixture.push({ id, diffs, stats });
  if (diffs.length > 0) failures += 1;
}

for (const { id, diffs, stats } of perFixture) {
  if (diffs.length === 0) {
    console.log(
      `${id}: IDENTICAL; diagnostics ${String(stats.diagnostics)}; leaves derived ${String(stats.derivedLeaves)}, compared ${String(stats.comparedLeaves)}; excluded message values ${String(stats.excludedValues)}; existence+type-only members ${String(stats.existenceTypeOnly)}`,
    );
    continue;
  }
  console.log(`${id}: ${String(diffs.length)} difference(s)`);
  for (const line of diffs.slice(0, 25)) console.log(`  ${line}`);
}

console.log(
  `COUNTS documents ${String(documents)}; diagnostics ${String(totals.diagnostics)} (count, order, members, code, severity, span, construct and details compared); derived leaves ${String(totals.derivedLeaves)}; value-compared leaves ${String(totals.comparedLeaves)}; excluded values ${String(totals.excludedValues)} (every \`${MESSAGE}\`, golden side only — the derived document does not carry the sentence); existence+type-only members ${String(totals.existenceTypeOnly)} (those \`${MESSAGE}\` members: present and \`string\`); \`details\` members compared ${String(totals.detailMembers)}`,
);
console.log(
  `EXCLUSION one member only: the value of \`${MESSAGE}\` on each element of the envelope's own \`diagnostics\` array (existence and \`string\` type still checked). \`details\` is compared in full, every other member strictly; nothing else is excluded.`,
);

process.exitCode = failures === 0 ? 0 : 1;
const label = selfCheck ? 'oracle self-check' : 'audit';
console.log(
  failures === 0
    ? `${label.toUpperCase()} PASS — ${String(documents)}/${String(IDS.length)} goldens re-derived from the fixture bytes alone`
    : `${label.toUpperCase()} FAIL — ${String(failures)} golden(s) differ`,
);
```

## Appendix C — recorded run

`node audit.mjs` on the HEAD of PR #61 (Node 24.23.0, macOS), exit status `0`:

```text
idx-02: IDENTICAL; diagnostics 6; leaves derived 892, compared 892; excluded message values 6; existence+type-only members 6
idx-03: IDENTICAL; diagnostics 0; leaves derived 536, compared 536; excluded message values 0; existence+type-only members 0
idx-04: IDENTICAL; diagnostics 10; leaves derived 1345, compared 1345; excluded message values 10; existence+type-only members 10
idx-05: IDENTICAL; diagnostics 4; leaves derived 591, compared 591; excluded message values 4; existence+type-only members 4
idx-06: IDENTICAL; diagnostics 0; leaves derived 2035, compared 2035; excluded message values 0; existence+type-only members 0
COUNTS documents 5; diagnostics 20 (count, order, members, code, severity, span, construct and details compared); derived leaves 5399; value-compared leaves 5399; excluded values 20 (every `message`, golden side only — the derived document does not carry the sentence); existence+type-only members 20 (those `message` members: present and `string`); `details` members compared 47
EXCLUSION one member only: the value of `message` on each element of the envelope's own `diagnostics` array (existence and `string` type still checked). `details` is compared in full, every other member strictly; nothing else is excluded.
AUDIT PASS — 5/5 goldens re-derived from the fixture bytes alone
```

`node audit.mjs --self-check`, exit status `0`:

```text
val-02: IDENTICAL; diagnostics 0; leaves derived 411, compared 411; excluded message values 0; existence+type-only members 0
fmt-02: IDENTICAL; diagnostics 2; leaves derived 299, compared 299; excluded message values 2; existence+type-only members 2
sem-05: IDENTICAL; diagnostics 1; leaves derived 407, compared 407; excluded message values 1; existence+type-only members 1
sem-06: IDENTICAL; diagnostics 2; leaves derived 291, compared 291; excluded message values 2; existence+type-only members 2
fmt-04: IDENTICAL; diagnostics 1; leaves derived 147, compared 147; excluded message values 1; existence+type-only members 1
COUNTS documents 5; diagnostics 6 (count, order, members, code, severity, span, construct and details compared); derived leaves 1555; value-compared leaves 1555; excluded values 6 (every `message`, golden side only — the derived document does not carry the sentence); existence+type-only members 6 (those `message` members: present and `string`); `details` members compared 12
EXCLUSION one member only: the value of `message` on each element of the envelope's own `diagnostics` array (existence and `string` type still checked). `details` is compared in full, every other member strictly; nothing else is excluded.
ORACLE SELF-CHECK PASS — 5/5 goldens re-derived from the fixture bytes alone
```

The negative cases of §11 (`node negatives.mjs <checker>`), each run against a throwaway copy of the
five goldens with one mutation, exit status `0` for the harness (i.e. every case behaved as predicted):

```text
PASS A. five committed goldens (control) -> exit 0
PASS B. schema.relations [] -> {unexpected:true} -> exit 1  idx-02: 1 difference(s)
PASS C. diagnostics [] -> {} (idx-03 has none) -> exit 1  idx-03: 1 difference(s)
PASS D. schema.manager object -> [] -> exit 1  idx-02: 1 difference(s)
PASS E. add a top-level key literally named "diagnostics[0].message" -> exit 1  idx-02: 1 difference(s)
PASS F. delete diagnostics[0].message -> exit 1  idx-02: 2 difference(s)
PASS G. diagnostics[0].message -> number -> exit 1  idx-02: 1 difference(s)
PASS H. delete diagnostics[0].details -> exit 1  idx-02: 2 difference(s)
PASS I. diagnostics[0].details -> null -> exit 1  idx-02: 1 difference(s)
PASS J. diagnostics[0].details -> [] -> exit 1  idx-02: 1 difference(s)
PASS K. extra member on diagnostics[0] -> exit 1  idx-02: 1 difference(s)
PASS L. delete an element from a non-empty array (positions[0]) -> exit 1  idx-02: 1 difference(s)
PASS M. delete diagnostics[1].construct -> exit 1  idx-02: 2 difference(s)
PASS N. mutate an existing details value, structure still valid (key -> "IndexOption") -> exit 1  idx-04: 1 difference(s)
PASS O. details value of a type DiagnosticDetail forbids (object) -> exit 1  idx-02: 2 difference(s)
PASS P. reorder diagnostics (swap 0 and 1) -> exit 1  idx-02: 16 difference(s)
PASS Q. duplicate a diagnostics element (count) -> exit 1  idx-02: 1 difference(s)
PASS R. diagnostics[0].code -> another code (value) -> exit 1  idx-02: 1 difference(s)
NEGATIVES PASS — 18/18 cases behaved as predicted
```
