# Architecture — spec-based `.a5er` parser + CLI (option C)

Phase 1 design output, implemented through Phase 2 stage 7: the decode, syntax, schema, semantic
and validate layers and the JSON serializer exist and are tested, and the CLI runs `inspect` and
`validate` over a `.a5er` file, emits one envelope, and exits by §12's table. The remaining
analysis commands are not implemented and are not accepted by the CLI. This file fixes the
module boundaries, the data model, the error taxonomy, and the initial JSON contract so that the
rest of Phase 2 can be built against a contract instead of invented incrementally.

Companion documents, both committed: `docs/format-coverage.md` (what v2.21 says, item by item)
and `docs/parser-evaluation.md` (why option C). This document assumes both and cites them.

**Source of truth for format claims** is the v2.21 specification copy identified in
`format-coverage.md` §1: `https://a5m2.mmatsubara.com/document/v2.21/a5er_specification.jpn.md?`,
51,038 bytes, 506 lines, `sha256 760e78fb…`. Sections are cited by title (v2.21 repeats the
number `3.1.2`).

**Citation shorthand used below**

| Shorthand | Meaning | Where it lives |
|---|---|---|
| F1–F10 | Cross-cutting parser invariants | `format-coverage.md` §4 |
| P1–P13 | Format points with classification and tests | `format-coverage.md` §3 |
| D1–D8 | Decisions forced by the format coverage | `format-coverage.md` §6 |
| U1–U15 | Explicitly unconfirmed format items | `format-coverage.md` §5 |
| K1–K13 | Known defects in the specification itself | `format-coverage.md` §8 |
| L1–L8 | Local implementation decisions from the parser evaluation | `parser-evaluation.md` §7 |

---

## 1. Position within option C

Option C was chosen in `parser-evaluation.md` §6: a spec-based original parser, with two ideas
**reimplemented, not copied**, from the evaluated third party — the warning taxonomy split
(trusted codes versus untrusted details) and the encoding fallback chain. No third-party code
enters this repository; there is no attribution obligation to discharge while that stays true.

Three properties follow directly from C and are structural, not aspirational:

1. **Lossless syntax.** Every line, key and value the file contains is representable after
   parsing, whether or not it is understood (F6, D1).
2. **Spans from line 1.** Source locations are emitted by the first parser, not retrofitted;
   `parser-evaluation.md` §6 notes this is impossible to add later (L1, traceability goal).
3. **Unsupported is an output, not an omission.** A construct we do not model is a record with
   a location, never an absence (F6, F7, D6, L7).

---

## 2. What forces what

Every structural choice below traces to an invariant or an evaluated defect. Summary; the
detail follows in the section named.

| Choice | Forced by | Section |
|---|---|---|
| Section-scoped key registry keyed `(sectionKind, key)` | F1: `Page`/`Left`/`Top` legacy in `[Entity]`/`[View]` but 必須 in `[Shape]`/`[Line]`/`[Comment]`; two different `Position` shapes under one key name | §5 |
| FORMAT profile gating decoders | F2: 2.20→21 renamed `Index`/`IndexOption` to `IndexInfo` with a different payload; `FontSize` int→float | §6 |
| One quote-aware Complex splitter, no ad-hoc `split(',')` | F3: escapes `\\ \Q \q \t \n`; `IndexInfo` element 3 is `"user_name,birthday"` | §7.1 |
| Positional `Field` decode with tail defaults | F4: spec sample has 9 elements, the definition has 10, `追加オプション` may grow | §7.2 |
| Line spans, not byte offsets | Raw text is captured at scan time, so re-slicing is never needed; byte offsets become ill-defined after transcoding | §4.1 |
| `Value<T>` carrying `origin` + `raw` | Declared/defaulted/inferred distinction; D3 (raw always retained) | §4.2 |
| Typed `RawEntry` list instead of a `Record<string, unknown>` bag | L1: no untyped escape hatch; every retained unknown keeps its location | §4.3 |
| AST (syntax) and resolved model (semantics) as separate types | Pipeline brief; the spec defines no error semantics (F10, K13), so syntax must never be able to fail on semantics | §3, §9 |
| Fatal-by-limit, never partial success | Fail-closed requirement; truncated input must not be reported as healthy | §10.2 |
| No lossy decoding | L3; mojibake in Japanese logical names is silent corruption | §8 |
| Subtype membership as `unsupported` | F7, D6, K11: no membership key exists anywhere in the spec | §9.6 |
| Colours as token + best-effort RGB | F8, K10: three conflicting channel orders | §9.4 |
| Presentation and DDL switches kept, never interpreted | F9, D7: they are metadata, not schema | §9.3 |

---

## 3. Pipeline

```
Input File
   │  §10.1  bounded, read-only read; pre/post stat
   ▼
Encoding Detection / Decoding
   │  §8      BOM sniff → fixed-order strict decode chain → header parse (authoritative)
   ▼
Syntax Parsing
   │  §5,§6,§7   lines → sections → (sectionKind,key) registry → Complex/Field/Position decoders
   ▼
Structured Representation  (AST: lossless, spanned, raw-preserving)
   │  §4
   ▼
Semantic Validation
   │  §9      resolve → validate → diagnostics
   ▼
CLI Commands / Output
   │  §11,§12 (and `docs/proposals/human-cli.md` §3.7 for `tables`)
   ▼
stdout: one JSON envelope (inspect, validate) or a listing (tables, columns, relations, indexes: text or one JSON envelope)
stderr: human-readable diagnostics, as one line per fatal/error finding
```

Stage contracts — what each stage may and may not do:

| Stage | May | Must not |
|---|---|---|
| Read | Read only, bounded, verify the file did not change | Open for write, create temp files, mutate mtime |
| Decode | Sniff, transcode, report the detected/declared pair | Emit lossy text (L3), silently substitute an encoding |
| Syntax parse | Preserve every line, build the AST, warn | Throw on unknown constructs (D2), guess at semantics |
| Structured representation | Expose spans, raw text, ordered entries | Enforce uniqueness, resolve references, drop anything |
| Resolve | Compute PK, effective columns, page/domain lookup, index interpretation | Modify the AST, invent facts for unconfirmed items |
| Validate | Emit diagnostics with severities and spans | Re-parse, repair, or rewrite the file |
| Output | Serialize one envelope (or, for a listing command, stream the listing), exit with a defined code | Print JSON and prose on the same stream |

The syntax/semantics boundary is deliberate and hard: **`parse` cannot fail for semantic
reasons, and `validate` never re-parses.** A file with a dangling relation still parses
completely; the breakage appears as diagnostics, not as a parse error.

---

## 4. Data model

### 4.1 Spans — line-based, no byte offsets

```ts
export interface Span {
  sectionIndex: number   // 1-based ordinal of the containing section; 0 = file header and
                         // leading comments, i.e. before the first [section]
  startLine: number      // 1-based, inclusive, in the decoded text
  endLine: number        // 1-based, inclusive
  keyLine: number        // the line carrying `key=value` (== startLine for section headers)
}
```

**Decision: line numbers only; no byte offsets in v1.** Justification:

- Line numbers are free — the decoder hands back text and the scanner already splits it.
- Byte offsets are only useful for re-slicing the original buffer, and **raw text is captured
  by the scanner at read time**, so no later stage ever needs to re-slice (§4.3).
- Once the decoder can transcode (Shift_JIS, UTF-16LE), a byte offset into the original file
  and an offset into the decoded JavaScript string diverge; maintaining a mapping table is
  cost without a consumer.
- "Line" therefore means a logical line of the **decoded** text split on `\r\n|\n|\r`
  (U4: the spec never defines line endings). A consumer must not interpret a line number as a
  byte position.

TBD-O1 records the conditions under which byte offsets would be added (Phase 2).

### 4.2 Every interpreted value carries its origin and its raw text

```ts
export type Origin = 'declared' | 'defaulted' | 'inferred'

export interface Value<T> {
  value: T
  origin: Origin
  raw: string        // exact source text of the value; '' when origin !== 'declared'
  span: Span | null  // null only for 'defaulted' and 'inferred'
}
```

| Origin | Meaning | Example |
|---|---|---|
| `declared` | The token was present in the file and decoded per the spec's type for that key | `PName="users"` |
| `defaulted` | The spec supplies a default and the key is absent | `UsingCommonColumns` absent ⇒ `1`, origin `defaulted`; a default carries an info diagnostic only when it changes behaviour the consumer must know about — it does here, because common columns join `effectiveColumns` — otherwise `origin` is the whole record and no diagnostic is invented |
| `inferred` | This project computed the value from other declared facts | `primaryKey` synthesised from `Field` キー順 ordinals; case-insensitive page match |

The rule that makes this trustworthy: **an `inferred` value is never presented without the
facts it was inferred from.** A PK carries the `Value` of the キー順 element it came from; a
page match carries both the requested spelling and the declared spelling. No stage may
re-label an `inferred` value as `declared`.

Encoding has the same shape: `source.encoding.declared` (from the `# A5:ER ENCODING:` hint)
and `source.encoding.detected` are reported side by side, never collapsed (§8.4).

### 4.3 Unknown and unsupported constructs are records with provenance

```ts
export type RetentionKind =
  | 'unknown-section'      // a [Foo] header we do not model
  | 'unknown-key'          // a key with no registry entry for this section
  | 'legacy-key'           // a key the spec marks as old but that we decoded anyway
  | 'unsupported-construct'// a known construct we deliberately do not resolve
  | 'multiline-value'      // a continuation line we refused to join into a value

export interface RawEntry {
  kind: RetentionKind
  sectionKind: SectionKind          // 'unknown' for unknown-section
  sectionHeader: string             // header text exactly as written, e.g. '[Foo]'
  key: string | null                // key text exactly as written; null for sections
  raw: string                       // full original line(s), verbatim
  span: Span
  reason: string                    // stable machine code, e.g. 'no-registry-entry'
  detail?: string                   // bounded human note, never parsed
}
```

There is no `Record<string, unknown>` anywhere in the public model (L1). Retained-but-unmodelled
data is a list of typed records ordered by position, so a caller can reconstruct the file's
shape and so nothing is lost without an address.

### 4.4 AST — syntax only

```ts
export interface A5erFile {
  header: HeaderInfo            // FORMAT/ENCODING as declared, plus what was detected
  sections: AstSection[]        // in file order, unknown sections included
  comments: RawEntry[]          // free-standing `#` lines between sections
  span: Span                    // whole file
}

export interface AstSection {
  kind: SectionKind             // 'Manager' | 'Entity' | ... | 'unknown'
  header: Value<string>         // '[Entity]' exactly as written
  entries: AstEntry[]           // ordered; parsed entries and raw entries interleaved
  span: Span
}

export type AstEntry = ParsedEntry | RawEntry

export interface ParsedEntry {
  key: string                   // canonical (post-alias) key, e.g. 'Relation' for '[Relationship]'
  keyRaw: string                // exactly as written
  values: Value<unknown>[]      // one per occurrence; `unknown` is TS `unknown`, not `any` (L1)
  span: Span
}
```

The AST holds **no interpretation**: no PK, no resolved page references, no effective columns.
It holds every occurrence, including duplicates (P4: duplicate keys are legal for exactly five
keys and unspecified elsewhere — the AST simply records them).

### 4.5 Resolved model — semantics

```ts
export interface ResolvedSchema {
  objects: SchemaObject[]          // Entity | View | Subtype
  relations: ResolvedRelation[]
  pages: ResolvedPage[]
  domains: ResolvedDomain[]
  commonFields: ResolvedCommonField[]
  manager: ManagerView             // presentation and DDL switches, uninterpreted
}

export interface SchemaObject {
  kind: 'entity' | 'view' | 'subtype'
  pname: Value<string>                       // physical name; identity (P6)
  lname: Value<string | null>                // logical name (P10)
  comment: Value<string | null>              // EscapedString (K4)
  positions: Value<PositionValue>[]          // one per page (P11)
  fields: ResolvedColumn[]                   // [Entity] only
  indexes: DecodedIndexes                   // three spellings + the profile's primarySource (P8, U7)
  effectiveColumns: EffectiveColumns         // fields + applicable CommonField (P12)
  attributes: ResolvedAttribute[]            // every other key, typed and dispositioned
  span: Span
}

export type EffectiveColumns =
  | { status: 'complete'; columns: ResolvedColumn[] }
  | { status: 'partial'; columns: ResolvedColumn[]; unknown: 'common-fields-not-enumerated' }
  | { status: 'unknown'; reason: 'view-columns-not-stored' | 'view-columns-named-from-query' }
```

`partial` covers the one case where declared columns are complete but the common-field
contribution is not determinable — the body sets `UsingCommonColumns=1` and a `CommonField`
row fails its own decode (F4-style tail defect). Declared columns are never withheld to
signal that; the state is explicit so a consumer does not read an under-populated table as an
empty one.

`unknown` is a first-class state, not an empty array: a `[View]` cannot be distinguished from
a column-less table if both report `columns: []` (P10, and the evaluated parser's defect in
`parser-evaluation.md` §2.4). `[View]` with `LNameByComment=1` reports
`view-columns-named-from-query`.

### 4.6 Positions — one key, two shapes

```ts
export type PositionValue =
  | { kind: 'object'    // [Entity], [View], [Subtype] — 3 or 5 elements
      page: CaseInsensitiveRef
      x: number; y: number
      width: number | null; height: number | null }
  | { kind: 'relation'  // [Relation] — 8 elements
      page: CaseInsensitiveRef
      lineMode: number
      linePositions: [number, number, number]
      termPositions: ['R' | 'L', 'R' | 'L']
      verticesRaw: string }   // ';'-separated, inner format undefined (U9, K12)
```

Dispatch is by **section**, never by key name alone — F1. A single `Position` decoder keyed on
the key is the bug F1 exists to prevent.

### 4.7 Columns and indexes

```ts
export interface ResolvedColumn {
  logicalName: Value<string>
  physicalName: Value<string>
  dataType: Value<DataTypeRef>          // 'type' | 'user-domain' | 'system-domain' (unresolved)
  notNull: Value<boolean>               // literal "NOT NULL" / empty; CommonField uses 'NotNull'
  keyOrder: Value<number | null>        // 0-based PK ordinal (P8)
  defaultValue: Value<string | null>    // never coerced, never evaluated (D3)
  comment: Value<string | null>
  color: ColorToken | null              // required by spec, may be absent in real rows (F4)
  option: Value<string | null>
  additionalOption: Value<string | null> // 'DISABLE' today, growth allowed (F4)
  elementsSeen: number                  // 8, 9, 10, 11… (F4 completeness evidence)
  span: Span
}

export interface ColorToken {
  raw: string                  // e.g. '$FFFFFFFF', preserved verbatim
  rgb: string | null           // best-effort, lowercase '#rrggbb'
  channelOrder: 'AABBGGRR' | 'AARRGGBB' | 'BBGGRR' | 'assumed'
}

export interface DecodedIndexInfo {        // canonical `IndexInfo`: the documented spelling
  name: Value<string>
  uniqueness: Value<'non-unique' | 'unique' | 'unique-constraint'> | null   // flags 0/1/2
  uniquenessToken: string | null           // the declared flag text behind a `null`
  columns: Value<string>[]                 // split from ONE quoted element, order preserved
  option: Value<string>                    // DDL text, verbatim, never parsed
  elementsSeen: number                     // the documented shape has 4; no diagnostic either way
  raw: string
  span: Span
  role: 'primary' | 'compatibility'        // the profile's label for the canonical spelling
}

export interface DecodedLegacyIndex {      // legacy `Index`: observed, not documented (U7)
  shape: 'observed' | 'unrecognised'       // `unrecognised` claims only `payload`
  name: Value<string> | null
  uniqueness: Value<'non-unique' | 'unique' | 'unique-constraint'> | null
  columns: Value<string>[]
  payload: Value<string>                   // exactly as written, always present
  raw: string
  span: Span
  role: 'primary' | 'compatibility'
}

export interface DecodedIndexOption {      // legacy `IndexOption`: payload undocumented (U7)
  shape: 'undocumented'
  payload: Value<string>
  raw: string
  span: Span
  role: 'primary' | 'compatibility'
}

export interface DecodedIndexes {
  canonical: DecodedIndexInfo[]            // decoded in every profile, never filtered by role
  legacy: DecodedLegacyIndex[]
  legacyOptions: DecodedIndexOption[]
  primarySource: 'canonical' | 'legacy'    // the profile's preference, not a claim about the file
}
```

`DataTypeRef` classifies the token as `type`, `user-domain` or `system-domain` (the 10 `@…`
names) **without resolving it to a SQL type** (P12). That is a resolver decision, not a decoder
one, and it preserves what the file says.

The index record is three spellings and one label, never a merge. `canonical`, `legacy` and
`legacyOptions` keep the file's order within their own kind, each record carries the `role` the
profile gives its spelling, and `primarySource` states which spelling the profile prefers. It is the
*profile's* preference and not a statement about the file: a `FORMAT:21` document that declares only
a legacy `Index` still reports `primarySource: 'canonical'`, and the validator — not this type — is
what reports that its only index data is legacy (`V_INDEX_LEGACY_ONLY`). Each decoded value keeps its
`raw` text beside its interpreted value, and a record with fewer or more than the documented four
elements is counted rather than repaired.

### 4.8 What "lossless" covers

Lossless here is a statement about *source coverage*, not about bytes:

- **Covered:** every source line is represented — comments, blank lines (positionally), unknown
  sections and keys as `RawEntry` with spans, and the raw text of every value kept beside its
  interpretation (§4.2, §4.3).
- **Not covered:** byte-exact reproduction of the input file (EOL normalisation and BOM handling
  belong to the decoder, §8), semantic interpretation of constructs the spec does not define, and
  rendering fidelity for presentation fields (F9).

So "lossless" means nothing read from the file disappears without a record. It does not mean the
output can be byte-diffed against the input, and it does not promise understanding.

---

## 5. Section-scoped schema registry (F1)

The registry is the only place that knows what a key means. Shape:

```ts
export interface KeySpec {
  key: string                  // canonical on-disk name incl. numeric suffix and real spelling (e.g. RelationType1, Cardinarity1)
  repeatable: boolean          // P4: exactly PageInfo, DomainInfo, CommonField, Field, IndexInfo, Position
  required: boolean            // 必須 rows
  type: 'string' | 'escaped' | 'int' | 'bool' | 'color' | 'complex'
  disposition: 'structured' | 'presentation' | 'ddl-only' | 'legacy'
  decode?: (raw: string, ctx: ParseContext) => unknown   // Field / Position / IndexInfo
  sinceFormat?: number
  legacyBeforeFormat?: number  // F2 gate
}
```

Lookup is `registry.get(sectionKind, keyRaw)`; a miss produces an `unknown-key` RawEntry plus
`S_UNKNOWN_KEY`. There is no global key table, no case folding of key names, and no
"deprecated key" blacklist.

Worked excerpt — `[Entity]` (16 current keys, 5 legacy), the section with the most traps:

| Key | Type | Repeats | Required | Disposition | Why |
|---|---|---|---|---|---|
| `PName` | string | no | yes | structured | identity, unique per diagram (P6) |
| `LName` | string | no | no | structured | logical name (P10) |
| `Comment` | escaped | no | no | structured | may contain `,` `"` newline |
| `Field` | complex | **yes** | no | structured | F4 positional decode; zero fields is legal |
| `IndexInfo` | complex | **yes** | no | structured | canonical index (P8) |
| `Position` | complex | **yes** | yes | structured | object shape, 3 or 5 elements (P11) |
| `UsingCommonColumns` | int | no | no | structured | defaults to 1, changes effective columns (P12) |
| `TableOption`, `TableInnerOption`, `NoDDL` | string | no | no | ddl-only | DDL-generation switches, not schema (F9) |
| `Tag`, `Color`, `BkColor`, `EffectMode`, `ZOrder` | mixed | no | no | presentation | display metadata (F9) |
| `ModifiedDateTime` | string | no | no | presentation | `YYYYMMDDhhmmss` stamp |
| `Page`, `Left`, `Top` | mixed | no | no | legacy | legacy geometry **in this section only** (F1) |
| `Index`, `IndexOption` | string | no | no | legacy | legacy index payload, decoded under gate (F2) |

The identical key names in `[Shape]`/`[Line]`/`[Comment]` resolve to `structured` and
`required: true` — which is only expressible because the registry is keyed by section.

Alias normalisation happens once, at section-header level: `[Relationship]` → `Relation`, with
`header.raw` preserving `[Relationship]`.

---

## 6. FORMAT gate (F2)

```ts
export interface FormatProfile {
  declared: number | null      // from `# A5:ER FORMAT:<n>`
  known: boolean               // false for absent, 20 (K2), or > 21
  legacy: boolean              // true for every declaration except 21
}
```
Two fields of the original sketch are deliberately **not** profile members, and both for the same
reason — the document does not define them for every declaration:

- `legacyIndex` is `true` in every row of the table below (`21` may still carry the compat keys and
  they are decoded anyway), so as a per-profile switch it would be the constant `true`. What
  differs between profiles is which spelling is *primary*, and that is `legacy`.
- `fontSize` is only derivable for `21` (Float) and `< 21` (Integer); an absent or `99` declaration
  has no stated answer, so a `'int' | 'float'` field would have to invent one. A consumer compares
  `declared` with `21` where the value is in hand.

The envelope carries one derived member of its own (§12): `source.format.effective` is `declared`
when `known` and `null` otherwise. v2.21 defines no marker to fill an effective version in from, and
naming a version this build does not implement would be a claim it cannot support.

Policy, and its reasoning:

| Situation | Behaviour | Because |
|---|---|---|
| `FORMAT:21` | Canonical decoders. Legacy `Index` still decoded if present, marked `compatibility`, warned | D5, L6: a real 2.21 file may carry compat keys |
| `FORMAT:19` / `< 21` | Legacy decoders active; canonical keys still accepted | F2: 2.20 wrote `Index`, not `IndexInfo` |
| `FORMAT:20` | Treated as `< 21` (legacy decoders on), warning `S_HEADER_UNKNOWN_FORMAT` | K2: the number is a hole; being permissive loses nothing and dropping indexes loses data |
| No header | `declared: null`, `known: false`, **both** canonical and legacy decoders active, warning | U1: no evidence either way; D2: never hard-fail |
| `FORMAT:99` | As absent, warning | U1 |
| Legacy `Index` under `FORMAT:21` and no `IndexInfo` | Decoded with `role: 'compatibility'`, warning `V_INDEX_LEGACY_ONLY` | D5, L6 — never silently empty `indexes` |

The gate decides **interpretation**, never **acceptance**. Every key, in every profile, is
preserved; the profile only changes what the decoder is allowed to conclude. A file whose keys
contradict its declared FORMAT is a diagnostic, not a refusal.

Concretely, the four rows above collapse into one switch: **which index spelling is primary.**
`IndexInfo` and the legacy `Index`/`IndexOption` are decoded in *every* profile — `legacyIndex` as a
per-profile "decode it" flag would be constantly true, so it is not a field — and each decoded index
carries `role: 'primary' | 'compatibility'` from `declared === 21`. `21` makes the canonical spelling
primary; `19`, `20`, absent and `99` make the legacy one primary. *Assumption, not spec:* for an
absent or future declaration the specification says both decoders are active and stops there, so the
legacy-primary reading is this project's choice, made in the same direction §6 already chose for `20`
(being permissive loses nothing) and recorded here rather than presented as a spec rule (K2, U1).

The `S_HEADER_UNKNOWN_FORMAT` warning points at the `# A5:ER FORMAT:` line that declared the
value it is about, wherever that line sits in the header region — not at a fixed first line. When
no numeric declaration exists (absent, or a value the header parser cannot read as a number, such
as `FORMAT:abc`), it points at line 1 with `sectionIndex` 0: that is the first position at which a
declaration would have been read, it is a real line of the file, and it is the span §12's example
shows. The scanner finds the line with the same parser `decode/` uses, not with a second copy of
its pattern.

---

## 7. Syntax layer

### 7.1 Complex splitter (F3)

One function, used by every Complex-typed key:

```ts
export interface ComplexParts {
  parts: Array<{ value: string; quoted: boolean; hadEscape: boolean }>
  trailingElementsOmitted: boolean
}

export function splitComplex(raw: string): ComplexParts
```

Contract, each line traceable to `値のフォーマット` (byte-verified in P5):

| Rule | Consequence if violated |
|---|---|
| Escape table `\\`, `\Q`, `\q`, `\t`, `\n`; unknown escapes pass through as `\x` | `\Q` misread as `\"` corrupts every comment containing a quote |
| Comma separates only outside quotes | `IndexInfo` column list `"user_name,birthday"` breaks into two columns |
| Elements may be empty, quoted-empty, bare integers, or bare colours | Empty キー順 slot becomes a parse failure |
| Whitespace outside quotes is padding, not data; never trim inside quotes | Official sample `…,"user_name", ""` gains a leading space in the column name |
| Unquoted values are taken verbatim (no unescaping) | `String` fields are "no escaping" by spec; unescaping them invents data |
| An unterminated quote yields a diagnostic and the raw remainder as one element | Silent truncation |

### 7.2 `Field` decode (F4)

```ts
export function decodeField(parts: ComplexParts, span: Span): { column: ResolvedColumn; diagnostics: Diagnostic[] }
```

- Positional, with defaults for a missing tail: 8, 9, 10 and more elements are all accepted.
- `elementsSeen` is recorded on every column, so "this file uses the 9-element sample shape"
  is answerable from output (U15).
- More than 10 elements extends `additionalOption` as a raw comma-joined tail; never a
  rejection (spec reserves the right to grow).
- Missing element 8 (色, 必須) is a `S_FIELD_TOO_FEW_ELEMENTS` warning from the syntax layer;
  the validator adds `V_MISSING_REQUIRED_KEY` for the same span. It is a reported defect,
  never a defaulted value, and the layer split is preserved: `S_` never becomes `V_`.
- Values are not coerced beyond the corpus's own typing: `デフォルト値` stays a string (D3).

### 7.3 Continuation lines (U12)

A physical line inside a section that does not match `key=value`, `#…`, or a section header is:

1. attached verbatim to the preceding entry's `raw` as `multiline-value` in `unsupported`,
2. given `S_MALFORMED_LINE` with its span,
3. **never** joined into the preceding value.

`Query` is typed `String` and the spec never defines multi-line values, so joining would invent
join semantics (U12). A file that genuinely needs it will be visible as an `unsupported` entry
rather than as a silently mangled SELECT.

### 7.4 Comments and blank lines

`#`-prefixed lines are comments anywhere (P1). They are preserved in `comments` (between
sections) or attached to the following section's span; blank lines are whitespace and are
recorded only as line offsets, never as data.

---

## 8. Encoding layer

### 8.1 Detection order

```
bytes
 ├─ UTF-8 BOM (EF BB BF)?        → utf-8,      bom: true
 ├─ UTF-16LE/BE BOM?             → utf-16le/be
 ├─ NUL density heuristic?       → utf-16le — **NOT IMPLEMENTED**, see below
 └─ strict UTF-8 (fatal)         → utf-8
     └─ fails → fixed list (shift_jis, utf-16le, utf-16be), first strict success wins
```

The header is read from the **decoded** text: `parseHeader` runs
`^#\s*A5:ER\s*(FORMAT|ENCODING)\s*:\s*(\S+)$` over the decoded string, and that reading is
the authoritative one. `peekHeader` — the same pattern over the first 8 KiB of the raw bytes,
read through `latin1` so one byte is one code point — exists as a helper but is **not** part of
the pipeline: with the candidate order fixed (a BOM pins the codec, otherwise UTF-8 first) and
the declaration explicitly not allowed to order candidates (R11, next paragraph), a pre-decode
reading has nothing left to decide. The chicken-and-egg problem is avoided by not asking the
bytes a question the decoded text answers better.

The declaration does **not** order the candidates (R11). `ENCODING:SJIS` says what the writer
believed, not what the bytes are, and the UTF-8 bytes of `ユーザー` are also valid Shift_JIS —
promoting the declared codec made such a file decode to mojibake with no diagnostic. Without a
BOM the order is therefore fixed: UTF-8 first, legacy codecs only after UTF-8 has failed
**strictly**, which is affirmative evidence rather than a preference (`enc-03` is exactly that
case). Priority resolves the ambiguity; it does not prove the source encoding, and no statistical
detector is invented to pretend otherwise — the residual risk is stated in §8.2 and recorded
rather than hidden.

*Implementation status (R13):* the NUL-density heuristic for a UTF-16 file with **no BOM** is
**not implemented**. Its condition is stated too loosely above ("odd-byte NUL ≥ 85 % printable")
to pick a threshold without inventing one, and this unit does not invent one. What happens instead
is decided by §10.4's binary probe, which runs before decoding: a UTF-16 file whose first 4 KiB
contains ASCII — every real document starts with a header comment or a section header, and each
ASCII character contributes a NUL byte — exceeds the 10 % NUL density and is refused as
`E_BINARY_INPUT`, never guessed at. A UTF-16 payload with no ASCII at all has no NUL bytes, so it
reaches the fixed candidate list and is refused there (`E_UNRECOGNIZED_DOCUMENT`: no section
header). Either way, nothing is decoded as UTF-16 without a BOM. The heuristic stays an open design
item until its threshold is fixed; `src/decode/decode.ts` records the same note, and
`tests/decode.test.ts` pins both outcomes so closing the gap is a deliberate, visible change.

### 8.2 Decoding is strict; there is no lossy path (L3)

`TextDecoder(codec, { fatal: true })` for every candidate. The first candidate that decodes
strictly without error wins, and the candidate list is fixed: **a BOM pins the codec;
otherwise UTF-8, then shift_jis, utf-16le, utf-16be** — the header declaration never reorders it
(§8.1). A candidate that yields U+FFFD is rejected even when the decoder does not throw. If none
succeeds, the file is rejected as fatal (`E_UNDECODABLE`): no
lossy text is ever emitted, and an incomplete schema is never returned as healthy. This drops
the lossy step of the fallback chain borrowed from `parser-evaluation.md` §6 — emitting U+FFFD
into Japanese logical names is exactly the silent corruption the project forbids (L3). The
chain itself — strict UTF-8 first, legacy codec second, diagnostics at each step — is kept.

**What priority does not prove.** A strict success is not an identification: pure ASCII decodes
under every codec, and the UTF-8 bytes of `ユーザー` also decode as `繝ｦ繝ｼ繧ｶ繝ｼ` under
Shift_JIS. The reader stops at the first strict success, so it never learns whether a later
candidate would also have succeeded and must not claim uniqueness. The residual risk is a genuine
Shift_JIS file whose bytes happen to be valid UTF-8: it decodes as UTF-8 and is reported as such,
with no diagnostic. That is inherent to byte-only detection; it is recorded here and in
`src/decode/decode.ts` rather than papered over.

Verified locally on Node v24.22.3 (ICU 78.3): `new TextDecoder('shift_jis')` decodes
`83 65 83 58 83 67` to `テスト`, and `new TextDecoder('utf-8', { fatal: true })` raises
`TypeError` on the same bytes. Both behaviours are what §8.1 depends on.

### 8.3 Codec availability is probed, not assumed

At startup the binary probes `new TextDecoder('shift_jis')`. A build without full ICU is
refused with `E_CODEC_UNAVAILABLE` rather than silently mis-decoding; official Node builds ship
full ICU, so this should never fire in practice. Node >= 24 is required for this and for
`Array.prototype` behaviours the scanner relies on.

### 8.4 Declared versus detected

| Detected | Declared | Behaviour |
|---|---|---|
| utf-8, BOM | UTF8 | Silent |
| utf-8, no BOM | UTF8 | `D_BOM_MISSING` (info): spec expects BOM, absence is tolerated |
| shift_jis | UTF8 | Decode as SJIS; `D_ENCODING_MISMATCH` (warning) recording both; never retry blindly |
| utf-8 | `SJIS` | Decode as UTF-8 (bytes won); `D_ENCODING_MISMATCH` |
| utf-16le | absent | `D_ENCODING_ASSUMED` (info) |

The decoded text always wins over the header; the header is a hint (P2). Both values are
reported so a consumer can see the disagreement: `D_ENCODING_MISMATCH` means exactly "the
declaration names a different codec than the one that decoded the bytes", and it fires in both
directions (rows 3 and 4). A declared legacy codec never wins on its declaration alone (§8.1), so
the mismatch is reported on the decoded outcome, never used to choose it.

---

## 9. Semantic layer

Resolution runs once, over the AST, and produces `ResolvedSchema` plus diagnostics. It never
mutates the AST.

The layer lands in increments. The current one produces a **`PartialSemantics`** — object identities,
duplicate names, absent required keys, inferred primary keys, legacy-only index data, resolved
relations and page references, domains, common columns, view column state and subtype membership —
together with the list of areas it does **not** model. The name is part of the contract: a consumer
that reads an absent finding must also read that list, because "nothing reported" means "nothing
checked" for everything on it. The list shrank as relations, pages, domains, common columns, view
columns and subtype membership landed, and is now **empty**: the last two areas left it because they
are answered per object rather than deferred (§9.6), so "no finding" is no longer ambiguous for them.
An empty list says nothing about the JSON envelope, the serializer or the CLI, which are later units.

### 9.1 Object identity

`PName` is the identity and must be unique per diagram; uniqueness is checked across
`Entity` + `View` + `Subtype` (P6). Duplicates produce `V_DUPLICATE_OBJECT_NAME` (error) and
both objects are still emitted, each with its span — a validation failure is data, not an
abort. One finding is reported per duplicated name, on the later declaring `PName` line, and the
finding carries every object that declares it: repairing the duplication (merging, renaming,
dropping one) is never a parser's decision. The same `PName` appearing on two pages is **one** object with two `positions` (P6),
never two objects.

### 9.2 PK, indexes, relations

- **PK is synthesised, not read.** `Field` element 5 (キー順) is a declared 0-based ordinal;
  `primaryKey` is an `inferred` value listing columns in ordinal order, citing each
  contributing span (P8). Gaps or duplicate ordinals → `V_PK_ORDER_CONFLICT` (warning), one
  finding per object on its first contributing `Field` line, and the declared ordinals are left
  exactly as written: no renumbering, no filled gap. An ordinal that is not an exact integer
  contributes nothing rather than a rounded one.
- **A repeated scalar reads last, including when the last one is broken.** `RelationType1=2`
  followed by `RelationType1=bad` means the cardinality is *unknown*, not `2`: the shadowed value is
  evidence, not the value (R26), and the repetition is already `S_DUPLICATE_KEY`.
- **Required keys are reported per subject, not per key.** A section missing three required keys is
  one `V_MISSING_REQUIRED_KEY` listing all three, pointing at the object's `PName` line (the section
  header when it has none); a column missing its 色 is one finding on its `Field` line (§7.2). No
  default is invented for an absent required key — K6's `RelationType1` default is exactly the case
  where 必須 wins.
  `PageInfo` is required by the **document**, not by the `[Manager]` section: a file that places
  objects on pages and declares no `[Manager]` at all is missing it, and since there is no manager
  line to point at, that finding points at the document's first section header — a real line — rather
  than at a fabricated span (R22). Repeated `[Manager]` sections are judged as one block, so a split
  settings block is not reported twice.
- **Pages** are resolved from `[Manager].PageInfo` (P11) and matched to `Position` references
  case-insensitively without rewriting either side (P9, F5): the reference keeps the spelling the
  file used and carries the declaration it resolved to. Two declarations that differ only in case are
  a duplicate the format forbids; both are kept and references to them are reported as ambiguous,
  because there is no diagnostic code for a duplicate page name in §11 and inventing one is not this
  stage's decision. Geometry — coordinates, sizes, routing — is not read (P11 "not planned").
- **Indexes** are decoded in all three spellings, each labelled with the role the profile gives it:
  the canonical `IndexInfo` (`role: 'primary'` under `FORMAT:21`) and the observed legacy
  `Index`/`IndexOption` (`role: 'compatibility'` there), with `primarySource` naming the spelling the
  profile prefers (§6). Legacy records carry a `V_INDEX_LEGACY_ONLY` diagnostic whenever they are the
  only index evidence (D5, L6, U7); an `IndexOption` alone is not that case. No record is merged,
  de-duplicated or reordered — `a5er indexes` and `inspect` publish the same decoding. A legacy
  payload whose shape does not match the observed `name=flag,cols` pattern is preserved raw and
  flagged, never guessed (U7).
- **Relations** carry parent/child physical names, column lists, cardinality and IDEF1X
  strings. Endpoints resolve against `[Entity]` `PName` only: a `[View]` declares no columns and
  `[Subtype]` membership is undocumented (K11, F7), so either would be an unverifiable endpoint and
  is reported dangling instead. A column is checked against the entity on its side; when that
  endpoint did not resolve, the column cannot be checked either and is reported as dangling — one
  finding per unresolved name, with both sides' lists kept complete (U8). Two refinements the
  fixtures forced: an **ambiguous** endpoint (two entities share the name) leaves its columns
  *unverified* rather than dangling — the entity exists, it just cannot be chosen (R25) — and every
  column **slot** is kept, including an empty one, so `"a,,b"` cannot pass for a two-column list
  (R28). `columnsAligned` is three-valued: `null` when a side is missing, which is *unknown*, never
  "aligned" (R27). `Cardinarity1` / `Cardinarity2` keep the misspelled spelling the format actually
  writes (K7): the registry keys, the JSON fields and `keyRaw` all read `Cardinarity1` /
  `Cardinarity2`, and no corrected alias is invented. `RelationType1` / `RelationType2` absent
  → warning `V_MISSING_REQUIRED_KEY` and `value: null`; the spec contradicts itself here (K6,
  U14), so the tool reports rather than defaulting. `Fields1`/`Fields2` of different length →
  warning, not error (U8).

### 9.3 Manager, presentation, DDL switches

`ManagerView` splits its keys by disposition, not by guesswork:

| Disposition | Keys (examples) | Treatment |
|---|---|---|
| `structured` | `PageInfo`, `DomainInfo`, `CommonField`, `LogicalView` | decoded, exposed |
| `presentation` | header/footer strings, colours, `PaperSize`, `ViewMode`, `%…%` tokens | preserved verbatim, never interpreted (F9) |
| `ddl-only` | `CreatePkIndex`, `CreateFk`, `FKParentIndex`, `CreateFK_ParentCard1Only`, `DefaultPkName`… | preserved, explicitly **not** schema facts (D7, P8) |

`NoDDL`, `TableOption`, `TableInnerOption`, `EffectMode`, `Tag`, `ZOrder` are exposed the same
way on objects. None of them changes a column, and none is validated.
`UsingCommonColumns` is deliberately **not** in that list, although it is commonly grouped with
the DDL switches: it changes `effectiveColumns` (P12), so it is classified `structured`. This is
a local classification choice, recorded here because it differs from the grouping in the unit
brief.

### 9.4 Domains, common fields, pages

- **Domains**: `DomainInfo` names are resolved case-insensitively; a `Field` data type matching
  a domain name becomes `kind: 'user'`; `@…` tokens become `kind: 'system'`. Neither resolves to a
  SQL type (P12). `DecodeDomain` is parsed as an integer despite its `Boolean` type in the spec (K8).
  The `user` arm is **discriminated** on `status` (R29): `resolved` carries the one declaration's
  spelling as `resolvedDomain` and its line as `resolvedSpan`, and `ambiguous` — two or more
  declarations sharing the name case-insensitively, which P12 forbids — carries **every** candidate
  with its span and has no `resolvedDomain`/`resolvedSpan` field at all, so the first declaration can
  never be published as the target. Either way `name` is the type text as the file wrote it. The
  `Field`-level records are projected 1:1 as `schema.domainReferences` (§12): a `Field` whose データ型
  names no domain has **no record there**, which is how the plain arm above is expressed.
- **Common fields**: `effectiveColumns` = declared `Field`s, plus applicable `CommonField`s when
  `UsingCommonColumns` is 1 — which it is by default when absent, as `origin: 'defaulted'` (P12;
  §11 defines no code for the default, so `origin` is what reports it). Common columns are marked `source: 'common'` so a consumer can tell
  them from declared ones. `NotNull` is the CommonField spelling of NOT NULL and is normalised
  to the same boolean (P5). `CommonField` キー順 follows the same ordinal rule as `Field` キー順 —
  a nonnegative safe integer, with `empty` and `unrecognised` kept apart from each other and from a
  value, the token preserved (R30) — and **never** joins the inferred key: `primaryKey` is read from
  `Field` ordinals only.
  Three boundary rules, all recorded rather than guessed: a `UsingCommonColumns` token that does not
  decode leaves the composition **undecided** (`indeterminate`) instead of falling back to the
  default, because §4.2's default is for an *absent* key; a physical name that arrives from both
  sources keeps **both** columns in declaration order and reports the collision, never the last-wins
  of a key the format never said was duplicated; and §11 has no code for any of this, so domains and
  common columns are reported in the model only.
  A `Field` data type that matches no declared domain stays **plain**: `データ型` may be a real type
  or a user domain name and the format carries no marker to tell them apart (P7), so calling
  `Integer` a dangling domain would be a guess. A domain's own データ型 is kept as a *kind* (`system`,
  `name`, `empty`) and never followed — no transitive resolution (P12).
- **Pages**: `PageInfo` must have at least one entry; zero is `V_MISSING_REQUIRED_KEY` (error).
  Page names resolve **case-insensitively** (F5): the spec's own sample pairs `PageInfo="Main"`
  with `Position="MAIN"`. Unresolved page references are `V_DANGLING_PAGE` (warning) and the
  original spelling is preserved in `CaseInsensitiveRef.declared`. Each `Position` page reference is
  one `pageReferences` record (§12) carrying that `declared` token, the token's own `raw` text, its
  line and a `status`: `resolved` names the matched declaration's spelling and line, `ambiguous`
  lists **every** matching declaration (file order, no chosen target) and `dangling` names none.

### 9.5 Colours (F8, K10)

Never interpreted as authoritative. `ColorToken.raw` is the file's token; `rgb` is best-effort;
`channelOrder` records which documented form was assumed, or `'assumed'` when the token length
admits more than one reading. `$FFFFFFFF` is reported as the default colour, not as white.

### 9.6 Views and subtypes

- **Views** have no `Field` (P6), so `effectiveColumns.status` is `unknown` with
  `view-columns-not-stored`; when `LNameByComment=1`, `view-columns-named-from-query` (P10).
  `Query` is retained verbatim as a `String` and never split, trimmed, or re-escaped. The unknown
  arm carries no `columns` member, so `columns: []` is unrepresentable, and `Position` count never
  changes the reason. v2.21 states **no default** for `LNameByComment`, so an absent key stays
  absent (`origin: 'absent'`) and an unusable token is `indeterminate` with its text kept — neither
  is read as `0`. One `V_VIEW_COLUMNS_UNKNOWN` (info) per view.
- **Subtypes** are emitted with `membership: { status: 'unsupported', reason: 'no-membership-key-in-v2.21' }`
  (F7, D6, K11). The object's own keys (`SharedMode`, `CompleteCategory`, `Position`, `ZOrder`)
  are parsed normally; only the relationship to entities is declared unknown, with an
  `unsupported` entry per subtype. The membership record has no member list, so no entity can be
  read out of it, and nothing is inferred from naming or position (A14). `SharedMode` and
  `CompleteCategory` are untyped in the specification and stay text; a token that does not decode
  keeps its raw text and span, so it cannot pass for an absent key. One
  `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` (info) per subtype.

---

## 10. Input handling, limits, immutability

### 10.1 Read

`fs.open` read-only, and non-blocking where the platform has `O_NONBLOCK` (`'r'` on Windows) →
`fstat` → bounded read up to `maxBytes` → `fstat` again; a non-regular file is opened only to be
refused with `E_NOT_A_FILE`, never read. Never
`'r+'`, never a temp file, never a write, never a rename. If the second `fstat` differs in
`size`, `mtimeMs` or `ino`, the read is discarded and `E_FILE_CHANGED_DURING_READ` is fatal.

### 10.2 Limits fail closed

| Limit | Default (TBD-O3) | Unit | On breach |
|---|---|---|---|
| `maxBytes` | 64 MiB (67,108,864 bytes) | bytes of the whole file, BOM included, judged from `fstat` **before** any buffer is allocated | `E_LIMIT_BYTES` — fatal, no schema |
| `maxLines` | 2,000,000 | physical lines of decoded text | `E_LIMIT_LINES` — fatal |
| `maxLineLength` | 4,194,304 (4 Mi) | **UTF-16 code units** of one line — the same unit as `String.length`, so a surrogate pair counts 2 | `E_LIMIT_LINE_LENGTH` — fatal |

There is no wall-clock read budget: `Limits` has exactly these three numeric fields, and nothing in
the reader consults a clock. A millisecond budget would make the tool's answer depend on the
machine, which is what a deterministic reader cannot do; if a legitimate input ever needs one, it is
a Phase 2 decision and not a hidden timer.

There is **no partial-success mode**: a refused read yields a failed envelope, never a shorter
schema. This is the `not-attempted` pattern recorded in `parser-evaluation.md` §2.2, adopted as a
hard rule. Two different things can stop a read, and the envelope keeps them apart:

- a **limit refusal** (`E_LIMIT_BYTES`, `E_LIMIT_LINES`, `E_LIMIT_LINE_LENGTH`) rejects the *whole*
  file — nothing was accepted and nothing is partial, so `limits.truncated` is `false`;
- a **physical short read** (`E_TRUNCATED_INPUT`) is the operating system returning fewer bytes than
  the file's own `fstat` declared. Only this one reports `limits.truncated: true` (§12).

A line is a physical line of the decoded text, as §4.1 defines it: `\r\n`, `\n` or a bare `\r`
terminates one, and a **trailing** terminator does not create an extra empty line. `maxLines`
counts exactly the lines the scanner later numbers, so a file at the boundary is not refused for a
line it does not have.

### 10.3 Streaming

Not in v1, and not a fix by itself. The AST is materialised in memory regardless, and so is every
stage result — classification, semantic records, diagnostics and the JSON envelope — so a
streaming reader would only move where the peak occurs, not remove it.

The retained cost is therefore **not a deterministic function of the input's byte count**. It is
driven by the document's shape as well: every physical line becomes intermediate objects, a record
and possibly several diagnostics, and the envelope then repeats those values with JSON escaping on
top (§12). The spread is measured in `docs/proposals/human-cli.md` §7.1: a 616,068-byte input
produced a 17,032,749-byte envelope at a 232 MB peak RSS, an 816,067-byte input produced 25,832,745
bytes at 259 MB, and a 20,878,001-byte input hit the engine's string limit
(`RangeError: Invalid string length`) at a 3.0 GB peak RSS and produced no envelope at all. A
document inside `maxBytes`, `maxLines` and `maxLineLength` can therefore still exhaust the heap:
on that recorded baseline, 67,108,851 bytes (just under `maxBytes`; 1,155,516 `Field` lines in one
entity) left `integrate()` at a 2,847 MiB heap, and `serialize()` then aborted with `FATAL ERROR …
heap out of memory`, exit `134`. The abort was in the serialization that follows `integrate()`, not
inside it, and it is one recorded run rather than a boundary.

The cap **bounds input size, not memory**. Where the failure boundary lies depends on the Node
build, the operating system and the configured heap limit, not on `maxBytes`, so input bytes alone
guarantee no safe heap bound. Measuring and bounding that risk is F-4 in
[issue #27](https://github.com/j1nn0/a5er-cli/issues/27), which stays open. Revisit if Phase 2
fixtures show legitimate files above the cap (TBD-O2).

### 10.4 Unrecognised documents

Zero recognised section headers (none of `[Manager]`, `[Entity]`, `[Relation]`,
`[Relationship]`, `[View]`, `[Subtype]`, `[Shape]`, `[Line]`, `[Comment]`) ⇒
`E_UNRECOGNIZED_DOCUMENT` (fatal). This is the guard against reporting a JSON/PowerShell
file as an empty-but-healthy ER diagram. An empty file is `E_EMPTY_INPUT`; a binary file
(> 10 % NUL in the first 4 KiB) is `E_BINARY_INPUT`.

### 10.5 Processing budget (admission gate)

The read limits bound the **input**; they say nothing about the **work** one accepted document asks
for. Admission therefore runs twice: a cheap walk over the decoded text before the scan, and a
measurement of the finished scan before classification. Each gate compares the figures that are
visible at its own point, and nothing else.

**The pre-scan gate (U5-ADMIT2) runs before the scan exists.** `measureSourceShape()` walks the
decoded text once — `\r\n` as one break, a bare `\r` or `\n` as one, no line records kept, O(1)
retained state — and counts two figures that need no scan. `admitShape()` compares them against the
same budget, and `src/pipeline.ts` calls both immediately after `loadSource()` succeeds and
**before** `scanSource()`, so a Field- or content-heavy document is refused before a single line
record is allocated. The scan is not cheap on those documents: the recorded 1,155,516-`Field` run
already held 594 MiB at the end of it (§10.3). What the two figures count, exactly:

- `entityFieldOccurrences` — `Field=` lines inside `[Entity]` sections. The key text is compared as
  written, the way the registry reads it: ` Field=`, `Field =` and `field=` are different keys and
  are not counted, a `#Field=` line is a comment, `[entity]` is an unknown section (§5 is
  case-sensitive), `[Manager]` is not an entity, and a line before the first header belongs to no
  section at all.
- `contentLineOccurrences` — section headers, `key=value` lines and raw lines together. Comments and
  blank lines are §7.4's non-data and are excluded; every other physical line is counted, including
  unknown keys and malformed lines.

**The post-scan gate (U5-ADMIT1) then decides what only the scan can see.** Four figures, each
for a cost the scan reveals: the relation stage turns one `Fields1`/`Fields2` value into a column
list whose work grows with the value's length and whose retained columns the `tables` projection
writes a diagnostic for when their endpoint does not resolve; common columns give every entity that
adopts them the document's whole `CommonField` list, so that work grows with `[Entity]` sections ×
declarations; and the `indexes` projection retains the columns every declared index record names.
`relationValueLengthSquares` therefore targets the relation stage's quadratic amplification,
`relationColumnCountUpperBound` the columns it retains (one plus every literal comma in the raw value
text — an upper bound, since a duplicate occurrence and an omitted trailing element only over-count),
`composedColumnsUpperBound` the entity × common-column composition, and
`indexColumnCountUpperBound` the columns the index records name (one plus every literal comma in a
raw `IndexInfo`/`Index` value inside an `[Entity]` section — again an upper bound, which also counts
commas that fall inside names or option text) — four proxies for downstream work, not a measurement
of memory (§10.3).

| Counter | Gate | How it is measured (§13) | Profiles |
|---|---|---|---|
| `entityFieldOccurrences` | pre-scan | `Field=` lines inside `[Entity]` sections, key text as written | `envelope`, `tables`, `indexes` |
| `contentLineOccurrences` | pre-scan | section headers + `key=value` lines + raw lines; comments and blanks excluded | `envelope`, `tables`, `indexes` |
| `relationValueLengthSquares` | post-scan | Σ`L²` over every `Fields1`/`Fields2` value in a relation section, `L` the raw value's UTF-16 code-unit length — quoting and escapes included, the same unit as `String.length` | `envelope` |
| `composedColumnsUpperBound` | post-scan | `[Entity]` section count × `CommonField=` line count — an upper bound, since a declaration that fails to decode can only shrink the real count | `envelope`, `tables`, `indexes` |
| `relationColumnCountUpperBound` | post-scan | Σ over every `Fields1`/`Fields2` value in a relation section of 1 + the number of literal commas in the raw value text — an upper bound on the columns the relation stage retains | `tables`, `indexes` |
| `indexColumnCountUpperBound` | post-scan | Σ over every raw `IndexInfo`/`Index` value in an `[Entity]` section of 1 + the number of literal commas in the raw value text — an upper bound on the index columns the `indexes` projection retains; `IndexOption` is never counted | `indexes` |

**Three profiles, and the absence of Σ`L²` from two of them is structural.** `tables` renders a
projection of the same record and holds no relation text, so it has no Σ`L²` ceiling at all: the
member does not exist on its budget type, rather than being set to a value large enough to never
fire. `indexes` is in the same position — its document carries no relation text either — and it adds
a fifth figure of its own, the index-column count. `inspect` and `validate` build one envelope string
from all four stages and cap all four figures they read. `tables` caps the composed bound, the
retained relation-column count and both pre-scan figures, because the scan the pre-scan gate protects
runs for `tables` too — and it pays for the relation columns it retains, one diagnostic per
unresolved one. `indexes` caps the same composed bound and both pre-scan figures plus the retained
relation-column count — the `tables` values, not values of its own — and adds the index-column count,
because its projection retains the index columns of every entity it lists.

| Figure | Ceiling | Profiles |
|---|---|---|
| `Field=` occurrences (`entityFieldOccurrences`) | 200,000 | `envelope` (`inspect`, `validate`) |
| `Field=` occurrences (`entityFieldOccurrences`) | 500,000 | `tables` (`tables`, `columns`, `relations`), `indexes` |
| content lines (`contentLineOccurrences`) | 400,000 | `envelope` (`inspect`, `validate`) |
| content lines (`contentLineOccurrences`) | 1,000,000 | `tables` (`tables`, `columns`, `relations`), `indexes` |
| Σ`L²` (`relationValueLengthSquares`) | 134,217,728 (2²⁷) | `envelope` (`inspect`, `validate`) |
| composed columns (`composedColumnsUpperBound`) | 524,288 (2¹⁹) | `envelope` (`inspect`, `validate`) |
| composed columns (`composedColumnsUpperBound`) | 4,194,304 (2²²) | `tables` (`tables`, `columns`, `relations`), `indexes` |
| relation columns (`relationColumnCountUpperBound`) | 32,768 (2¹⁵) | `tables` (`tables`, `columns`, `relations`), `indexes` |
| index columns (`indexColumnCountUpperBound`) | 100,000 | `indexes` |


**What the relation-column count does not bound.** Endpoint findings (`V_DANGLING_ENTITY`, up to two
per relation) and missing-required-key findings (one per relation section) are linear in the
**relation count**, not in the column count, and are bounded by the pre-scan content-line ceiling
instead. The figure also leaves out the bytes the retained columns hold (each keeps its element's
text), the transient arrays built while decoding a value, and the size of the whole `tables`
document. It is a bound on retained relation columns and on the column-driven diagnostics, not on
the command's output.
The comparison is `observed <= ceiling`: a document exactly at a ceiling is admitted, one past it is
refused. The pre-scan gate compares `entityFieldOccurrences` first, so a document over both reports
the `Field` count; the post-scan gate compares Σ`L²` first on the `envelope` profile, so a document
over both reports the relation value proxy, the composed bound first on `tables`, and on `indexes` the
composed bound, then the relation-column count, then the index-column count, so a document over
several of them reports the first of that order. A counter refused under the shared composition keeps
reporting the earlier reason. In both gates, every figure the profile reads is proved
comparable before the first comparison. Nothing is clamped, rounded or saturated — an observation that cannot be read as a
non-negative safe integer, or a ceiling that cannot be read as a positive safe integer, is an
internal defect (`ResourceMeasureError`, `ResourceAdmissionError`) and never a refusal, because a
refusal is a statement about a document and a caller defect is not. There are no environment
variables, CLI options or per-file overrides for these numbers.

**One budget object per command, checked before it is used.** A budget carries its own `profile` and
the ceilings that profile caps, and `createPipeline(budget)` takes that one argument: a profile cannot
be paired with ceilings that decide against something else, because there is no second value to pass.
Construction resolves the budget through `withResourceBudget()`, which accepts exactly the three
profile values at runtime — an unknown, empty, mistyped or missing `profile` throws
`ResourceAdmissionError` rather than falling into the `tables` branch — and re-checks every ceiling
that profile declares (four, four or five, thirteen in all). A bad configuration is therefore a
defect that stops the pipeline **before any file is opened**, while a document over a ceiling is a
refusal; the two are never the same answer. `src/cli.ts` passes `DEFAULT_RESOURCE_BUDGETS.envelope`,
`src/tables-command.ts` `DEFAULT_RESOURCE_BUDGETS.tables`, and the `COMMAND_TABLE` in
`src/commands.ts` gives `indexes` its own `DEFAULT_RESOURCE_BUDGETS.indexes` beside the three listing
commands that share the `tables` profile; those defaults are frozen at runtime (the table and each
profile object), so a running process cannot be judged against ceilings the source does not state.

**The `indexes` ceilings are an approved record, not a number chosen in code.** The five values are
recorded once in [calibration/indexes-budget.json](calibration/indexes-budget.json), with the report
they were calibrated from, the report's SHA-256, and the approval's decision, approver, date and URL;
the source states the same numbers. The pure enable guard (`src/indexes-guard.ts`) checks registration,
the approval record, report digest and budget consistency over injected inputs; repository tests
(`tests/indexes-guard.test.ts`) exercise it with the real record and report. The shipped CLI does not
load either at startup: its command table uses frozen budget values matching the approved record.
The `envelope` and `tables` profiles and their values are unchanged.

**A refusal is the fatal family's** (`E_LIMIT_BUDGET`, §11): `status: "failed"`, `source` and
`completeness` `null`, `unsupported` empty, `limits.truncated` `false`, exit `1` for every command,
and the one fatal line on stderr. Both gates return through the same refusal arm, so the `counter`
names which one fired and nothing else in the shape differs. What stdout carries follows the
command's **format**: `inspect` and `validate` emit their JSON envelope with `schema` `null`, and
`tables`, `columns`, `relations` and `indexes` emit their own document with `result` `null` under
`--format json`. In text, a listing writes a failure framing instead — for `tables` the status note,
`# objects: none (status failed)` and `# completeness: none (status failed)`, with no table header
and no envelope at all (`docs/proposals/human-cli.md` §3.8, §5.6); the other three write their own
`none (status failed)` count note and the same shared groups, with no row and no legend. A refusal is
therefore never described as "a set of envelopes": two commands emit an envelope, and four emit a
document or a text framing according to their format.

A post-scan refusal replaces the four stage results; a pre-scan refusal is returned before the scan
exists. Either way no scan, classification or semantics of a refused document leaves the pipeline
and no later stage runs.

**Provenance and uncertainty: provisional operating values, partly extrapolated, not a measured safe
limit.** Three kinds of evidence are mixed in this section, and they are kept apart below: what was
**directly measured**, what is **inferred** from it, and what the pre-scan ceilings are **anchored**
to.

*Direct measurement.* The five recorded runs in `docs/proposals/human-cli.md` §7.1 — one Node build,
one platform, synthetic documents — are: 616,068 bytes → a 17,032,749-byte envelope at 232 MB peak
RSS; 816,067 bytes → 25,832,745 bytes at 259 MB; 20,878,001 bytes of unknown keys → the engine's
string limit (`RangeError: Invalid string length`) and no envelope; 200,000 `Field` lines in one
entity → a 372,293,684-byte envelope at 1.78 GB peak RSS; 1,155,516 `Field` lines (67,108,851
bytes) → per-stage heap figures up to the end of `integrate()` (load 82, scan 594, classify 2,628,
semantics 2,847 MiB), then OOM in `serialize()` (§10.3). Those runs report peak RSS or a heap figure
at a named stage; none reports a heap breakdown inside the stage that aborted, and none isolates
any counter as the cause of a failure. The other direct figures are the 39 synthetic fixtures that
were committed when those runs were recorded, whose maxima are Σ`L²` **277** and composed columns
**2**; the corpus has since grown to 44 `.a5er` fixtures (49 catalogued entries), and no new ceiling
measurement was taken from them.

**The 20,878,001-byte run, in full, and it is a run of that time, not of this build.** That input was
20,878,001 bytes carrying 1,999,000 unknown keys in 1,999,008 physical lines; `inspect` exited `1`
with no stdout after `JSON.stringify` in `toJsonString` threw `RangeError: Invalid string length`,
in 23.5 s at a 3.0 GB peak RSS (docs/proposals/human-cli.md §7.1). It predates both gates, so it is **not** a post-U5-ADMIT2
measurement: no figure here comes from running the current build on that input, and it was not
re-executed for the pre-scan gate. **A second run, not this one.** B-6 (`test-strategy.md` §13.1) is a
different document, command and build: 32,872,026 bytes, again 1,999,000 unknown keys, through
`tables --format json` on a build before the pre-scan gate, exit `0`, 987,502,548 bytes of stdout in
177.03 s. The two runs share a key count and nothing else — different input size, different command,
different outcome — and neither figure substitutes for the other; B-6's recorded results stand
unchanged.

*Inference for the post-scan pair, and it is an extrapolation.* Where those two ceilings sit, and
what they might catch, is not measured. They are a refusal point placed above every fixture, and
they do not see a document that is expensive through the scan: neither counts a `Field=` line (a
`Field=` line is not a `CommonField=` line) or a long `PName`. A document shaped like the
67,108,851-byte run could sit **below** both of them, which is why the pre-scan pair exists.

*Anchoring for the pre-scan pair: one figure by record, three by judgement.* The four new ceilings do
not share one kind of evidence, so they are stated apart.
- `entityFieldOccurrences` **200,000** (`inspect`, `validate`) is **anchored to a completed run**: it
  is the count of the recorded 200,000-`Field` document, so a document of exactly that size is
  admitted and one more `Field=` line is refused. It is the largest such count known to have
  completed, which is not the same as a safe one — that run recorded a 1.78 GB peak RSS, so this
  ceiling is **not a memory upper bound** and is not offered as one.
- `entityFieldOccurrences` **500,000** (`tables`), `contentLineOccurrences` **400,000** (`inspect`,
  `validate`) and `contentLineOccurrences` **1,000,000** (`tables`) are **provisional operational
  judgements**. No measurement derives them: the recorded large inputs report bytes, elapsed time and
  peak RSS at whole-command granularity (docs/proposals/human-cli.md §7.1, §10.3), none of them a refusal boundary for any
  counter, and those figures neither prove nor disconfirm these three numbers. Whether they sit above
  or below the real boundary is unknown.
- Every ceiling, the anchored 200,000 included, is an **operating threshold this build ships**,
  not measured boundaries. None carries a proven relation to heap or RSS usage, and they are expected
  to move once F-4 ([issue #27](https://github.com/j1nn0/a5er-cli/issues/27)) measures where the
  boundary really is. The F4-D1 relation-column ceiling is the one whose *value* is a recorded policy
  choice rather than an operational judgement: it is a column budget, so a long name cannot reach it,
  and the committed corpus measures at most 5 columns against its 32,768.
- The `indexes` profile's own ceiling, `indexColumnCountUpperBound` **100,000**, has a calibration
  record: sections 4 and 12 of [the report](calibration/indexes-budget-calibration.md) measure real
  `runIndexesCommand` runs with injected candidate budgets, not registered-CLI argv dispatch. T-39e
  separately drives the registered CLI through argv at 100,000 and 100,001, observing admission and
  exactly one `E_LIMIT_BUDGET` refusal with `counter: indexColumnCountUpperBound`, `observed: 100001`
  and `ceiling: 100000`. These are boundary behaviour records, not heap or RSS bounds or claims about
  unmeasured platforms.

*Inference from the recorded shapes, and it is static rather than reproduced.* Both readings below
follow from the counter definitions in this section, not from a new run. The recorded
1,155,516-`Field` run is past the 200,000 anchor, so that shape — the one whose scan already held
594 MiB — is refused before the scan. Unknown keys are `key=value` lines and therefore content lines:
the 1,999,000 unknown keys of the recorded 20,878,001-byte document make `contentLineOccurrences` at
least 1,999,000 on their own, past the 400,000 ceiling for `inspect` and `validate` and past the
1,000,000 for `tables`. The current code therefore refuses that shape at the pre-scan gate, before
`scanSource()` allocates a line record — a conclusion **inferred from the recorded shape**. It was
not produced by executing that input, or any other large input, on this HEAD, and no refusal
measurement backs it.

**What the pre-scan pair cannot see.** Both figures count lines, not the size of any one line: a
document with few lines and very long values passes the pre-scan gate and is decided by the
post-scan ceilings, or by neither, exactly as before. A single line is bounded by `maxLineLength`
(4 MiB) and the file by `maxBytes`, so the residual risk for a mixed document — many sections and a
few very long values — is the one §10.3 describes: a document below every ceiling its profile reads
can still exhaust a small heap or reach the engine's string limit. A refusal is therefore a **cost
bound, not a safety proof**.

**Residual risk.** This conservative admission policy can refuse a document that would have completed
(a false positive). A document below every applicable ceiling can still exhaust the heap or reach
the engine's string limit (a false negative). These ceilings are an operational policy, not strict
memory safety; [issue #27](https://github.com/j1nn0/a5er-cli/issues/27) remains open. A refusal does
not claim the file is invalid.

No catalogued fixture is refused with `E_LIMIT_BUDGET` under the default limits: `inspect`
and `validate` on all 49 catalogued fixtures — 98 runs — are stdout-, stderr- and exit-code-identical
to the pre-gate build (`test-strategy.md` §10 G-10), and the same fence held for the 39 fixtures that
existed when the pre-scan gate was added. The one behaviour change is intentional and new: a document
above a ceiling that used to be processed — expensively — is now refused, and a document past a
pre-scan ceiling is now refused before its scan runs. A document **below every ceiling its profile
reads** behaves as it did, and that includes the cases where the heap runs out (§10.3): the gate was
not built to catch those.

---

## 11. Error taxonomy

Four families, distinguished by **who can fix them** and **whether schema can be emitted**.

| Family | Prefix | Emitted when | Schema | Exit |
|---|---|---|---|---|
| Fatal | `E_` | I/O, limits, decoding, processing budget, unrecognised document, changed file | none | 1 |
| Decode | `D_` | Encoding was inferred, mismatched, or a BOM was absent | yes | 0 |
| Syntax | `S_` | Unknown/duplicate/malformed constructs, element-count anomalies | yes | 0 |
| Semantic | `V_` | Structural or referential defects found by validation | yes | 0, or 3 for `validate` |

The Exit column is `ExitPolicy` (`inspect` ∈ {0, 1}, `validate` ∈ {0, 1, 3}), which is
**Integration data, not an envelope member** (§12). Everything a file can cause is in that table;
the codes outside it belong to the command layer (§12's exit table): `2` for *command-line misuse*,
decided from the tokens before any input is read; `4` for a `columns` or `indexes` operand that
selects no single object the command can answer for — `columns` accepts an entity or a view,
`indexes` an entity only — which depends on the operand and the file together; and `70`/`74` for the
four listing commands' output failures. A file never produces `2`, and no `E_`/`D_`/`S_`/`V_` code
maps to `2`, `4`, `70` or `74`.

```ts
export type Severity = 'fatal' | 'error' | 'warning' | 'info'

export interface Diagnostic {
  code: DiagnosticCode        // closed enum, stable, documented
  severity: Severity
  message: string             // fixed English text; file content is NEVER interpolated
  details: Record<string, string | number | boolean | null>  // untrusted values live here
  span: Span | null
  construct: string | null    // 'Entity', 'Field', 'Index', …
}
```

Two rules make the taxonomy safe (the borrowed idea from `parser-evaluation.md` §6, L2):

1. **Trusted codes, untrusted details.** A file can never influence `code` or `message`; every
   string taken from the file goes into `details`, truncated to 200 characters. This is what
   stops a hostile `.a5er` from forging a diagnostic code.
2. **No silent branch.** A parser path that decides not to model something must emit a record —
   either a `Diagnostic` or a `RawEntry`. L2 is enforced by review rule: no `catch {}`, no
   `default:` without an emit.

Initial code list (frozen enough to test against, not a promise of completeness):

| Code | Severity | Meaning |
|---|---|---|
| `E_IO`, `E_NOT_A_FILE`, `E_EMPTY_INPUT`, `E_BINARY_INPUT` | fatal | cannot treat input as text |
| `E_TRUNCATED_INPUT` | fatal | the OS returned fewer bytes than the file declared — a partial read, refused |
| `E_LIMIT_BYTES`, `E_LIMIT_LINES`, `E_LIMIT_LINE_LENGTH` | fatal | a documented limit refused the whole file — nothing was partially accepted |
| `E_LIMIT_BUDGET` | fatal | the document would cost more downstream work than the processing budget allows — measured from the decoded text before the scan (`Field=` and content-line counts) and from the scan before the classification (Σ`L²`, the composed bound and the `tables` relation-column count, §10.5); `details` carry `counter`, `observed`, `ceiling` and no file text (§12) |
| `E_UNDECODABLE`, `E_CODEC_UNAVAILABLE` | fatal | no strict decoder succeeded |
| `E_UNRECOGNIZED_DOCUMENT`, `E_FILE_CHANGED_DURING_READ` | fatal | not an a5er, or unstable input |
| `D_BOM_MISSING`, `D_ENCODING_ASSUMED` | info | spec-preferred form absent |
| `D_ENCODING_MISMATCH` | warning | header and bytes disagree; bytes won |
| `S_HEADER_UNKNOWN_FORMAT` | warning | absent, 20, or > 21 |
| `S_UNKNOWN_SECTION`, `S_UNKNOWN_KEY` | info | preserved as RawEntry |
| `S_LEGACY_KEY` | info | decoded under the F2 gate |
| `S_MALFORMED_LINE` | warning | not a key, header, comment, or blank |
| `S_DUPLICATE_KEY` | warning | scalar key repeated (last wins, both spans kept) |
| `S_FIELD_TOO_FEW_ELEMENTS`, `S_FIELD_TOO_MANY_ELEMENTS` | warning | F4 shape anomaly |
| `S_COMPLEX_UNTERMINATED_QUOTE` | warning | raw remainder kept |
| `V_MISSING_REQUIRED_KEY` | warning or error | required key absent (error for identity/PageInfo) |
| `V_DUPLICATE_OBJECT_NAME` | error | `PName` collision across Entity/View/Subtype |
| `V_DANGLING_ENTITY`, `V_DANGLING_COLUMN`, `V_DANGLING_PAGE` | warning | reference does not resolve |
| `V_FIELD_COUNT_MISMATCH` | warning | `Fields1` and `Fields2` differ in length |
| `V_PK_ORDER_CONFLICT` | warning | duplicate or non-contiguous キー順 |
| `V_INDEX_LEGACY_ONLY` | warning | indexes exist only as legacy `Index` |
| `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` | info | membership undeterminable (F7) |
| `V_VIEW_COLUMNS_UNKNOWN` | info | columns not stored in the file |

`E_LIMIT_BUDGET` is the one fatal code no reader raises: `src/pipeline.ts` emits it, with
`construct: "Source"`, after the pre-scan or the post-scan gate has refused (§10.5). It is on the
same `LoadOutcome` rejection arm as the read failures, so every consumer that already handles a
`fatal` handles it. What that means for an existing decoder, and what its `details` do and do not
carry, are stated once in §12.

Severity is assigned by consequence, not by family: a missing `RelationType1` / `RelationType2`
is a `warning` (contradiction K6, U14), a missing `PName` is an `error`, and a duplicate scalar
key is a `warning` (U6 defines no semantics).

---

## 12. JSON contract (initial)

`inspect` and `validate` write one envelope per invocation, on **stdout**, and nothing else there:
the stream is exactly one JSON document plus the newline that ends it, so a consumer can parse it
physical name. `relations` lists every `[Relation]`/`[Relationship]` the file declares with the same
two-format rule, and `indexes` lists the index records of every `[Entity]` — or of one entity, named
by a second, optional operand — in the same two formats. Human-readable diagnostics go to **stderr**;
JSON is never mixed with prose. stderr carries one line per `fatal` or `error` diagnostic — the two
severities that can decide a non-zero exit — and nothing for `warning`/`info`, whose complete record
is the envelope. The format is a per-command concern: `json` is the only format of `inspect` and
`validate` and the default of both, while `tables`, `columns`, `relations` and `indexes` take `text`
(the default) or `json`.

**Five shapes, one selection key.** A document is discriminated on `command`: `inspect` and
`validate` carry `schema` at position 7, `tables`, `columns`, `relations` and `indexes` carry
`result` there. `command` sits at position 3 and `contractVersion` at position 1 in every shape, so a
consumer selects its decoder from `(command, contractVersion)` and must reject a pair it does not
support instead of guessing the shape from which keys happen to be present. `command` identifies
the output contract of the document; it is not required to equal the CLI verb that was run, so a
consumer must not assume the two are the same. An explicitly requested mode of a command may carry
its own envelope identifier, selected by `(command, contractVersion)` like any other. The tables
shape is specified in `docs/proposals/human-cli.md` §5.2; its shared members are the ones below,
verbatim, and every listing carries the same ten keys.

**The columns payload is the inspected object's own record.** `result` carries `kind`, the object's
`sectionIndex`, `span`, decoded `pname` and `lname`, and `columns` — which is the same
`effectiveColumns` record an inspect object carries: for an entity the three ordered lists
(`columns`, `declared`, `common`), the collision records, `usingCommonColumns` with its provenance,
and the `complete` or `partial` arm; for a view the `unknown` arm with its reason and **no list
member**. A `[Subtype]` is never a result: its membership is unsupported and it declares no columns.
The selection operand is compared against the decoded `PName` exactly and case-sensitively; no
match, more than one match, or a single subtype writes nothing to stdout in either format, one line
to stderr, and exits `4`. A fatal read takes precedence over the selection and exits `1`.

**The relations payload is the semantic record, minimally projected.** `result` is an array in file
order — `[]` for a document that declares no relation — and each row carries `sectionIndex`, the
header exactly as written (`[Relation]` or the `[Relationship]` alias), the relation's own `pname`
or `null`, and `from`/`to`: the declared endpoint name, its resolution `status`, the number of
`[Entity]` sections that declare that name (`candidates`) and the resolved entity or `null`. An
endpoint key the section does not carry is `null` — a missing-required-key finding, never
`dangling`. `fields1Count`/`fields2Count` are the slot counts of `Fields1`/`Fields2`, empty slots
included; a list the section does not carry is `null`, which is *unknown*, never `0`, and a list it
does carry is a number, possibly `1` for a single empty slot. `relationType1/2` and
`cardinarity1/2` are the declared values or `null` (`Cardinarity` keeps the format's own misspelling
of the key), and `columnsAligned` is three-valued: `true`/`false` when both lists are present,
`null` when a side is absent. An unresolved endpoint is a diagnostic inside the document, not a
failed read: the exit code stays `0`.

**The indexes payload reuses the inspected records and adds only counting.** `result` carries four
members. `selection` is `null` for whole-diagram scope and, for a selected entity, the argv operand
as written plus the `sectionIndex` it matched. `objects` counts entities, views and subtypes of the
whole document, so the three numbers add up to `schema.objects.length` of `inspect` even when one
entity is selected. `entities` lists every `[Entity]` in file order — or exactly the selected one —
with `objectIndex` (its position in `schema.objects`, gaps left in place), `sectionIndex`, `span`,
`pname` (`null` when the entity declares no `PName`, `""` kept as `""`), `lname` and `indexes`: the
very `JsonIndexes` record `inspect` publishes (`canonical`, `legacy`, `legacyOptions`,
`primarySource`), deep-equal to `schema.objects[objectIndex].indexes`, so the two commands cannot
disagree and no new record shape is invented here. `summary` counts the listed entities
(`entities`, `withRecords`, `withoutRecords`, `withBothSources`) and their records (`records`,
`unrecognised`); it is narrowed by the selection while `objects`, `status`, `diagnostics`,
`unsupported` and `completeness` stay document-wide. An entity with no index record is a document
with three empty arrays and exit `0`, never a selection failure, and an `IndexOption` alone does not
raise `V_INDEX_LEGACY_ONLY`.

**Two orders, on purpose.** The JSON record arrays keep the file's order within each source kind —
the `canonical` records are in declaration order, then `legacy`, then `legacyOptions` — because that
is how `inspect` publishes them and the two documents are meant to be compared field for field. The
`indexes` text table interleaves the three spellings by the record's own key line instead, ties broken
canonical, then legacy, then legacy option, so a reader sees the file's own sequence. Neither order
is a merge: two records with the same name and columns stay two records, and no de-duplication
happens on either side.

**The listing framing is qualified.** `tables`, `columns`, `relations` and `indexes` text emit no
envelope, and for each of them the "exactly one JSON document" framing holds only when the write
succeeds: after exit `70` (output generation failed) or `74` (stdout write failed or closed early),
stdout may hold any prefix of the output, and "accepted" means accepted by Node, not delivered. An
invocation that exits `0` through the bounded writer is not proof that a reader received every byte.
The `inspect` and `validate` sentences are unchanged: their write path does not change. A **failed**
document does not turn their text into an envelope either: the framing follows the format, not the
status, and `E_LIMIT_BUDGET` is described per format once, in §10.5.

```json
{
  "contractVersion": "0.1.0",
  "tool": { "name": "@j1nn0/a5er-cli", "version": "…" },
  "command": "inspect",
  "status": "degraded",
  "source": {
    "path": "schema.a5er",
    "sizeBytes": 4321,
    "sha256": "…",
    "encoding": { "detected": "utf-8", "bom": true, "declared": "UTF8", "mismatch": false },
    "format": { "declared": null, "effective": null, "known": false }
  },
  "limits": { "maxBytes": 67108864, "truncated": false },
  "schema": {
    "objects": [],
    "relations": [],
    "pages": [],
    "pageReferences": [],
    "domains": [],
    "domainReferences": [],
    "commonFields": [],
    "manager": { "attributes": [] }
  },
  "unsupported": [
    { "kind": "unknown-section", "sectionKind": "unknown", "sectionHeader": "[Memo]",
      "key": null, "raw": "[Memo]",
      "span": { "sectionIndex": 5, "startLine": 102, "endLine": 102, "keyLine": 102 },
      "reason": "section-not-modelled" }
  ],
  "diagnostics": [
    { "code": "S_HEADER_UNKNOWN_FORMAT", "severity": "warning",
      "message": "The file declares no FORMAT, or one this tool does not know",
      "details": { "declared": null },
      "span": { "sectionIndex": 0, "startLine": 1, "endLine": 1, "keyLine": 1 },
      "construct": "Header" },
    { "code": "S_UNKNOWN_SECTION", "severity": "info",
      "message": "A section this tool does not model was preserved verbatim",
      "details": { "section": "[Memo]", "keys": 3 },
      "span": { "sectionIndex": 5, "startLine": 102, "endLine": 105, "keyLine": 102 },
      "construct": "Section" }
  ],
  "completeness": {
    "sections": { "total": 5, "parsed": 4, "preservedRaw": 1, "unknown": 1 },
    "keys":     { "total": 41, "parsed": 38, "preservedRaw": 3 },
    "lines":    { "total": 118, "accounted": 118, "dropped": 0 },
    "dropped":  0
  }
}
```
This example is the **`inspect` shape**; the `tables` shape replaces `schema` with `result` and is
specified in `docs/proposals/human-cli.md` §5.2. Illustrative, not derived from any fixture: one
`inspect` of a five-section file that declares no
`FORMAT` and carries an unmodelled `[Memo]` section, so each diagnostic, count and evidence record
is a plausible value of the documented shape rather than a file in the repository. **Field order is
the contract** — it is the construction order above, and a golden asserts it. What is elided here is
stated rather than implied: `schema`'s eight members are shown empty (a real envelope fills them
from §4.5's model, `pageReferences`/`domainReferences` from §9.4), `objects`/`relations`/`pages`
are not abbreviated further because they would only repeat §4.2's `Value<T>` shape, and `sha256` is
truncated for width. Every `unsupported` record really carries the verbatim `raw` line and its own
span — here the header line, while the diagnostic for the same section spans its whole extent
(102–105), because a diagnostic points at the construct and evidence points at the text.

Contract rules:

1. **`status`** is `ok` (nothing above `info`), `degraded` (warnings/errors, the command's payload
   emitted) or `failed` (fatal, payload `null`). The payload is `schema` for `inspect` and
   `validate` and `result` for `tables`. A `failed` envelope is still valid JSON — automation
   should never have to distinguish "no output" from "crashed".
2. **`dropped` must be `0` by reconciliation, not by assertion.** The envelope carries three
   partitions, each a two-term identity over that fixture's concrete counts: every section header
   is `parsed` or `preservedRaw`, every `key=value` line is `parsed` or `preservedRaw`, and every
   physical line is `accounted` or in `lines.dropped` (§13). `dropped` is the sum of those three
   remainders and must come out as zero; a bare `dropped === 0` proves nothing on its own.
   **`unsupported` is evidence, not a term.** Its records either restate a construct already
   inside `preservedRaw` (`unknown-section`, `unknown-key`, `legacy-key`) or describe one that owns
   no counter at all (`multiline-value` on a value line, `unsupported-position`,
   `subtype-membership`), so adding the list to a total double-counts and dropping it would lose
   evidence (§12 rule 7). Every record is retained verbatim with its `raw` text and its span.
3. **Span presence**: every node that exists in the file — object, entry, column, index,
   relation, position, diagnostic — carries a `Span`. A node the resolver synthesised has
   `span: null`, `origin` other than `declared`, and cites its inputs in `derivedFrom` instead
   (the `primaryKey` in the example); `origin` and `span` therefore always travel together
   (§4.2).
4. **Raw is always adjacent to interpreted — inside the `schema` payload.** A column's
   `defaultValue.value` never appears without `defaultValue.raw`. `tables`' `result` is a
   projection that cites its object by `objectIndex` and `span` instead of carrying `raw`, so the
   rule is scoped to `schema`: the raw text stays available from `inspect`.
5. **`contractVersion`** is versioned independently of the package version (TBD-O5), and per
   envelope identifier (the `command` member), as rule 6 states.
6. **`contractVersion` versions the envelope of each identifier.** It moves when a field of an
   existing identifier's envelope is added, removed, renamed or reordered, or when the meaning of a
   value changes. A new identifier that has its own envelope shape, is selected by
   `(command, contractVersion)`, keeps the shared members verbatim and leaves every existing
   envelope byte-identical is additive and does not move it. The identifier can belong to a new
   command or to an explicitly requested mode of an existing command; it need not equal the CLI
   verb, and an existing `(command, contractVersion)` pair keeps its meaning, key order and output
   when the identifier is added. Consumers select decoders by `(command, contractVersion)`, reject
   pairs they do not support, and do not assume that `command` equals the CLI verb. `tables` was
   added this way, which is why `contractVersion` stays `0.1.0`.
   The diagnostic set is extensible on the same terms: a new `diagnostics` code adds a member to a
   list the contract already declares open, keeps the ten envelope keys and their order, and leaves
   every existing member's meaning as it was, so it does not move `contractVersion` either (§11).
   A new value of `E_LIMIT_BUDGET.details.counter` is the same kind of change — data inside a
   `details` record, not a member of the envelope — and does not move it either.
7. **One `diagnostics` list, not separate `warnings` and `errors` arrays.** Severity is a
   field, so ordering follows the file and a consumer never has to merge two streams to
   reconstruct causality. `unsupported` stays separate because it is evidence, not a
   judgement about correctness.

**A new diagnostic code and existing consumers.** Codes are data inside the `diagnostics` array, not
members of the envelope, so adding one is not a shape change and does not move `contractVersion`: a
consumer of `(inspect, 0.1.0)` or `(validate, 0.1.0)` sees the same ten members in the same order as
before, and the same is true of `tables`. What a consumer *can* observe is a code it has no branch
for, and `E_LIMIT_BUDGET` (§10.5) is the first of those to arrive after `0.1.0` was published.

**A new `counter` value is data too.** `E_LIMIT_BUDGET.details.counter` is a string inside the
details record, and the set of values it can take grew when the pre-scan gate added
`entityFieldOccurrences` and `contentLineOccurrences`, and again when F4-D1 added
`relationColumnCountUpperBound` to the `tables` profile (§10.5). Nothing about the envelope changes:
the ten members, their order and the meaning of every existing value are as they were, so
`contractVersion` stays `0.1.0` for the same reason a new diagnostic code does. A consumer that
types `counter` as a string, or ignores it and decides from `severity`, needs no change. A
**strict-enum** consumer whose `counter` type enumerates the values it knew must add the ones it did
not to compile against a refusal from that gate — the same obligation the strict-enum `code` consumer
below already has.

**The intentional part is an outcome change, not a shape change, and the two gates add refusal
conditions rather than reaching an existing one sooner.** Before U5-ADMIT1 there was no `Field`- or
content-specific refusal of any kind, so a document of that shape was processed and either completed
or failed for an unrelated reason — the engine's string limit or an out-of-memory abort (§10.3,
§10.5). U5-ADMIT1 added the two post-scan conditions and U5-ADMIT2 the two pre-scan ones, so **some
inputs that were processed before are now `failed` with exit `1`** at the same
`(command, contractVersion)`. A document past a pre-scan ceiling is refused before
`scanSource()`; one past only a post-scan ceiling is refused where U5-ADMIT1 already refused it, its
counter names and position unchanged. That is the gates' purpose, and it is the only behaviour
`0.1.0` gains: no envelope key, key order or existing value meaning changed, no diagnostic code was
removed, a refusal uses the exit `1` this contract already gives every `failed` document, and
`DEFAULT_LIMITS` is untouched. The rule that keeps this
safe is the one the exit table already relies on: **decide from `status` and `severity` first, not
from a list of codes**. Any `fatal` is a failed document — `source` and `completeness` `null`, exit
`1` — and the code tells a human why. A decoder that maps the codes it recognises to behaviour, and
treats an unknown code as success, would mis-handle a refused document; one that decides from
`severity` needs no branch at all. A **strict-enum** consumer, whose `code` type enumerates a fixed
set, must add `E_LIMIT_BUDGET` to compile against a refusal; one that types `code` as a string or
branches on `severity` is unaffected.

**What `details` do and do not carry.** `E_LIMIT_BUDGET`'s `details` (`counter`, `observed`,
`ceiling`) are this tool's own figures: they embed no file body, no key or column name and no path,
so they are safe to print. They are not "information-free" either — `observed` is an aggregate
computed from the document's structure (§13): a count of lines or of `Field=` occurrences for the
pre-scan gate, Σ`L²` or sections × declarations for the post-scan one. It describes the file without
quoting it. None of the four figures is an envelope member: they appear only when they cause a
refusal.

**`limits`.** Two facts, and the second is narrower than its name suggests:

- `maxBytes` is the byte cap the read **actually applied** (§10.2): the effective value
  `loadSource()` resolved before it opened anything. `LoadOutcome` keeps that `Limits` on **both**
  arms, so a rejected read reports the cap it was judged against as well, and the serializer reads
  it from `input.load.limits` — `serialize()`, and `tables`' `buildTablesEnvelope()` through the
  same projection — so the envelope states what ran, never what a caller claims. The other two
  limits are not projected: only the byte cap bounds what a consumer can re-allocate — the *input*
  those bytes came from, not the memory this process retained while reading it (§10.3).
- `SerializeContext.limits` is an optional **assertion**, not a source. Omitted, the effective value
  is used as it is; specified, all three of its numbers (`maxBytes`, `maxLines`, `maxLineLength`) are
  compared numerically with the read's, and any single mismatch throws a programming-side contract
  violation. That comparison is about the caller, never about the file: a mismatch is **never**
  turned into an `E_*` diagnostic, and omitting the context asserts nothing — it is not a
  declaration that the documented defaults were used.
- The JSON projects only `maxBytes` and `truncated`; `maxLines` and `maxLineLength` stay internal to
  the read and are not echoed.
- `truncated` is `true` for exactly one condition: a **physical short read**, i.e. an
  `E_TRUNCATED_INPUT` in `diagnostics`. A limit refusal (`E_LIMIT_BYTES`, `E_LIMIT_LINES`,
  `E_LIMIT_LINE_LENGTH`) rejects the whole file and is `false`; so is every other fatal
  (`E_IO`, `E_UNDECODABLE`, `E_BINARY_INPUT`, `E_FILE_CHANGED_DURING_READ`, `E_LIMIT_BUDGET`),
  because nothing partial ever leaves the reader. The field is derived from the diagnostic sequence
  and nothing else, so it cannot disagree with the reason the read stopped, and it is never inferred
  from the limit numbers.
- The caps bound **input size, not memory**: they limit how many bytes may be read, and that is not
  a memory-safety guarantee — the retained cost also follows the document's shape (§10.3).

**Exit codes are not an envelope member.** The envelope has the ten fields above and no
`exitPolicy`; adding one would be a contract change for information the command layer already owns.
`ExitPolicy` stays Integration data (`inspect` ∈ {0, 1}, `validate` ∈ {0, 1, 3}), and the codes
that are not policy answers — `2` for command-line misuse, `4` for a `columns` selection that is not
exactly one entity or view, and `70`/`74` for the listing write failures — are decided by the
command layer (§11, §17 TBD-O7, and `docs/proposals/human-cli.md` §3.7 for the two writer codes).

**The exit table (TBD-O7, decided).** One code per invocation. A loaded file decides the first two
codes, because `integrate()` answers those columns from the severities alone; `src/cli.ts` maps the
command to its column and adds nothing. The remaining rows are decided elsewhere: `4` by the two
commands' own selection, and `70`/`74` by the listing writer.

| Code | `inspect` | `validate` | What was written |
|---|---|---|---|
| `0` | any non-failed read, `degraded` included | no `error`-severity diagnostic | one envelope on stdout for `inspect`, `validate`, `tables --format json`, `columns --format json`, `relations --format json` and `indexes --format json`; the text formats write their listing instead. stderr stays empty unless the result carries a `fatal`/`error` diagnostic — `warning`/`info` findings live only in the envelope |
| `1` | any `fatal` diagnostic | any `fatal` diagnostic | `inspect`/`validate` still emit their envelope, with `source`, the payload and `completeness` `null`; `tables`/`columns`/`relations`/`indexes --format json` emit their document with `result` `null`, and their text formats a failure framing; stderr carries the fatal line |
| `3` | never | any `error`-severity diagnostic | one envelope whose `status` is `degraded`; stderr carries the error line |
| `2` | — | — | nothing on stdout; the usage block on stderr. Decided before any input is read, so no file can cause it |
| `4` | — | — | `columns` and `indexes`: the operand selects no single object the command can answer for — `columns` accepts an entity or a view, `indexes` an entity only. Nothing on stdout in either format; one escaped line on stderr naming the operand, and for several matches the candidate section indexes in document order. An entity with no index record is not this case: `indexes` writes a document and exits `0` |
| `70` | — | — | `tables`, `columns`, `relations` and `indexes`: the output could not be generated, so stdout is incomplete and must be discarded |
| `74` | — | — | `tables`, `columns`, `relations` and `indexes`: the stdout write failed (anything but a closed pipe) or closed early, so stdout is incomplete |

The split is what makes `V_DUPLICATE_OBJECT_NAME` (sem-08) and `V_MISSING_REQUIRED_KEY` (sem-09)
exit `0` under `inspect` and `3` under `validate` (`test-strategy.md` §14 stage 5).

A single object, abbreviated, to show span/raw/origin co-location:

```json
{
  "kind": "entity",
  "pname":     { "value": "users", "origin": "declared", "raw": "\"users\"",
                 "span": { "sectionIndex": 2, "startLine": 31, "endLine": 31, "keyLine": 31 } },
  "lname":     { "value": "ユーザー", "origin": "declared", "raw": "\"ユーザー\"", "span": { "…": "…" } },
  "primaryKey":{ "value": ["id"], "origin": "inferred",
                 "derivedFrom": [{ "keyLine": 33, "ordinal": 0 }], "span": null },
  "indexes":   { "primarySource": "canonical",
                 "canonical": [{ "name": { "value": "users_ix1", "origin": "declared",
                                           "raw": "\"users_ix1\"" },
                                 "uniqueness": { "value": "unique", "origin": "declared", "raw": "1" },
                                 "uniquenessToken": "1",
                                 "columns": [{ "value": "user_name", "origin": "declared",
                                               "raw": "user_name" },
                                             { "value": "birthday", "origin": "declared",
                                               "raw": "birthday" }],
                                 "option": { "value": "", "origin": "declared", "raw": "\"\"" },
                                 "elementsSeen": 4, "raw": "\"users_ix1\",1,\"user_name,birthday\",\"\"",
                                 "role": "primary" }],
                 "legacy": [], "legacyOptions": [] },
  "effectiveColumns": { "status": "complete", "columns": [] }
}
```

Open contract points are listed as TBD-O4–O6; none blocks Phase 2 stage 1–4.

---

## 13. Completeness accounting

Three partitions, computed during parse and resolved output, never estimated. Each is a **two-term
identity** on the fixture's own numbers; the envelope carries all of them (`completeness`).

| Counter | Definition | Invariant |
|---|---|---|
| `sections.total` | Every `[…]` header in the file, known or not | equals `parsed + preservedRaw` |
| `sections.parsed` | Headers whose section kind this build models | the other term of the partition |
| `sections.preservedRaw` | Headers kept as `unknown-section` evidence | equals `sections.unknown` |
| `sections.unknown` | The same count read back from the stored sections, so a classification that stopped marking a header `unknown` breaks the reconciliation instead of quietly moving a number | equals `sections.preservedRaw` |
| `keys.total` | Every `key=value` line in the **file** — including the header region before the first `[…]`, whose keys belong to no section and are counted from `preserved` | equals `parsed + preservedRaw` |
| `keys.parsed` | Keys a registry entry decoded; a decoded legacy `Index`/`IndexOption` counts here too | the other term of the partition |
| `keys.preservedRaw` | Keys kept as `unknown-key`/`legacy-key` evidence | |
| `lines.total` | Every physical line the scanner split (CRLF, LF and CR all end one) | equals `accounted + dropped` |
| `lines.accounted` | Lines claimed as exactly one record kind: a section header, a key, a comment, a blank position, a raw line | equals `lines.total` in a healthy read |
| `lines.dropped` | Lines no record claims | **must be 0** |
| `dropped` | The sum of the three remainders above: `(sections.total − parsed − preservedRaw) + (keys.total − parsed − preservedRaw) + lines.dropped` | **must be 0** |

The two remainders are different facts and are both computed: `lines.dropped` catches a line the
scanner lost, and the aggregate `dropped` catches a construct that was read and then discarded
without either being counted or kept raw.

`dropped` is a reconciliation, not a switch. The guarantee is that every section, key and physical
line counted in `total` is accounted for on the right-hand side with the fixture's concrete
numbers, and each remainder is asserted to be zero. Asserting `dropped === 0` alone proves nothing —
a parser that never increments `total` would pass it. A test that reconciles the totals will fail
the day a code path learns to skip, which is the only durable defence against the failure mode this
project exists to avoid (D8, L4); both evaluated parsers fail precisely here
(`parser-evaluation.md` §4 — "neither reports what it skipped").

The counters are **derived, never accumulated**. Both stages recompute them by walking the
records they stored — lines, section headers, keys, comments, blank positions, raw lines — and
then verify the partition from the other side: every source line must be claimed by exactly one
record, and every record's `sectionIndex` must name a section that exists (or the header region
before the first one). A line claimed twice, a line claimed by nothing, or a `sectionIndex` that
names no section raises a typed error, because it is a defect in the tool rather than in the file.
Accumulating the same numbers in a second place during classification is what R15 removed: two
bookkeeping paths can drift silently, and only one of them would be tested.

`unsupported` is separate and expected to be non-empty: `Subtype` membership, unknown
`ShapeType`, undefined vertex format, multi-line values, unknown keys and sections. It is **evidence,
never a fourth term**: some of its records restate a construct already inside `preservedRaw`
(`unknown-section`, `unknown-key`, `legacy-key`) and the rest describe one that owns no counter at
all (`multiline-value` on a value line, `unsupported-position`, `subtype-membership`). Adding the
list to a total double-counts — `hst-04` has 5 sections against 6 evidence records — and removing it
would lose evidence (§12 rule 7).

---

## 14. Adversarial inputs (Phase 2 fixture matrix)

Every row is a required fixture plus an assertion. "Fatal" means `status: "failed"` with
`source`, `schema` and `completeness` **present as `null`** — never a partial diagram, and never a
missing key: a consumer may read `envelope.schema` and get `null`, not `undefined`.

| # | Input | Expected behaviour | Assertion |
|---|---|---|---|
| 1 | UTF-8 with BOM | parses, no diagnostic | `encoding.bom === true`, status ok |
| 2 | UTF-8 without BOM | parses, `D_BOM_MISSING` (info) | diagnostic present, status ok |
| 3 | Shift_JIS bytes under `ENCODING:UTF8` | decodes as SJIS, `D_ENCODING_MISMATCH` | Japanese names correct; no U+FFFD anywhere |
| 4 | Invalid UTF-8, no valid candidate | fatal `E_UNDECODABLE` | status failed, no schema |
| 5 | Japanese logical names and comments with `\Q`, `,`, newline, TAB, backslash | round-trip exact | every escape reproduces the source character |
| 6 | Multi-table and multi-view document | all objects, correct count | counts match fixture; no duplicate identity |
| 7 | Composite PK (`0,1,2`) | `primaryKey` inferred in ordinal order | order preserved; spans cited |
| 8 | Multi-column relation and multi-column index | columns split correctly | `["user_name","birthday"]`, not three fragments |
| 9 | Unknown section and unknown key | preserved + diagnosed (info) | `unsupported` non-empty, `dropped === 0`, status ok |
| 10 | Duplicate scalar key, missing required key | last wins + warning; missing → error/warning | both spans present; no crash |
| 11 | Mid-file short read (the OS returns fewer bytes than `fstat` declared) | fatal, no partial schema | `status: "failed"`, `source`/`schema`/`completeness` **present as `null`** (the keys are there), `E_TRUNCATED_INPUT`, `limits.truncated === true` |
| 12 | A file above `maxBytes`, a line past `maxLines`, or a line longer than `maxLineLength` | fatal, nothing partial | `maxBytes` is judged from `fstat` **before** any buffer is allocated (constant memory); the two text limits are judged on the decoded text during/after strict decode and before any consumer sees it, so the file is already held in memory and the refusal is total rather than partial. `E_LIMIT_BYTES`/`E_LIMIT_LINES`/`E_LIMIT_LINE_LENGTH`, `schema: null`, `limits.truncated === false` |
| 13 | Schema-valid but referentially broken (dangling entity, column, page) | parses fully, warns | all three `V_DANGLING_*` codes; status degraded |
| 14 | Input immutability | file unchanged after every command | mtime and sha256 identical before/after |
| 15 | Hostile bytes: NUL-laden, CR/LF/CRLF mixed, no trailing newline, BOM mid-file, 1 MB single line | no crash, no mojibake, correct line spans | binary → fatal; others parse with diagnostics |
| 16 | Empty / whitespace-only / zero recognised sections | fatal | `E_EMPTY_INPUT` or `E_UNRECOGNIZED_DOCUMENT` |

Fixture policy (L5, D8): fixtures are committed with expected JSON, and **a fixture must
contain the construct it claims to test**. Neither evaluated parser could demonstrate index
support because its sample had no `IndexInfo` line; the same trap is closed here by
construction.

The status in each assertion above is derived mechanically and only from severities, as §11 and
§12 rule 1 define it: `failed` if any fatal, `degraded` if any `error` or `warning`, `ok`
otherwise — so rows 2 and 9 expect `ok` because `D_BOM_MISSING`, `S_UNKNOWN_SECTION` and
`S_UNKNOWN_KEY` are `info`. This is the correction `docs/test-strategy.md` §8 was waiting for;
that document's own §8 rule already reads this way.

---

## 15. Technology envelope

| Decision | Value | Reason |
|---|---|---|
| Language | TypeScript, `strict: true` plus `noUncheckedIndexedAccess` | Array index access is pervasive in a tokenizer; the flag is what makes `parts[8]` an honest `T \| undefined` (F4) |
| Runtime | Node >= 24 | `TextDecoder` with `fatal` and full-ICU codecs; native ESM; matches `engines` in `package.json` |
| Package manager | pnpm 11.28.12, pinned in `packageManager` | Aligns the local toolchain with CI, which resolves the version from that field |
| Modules | ESM only (`"type": "module"`, `NodeNext`) | Node-native; no dual-package hazard |
| Tests | Vitest | Fast, ESM-native, no transform config |
| Package | `@j1nn0/a5er-cli`, binary `a5er`, `private: true` until release | Given |
| Licence | MIT (matches `LICENSE`) | Given |
| Runtime dependencies | **none** | The format needs no parser library: line scanning, `TextDecoder` (UTF-8/UTF-16LE/Shift_JIS via ICU), `node:crypto` for sha256, and `JSON.stringify` cover every requirement (§8.2 verified locally). Adding a dependency would add a supply-chain and licence surface for zero capability |
| Dev dependencies | `typescript`, `vitest`, `@types/node` | Minimum to build, typecheck and test; no linter/CI matrix is decided in this unit |

Planned layout (not created in this unit):

```
src/
  cli/          command dispatch, flags, exit-code mapping, text renderer
  io/           bounded read-only read, stat before/after, sha256
  decode/       BOM sniff, fixed-order strict decode chain, authoritative header parse, codec probe
  syntax/       line scanner, complex splitter, Field/Position/Index decoders
  schema/       section-scoped key registry, FORMAT profiles
  model/        Span, Value, RawEntry, AST, ResolvedSchema types
  resolve/      PK, indexes (canonical, legacy and legacyOptions, plus primarySource), pages,
                domains, common fields
  validate/     referential and structural checks
  json/         envelope serialisation, completeness counters
  diagnostics/  code enum, severity, factory, truncation
```

Module responsibilities, one line each, with the invariant that makes the boundary non-negotiable:

| Module | Responsibility | Must not | Invariant |
|---|---|---|---|
| `io/` | Bounded read, sha256, stat before and after | Write, hold a partial buffer, follow the input through a rename | A18 |
| `decode/` | BOM sniff, fixed-order strict decode chain, authoritative header parse, codec probe | Emit lossy text or U+FFFD | L3, §8.2 |
| `syntax/` | Line scanner, complex splitter, `Field`/`Position`/`IndexInfo` decoders | Resolve references, drop a line, join continuations | F3, F4, §7.3 |
| `schema/` | Section-scoped registry and FORMAT profiles | Treat an unregistered key as structured, or a key name as globally meaningful | F1, F2 |
| `model/` | `Span`, `Value`, `RawEntry`, AST and resolved types | Contain `any`, or an untyped attribute bag | L1, A4 |
| `resolve/` | PK synthesis, index interpretation, page/domain/common-field resolution | Mutate the AST, or invent facts where the spec is silent | F5, F7, D6 |
| `validate/` | Referential and structural checks | Repair, re-parse, or abort the run | A2 |
| `json/` | Envelope serialisation and completeness counters | Emit twice, or mix prose into stdout | §12 |
| `diagnostics/` | Code enum, severity, factory, 200-char truncation | Interpolate file content into `code` or `message` | A12 |
| `cli/` | Dispatch, flags, exit-code mapping, text renderer | Open the input for anything but reading | A17 |

---

## 16. Decisions taken here

| # | Decision | Forced by | Rejected alternative |
|---|---|---|---|
| A1 | Registry keyed `(sectionKind, key)`; no global key table | F1 | A flat key map plus a deprecation blacklist (corrupts Shape/Line/Comment) |
| A2 | AST (syntax) and `ResolvedSchema` (semantics) are separate types; parse cannot fail on semantics | F10, K13, brief | One merged model where a dangling reference aborts the parse |
| A3 | Line spans only, no byte offsets in v1 | §4.1 cost analysis, U4 | Byte ranges that diverge from decoded strings after transcoding |
| A4 | Every interpreted value is `Value<T>` with `origin` and `raw` | D3, declared-vs-inferred requirement | Bare primitives with a separate side-table of provenance |
| A5 | No `Record<string, unknown>`; unmodelled data is a typed ordered `RawEntry[]` | L1 | An open attribute bag (the evaluated parser's `manager: Record<string, unknown>`) |
| A6 | Legacy keys always preserved; decoded under the FORMAT gate; `V_INDEX_LEGACY_ONLY` when sole evidence | F2, D5, L6 | Applying the spec's "ignore legacy" note literally (loses every index in older files) |
| A7 | Absent/unknown FORMAT ⇒ both canonical and legacy decoders on, warning, never fatal | F2, U1, D2 | Assuming the newest format, or refusing the file |
| A8 | No lossy decoding; undecodable is fatal | L3 | The borrowed chain's final `utf-8-lossy` step (mojibake in names) |
| A9 | Any limit breach or early stop ⇒ failed envelope, no schema | Fail-closed requirement, `not-attempted` pattern | Partial schema with a warning |
| A10 | Whole-file decode, no streaming in v1 | §10.3 | A streaming decoder that still materialises the AST |
| A11 | Zero runtime dependencies; startup codec probe | §15, §8.3 | `iconv-lite` or a CSV/INI parser dependency |
| A12 | Closed diagnostic codes; untrusted file content only in `details`, truncated to 200 chars | L2, borrowed warning-split idea | Interpolating values into message strings |
| A13 | `completeness.dropped` must be 0 *by reconciliation* — totals asserted with concrete per-fixture values, never as a constant | D1, F6, §13 | A `dropped === 0` assertion that counts nothing |
| A14 | Subtype membership emitted as `unsupported`, entities not guessed | F7, D6, K11 | Inferring membership from position or naming |
| A15 | Colours stored raw plus best-effort RGB with `channelOrder: 'assumed'` | F8, K10 | Picking one channel order and presenting it as fact |
| A16 | Presentation and DDL switches are preserved and classified, never interpreted | F9, D7 | Deriving DDL or constraint names from `DefaultPkName` templates |
| A17 | Scalar duplicate keys: last occurrence wins, all occurrences kept, both spans reported | U5, U6, §9.3 | First-wins, or refusing the file |
| A18 | Read-only by construction: read-only open, non-blocking on POSIX (`O_NONBLOCK`; Windows `'r'`), pre/post stat, no temp files; a non-regular file is opened only to be refused with `E_NOT_A_FILE` | Brief, immutability goal | Reading with a write-capable handle and relying on discipline |

Conservative posture for the unconfirmed items — the tool never upgrades a guess into a fact:

| Unconfirmed item | Posture taken | Where |
|---|---|---|
| U1, U5, U6 — absent/unknown FORMAT, duplicate `[Manager]`, duplicate scalar keys | Accept and warn; scalars resolve last-wins with every occurrence and span retained | A7, A17, §9.3 |
| U2 — the FORMAT 20 hole | Treated as legacy-capable, warned, never inferred backwards | §6 |
| U3, U4 — encoding variants, line endings | Bytes win over the header; CRLF, LF and CR accepted; no lossy fallback | §8 |
| U7 — legacy `Index` payload in real files | Decode the observed shape, otherwise preserve raw and flag it | §9.2 |
| U8 — relation arity and referential rules | Report mismatches and dangling references; never enforce invented rules | §9.2, §14 row 13 |
| U9, U12 — vertex point format, multi-line values | Preserve raw text; never parse the inner format or join lines | §7.3, §9.6 |
| U11 — `[Subtype]` membership | `unsupported`, never inferred | §9.6 (F7) |
| U13 — colour channel order | Raw token plus best-effort RGB, `channelOrder: 'assumed'` when ambiguous | §9.5 |
| U14 — `RelationType1` / `RelationType2` required versus defaulted | Follow 必須: emit `null` plus a warning, do not silently default | §9.2 |
| U15 — 9-element `Field` prevalence in real files | Positional decode, `elementsSeen` recorded so the shape is measurable | §7.2 |
Every A-item that resolves an unconfirmed format question is labelled as a **project choice**,
not as spec behaviour. None of U1–U15 is presented as settled by these decisions.

---

## 17. Open points for Phase 2

| ID | Open point | Default until decided | Owner |
|---|---|---|---|
| TBD-O1 | Byte offsets in spans (only if a consumer needs binary extraction) | Absent | Phase 2, stage 1 |
| TBD-O2 | Streaming threshold for very large files | None; `maxBytes` only, and the threshold is **undecided**. **Where the cap is judged:** from the `fstat` size in `src/io/read.ts`, *before* the input-body read buffer is allocated — `readExactly()`'s `Buffer.allocUnsafe(sizeBytes)` is what an over-cap file never reaches, so its body is never read. The `open`, the `fstat`, the diagnostic record and the `close` still run, so this claims neither constant nor zero memory, and "one `stat`" would understate it; a file *at* the cap is still materialised whole. **What the tests exercise:** real reads above 4 KiB do happen, and they are `res-03`'s other two members — `res-03-max-lines.a5er` (2,000,001 bytes) and `res-03-max-line-length.a5er` (4,194,305 bytes), each written to a temp file, read whole under the default `Limits` and refused later, during decode, with `E_LIMIT_LINES` and `E_LIMIT_LINE_LENGTH` (`tests/decode.test.ts` "res-03: one limit per file, matched against the catalog"). They say nothing about the byte cap. `res-03-max-bytes.a5er` (67,108,865 bytes = 64 MiB + 1) is generation plus a length check only — built in memory, its length asserted, never written or read — so it is not a default-boundary rejection test. The **64 MiB default `maxBytes` boundary stays unverified**: no read at or above that size is executed, and a read existing above 4 KiB is not evidence that a large accepted input is memory-safe (§10.3, F-4) | Phase 2, stage 2 |
| TBD-O3 | Final limit defaults (`maxBytes`, `maxLines`, `maxLineLength`), and the provenance of the envelope's `limits` | **Resolved — provenance.** `LoadOutcome` keeps the effective three numbers on both arms, the JSON reports that effective `maxBytes` (§12), and a `SerializeContext.limits` that disagrees with the read is detected at runtime instead of trusted, so the old caller-supplied gap is closed (`tests/json-contract.test.ts` "reports the maxBytes the read actually applied, with no context at all", "reports the cap the read applied, and refuses a context that states another", "throws for any single disagreeing field, on the success and the failure arm"). **What the boundary evidence is, without rounding up — three tests, three different shapes:** A — `tests/decode.test.ts` "res-01: a read stopped by the cap is E_LIMIT_BYTES": generated bytes written to a real file, a 4 KiB cap, `E_LIMIT_BYTES` from the `fstat` before the input-body read buffer is allocated, so the filesystem is real but the body is never read at that size. B — `tests/io.test.ts` "rejects above the cap without reading a single byte": a fake handle reporting 4 KiB under a 1 KiB cap, `E_LIMIT_BYTES` from that stat before any read, and `reads` stays empty. C — `tests/io.test.ts` "accepts exactly maxBytes and rejects maxBytes + 1": real 1024- and 1025-byte files under a 1024-byte cap, the first accepted and read, the second refused. All three cap low. **Still open:** the final judgement on the default caps (the §10.2 values stand); evidence at the 64 MiB default boundary itself — no read at or above that size is executed, so the 64 MiB boundary is **not** verified; and the resource-exhaustion risk, which is F-4 in [issue #27](https://github.com/j1nn0/a5er-cli/issues/27), still open | Phase 2, stage 2 |
| TBD-O4 | Whether a JSON Schema file ships with the CLI | Not in v0.1.0 | Phase 2, stage 7 |
| TBD-O5 | `contractVersion` bump policy and its relation to package semver | **Closed in §12 rule 6**: the version versions each envelope identifier (the `command` member) and moves when a field of an existing identifier's envelope changes or a value's meaning changes. A new identifier — a new command, or an explicitly requested mode of an existing command, which need not equal the CLI verb — with its own shape, selected by `(command, contractVersion)`, that keeps the shared members verbatim and leaves every existing envelope byte-identical is additive — which is how `tables` arrives without moving `0.1.0`. A new `diagnostics` code is additive on the same terms (the set is extensible, the ten keys, their order and every existing meaning stay), so `E_LIMIT_BUDGET` arrives at `0.1.0`, and a new value of its `details.counter` — the two pre-scan counters of §10.5 — is data inside `details` on the same terms; its outcome change — some previously-processed inputs are now `failed` with exit `1` — is intentional and does not move the version, because consumers decide from `status` and `severity` (§12). Independent of the package version | Closed — Phase 2 stage 7 |
| TBD-O6 | Whether the AST is exposed behind a flag (`--ast`) | Not exposed | Phase 2, stage 7 |
| TBD-O7 | Exit code for non-`validate` commands when `error`-severity diagnostics exist | **Decided in §12's exit table**: `0` for `inspect` even when an `error`-severity finding is present, `3` only for `validate`, `1` for a fatal read in both, `2` for misuse. The mapping is `ExitPolicy` in `validate/`; command-line misuse is decided by `src/cli.ts` and is not part of it; neither appears in the envelope (§11, §12) | Closed — Phase 2 stage 7 |
| TBD-O8 | Whether `export` exists as a command or `inspect --format` covers it | Not decided | Phase 3 |

---

## 18. Phase 2 sequencing pointer

This is a pointer, not a plan: the order is fixed by dependencies, and each stage exits only
when its fixtures pass.

1. **Fixtures first** — synthetic, spec-derived fixtures for the §14 matrix. Implementation does
   not wait for real exports: those are local-only verification and a pre-release gate (see
   `docs/test-strategy.md` §3.8). Exit: every row has a committed fixture and a semantic
   expectation (counts, codes, spans); an `IndexInfo`-bearing fixture exists. JSON goldens are
   completed in stage 6, once the serializer exists.
2. **`io` + `decode`** (§8, §10). Exit: rows 1–4, 11, 12, 14, 15, 16 pass; immutability asserted.
3. **`syntax` + `schema`** (§5–§7). Exit: rows 5–10 pass; completeness reconciles on every parsed fixture.
4. **`model` + `resolve`** (§4, §9). Exit: rows 6–8, 13 pass; spans present on every node.
5. **`validate`** (§9, §11). Exit: row 13 emits the exact expected codes; severity mapping fixed.
6. **`json`** (§12–§13). Exit: envelope shape frozen at `contractVersion 0.1.0`; expected
   envelopes are then authored from the stage 1–5 semantic expectations and reviewed, never
   produced by blessing parser output.
7. **`cli`** (§12, TBD-O7). Exit: `inspect` and `validate` end to end on the committed fixtures;
   stdout carries exactly one envelope and no prose, stderr carries the `fatal`/`error` lines, and
   exit codes `0`/`1`/`2`/`3` are asserted, including the sem-08/sem-09 split, and `imm-01`
   sweeps both commands over every text fixture (`test-strategy.md` §11, §14 stage 7).

Stages 2–4 are independently testable; stage 1 gates them only in the sense that the fixtures
must exist — real exports are not an entry gate (`docs/test-strategy.md` §3.8). No stage may
ship a "temporary" silent skip to pass its fixtures — A13 exists to make that visible.

---

## 19. Non-goals

- Reimplementing A5:SQL's DDL generation, drawing, or constraint-name templates (F9, D7).
- Writing `.a5er` files, or any command that mutates the input (A18).
- Resolving user domains or `@`-system domains to RDBMS-specific SQL types (P12).
- Inferring `[Subtype]` membership (F7, A14).
- Interpreting colour channels as authoritative (F8, A15).
- Claiming any U1–U15 item as spec-defined (F10, §16 closing note).
