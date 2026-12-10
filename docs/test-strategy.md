# Test strategy — Phase 1 (Vitest, synthetic fixtures)

Phase 1 design output. **Scaffold in place, features not:** `package.json` (ESM, Node >= 24,
pnpm 11.28.12 pinned through `packageManager`), `src/cli.ts` + `src/index.ts`, `tests/`, CI,
`oxlint` + `oxfmt` all exist and build; the CLI exposes exactly `--help` and `--version`, and the
parser and every analysis command remain unimplemented. This file decides how they will be
tested in Phase 2, so that tests are written against a contract rather than invented alongside
the code.

Companions, both committed: `docs/architecture.md` (pipeline, data model, diagnostics, JSON
envelope, §13 completeness, §14 adversarial matrix, §17 TBDs, §18 staging) and
`docs/format-coverage.md` (P1–P13 with per-point test cases, F1–F10 invariants, U1–U15 open
items). Citation shorthand is the same as in `architecture.md` §"Citation shorthand".

Governing principle, taken from `parser-evaluation.md` §7 L4: **a test must assert a value
parsed from a fixture that contains the construct.** A green suite that proves only "did not
throw" is the failure mode this project exists to avoid — both evaluated parsers had one.

---

## 1. What is tested

| Layer under test | Covered by | Not covered |
|---|---|---|
| Decoder (`decode/`) | L1 unit + L2 integration | OS-specific codepages outside the documented chain |
| Scanner and registry (`syntax/`, `schema/`) | L1 unit + L2 + L3 fixture snapshots | Nothing — this is the core |
| AST and resolver (`model/`, `resolve/`) | L2 + L3 | Presentation semantics (F9) |
| Validator (`validate/`) | L2 + L3 | DDL generation, constraint-name templates (D7) |
| JSON envelope (`json/`) | L4 contract | Consumer-side behaviour |
| CLI (`cli/`) | L5 end-to-end (spawn) | Shell completion, packaging, publishing |

**Stage boundary rule** (from `architecture.md` §3): a syntax test must never need the
validator, and a validation test must never re-parse. If a test cannot be written at one level
without reaching into another, that is a design defect to report, not a test to bend.

---

## 2. Test levels

| Level | What it owns | Isolation | Runner |
|---|---|---|---|
| **L1 unit** | One exported function: `splitComplex`, `decodeField`, registry lookup, `decodeBuffer`, span arithmetic, diagnostics factory, envelope serialiser | Pure, no filesystem | Vitest, in-process |
| **L2 integration** | Decode → parse → resolve → validate over in-memory bytes; AST and resolved-model assertions | Temp dir for anything needing a path | Vitest |
| **L3 fixture snapshot** | Committed fixture file → full JSON envelope → golden comparison | Real file on disk | Vitest |
| **L4 contract** | Envelope shape invariants: `dropped` reconciliation, status derivation, exit codes, stdout/stderr separation, span presence rules | Spawned CLI | Vitest + `execa`-free `node:child_process` |
| **L5 end-to-end** | `a5er inspect` / `validate` on a staged fixture, including failure modes | Spawned CLI, temp cwd | Vitest |
| **L6 hostile/fuzz floor** | Fixed-seed byte mutation of a baseline fixture | In-process | Vitest |
| **L7 writer state machine** | The `tables` output writer: one terminal stdout state, backpressure, `EPIPE` versus an early close, stderr stop and continuation, exit `70`/`74` | In-process, deterministic fake streams (no timers, no real pipes) | Vitest |

L1 exists so that the highest-risk component (F3, the Complex splitter) can be tested
exhaustively without building a file for every escape combination.

---

## 3. Fixtures

### 3.1 Three fixture classes

| Class | Shape | Committed as | Why |
|---|---|---|---|
| **Text-shaped** | Valid UTF-8, reviewable line by line (BOM, CRLF, LF, no trailing newline, escapes, Japanese names) | `tests/fixtures/synthetic/<name>.a5er` | Reviewable in diff; tracked through an exact per-file `.gitignore` allowlist, not a wildcard (3.2) |
| **Byte-shaped** | Not valid UTF-8 or not text: Shift_JIS, UTF-16LE, invalid UTF-8, NUL bytes | `tests/fixtures/bytes/<id>.ts` exporting the exact bytes, with the decoded text in a comment | Node has **no Shift_JIS encoder** — verified: `new TextEncoder('shift_jis')` reports `utf-8` and emits `e38386e382b9e38388` for `テスト`, i.e. UTF-8. A byte fixture therefore cannot be produced from readable text, and a committed non-UTF-8 blob would be unreviewable and EOL-conversion-sensitive |
| **Generated** | Size/limit cases and fuzz mutations | Not committed; built in a temp dir at test time | A 64 MiB file must not live in git, and mutations are defined by code |

### 3.2 Decision: real `.a5er` in the repo, by exact per-file allowlist

Committed synthetic fixtures end in their real extension, `tests/fixtures/synthetic/<name>.a5er`.
A staging helper still copies each fixture to a temp directory (`<tmp>/<id>.a5er`) before any code
under test opens it, so tests never open a path inside `tests/fixtures/`.

The blanket `*.a5er` rule in `.gitignore` stays ("Real ER diagrams may contain confidential
schema information"). It is followed by one exact negation per catalogued fixture, and nothing
else:

```gitignore
*.a5er
!tests/fixtures/synthetic/fmt-01-baseline.a5er
!tests/fixtures/synthetic/enc-02-no-bom.a5er
# ... one line for each of the 44 tracked .a5er fixtures (the catalog has 49 entries:
# these 44 plus five byte-shaped generators under tests/fixtures/bytes/)
```

Rationale, in order of weight:

1. **The confidentiality guard stays per file.** There is deliberately **no** directory wildcard
   (`!tests/fixtures/synthetic/**/*.a5er` or `!tests/fixtures/synthetic/*.a5er`): a stray `cp` of a
   real export into that directory would be committed silently under a wildcard, whereas under the
   exact allowlist it stays ignored and `git add` refuses it. Adding a fixture therefore takes two
   edits that a reviewer sees together: the registry entry and its negation line.
2. **Extension realism is preserved everywhere.** The fixture on disk, in the registry and in the
   staged copy all carry the extension the CLI really sees.
3. **A tracked `.a5er` that is not in the catalog is a failure, not something to accommodate**
   (G-9). Never `git add -f` an unknown or private diagram.

Verified with `git check-ignore --no-index` (the flag is required: without it git does not judge a
tracked path, so a tracked-but-ignored file would read as "not ignored"): every registered synthetic
fixture is not ignored; `case.a5er` at the repository root, `docs/x.a5er`, and an unregistered
name such as `tests/fixtures/synthetic/case.a5er` are all ignored.

### 3.3 Line endings: `.gitattributes`

Committed synthetic fixtures are reviewable text, so `.gitattributes` pins their line endings
instead of leaving them to `core.autocrlf`:

```gitattributes
tests/fixtures/synthetic/** text eol=lf
tests/fixtures/synthetic/fmt-01-baseline.a5er text eol=crlf
```

- Every synthetic fixture is LF in the index and in the working tree. The one exception is
  `fmt-01`, whose purpose is the BOM + CRLF case: its index blob is LF (898 bytes) and a checkout
  materialises CRLF (935 bytes) on every platform, so the diff stays readable while the bytes
  under test are exact. `-text` is not used, because it would store the CRLF in the index.
- Fixtures whose bytes cannot survive any EOL conversion (mixed CRLF/LF/CR, non-UTF-8) are not
  synthetic fixtures at all: they are `bytes/` modules (3.1), declared `binary` or `text eol=lf`
  in `.gitattributes`.
- The renamed files are byte-identical to their former `.a5er` forms; `git diff
  --find-renames=100%` reports each as a pure rename.

### 3.4 Layout and naming

```
tests/
  fixtures/
    synthetic/            # committed, text-shaped, staged to *.a5er at run time
      fmt-01-baseline.a5er
      fmt-01-baseline.expected.json
      val-01-escapes.a5er
      ...
    bytes/                # committed, byte-shaped, exported as Uint8Array
      enc-03-sjis.ts
    generated/            # builders, not fixtures (limits, fuzz seeds)
  helpers/
    stage.ts              # fixture -> temp path under its real extension
    envelope.ts           # assertStatus / assertCodes / assertCompleteness / scrubPaths
  unit/                   # L1
  integration/            # L2
  fixtures.test.ts        # L3 over the whole catalog
  contract.test.ts        # L4
  cli.test.ts             # L5
  fuzz.test.ts            # L6
  immutability.test.ts    # G-7, one run per command per fixture
```

Naming: `<family>-<nn>-<slug>`, families `fmt`, `enc`, `txt`, `val`, `sem`, `hst`, `res`.
IDs are stable — they appear in this document, in the catalog test, and in failure messages.

### 3.5 Staging helper and the access rule

```ts
// tests/helpers/stage.ts
export async function stage(id: string): Promise<StagedFile>  // { path, sha256, cleanup }
```

Rules:

- **No test opens `tests/fixtures/**` directly.** A guard test greps the test sources for
  `readFileSync('tests/fixtures` / `readFile('tests/fixtures` and fails. This keeps byte
  handling, path scrubbing and cleanup in one place.
- Staging copies bytes (`fs.copyFileSync`), never decodes and re-encodes.
- `StagedFile.sha256` is the hash of the staged bytes and is what immutability assertions
  compare against.

### 3.6 Expected output

Every snapshot fixture has a sibling `<id>.expected.json` containing the full envelope with
paths scrubbed. Comparison rules:

Ordering: these files are authored in stage 6, once the serializer exists (§14). Until then a
fixture's contract is a **semantic expectation** — counts, diagnostic codes, spans — not a golden
document, and no golden is produced by accepting whatever the parser emitted.

| Rule | Detail |
|---|---|
| Path normalisation | Any absolute path is replaced by `<tmp>` before comparison |
| Hash normalisation | `source.sha256` is compared, not regenerated, so fixture edits fail loudly |
| Key order | Compared structurally (deep equal on parsed objects), not textually |
| Volatile fields | Only `tool.version`: the golden carries the literal `<package-version>`, which the test expands to the manifest version at comparison time; every other field is compared strictly |
| Arrays | Order is significant (file order is part of the contract) except `diagnostics`, which is asserted as a per-code multiset plus span checks |

**No inline Vitest snapshots.** `vitest -u` can rewrite a snapshot without a human reading the
diff, which is exactly the "illusory green" risk. Expected JSON files change only by explicit
edit, so the diff is the review.

### 3.7 Authoring rules

- Synthetic only. No fixture may be derived from a real export, a customer schema, or a
  confidential diagram (see §3.8).
- Names are obviously fake: `users`, `orders`, `ユーザー`, `注文`. No real project or person.
- Every fixture states, in a leading comment or in its `.ts` docstring, **what construct it
  exists to exercise** and which P/§14 row it serves.
- A fixture that does not contain the construct under test is rejected in review (L4).

### 3.8 Real exports — local verification, never an entry gate

Policy:

- Implementation **starts** from spec-derived synthetic fixtures (§4). Real exports never gate
  Phase 2 entry.
- A real export is used **only** for local verification, after confidentiality is confirmed, and
  is **never** committed — the `*.a5er` ignore rule exists for exactly that reason.
- Compatibility with real exports is a **pre-release quality gate**, checked with the same
  expectations the synthetic fixtures use.
- If no real export is available, the gap is stated explicitly in the release notes and full
  compatibility is **not** claimed.

Mechanics:

- A test module discovers real fixtures through `A5ER_REAL_FIXTURES=/path/to/dir` and is
  skipped entirely (`describe.skipIf`) when the variable is unset — so CI on a clean checkout
  stays green, and the skip is honest rather than silent.
- The directory is read **in place**, copied only into the per-test temp dir, and never named in
  an expected-output file.
- Running with the variable set is a **pre-release checklist item**, not a CI job:
  `A5ER_REAL_FIXTURES=… pnpm test -- --mode real`.
- Failures are reported with the fixture's sha256 and a redacted excerpt (line number and code
  only, never schema text), so a maintainer can act without pasting confidential content into
  an issue.
- Real-file results never update committed expectations; divergence becomes a new synthetic
  fixture that reproduces the construct.

---

## 4. Fixture catalog

Every row is a required fixture. "Stage" is the `architecture.md` §18 stage that owns it.

| ID | File | Serves | Encodes | Stage |
|---|---|---|---|---|
| `fmt-01` | `fmt-01-baseline.a5er` | §14 row 1; golden | BOM + UTF-8 + CRLF; two entities, one view, one relation, `IndexInfo`, composite PK-free, one page | 2–3 |
| `fmt-02` | `fmt-02-format19-legacy-index.a5er` | §14 row 1; P8 | `FORMAT:19`, legacy `Index=` only, no `IndexInfo` | 3 |
| `fmt-03` | `fmt-03-no-header.a5er` | P1 | No `FORMAT` line, BOM present | 3 |
| `fmt-04` | `fmt-04-format20.a5er` | P1, K2 | `FORMAT:20` (the documented hole) | 3 |
| `fmt-05` | `fmt-05-format99.a5er` | P1 | `FORMAT:99` | 3 |
| `enc-02` | `enc-02-no-bom.a5er` | §14 row 2 | UTF-8 without BOM | 2 |
| `enc-03` | `bytes/enc-03-sjis.ts` | §14 row 3 | Shift_JIS bytes with `ENCODING:UTF8`; Japanese names decode correctly | 2 |
| `enc-04` | `bytes/enc-04-undecodable.ts` | §14 row 4 | Bytes that fail every strict candidate | 2 |
| `enc-05` | `bytes/enc-05-utf16le.ts` | P2 | UTF-16LE BOM, no `ENCODING` hint | 2 |
| `txt-01` | `txt-01-multi-table-view.a5er` | §14 row 6 | Three entities, two views, two pages | 3 |
| `txt-02` | `txt-02-relationship-alias.a5er` | P3 | `[Relation]` and `[Relationship]` in one file | 3 |
| `txt-03` | `txt-03-relation-composite.a5er` | §14 row 8 | `Fields1="a,b"`, `Fields2="x,y"` | 3 |
| `txt-04` | `txt-04-unknown-section-key.a5er` | §14 row 9 | `[Memo]` section, unknown key in `[Entity]` | 3 |
| `txt-05` | `txt-05-duplicate-scalar.a5er` | §14 row 10; U6 | Duplicate `ProjectName` with different values | 3 |
| `txt-06` | `txt-06-duplicate-manager.a5er` | P3, U5 | Two `[Manager]` sections | 3 |
| `txt-07` | `txt-07-lowercase-section.a5er` | P3 | `[entity]` | 3 |
| `txt-08` | `txt-08-header-whitespace.a5er` | P3 | ` [Entity] ` with surrounding spaces | 3 |
| `txt-09` | `txt-09-empty-section.a5er` | P3 | A known section with no keys | 3 |
| `val-01` | `val-01-escapes.a5er` | §14 row 5; P5 | Comments containing `\Q`, `\q`, `\\`, `\t`, `\n`, a literal `,` and a real `\"` sequence | 3 |
| `val-02` | `val-02-index-multi-column.a5er` | §14 row 8; P8 | `IndexInfo="users_ix1",1,"user_name,birthday", ""` | 3 |
| `val-03` | `val-03-field-9-element.a5er` | P7, K3 | The 9-element sample shape | 3 |
| `val-04` | `val-04-field-11-element.a5er` | P7 | 11 elements (future growth) | 3 |
| `val-05` | `val-05-field-missing-color.a5er` | P7 | 7 elements — 色 absent | 3 |
| `val-06` | `val-06-composite-pk.a5er` | §14 row 7; P8 | キー順 `0,1,2` | 4 |
| `val-07` | `val-07-color-tokens.a5er` | P5, F8 | `$FFFFFFFF`, `$AABBGGRR`-style and ambiguous-length tokens | 4 |
| `val-08` | `val-08-continuation-line.a5er` | P13, U12 | A query split across two physical lines | 3 |
| `val-09` | `val-09-keyorder-gap.a5er` | P8 | キー順 `0,2` | 4 |
| `val-10` | `val-10-value-with-equals.a5er` | P4 | `TableInnerOption` value containing `=` | 3 |
| `val-11` | `val-11-unterminated-quote.a5er` | P5 | A Complex value whose closing quote is missing | 3 |
| `sem-01` | `sem-01-dangling-refs.a5er` | §14 row 13 | Dangling entity, dangling column, dangling page — in one file | 4 |
| `sem-02` | `sem-02-page-case.a5er` | P9, F5 | `PageInfo="Main"` with `Position="MAIN"` | 4 |
| `sem-03` | `sem-03-fields-count-mismatch.a5er` | P9, U8 | `Fields1` 2, `Fields2` 3 | 4 |
| `sem-04` | `sem-04-legacy-index-under-21.a5er` | F2, D5 | `FORMAT:21` carrying only legacy `Index=` | 3–4 |
| `sem-05` | `sem-05-subtype.a5er` | P13, F7 | `[Subtype]` present | 4 |
| `sem-06` | `sem-06-view-columns.a5er` | P10 | View with `LNameByComment=1`, plus a plain view | 4 |
| `sem-07` | `sem-07-domains-commonfields.a5er` | P12 | Domain + `@INT` field + `UsingCommonColumns` absent and `0` | 4 |
| `sem-08` | `sem-08-duplicate-pname.a5er` | P6 | Entity and View sharing `PName` | 4 |
| `sem-09` | `sem-09-zero-pages.a5er` | P11 | `[Manager]` with no `PageInfo` | 4 |
| `sem-10` | `sem-10-missing-position.a5er` | P11 | Entity with no `Position` | 4 |
| `sem-11` | `sem-11-zero-fields.a5er` | P6 | Entity with no `Field` (legal) | 4 |
| `hst-01` | `hst-01-nul-inside-text.a5er` | §14 row 15 | A NUL below the binary threshold, inside a comment | 2 |
| `hst-02` | `bytes/hst-02-binary.ts` | §14 row 15 | More than 10 % NUL in the first 4 KiB | 2 |
| `hst-03` | generated | §14 row 15 | 1 MiB single line, under the limit | 2 |
| `hst-04` | `hst-04-hostile-names.a5er` | §14 row 15 | `[<script>]`, `[[Entity]]`, `[Entity]x`, 4 KiB section name | 3 |
| `hst-05` | `hst-05-mixed-eol.a5er` | §14 row 15, U4 | CRLF, LF and CR in one file | 2 |
| `hst-06` | generated (3 files) | §14 row 16 | Empty, whitespace-only, no recognised sections | 2 |
| `res-01` | generated | §14 row 11 | Read capped below file size | 2 |
| `res-02` | injected reader | §14 row 11 | Short read reported by the IO seam | 2 |
| `res-03` | generated (3 files) | §14 row 12 | `maxBytes`, `maxLines`, `maxLineLength` breaches | 2 |
| `imm-01` | catalog-wide | §14 row 14 | Every command against every text fixture | 5 |
| `fuzz-01` | generated | §14 row 15 | Seeded byte mutations of `fmt-01` | 6 |

---

## 5. Expected behaviour — the 16 adversarial rows

`status` is derived from severities (`architecture.md` §11): any fatal → `failed`; else any
`error` or `warning` → `degraded`; else `ok`. `exit` is for `inspect` (`validate` is noted where
it differs, per TBD-O7).

| # | Scenario | Fixtures | status | exit | Expected codes | Must assert |
|---|---|---|---|---|---|---|
| 1 | UTF-8 with BOM | `fmt-01` | ok | 0 | none | 2 entities + 1 view + 1 relation parsed; `encoding.bom === true`; every node has a span |
| 2 | UTF-8 without BOM | `enc-02` | ok | 0 | `D_BOM_MISSING` (info) | same schema as `fmt-01`; diagnostic present exactly once |
| 3 | Shift_JIS under `ENCODING:UTF8` | `enc-03` | degraded | 0 | `D_ENCODING_MISMATCH` (warning) | Japanese logical names decode exactly; **no U+FFFD anywhere in the envelope**; `encoding.detected === "shift_jis"` |
| 4 | Undecodable bytes | `enc-04` | failed | 1 | `E_UNDECODABLE` | `source`/`schema`/`completeness` present but `null`, `limits.truncated === false`, no partial objects |
| 5 | Japanese names, comments, escapes | `val-01` | ok | 0 | none | `\Q` → `"`, `\q` → `'`, `\\`, `\t`, `\n` round-trip; a literal `\"` stays `\"`; comment text byte-identical to the decoded source |
| 6 | Multi-table, multi-view | `txt-01` | ok | 0 | none | 3 objects, 2 views, 2 pages; `[View]` objects report `effectiveColumns.status === "unknown"` |
| 7 | Composite PK | `val-06` | ok | 0 | none | `primaryKey.origin === "inferred"`; column order `0,1,2`; `derivedFrom` cites three key lines |
| 8 | Multi-column relation and index | `txt-03`, `val-02` | ok | 0 | none | `Fields1` → `["a","b"]`; index columns `["user_name","birthday"]` (not three fragments); order preserved |
| 9 | Unknown section and key | `txt-04` | ok | 0 | `S_UNKNOWN_SECTION`, `S_UNKNOWN_KEY` (info) | `unsupported` has 3 entries with spans; `completeness.dropped === 0`; raw lines preserved verbatim |
| 10 | Duplicate scalar, missing identity | `txt-05`, `sem-08` | degraded | 0 | `S_DUPLICATE_KEY` (warning); `V_DUPLICATE_OBJECT_NAME` (error) | last occurrence wins; both spans retained; both objects still emitted; `validate` on `sem-08` exits 3 |
| 11 | Stopped read — two different shapes | `res-01`, `res-02` | failed | 1 | `res-01`: `E_LIMIT_BYTES` (the 4 KiB cap refused the whole file); `res-02`: `E_TRUNCATED_INPUT` (the IO seam returned fewer bytes than `fstat` declared) | `source`/`schema`/`completeness` are `null` in both; **`limits.truncated === false` for `res-01`** (a limit refusal truncates nothing) and `=== true` for `res-02`; no stdout JSON is a "shorter schema" |
| 12 | Above a limit | `res-03` | failed | 1 | `E_LIMIT_BYTES`, `E_LIMIT_LINES`, `E_LIMIT_LINE_LENGTH` (one per member) | refused from the stat / during decode before any consumer sees text; `limits.truncated === false`; stderr carries the diagnostic; stdout envelope still valid JSON |
| 13 | Referentially broken | `sem-01` | degraded | 0 | `V_DANGLING_ENTITY`, `V_DANGLING_COLUMN`, `V_DANGLING_PAGE` (warning) | all three codes, each with its own span; schema fully emitted |
| 14 | Immutability | `imm-01` | — | 0 | none | sha256, size and `mtimeMs` identical before and after every command; handle opened read-only |
| 15 | Hostile bytes | `hst-01`, `hst-02`, `hst-03`, `hst-04`, `hst-05` | mixed | 0/1 | `E_BINARY_INPUT` for `hst-02`; others none | no crash, no hang, no mojibake; file text never appears in `code` or `message`, only in `details` (≤ 200 chars); mixed EOL produces **no** diagnostic (documented: the format defines no line endings, U4) |
| 16 | Empty, whitespace, no sections | `hst-06` | failed | 1 | `E_EMPTY_INPUT`, `E_UNRECOGNIZED_DOCUMENT` | three distinct outcomes for three distinct inputs; nothing reported as healthy |

---

## 6. Expected behaviour — point-level cases

Cases from P1–P13 that the 16 rows above do not already pin down.

| Case | Fixture | status | exit | Expected codes | Must assert |
|---|---|---|---|---|---|
| P1 · `FORMAT:20` (hole) | `fmt-04` | degraded | 0 | `S_HEADER_UNKNOWN_FORMAT` | legacy `Index` decoders active; `format.known === false` |
| P1 · `FORMAT:99` | `fmt-05` | degraded | 0 | `S_HEADER_UNKNOWN_FORMAT` | same policy as absent FORMAT |
| P1 · no header | `fmt-03` | degraded | 0 | `S_HEADER_UNKNOWN_FORMAT` | `format.declared === null`; both canonical and legacy keys decoded |
| P2 · UTF-16LE BOM | `enc-05` | ok | 0 | `D_ENCODING_ASSUMED` (info) | `encoding.detected === "utf-16le"`; content equals the UTF-8 twin byte-for-byte after decode |
| P3 · duplicate `[Manager]` | `txt-06` | degraded | 0 | `S_DUPLICATE_KEY` | both sections in the AST; both spans reported; resolved scalar is last-wins |
| P3 · `[Relationship]` alias | `txt-02` | ok | 0 | none | one relation type, not two; `header.raw` retains `[Relationship]` |
| P3 · `[entity]` lowercase | `txt-07` | ok | 0 | `S_UNKNOWN_SECTION` (info) | treated as unknown and preserved; **not** silently parsed as `[Entity]` (registry is case-sensitive; the spec defines no case rule) |
| P3 · whitespace around header | `txt-08` | ok | 0 | none | section recognised; `header.raw` keeps the original spacing |
| P3 · empty known section | `txt-09` | degraded | 0 | `V_MISSING_REQUIRED_KEY` (warning) | section present in AST with zero entries; not dropped from `completeness` |
| P4 · value containing `=` | `val-10` | ok | 0 | none | value preserved in full, including everything after the second `=` |
| P7 · 9-element `Field` | `val-03` | ok | 0 | none | `elementsSeen === 9`; colour and option populated; `additionalOption === null` |
| P7 · 11-element `Field` | `val-04` | degraded | 0 | `S_FIELD_TOO_MANY_ELEMENTS` (warning) | tenth-and-beyond tail kept in `additionalOption` raw; row not rejected |
| P7 · missing 色 | `val-05` | degraded | 0 | `S_FIELD_TOO_FEW_ELEMENTS` + `V_MISSING_REQUIRED_KEY` | `color === null`; no invented default; both diagnostics carry the same span |
| P5 · unterminated quote | `val-11` | degraded | 0 | `S_COMPLEX_UNTERMINATED_QUOTE` (warning) | the raw remainder is kept as one element; nothing after the break is silently re-parsed |
| P8 · キー順 gap | `val-09` | degraded | 0 | `V_PK_ORDER_CONFLICT` (warning) | both columns still exposed with their declared ordinals |
| P8 · legacy `Index` under `FORMAT:19` | `fmt-02` | degraded | 0 | `S_LEGACY_KEY` (info) + `V_INDEX_LEGACY_ONLY` (warning) | `indexes[].origin === "legacy"`; index columns and uniqueness correct |
| P8 · legacy `Index` under `FORMAT:21` | `sem-04` | degraded | 0 | `S_LEGACY_KEY` + `V_INDEX_LEGACY_ONLY` | same shape as `fmt-02`; canonical `IndexInfo` remains absent, never fabricated |
| P9 · page case | `sem-02` | ok | 0 | none | `MAIN` resolves to `Main`; both spellings recorded in `CaseInsensitiveRef` |
| P9 · arity mismatch | `sem-03` | degraded | 0 | `V_FIELD_COUNT_MISMATCH` (warning) | both lists preserved in full; no truncation to the shorter one |
| P11 · zero pages | `sem-09` | degraded | 0 | `V_MISSING_REQUIRED_KEY` (error) | `validate` exits 3; `inspect` still emits the schema |
| P11 · missing `Position` | `sem-10` | degraded | 0 | `V_MISSING_REQUIRED_KEY` (warning) | object emitted with `positions: []` and a span on the warning |
| P6 · zero fields (legal) | `sem-11` | ok | 0 | none | `effectiveColumns.status === "complete"` with an empty list — **not** `unknown` |
| P10 · view columns | `sem-06` | ok | 0 | `V_VIEW_COLUMNS_UNKNOWN` (info) | `LNameByComment=1` → reason `view-columns-named-from-query`; plain view → `view-columns-not-stored`; neither reports `columns: []` as if it were a fact |
| P12 · domains and common fields | `sem-07` | ok | 0 | none (G1 deferred) | `UsingCommonColumns` absent → `origin === "defaulted"`, value `1`; explicit `0` excludes common columns; `@INT` classified `system-domain`, not resolved |
| P13 · subtype | `sem-05` | ok | 0 | `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP` (info) | `membership.status === "unsupported"`; no entity list invented |
| P13 · continuation line | `val-08` | degraded | 0 | `S_MALFORMED_LINE` (warning) | `unsupported` entry kind `multiline-value`; `Query` **not** joined across lines |
| P6 · duplicate `PName` | `sem-08` | degraded | 0 | `V_DUPLICATE_OBJECT_NAME` (error) | both objects emitted; `validate` exits 3 |

---

## 7. Assertion rules

| # | Rule | Enforcement |
|---|---|---|
| T1 | Every test asserts a **parsed value** or an **exact diagnostic set** | Review; banned patterns below |
| T2 | Diagnostic assertions compare the **complete code multiset**, not "contains" | `assertCodes(envelope, [...])` helper, which fails on extras and on missing |
| T3 | `completeness` reconciles and `dropped === 0` for every fixture that is not `failed` | Global hook in `tests/fixtures.test.ts`, so new fixtures inherit it |
| T4 | Status is asserted, but **never used as evidence of health**: a fixture with only `info` diagnostics is `ok` yet still has diagnostics | `assertStatus` plus `assertCodes` in every fixture test |
| T5 | Every span is real: `startLine ≤ keyLine ≤ endLine`, all ≥ 1, `sectionIndex` within range (0 = header) | Property loop over the whole envelope in `contract.test.ts` |
| T6 | `origin !== "declared"` nodes have `span === null` and, when inferred, a non-empty `derivedFrom` | Same property loop |
| T7 | Text from the file never appears in `code` or `message`; `details` values are ≤ 200 chars | `hst-04` plus a contract test scanning every diagnostic in every expected envelope |
| T8 | No test asserts only "did not throw", "exit code 0", or a snapshot count | Review; the fuzz floor is the single documented exception, and it also asserts a bounded runtime and reconciled completeness |
| T9 | "Lossless" is asserted as **source coverage** — every source line accounted for, unknown constructs present as `unsupported`/`RawEntry` with spans — never as byte equality with the input (EOL and BOM normalisation are expected) | `architecture.md` §4.8; staging copies bytes, so a byte-equality test would be testing the fixture |

Banned in tests: `test.skip` without a `TODO(PHASE2-<id>)` marker; `expect(true)`; unconditional
`try { … } catch { /* ignore */ }`; asserting `warnings.length > 0` instead of the codes.

---

## 8. Status derivation (inconsistency resolved in U-F2)

Status is derived mechanically from severities:

```
failed   if any fatal
degraded if any error or warning
ok       otherwise        // ok may still carry info diagnostics
```

**Resolved (U-F2):** the §14 inconsistency this section used to flag is fixed — rows 2 and 9 now
expect `ok`. The rule above is unchanged: `failed` on any fatal, `degraded` on any `error` or
`warning`, `ok` otherwise, with `info`-only diagnostics allowed to ride along.

---

## 9. Determinism and flakiness

| Rule | Detail |
|---|---|
| No network | Any test that opens a socket fails review; CI runs with network available but no test may depend on it |
| No wall clock | The parser must not read `Date`; a guard test greps `src/` for `Date.now` / `new Date()` outside the diagnostics timestamp field (which is absent in v1) |
| Fixed environment | `TZ=UTC`, `LC_ALL=C`, `LANG=C` in every test process |
| No randomness without a seed | The single PRNG is seeded and its seed is printed on failure |
| Stable ordering | Objects and entries follow file order; diagnostics follow span order; sorts are explicit and stable |
| Path scrubbing | Temp paths become `<tmp>` before comparison (otherwise every run differs) |
| Timing | No test asserts duration except the fuzz floor's upper bound |
| Concurrency | Fixture tests may run in parallel **only** if each stages its own temp directory; `imm-01` runs serially |
| Re-runs | The suite must pass twice in a row on a clean checkout and on Windows (line endings, mtime granularity) |

---

## 10. Gates

A pull request is green only when all of these hold. No numeric coverage percentage is gated in
v1 — it is reported, because a percentage would let an untested branch hide behind a busy module
(`TBD-T1`).

| Gate | Check | Where |
|---|---|---|
| G-1 | `completeness` **reconciles** on every non-failed fixture with that fixture's concrete counts: each partition is a two-term identity (`sections.parsed + sections.preservedRaw == sections.total`, `keys.parsed + keys.preservedRaw == keys.total`, `lines.accounted == lines.total`), `sections.unknown == sections.preservedRaw`, and both remainders (`lines.dropped`, the aggregate `dropped`) are 0 — never a bare `dropped === 0`. `unsupported` is evidence and never a third term (§13) | `json-goldens.test.ts` (all 47 schema-bearing goldens and their catalog entries), `validate-integration.test.ts` and `schema-registry.test.ts` (every synthetic fixture) |
| G-2 | Exact diagnostic code multiset matches each expected envelope | `assertCodes` |
| G-3 | **Every** non-fatal code in the taxonomy is produced by at least one fixture | `catalog.test.ts` cross-check of codes in expected files vs `DiagnosticCode` |
| G-4 | No `any` in `src/` | `tsc --noEmit` plus a guard test scanning for `: any`, `as any`, `<any>` |
| G-5 | No swallowed exceptions or silently ignored branches | guard test scanning for empty `catch {}` and `catch (e) {}` with no rethrow or diagnostic |
| G-6 | No snapshot auto-update and no committed `.snap` files | guard test asserting no `__snapshots__` directory exists |
| G-7 | Immutability holds for every command | `imm-01` |
| G-8 | Fixture integrity: every catalog ID exists, is tracked, and is not ignored | `catalog.test.ts` runs `git ls-files` and `git check-ignore --no-index` |
| G-9 | Policy: the tracked `.a5er` set equals the catalog's synthetic `.a5er` fixtures — 44 today, the 49 catalog entries minus the five byte-shaped generators — and any other tracked `.a5er` fails | `catalog.test.ts` compares `git ls-files '*.a5er'` with the registry and checks the `.gitignore` allowlist with `git check-ignore --no-index`; CI may run the same `ls-files` comparison |
| G-10 | **`inspect` and `validate` stay byte-identical** to the baseline: 49 fixtures × 2 commands, stdout and stderr compared as raw UTF-8 bytes against expectations built from the committed goldens and the fixture's diagnostics — never from `serialize()` | `cli-byte-regression.test.ts` (98 runs); the 44 pre-existing fixtures' goldens are unchanged — WU-3 only adds five (T-42, D-10c) — and `git diff` shows nothing under `tests/fixtures/` for them |
| G-11 | The **admission gate** is wired at both points and its refusal is a contract: one `E_LIMIT_BUDGET` with exact `counter`/`observed`/`ceiling`, the limits the read applied, no `scan`/`classification`/`semantics`, `unsupported` `[]`, `limits.truncated` `false`, and exit `1` for every one of the six commands. The pre-scan gate counts `entityFieldOccurrences` and `contentLineOccurrences` from the decoded text and refuses before `scanSource()` runs; the post-scan gate compares Σ`L²` and the composed bound as before on the `envelope` profile, and on `indexes` the composed bound, then the relation-column count, then the index-column count. What stdout carries follows the command's format: `inspect`/`validate` emit their envelope with `schema` `null`, and each of the four listings emits its own document with `result` `null` under `--format json`, or its text failure framing with no table header and no row. Also: a read that already failed keeps its own fatal and is never measured; `ResourceMeasureError`/`ResourceAdmissionError` stay internal (`tables` and `indexes` Phase A still `70`); a document exactly at a ceiling is admitted and one past it is refused; the pre-scan gate reports the `Field` count before the content count | `pipeline-admission.test.ts` (the wiring of both gates, the per-profile decisions including the `indexes` gate and its precedence order, the refusal per format, the fatal line, the pre-scan counters and their order, a delegating `scanSource` wrapper proving zero scan calls on a pre-scan refusal and one on an admitted document, `tables` and `indexes` end to end, internal errors, admitted-document equality with the pre-gate composition); `budget-admission.test.ts` (the decision itself, over hand-built measures and hand-built shapes); `cli-indexes.test.ts` T-39e (the real dispatch at K and K+1, described in §13.2) |

G-4 and G-5 are guard tests, not lint rules, because no linter is decided in
`architecture.md` §15. They are a stopgap: once a linter is chosen, both move to lint rules and
the guard tests are deleted (TBD-T2).

### 10.1 The admission gates (U5-ADMIT1, U5-ADMIT2)

The ceilings (`architecture.md` §10.5) are far above every fixture — the 39 hand-counted synthetic
fixtures measure at most Σ`L²` **277**, composed columns **2** and relation columns **5**, and none
is refused — so no committed document can reach one under the default limits, and none may be grown
towards one. The corpus is now 44 tracked `.a5er` fixtures and 49 catalog entries, every one of them
admitted. Reaching the envelope Σ`L²` ceiling (134,217,728) would take a single relation value of
11,586 UTF-16 code units — quoting and escapes included, the same unit as `String.length`, 11,586²
being the first square above the ceiling. The composed-column ceiling is `[Entity]` sections ×
`CommonField=` declarations above 524,288: one section needs that many declarations and two need half
of them, so "thousands of entities" is not required but a single section is not either. The pre-scan
ceilings are counts of lines — 200,000 `Field=` occurrences and 400,000 content lines for the
`envelope` profile, 500,000 and 1,000,000 for `tables` and `indexes` — so reaching one takes a
document with that many lines, not a large value. The relation-column ceiling (32,768, read by
`tables` and `indexes`) counts columns, not characters: a long name costs nothing extra, so reaching
it takes tens of thousands of declared columns — and that is the one ceiling whose refusal is a
**policy choice** (F4-D1), not a recorded boundary. `indexes` adds the index-column ceiling
(100,000), which scores `1` plus the literal commas of every raw `IndexInfo`/`Index` value in an
entity section, so reaching it takes that many occurrences or fewer long values; its boundary is the
one recorded by a real CLI run at K and K+1 (§13.2).

The numbers themselves are **provisional operating values, partly extrapolated** from small samples
(`architecture.md` §10.5). The gates fix the mechanism — which counter is compared, at which point, in
which order, against which ceiling, and what a refusal looks like — and pin every profile's entries, so
a silent change fails a test: thirteen ceilings across three profiles, over six distinct counters.
Neither the mechanism nor the numbers is a claim about memory.

**The measurement is a layer of its own.** `measure()` publishes the figures the decision reads, so a
wrong figure would make every well-tested decision wrong: `budget-measure.test.ts` derives each one
from the fixture's or the hand-written document's own text, including the relation-column count (one
plus every literal comma) and the invariant that it is never below the columns the relation stage
retains. A fixture-wide equality is deliberately *not* asserted: a duplicate occurrence or an omitted
trailing element makes the count an over-estimate.

The gates are tested in four layers besides that measurement layer.

1. **The decision** (`budget-admission.test.ts`) — hand-built `ResourceMeasure` and hand-built
   `SourceShape` records: every boundary at and one past each ceiling a profile reads, in both
   directions (a fixed ceiling against three observations, a fixed observation against three
   ceilings), the `Field`-before-content order, the composed-then-relation-then-index precedence on
   `indexes`, the composed-before-columns order on `tables`, invalid observations and ceilings,
   profile separation, immutability, determinism, and a fixed exception message that repeats no
   input value.
2. **The wiring** (`pipeline-admission.test.ts`) — committed synthetic fixtures staged as disposable
   copies, hand-written small documents, and a **small budget passed as the one argument of
   `createPipeline(budget)`**. That argument carries the profile and exactly the ceilings it caps, so
   there is no second value a test could pair with it and no way for the profile and the ceilings to
   disagree; production passes `DEFAULT_RESOURCE_BUDGETS.envelope` from `src/cli.ts` and
   `DEFAULT_RESOURCE_BUDGETS.tables` from `src/tables-command.ts`, and a budget that is not one of
   the two profiles throws at construction. It proves the refusal arm of both gates, the failed form
   of each command, the fatal line, exit `1`, the decode-failure precedence over a pre-scan refusal,
   the pre-scan refusal before a post-scan one, and that an admitted document's envelope equals the
   composition the gate replaced.
   **What the production wiring can and cannot show.** The profile wiring is observable from
   outside, on one small synthetic document: the production-wiring case writes about 12,100 bytes —
   a header, one `[Relation]` section, no `[Entity]` section — whose one long relation value puts
   Σ`L²` at 144,048,020, past the shipped envelope ceiling of 134,217,728 and far inside `maxBytes`,
   while its composed bound is `0` and both pre-scan counts sit far below the `tables` ceilings — the
   `tables` profile does not cap Σ`L²` at all, and that is what separates the two profiles on this
   input. That same input shape is then run as **three separate CLI invocations** — `inspect`,
   `validate` and `tables --format json`, each its own spawned process, not one run reporting on three
   commands: `inspect` and `validate` are refused (exit `1`, the fatal line, `E_LIMIT_BUDGET`
   naming `relationValueLengthSquares` with the envelope's `134,217,728`), and `tables` admits it. A
   command wired to the other profile's ceilings is what this tells apart, and it does so without
   giant JSON.
   **The pre-scan ceilings are not observable that way, and no CLI refusal at a shipped pre-scan
   value is claimed.** A ceiling + 1 case for the envelope profile would take 200,001 `Field=` lines
   or 400,001 content lines, and no such run exists. What is verified instead: the defaults assertion
   pins all eight numbers, pure `admitShape()` decisions cover each shipped pre-scan value at the
   ceiling and one past, and the small injected budgets of point 2 drive the same refusal arm through
   the real pipeline.
   **The shipped relation-column ceiling is not driven through the CLI either, and that limitation is
   recorded rather than papered over.** No test runs a document past `tables` 32,768 columns: a
   witness would declare 32,769 columns, and if the comparison were mis-wired the admitted side would
   pay for them. What covers it instead: the defaults pin asserts the configured value, pure
   `admit()` decisions cover it at the ceiling and one past, and the small injected budget of point 2
   drives the refusal arm end to end. A wrong *value* in the default is therefore caught; a
   comparison that ignored the configured value in the pipeline would be caught only by the injected
   case, not at the shipped number.
   **The one large CLI case that does exist, and what it shows.** `tests/cli-large-diagnostics.test.ts`
   spawns `inspect` on a generated document with exactly 200,000 `Field=` lines in one entity — the
   envelope ceiling itself, which the spec admits — and asserts exit `0`, the envelope and one finding
   per line. It is an at-ceiling admission case, not a ceiling + 1 refusal case: it shows the pre-scan
   counter does not refuse the anchored 200,000-`Field` size, and it says nothing about one `Field=`
   line further. **What the order pin can and cannot show.** It reads
   `src/pipeline.ts` as text, so it proves where the calls sit, not what they do at run time; the
   run-time half is a delegating wrapper around `scanSource`, which asserts zero calls on a pre-scan
   pin can and cannot show.** The 277 / 2 / 5 triple is a recorded constant, not recomputed per run,
   so it proves headroom against the recorded maxima only; the ceilings' headroom on the corpus is
   evidenced by the 156/156 comparison below, not by a maxima assertion.
3. **The corpus** — the gate is invisible where it must be. G-10's in-repo fence covers the 98
   `inspect`/`validate` runs. The recorded extension at the pre-gate build was 39 synthetic fixtures
   × 4 command forms
   (`inspect`, `validate`, `tables`, `tables --format json`), compared with a base build on stdout
   bytes, stderr bytes and exit code — **156 of 156 identical** against the pre-gate build at base
   commit `1c6a4320` for U5-ADMIT1, **156 of 156** again against base `251ec00` for the pre-scan gate,
   and **156 of 156** against base `dd09850` for the F4-D1 relation-column ceiling. Those comparisons
   are recorded pre-merge runs rather than CI jobs: each needs the base build as well as the head one.
4. **The configured default** (`budget-admission.test.ts`, `pipeline-admission.test.ts`) — the frozen
   `DEFAULT_RESOURCE_BUDGETS` pins assert each profile's exact member set and every number, including
   `tables` `relationColumnCountUpperBound` 32,768, and `withResourceBudget()` refuses a missing,
   non-positive or mistyped member at construction. This layer reads the configuration; it does not
   run a document through the shipped relation-column ceiling (that limit is stated in point 2).

Consequences for the fixture policy and the gates:

- **What touches a shipped default.** The ~12,100-byte production-wiring document is past the shipped Σ`L²` ceiling by construction — that being the only way to tell the two profiles apart from outside the process — and `inspect`/`validate` refuse it with exit `1` across three separate CLI runs; that is a real default-ceiling refusal, not an injected one. The 200,000-`Field` case above sits exactly on the envelope `Field` ceiling and must be admitted, and that existing CLI test generates its large input and its large JSON envelope output. No file was added to the fixture corpus, and no test drives a shipped pre-scan ceiling + 1 through the CLI.
- **What is not reproduced here.** No OOM or `RangeError` run from the record was re-executed on this HEAD. A test that wants a pre-scan refusal injects a ceiling; the shipped pre-scan boundaries are pinned by pure `admitShape()` decisions and the defaults assertion instead.
- **`E_LIMIT_BUDGET` is outside G-3 by construction**: G-3 covers the non-fatal codes, so a fatal no
  fixture can reach needs no exemption, and the measurement, decision and wiring layers are its
  coverage.
- **The goldens are unchanged** — 49 committed, 47 of them schema-bearing — and none carries the new
  code: no fixture is refused, so no expected envelope changed.
- **The five figures are not envelope members.** A refusal publishes one of them inside
  `E_LIMIT_BUDGET.details`; an admitted document publishes nothing about them.
- **`observed` is an aggregate, not a quotation.** It is computed from the document's structure — a
  count of lines or of `Field=` occurrences from the text, Σ`L²` over relation value lengths, the
  retained relation-column count, or sections × declarations from the scan — so a refusal's `details`
  embed no file body, key, column
  or path, and a test asserting that nothing in them derives from the file would assert the wrong
  thing (`architecture.md` §12).

---

## 11. Immutability proof

`imm-01` runs every shipped command (`inspect` and `validate`) against every text fixture and
asserts, per invocation:

1. `sha256(stagedFile)` unchanged;
2. `stat.size` and `stat.mtimeMs` unchanged;
3. the file was opened read-only — asserted indirectly by making the staged file `chmod 0o444`
   on POSIX, so any write attempt fails loudly;
4. no sibling temp file appears in the staging directory (`readdir` before/after).

Windows: `chmod` is a no-op, so the check is (1), (2) and (4) only; the POSIX job owns (3).

---

## 12. Hostile-input fuzz floor

`fuzz-01`: take `fmt-01` bytes and apply N = 200 seeded single-byte and small-range mutations
(no shrinking, no corpus, no external fuzzer). For each mutant assert:

- the process does not throw an uncaught exception;
- wall time ≤ 2 s;
- exactly one envelope is produced, and it is valid JSON;
- if `status !== "failed"`, then `completeness.dropped === 0` and every diagnostic code is a
  member of the closed enum;
- the original `fmt-01` bytes are untouched afterwards (immutability applies to fuzzed runs too).

The floor is a floor: it exists to catch crashes, hangs and untrusted text leaking into trusted
fields. It is not a correctness oracle, so it must not assert a specific shape.

---

## 13. CI mapping

The workflow has two jobs, and the full test suite runs in the first one:

| Job | Runner | Command | Notes |
|---|---|---|---|
| `verify` | ubuntu-latest and windows-latest, node 24 + 26 | `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` | Every level, on every OS/Node pair. `typecheck` is `tsc --noEmit` with `strict` + `noUncheckedIndexedAccess`; `test` is `vitest run`, which runs G-8/G-9's fixture policy through `catalog.test.ts` (G-9's `git ls-files '*.a5er'` / `git check-ignore --no-index` checks are part of the suite), G-10's byte fence and G-6's no-snapshot guard. The workflow has no separate `git diff` step |
| `pack smoke` | ubuntu-latest and windows-latest, node 24 + 26 | `pnpm pack`, a tarball content check, then an install of that tarball into a temp project | Proves the package compiles and installs as ESM and that the installed binary reports its version, answers `--help`, reads one fixture with `inspect`, exits `3` on `sem-08` with `validate` and exits `2` on an unknown command. It installs a tarball built from the commit, not the registry package |

Node 24 is the floor (`architecture.md` §15 and `engines` in `package.json`); node 26 is included
to catch runtime drift early. pnpm is pinned to 11.28.12 through `packageManager`, which
`pnpm/action-setup` reads. macOS is not a CI target in v1 (`TBD-T3`).

**The counts this matrix last reported, on the tagged release commit `b1c71aa`:** the four `verify`
jobs all succeeded. Linux (node 24 and node 26) passed 68 of 68 test files and 2818 of 2818 tests.
Windows (node 24 and node 26) passed 67 files with 1 skipped, and 2811 tests with 7 skipped out of
2818; the skipped file is `io-fifo.test.ts`, whose FIFO cases need POSIX, and the other skips are
platform-gated cases in `cli-indexes.test.ts` (three: a FIFO input, a POSIX-only case and `/dev/full`),
`cli-tables-io.test.ts` (one: `/dev/full`) and `fixtures.test.ts` (one: a POSIX-only case). Those are
reported skips, not silent ones; none of them hides a failure.

### 13.1 The `a5er tables` suite (`docs/proposals/human-cli.md` §8)

The `tables` tests run in the same `verify` job, in-process or by spawning the built CLI:

| Area | File | Notes |
|---|---|---|
| Projection (§5.4 invariants) | `view-tables.test.ts` | In-process, staged fixtures |
| Text renderer (§4) | `text-width.test.ts`, `text-escape.test.ts`, `text-render.test.ts`, `helpers/tables-text-expectations.ts` | In-process; the whole-output expectations are hand-authored from the fixture text |
| Text and syntax CLI cases (§8.3) | `cli-tables-text.test.ts` | Spawned CLI, byte-for-byte stdout |
| JSON contract, key sets and encoder (§5.10, §8.4) | `json-stream.test.ts`, `json-tables-contract.test.ts`, `types/tables-envelope.types.ts` | The type file is compiled by `typecheck` only |
| Writer state machine (§7.2, R-3 to R-19, R-7b, R-21 to R-23) | `io-stdout.test.ts` | Deterministic `ControlledWritable`; no timers, no real pipes |
| Phase A guard (§7.2 item 10, R-20, R-20b) | `tables-command.test.ts` | The `pipeline` seam injects the throw; the real `runTablesCommand` runs against a deterministic stderr fake, and the promise must settle |
| Stderr line source (§3.6) | `text-diagnostics.test.ts` | In-process |
| Real pipes (§7.3 R-1, R-1j, R-2, R-2f, R-11) | `cli-tables-io.test.ts` | Never assumes `EPIPE` is observed. R-1 and R-1j share one contract: no signal, exit `0`, empty stderr, and `1 ≤ received ≤ full length` with the reader provably destroyed *after* the first chunk; R-2 destroys it before any data and asserts `received === 0`; R-2f keeps the read's code and the fatal line. Every spawned child carries its **own 20 s limit** and is killed when it fires, so a hang fails that case instead of the suite |
| R-11 receipt | `cli-tables-io.test.ts` | txt-01: text byte-compared with the hand-authored block, JSON **composed** from the committed golden's shared members plus the hand-derived `result`, never from `serialize()`/`toTablesEnvelope()`. `<big>`: the file-redirect bytes equal the fully received pipe bytes, and every row's physical and logical name is decoded in order with no gap or duplicate |
| `/dev/full` (R-4) | `cli-tables-io.test.ts` | **Linux only**, `it.runIf(process.platform === 'linux')`; reported as a platform skip elsewhere. The file is absent on Windows and macOS, so there is nothing to redirect to |
| Byte fence for `inspect`/`validate` (G-10) | `cli-byte-regression.test.ts` | 98 spawned runs, `encoding: 'buffer'` |

**Not in CI.** The `tables` measurement beyond the string limit (B-6: a 1,999,000-unknown-key
document through `--format json`) is a manual run: the recorded one needed a 4 GiB V8 heap and took
177 s. It is reported in the implementation PR as a measurement, and CI covers the same code paths at
bounded size (B-3, B-5). The in-memory stage shared with `inspect` can exhaust the V8 heap on inputs
within the read limits; that risk is tracked in
[issue #27](https://github.com/j1nn0/a5er-cli/issues/27) and is not an acceptance condition of the
`tables` implementation. **The admission gate changes which documents reach that risk, not the risk
itself**, and this document does not claim otherwise.

**The B-6 record predates the pre-scan gate.** The run below was taken on a build **before** the
pre-scan gate (U5-ADMIT2) existed — it is what `tables --format json` did then — and nothing here
revises its recorded results. Under U5-ADMIT2 that same 1,999,000-unknown-key shape is **inferred**
to be refused before the scan: its keys are `Unknown<i>=1` lines, `key=value` lines and therefore
content lines, so `contentLineOccurrences` alone is at least 1,999,000 — past the 1,000,000
content-line ceiling for `tables` and past the 400,000 for `inspect`/`validate` — and the pre-scan
gate compares that figure before `scanSource()` runs (`architecture.md` §10.5). That is an inference
from the recorded shape and the counter definitions, not a fresh observation: **the input was not
re-executed on the current HEAD**, so no measured refusal is stated for it. A document of the
recorded single-entity `Field` shape is counted by `entityFieldOccurrences`, at 200,000 for
recorded single-entity `Field` shape is counted by `entityFieldOccurrences`, at 200,000 for
`inspect`/`validate` and 500,000 for `tables` and `indexes`. What the gate does not do is bound
memory: a document below every ceiling its profile reads can still exhaust the heap or reach the
string limit, which is the risk
[issue #27](https://github.com/j1nn0/a5er-cli/issues/27) tracks.

**The B-6 run as recorded.** Node.js 24.22.3; a synthetic document of one entity carrying 1,999,000
`Unknown<i>=1` keys (32,872,026 bytes); `tables --format json` with the V8 heap limit at 4 GiB and a
300 s timeout. Measured: **987,502,548 bytes** of stdout, exit `0`, **0 bytes** of stderr, **177.03 s**
elapsed, **2,775,624 KiB** peak RSS. The stream was consumed by `jq --stream` (jq 1.8.1) on two
passes, which exited normally with a peak RSS of about 3.8 MB (3,848 KB and 3,796 KB).

**What that run proves.** Only these four things:

1. The command emits JSON larger than V8's maximum string length — 987,502,548 bytes, past both the
   536,870,888-byte expectation and the single-string limit — so `JSON.parse` cannot be the check.
2. A true streaming parser consumed the whole stream and ended normally: `jq --stream` exited `0`
   after roughly four million `[path, leaf]` events, within about 3.8 MB of memory.
3. The child process exited `0` and wrote nothing to stderr.
4. The fields and array events the `--stream` filter selected matched the counts the run reported.

**What it does not prove.** Nothing below may be described as verified on this evidence:

1. That exactly one document is present — no pass counted document starts or ends.
2. That every top-level member was inspected.
3. That every array element was validated; the filter selected fields and elements, it did not check
   each record's shape or value.
4. That there is no trailing document or trailing whitespace after the final byte.
5. That the input matches the conditions of §7.1's older input generation — the run generated its own
   document, and the relation between the two shapes is not established by the record.

**What the record retains and what it does not.** Retained: the runtime version, the input shape and
byte size, the heap limit, the timeout, the stdout and stderr byte counts, the exit code, the elapsed
time, the peak RSS, and the streaming parser's version and per-pass memory. Not retained: the exact
shell command line, the exact `jq` filter text, the input generator, the RSS sampling method, and any
raw log excerpt. Those are therefore not stated here, and a re-run cannot yet be reproduced verbatim
from this note alone. A parser that loads the document into memory is never accepted as B-6 evidence.

### 13.2 The `a5er indexes` suite (`docs/proposals/indexes-command.md` §11.2)

The `indexes` tests run in the same `verify` job, in-process or by spawning the built CLI:

| Area | File | Notes |
|---|---|---|
| Decoding of the three spellings | `schema-indexinfo.test.ts`, `semantic-indexes.test.ts` | `IndexInfo` arity and flag text, the observed legacy shape and its `unrecognised` arm, the undocumented `IndexOption`, and `V_INDEX_LEGACY_ONLY` |
| Projection (§8) | `json-indexes-contract.test.ts` | `selection`/`objects`/`entities`/`summary`, key sets and emission order, `objectIndex` as a position in `schema.objects`, and the encoder |
| Five `idx-*` fixtures (§11.2 WU-3) | `json-indexes-fixtures.test.ts` | The registered fixtures' own golden expectations, hand-derived, never regenerated |
| Text renderer (§7) | `text-indexes.test.ts`, `helpers/indexes-text-expectations.ts` | In-process; whole-output expectations hand-authored from the fixture text, including the D-11 key-line order |
| Command layer (§5, §5.1, §5.2, §9.2) | `indexes-command.test.ts` | Operand grammar (including the declared-empty name), the selection arms, Phase A's guard, and `onPhaseACode`; deterministic stdout/stderr fakes |
| End to end (§11.2 T-27 to T-46) | `cli-indexes.test.ts` | Spawned CLI: both formats, whole-diagram and selected, an entity with no records (exit `0`), none/ambiguous/view/subtype (exit `4`, empty stdout), the real `E_LIMIT_BUDGET` boundary below, `/dev/full` on Linux and a FIFO on POSIX |
| Enable guard (T-39c) | `indexes-guard.test.ts` | The record's shape, an unapproved or digest-mismatching calibration report, a budget that is not deep-equal to the record, and the registered case |

`observed: 100001`, `ceiling: 100000`. Both documents hold 20,000 canonical records with the same
byte shape: K's records declare two columns each, and K + 1 declares one column more in the last
record, so the single extra observation is the counter's own arithmetic and nothing else. Each
document's own bytes, line count and SHA-256 are pinned in the test. This is the only place where a
shipped ceiling is driven by the shipped value through the CLI; the other ceilings' boundaries are
pinned by the pure decisions of layer 1 and by the defaults assertion.
place where a shipped ceiling is driven by the shipped value through the CLI; the other ceilings'
boundaries are pinned by the pure decisions of layer 1 and by the defaults assertion.

**Not in CI.** The calibration report's own runs (`docs/calibration/indexes-budget-calibration.md`)
are a recorded measurement, not a CI job; CI reproduces only the K/K+1 pair above at the shipped
value.

---

## 14. Phase 2 exit criteria

Each stage from `architecture.md` §18 advances only when its tests pass. "Green" below always
means the gates in §10, not just "the suite ran".

| Stage | Exit criteria |
|---|---|
| 1 · Fixtures | Catalog complete: every ID in §4 exists, is tracked, has a documented purpose; `fmt-01` and `fmt-02` carry `IndexInfo` and legacy `Index` respectively; G-8/G-9 pass; every fixture has a semantic expectation (counts, codes, spans). JSON goldens follow in stage 6; real exports are pre-release, not entry (§3.8) |
| 2 · `io` + `decode` | §5 rows 1–4, 11, 12, 14, 15, 16 green, plus `enc-05`, `hst-05`, `res-01`–`res-03`; immutability passes on POSIX and Windows |
| 3 · `syntax` + `schema` | §5 rows 5–10 green, plus every P3/P4/P7/P8 row in §6; completeness reconciles on all parsed fixtures; L1 splitter suite covers the full escape table |
| 4 · `model` + `resolve` | §5 rows 6–8, 13 green, plus `val-06`, `val-09`, `sem-02`, `sem-03`, `sem-05`–`sem-07`, `sem-11`; T5/T6 span properties pass on every envelope |
| 5 · `validate` | Row 13 emits exactly the three `V_DANGLING_*` codes; `sem-08`, `sem-09` exit 3 under `validate` and 0 under `inspect`; G-2 holds everywhere |
| 6 · `json` | Envelope frozen at `contractVersion 0.1.0`: expected envelopes authored from the stage 1–5 expectations and reviewed, never generated by accepting parser output; §7 T7 passes; G-3 shows every non-fatal code exercised |
| 7 · `cli` | `inspect` end-to-end on `fmt-01`; stdout is JSON only, stderr carries prose; exit codes 0/1/2/3 asserted; `imm-01` covers every shipped command |

Stage 1 gates the others only in the sense that the fixtures must exist; real exports do not gate
entry (§3.8). No stage may pass its fixtures by adding a temporary silent skip — G-1 is precisely
the check that would catch it.

---

## 15. Gaps found while writing this strategy

These are decisions the taxonomy or the architecture does not yet answer. They are **not**
resolved here; the listed fixtures assert the structural behaviour and leave the diagnostic
assertion until Phase 2 owns the decision.

| ID | Gap | Affected fixtures | Interim assertion |
|---|---|---|---|
| G1 | Defaulted values (`UsingCommonColumns`) are supposed to emit an `info` diagnostic (`architecture.md` §4.2) but no code exists for it | `sem-07` | Assert `origin === "defaulted"` and value `1`; no code assertion |
| G2 | Case-insensitive uniqueness of page, domain and common-column names has no code (`V_DUPLICATE_OBJECT_NAME` is `PName`-only) | none yet | Deferred; add a fixture once a code exists |
| G3 | Mixed line endings have no code, and the format defines none (U4) | `hst-05` | Assert **no** diagnostic; a new code would be a taxonomy change |
| G4 | **Closed (stage 6):** `E_TRUNCATED_INPUT` needed an injectable reader; the seam now exists — `FileSystem`/`SourceHandle` in `src/io/fs.ts`, injected through `ReadOptions.fileSystem` and `LoadOptions.fileSystem` | `res-02` | The mechanism is tested twice: `tests/io.test.ts` "reports a short read as E_TRUNCATED_INPUT, the code res-02 expects" (fake handle, checked against the `res-02` catalog row) and `tests/json-contract.test.ts` "reports `truncated` only for a physical short read" (envelope-level). `res-02` itself stays `injected` because a short read has no committed bytes to stage, not because the seam is hypothetical |

| TBD | Point | Effect on tests |
|---|---|---|
| TBD-T1 | Coverage percentage gate | Reported only in v1 |
| TBD-T2 | When guard tests G-4/G-5 become lint rules | Requires a linter decision |
| TBD-T3 | macOS / other runners | Not a target in v1 |
| TBD-O2 | Streaming threshold | Small caps are exercised against real files: `tests/io.test.ts` "accepts exactly maxBytes and rejects maxBytes + 1" (1024- and 1025-byte files under a 1024-byte cap — the first accepted and read, the second refused with `E_LIMIT_BYTES`) and `tests/decode.test.ts` "res-01: a read stopped by the cap is E_LIMIT_BYTES" (generated bytes written to a real file, a 4 KiB cap). Neither reaches the default: the 64 MiB boundary is **unverified**, because `res-03` only *builds* its `res-03-max-bytes.a5er` member in memory and asserts its length — 64 MiB + 1 is generated, never read — while its two other members are read at their own, far smaller sizes. Building a breach is not exercising one. The threshold stays undecided |
| TBD-O3 | Final limit defaults | Setting the defaults, carrying them and projecting them are three different assertions, in three different places. **A — `tests/io.test.ts` "defaults to the documented values"** is the config test previously claimed absent: `DEFAULT_LIMITS` is exactly `maxBytes` = 64 × 1024 × 1024, `maxLines` = 2,000,000 and `maxLineLength` = 4 × 1024 × 1024, and a bare `withLimits()` call equals `DEFAULT_LIMITS`. **B — `tests/decode.test.ts` "carries the documented defaults when no override is given"** loads with no override at all and checks `LoadOutcome.limits` field by field against those same three numbers; the three-field default contract is A's and B's, never the envelope's. **C — `tests/json-contract.test.ts`** covers projection: the default read and explicit single-field and full overrides ("reports the read's own maxBytes for defaults, each single field and a full override"), an omitted context that still reports the effective `maxBytes` ("reports the maxBytes the read actually applied, with no context at all", "reports the cap the read applied, and refuses a context that states another"), a matching context accepted whatever object states it ("compares the three numbers numerically, whatever object states them"), a mismatch thrown on either arm ("throws for any single disagreeing field, on the success and the failure arm"), and the `truncated` contract ("reports `truncated` only for a physical short read", "never infers `truncated` from the numbers"). JSON states exactly two things here — `maxBytes` and `truncated` — and never `maxLines` or `maxLineLength`. **The 44 goldens** pin the default CLI path's JSON and so only those same two fields (every one carries `{"maxBytes": 67108864, "truncated": false}`); they do not pin the three-number defaults, which live in A and B. Provenance is resolved and no longer caller-supplied: `input.load.limits` is the effective-Limits authority and the envelope derives `maxBytes` from it, while `SerializeContext.limits` is an optional match check, never a source — omitted it asserts nothing and declares no defaults, specified all three numbers are compared and a mismatch throws as a caller defect, never as an `E_*` diagnostic; `truncated` derives from `E_TRUNCATED_INPUT` and nothing else. **Still open:** the final judgement on the defaults (asserted, not decided here), evidence at the 64 MiB default boundary (unverified, TBD-O2), and the F-4 resource risk in [issue #27](https://github.com/j1nn0/a5er-cli/issues/27) |
| TBD-O6 | `--ast` flag | AST assertions go through the library API, not the CLI |

---

## 16. Non-goals

- Coverage percentages as a merge gate (G-1..G-9 carry the load instead).
- Performance benchmarks, memory profiling, or comparisons with the evaluated parsers.
- Fixtures derived from real exports; the repository holds synthetic data only.
- Testing DDL generation, drawing, or constraint-name templates (they are not modelled: D7, F9).
- Mutation testing, contract testing against a running service, or browser/E2E testing.
- Testing the npm packaging or publish path before the package is taken off `private: true`.
