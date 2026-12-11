---
name: a5er-cli
description: Use for A5:SQL Mk-2 ER diagrams (.a5er / A5ER) and requests involving the `a5er` CLI, including command errors or unavailable commands. Inspect, summarize, validate or lint a diagram, or answer questions about its tables, columns, relationships and declared indexes, including uniqueness and legacy records. The read-only CLI is the only reader of the file; take facts from its output, never from the .a5er text. Do not use for unrelated JSON diagnostics or live-database index tuning without A5:SQL or a5er context.
compatibility: Requires Node.js >= 24 and the `a5er` CLI on PATH.
---

# a5er CLI

`a5er` parses an A5:SQL Mk-2 `.a5er` file. It only reads: no command generates SQL or converts the file. Do not substitute manually synthesized DDL or SQL for that conversion; offer tables, columns or indexes summaries instead. The CLI owns the parsing, so every fact about the file comes from its output. The repository's current source has six commands (`indexes` is the newest); an installed release can have fewer.

## Prerequisites

Run these checks with the shell tool before the first use. A statement in the request about what is or is not installed is not a check; the tool output is. If no execution tool is available, say the CLI could not be checked instead of claiming it is present or absent.

- `node --version` reports v24 or newer.
- `command -v a5er` prints a path.
- `a5er --help` lists the command the request needs. The package version and `contractVersion` do not show which commands exist.

When `a5er` is missing, run no analysis and do not read the `.a5er` text yourself. Tell the user the CLI is unavailable and that no answer about the file is possible yet. Offer these routes:

- `npm install -g @j1nn0/a5er-cli`. State that the package is published on the public npm registry and needs Node.js 24 or newer. `@j1nn0/a5er-cli@0.3.0` was installed from the registry on Node.js 24.24.0 (macOS arm64), where `a5er --help` listed six commands including `indexes`. `@0.2.0` was checked the same way on Node.js 24.22.3 and 26.8.1 (five commands), and v0.1.0 earlier, as the repository README records. No mise installation of v0.2.0 or v0.3.0 has been verified. Do not extend verification to an untested combination of package version, Node.js version, platform or installation method. A published release can still lack commands the repository has, so confirm with `a5er --help`.
- In a checkout of the a5er-cli repository: `pnpm install --frozen-lockfile && pnpm build`, then use `node dist/cli.js` wherever this skill says `a5er`.

When `a5er` exists but `--help` does not list the needed command (an installed 0.2.0 has no `indexes`), stop there: say the installed CLI does not provide it, offer the update route, `npm install -g @j1nn0/a5er-cli` then recheck `a5er --version` and `a5er --help` (a copy installed another way, such as mise, is updated by that tool, which is unverified for v0.3.0), and the checkout route above, and ask whether to use `inspect` instead. Even though `inspect` could answer, do not run it or any other command in its place, and read no `.a5er` text, until the user says so.

## Choose the command

| Request                               | Command                   |
| ------------------------------------- | ------------------------- |
| Overall schema analysis               | `inspect <file>`          |
| Validation and diagnostics            | `validate <file>`         |
| List tables and views                 | `tables <file>`           |
| Columns of one entity or view         | `columns <file> <name>`   |
| Relationships and their endpoints     | `relations <file>`        |
| Index declarations, all or one entity | `indexes <file> [<name>]` |

Prefer `indexes` for index-declaration-focused requests; use `inspect` for whole-schema analysis or when explicitly requested, and the corresponding command for information `indexes` does not cover (such as primary keys). `columns` takes the exact, case-sensitive physical name of one entity or view; `indexes` takes an optional name of one entity, and without it lists the whole diagram. Quote the name operand: it is compared as written, minus the file's own surrounding quotes. `inspect` and `validate` print JSON only. `tables`, `columns`, `relations` and `indexes` print text by default: pass `--format json` whenever the output is read programmatically, and never parse their text as JSON.

## Run

Run, report the CLI exit code and, only when a complete envelope was parsed, its `status`; extract fields in one block. The subshell keeps the exit code and its `trap` deletes the temp directory (outside any repository) when the block ends, so the output never lingers. Put every extraction you need inside the block and limit it to the question. Never pipe the CLI into `head` or another command: the pipeline's exit status can replace the CLI's. Put the real command on the `a5er` line (for example `a5er tables --format json "$file"` or `a5er indexes --format json "$file" "$name"`).

```sh
file=tests/fixtures/synthetic/fmt-01-baseline.a5er   # replace with the path to read
(
  tmp=$(mktemp -d) || { echo "setup failed: no temp directory" >&2; exit 99; }
  trap 'rm -rf "$tmp"' EXIT
  a5er validate "$file" >"$tmp/out.json" 2>"$tmp/err.txt"; code=$?
  echo "exit=$code"; cat "$tmp/err.txt"
  case $code in 0|1|3)
    node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
console.log(j.status,"unsupported="+j.unsupported.length,JSON.stringify(j.completeness));
j.unsupported.forEach((u,i)=>console.log("unsupported",JSON.stringify({index:i,kind:u.kind,key:u.key,sectionHeader:u.sectionHeader})));
for(const d of j.diagnostics){console.log(d.severity,d.code,d.span?"line "+d.span.startLine:"");
if(d.code==="E_LIMIT_BUDGET"&&d.details){const {counter,observed,ceiling}=d.details;console.log("budget",JSON.stringify({counter,observed,ceiling}));}}' "$tmp/out.json" || { echo "extraction failed" >&2; exit 98; };;
  esac
  exit "$code"
)
```

A complete stdout document is one JSON line. stderr is prose, one line per `fatal` or `error` diagnostic. A tiny file already yields tens of KB of `inspect` JSON, so extract fields instead of printing it. The `case` parses only after exit 0, 1 or 3; exit 2 and 4 leave stdout empty, while 70 and 74 may leave it incomplete. Never parse truncated output or invent a status. Exit 99 (no temp directory, no CLI ran) and exit 98 (the Node.js extraction failed, so no extracted output can be trusted) are this block's own codes, not CLI codes.

For `tables`, `columns`, `relations` or `indexes` with `--format json`, insert the lines below inside the `node -e` argument: start a new line after the closing `}` of the diagnostics loop and before the closing single quote `'`. They contain no single quote, so they fit the surrounding shell quoting as they are. Limit the extraction to the question; the full listing below prints each row as JSON, minus `span`.

```text
const r=j.result,omit=(k,v)=>k==="span"?undefined:v;
if(r===null)console.log("no result: status="+j.status);
else if(Array.isArray(r)){console.log("relations="+r.length);r.forEach(x=>console.log(JSON.stringify(x)));}
else if(r.tables){const{tables,...rest}=r;console.log(JSON.stringify(rest));tables.forEach(x=>console.log(JSON.stringify(x,omit)));}
else if(r.entities){const v=x=>x&&x.value;
console.log("selection="+JSON.stringify(r.selection),"objects="+JSON.stringify(r.objects),"summary="+JSON.stringify(r.summary));
for(const e of r.entities){const i=e.indexes;
console.log("entity",JSON.stringify({objectIndex:e.objectIndex,pname:e.pname,primarySource:i.primarySource,canonical:i.canonical.length,legacy:i.legacy.length,legacyOptions:i.legacyOptions.length}));
for(const k of["canonical","legacy","legacyOptions"])for(const x of i[k])console.log(" "+k,JSON.stringify({line:x.span.keyLine,role:x.role,shape:x.shape,name:v(x.name),uniqueness:v(x.uniqueness),uniquenessToken:x.uniquenessToken,columns:x.columns&&x.columns.map(v),elementsSeen:x.elementsSeen}));}}
else console.log(JSON.stringify(r,omit));
```

The `indexes` branch prints `selection`, `objects` and `summary` once, then per entity its record counts and `primarySource`, and one line per record (`null` means the file's flag or name was unknown, an absent field means the spelling has none). `role` `primary` labels the profile's preferred spelling and is not a database primary key. The branch leaves out `raw`, `option` and `payload`; extract one of them only when the question needs it, and never quote them otherwise. For a large diagram, name the entity instead of listing every one.

## Exit codes

| Exit | Meaning                                                                                    |
| ---- | ------------------------------------------------------------------------------------------ |
| 0    | Read was not fatal (`ok` or `degraded`), and for `validate` no `error` diagnostic          |
| 1    | Failed envelope: no schema could be read (`fatal` diagnostic)                              |
| 2    | Command-line misuse: stdout is empty, stderr names the mistake                             |
| 3    | `validate` only: at least one `error` diagnostic                                           |
| 4    | `columns`, `indexes`: the name selects no single object the command answers; stdout empty  |
| 70   | `tables`, `columns`, `relations`, `indexes`: output generation failed; stdout incomplete   |
| 74   | `tables`, `columns`, `relations`, `indexes`: stdout write failed; stdout may be incomplete |

Only `validate` exits 3; an `error` diagnostic under another command leaves the read exit code at 0. Exit 2 means fix the invocation (operand count, option) and rerun. Exit 4 is a selection failure with empty stdout, never an empty answer: an `indexes` entity with no index records exits 0 with a document. For exit 70 or 74, report the failure and stderr; never parse or trust incomplete stdout. A confirmed `EPIPE` keeps the read exit code, not necessarily 0; a non-`EPIPE` write failure or clean early close exits 74. The first confirmed terminal stdout state wins; 74 outranks 70 in exit selection without overturning an already settled stdout state. A reader disconnect alone never guarantees exit 0, and exit 0 never guarantees full delivery.

## Read the envelope in this order

All six commands share ten top-level keys: `contractVersion`, `tool`, `command`, `status`, `source`, `limits`, a payload, `unsupported`, `diagnostics`, `completeness`. The payload is `schema` for `inspect` and `validate`, and `result` for `tables`, `columns`, `relations` and `indexes`. The two are different shapes: read the one the command produces and never substitute the other.

1. **`status`**
   - `ok`: the schema parsed.
   - `degraded`: the schema parsed with warnings or errors. Name each diagnostic code in the answer, and treat values at an affected `span` as suspect. A warning alone yields `degraded`, exit 0 and an empty stderr.
   - `failed`: `source` and the payload are `null`. Report `diagnostics[0].code` and `message` (for example `E_IO`, `E_EMPTY_INPUT`, `E_UNRECOGNIZED_DOCUMENT`, `E_NOT_A_FILE`, `E_LIMIT_BUDGET`) and answer nothing about the file's content. `E_LIMIT_BUDGET` is a resource-admission refusal, not a damaged file: any command can hit it. stderr is the fixed line `a5er: fatal: E_LIMIT_BUDGET: The input would need more work than the processing budget allows`; the JSON diagnostic `details` holds the counter, observed figure and ceiling, which the block extracts. Text stdout uses its failure framing. Report the available figures, and never read the raw `.a5er`, split it or write a parser to get round the refusal.
2. **`unsupported`** and **`completeness`**: `ok` can coexist with a non-empty `unsupported` list. Those items (for example kinds `unknown-key`, `unknown-section`, `subtype-membership`, `multiline-value`) are kept verbatim and not interpreted. State how many there are and report each item's `kind`, `key` and `sectionHeader` provenance: the block prints `{index,kind,key,sectionHeader}` as JSON in array order with duplicates kept, and `key` is `null` when the file gave none. `raw` is never printed. `completeness.sections`, `.keys` and `.lines` give parsed, preserved-raw and unknown counts, and `dropped` above 0 means lines went unaccounted: say so.
3. **`diagnostics`**: the array is in source-line order (file-level findings first, `span` is `null`), with ties broken by stage and then code. Severity does not drive the order. Report `code`, `severity` and line (`span.startLine`). Leading your report with the `fatal` and `error` entries is a reporting choice; keep the envelope's order when quoting positions.
4. **The payload**: `schema` below for `inspect` and `validate`; `result` in the next four sections.

### `schema` (`inspect`, `validate`)

`objects[]`, `relations`, `pages`, `pageReferences`, `domains`, `domainReferences`, `commonFields`, `manager`.

- Every object has `kind` (`entity`, `view` or `subtype`), `pname`, `lname` and `comment`; each is `{value, origin, raw, span}` or `null`. Read `.value`. `origin` is `declared` or `defaulted`; a value the tool computed (the entity `primaryKey`) is `inferred`.
- `entity` adds `fields[]` (`logicalName`, `physicalName`, `dataType`, `notNull`, `keyOrder`, ...), `indexes`, `primaryKey` and `effectiveColumns`. Only entities carry `fields[]`.
- `view` adds `query`, `queryRaw`, `lnameByComment` and `effectiveColumns`. A view stores no columns; its `info` diagnostic `V_VIEW_COLUMNS_UNKNOWN` says so.
- `subtype` adds `sharedMode`, `completeCategory`, `zOrder` and `membership`, which is always `{status: "unsupported", reason: "no-membership-key-in-v2.21"}`. No member list exists, so no entity can be named as belonging to a subtype. The same fact appears in `unsupported` (`kind` `subtype-membership`) with the `info` diagnostic `V_UNSUPPORTED_SUBTYPE_MEMBERSHIP`.

Answer only from what the envelope parsed, and label anything in `unsupported` as present in the file but not interpreted.

### `result` of `tables`

`objects` (count), `tables[]` and `omitted.subtypes` (`count`, `sectionIndexes`). Each table has `objectIndex`, `sectionIndex`, `span`, `kind` (`entity` or `view`), `pname`, `lname` (strings, or `null` when the file gave no name; never an empty string or a placeholder) and `columns`: `status` (`complete`, `partial` or `unknown`), `reason`, and the counts `declared`, `common`, `effective`, `collisions`. A count is `null` when `partial` or `unknown`, never `0`. Subtypes are counted in `omitted.subtypes` and never listed, so `objectIndex` can have gaps. Two objects with one `pname` stay two rows.

### `result` of `columns`

The object is selected by exact physical name: `kind`, `sectionIndex`, `span`, `pname`, `lname` and `columns`.

- Exit 4 is a selection failure, not an empty column list: the name matched no entity or view, matched more than one object, or matched a subtype (stderr says which). Stop there: report the failure, give no column facts, and offer to look up the exact physical name with `tables` before rerunning.
- `columns.status` `complete`: `columns` (effective list), `declared`, `common`, `collisions` and `usingCommonColumns`. Each column has `pname`, `logicalName`, `source` (`declared` or `common`), `span` and `collision`.
- `partial` (entity): the declared columns are listed, but the common-column contribution cannot be determined (`reason` `using-common-columns-unrecognised`, `unknown` `common-fields-not-enumerated`). Report the list as the known columns only and invent no common ones. `collision` flags among declared columns can still be true. `partial` does not always come with a diagnostic, so read `columns.status`, not `diagnostics`.
- `unknown` (view): `reason` `view-columns-not-stored` or `view-columns-named-from-query`, and no column list. Say the columns are unknown.

### `result` of `relations`

An array of rows in file order (`[]` is a complete answer, never exit 4). Each has `sectionIndex`, `sectionHeader`, `pname`, `from` and `to`, `fields1Count`, `fields2Count`, `relationType1`, `relationType2`, `cardinarity1`, `cardinarity2` and `columnsAligned`.

- An endpoint (`from`, `to`) has `declared`, `status`, `candidates` and `resolvedEntity`. `status` is `resolved` (`candidates` 1), `dangling` (`candidates` 0, the entity is not declared) or `ambiguous` (`candidates` above 1: several entities share that name). `ambiguous` may appear with no diagnostic of its own, so read the endpoint, not `diagnostics`.
- `from`/`to` `null` means the section does not declare that endpoint at all; it is not `dangling`.
- `fields1Count` and `fields2Count` count declared slots, empty slots included; `null` means the file carries no such list, which is not `0`.
- `columnsAligned` `true` means only that the two slot counts agree. It does not show that the referenced columns or entities exist or are valid. `null` means a side is absent.

### `result` of `indexes`

`selection`, `objects`, `entities` and `summary`. Report only the index declarations the file contains. Never say that an index exists in a database, and never present query speed, redundancy or missing indexes as a finding: the file cannot show them. Add general database knowledge only if asked, labelled as general and unconfirmed by the file. Infer no constraint enforcement or business purpose from names, flags or options.

- **Scope.** `selection` is `null` for the whole diagram, else `{name, sectionIndex}` of the matched entity. `objects` counts `entity`, `view` and `subtype` for the whole file and `summary` counts only the listed entities; selecting one entity narrows `entities` and `summary`, never `objects`, `status`, `diagnostics`, `unsupported` or `completeness`.
- **Operand.** The name is an exact, case-sensitive physical name of an entity. Views and subtypes are not listed or selectable; index-style keys in them never become entity index records, and out-of-scope keys are preserved as unsupported. An absent operand lists everything; `""` matches declared-empty names across all object kinds and succeeds only for exactly one match that is an entity. An undeclared, null `pname` does not match `""`; otherwise selection fails with exit 4 and empty stdout.
- **Exit 4** (stdout empty): no object has the name, more than one does (an entity and a view sharing a name are two), or it is a view or subtype. Keep the real stderr in the run record, but explain a view or subtype in the user-facing answer as ineligible because it is not an entity; do not repeat stderr wording as a claim that its source has no index-style keys. Never retry another spelling or case; offer `tables` to find the exact name and kind. For a same-name pair, the whole-diagram listing still reports the entity by `pname` and `sectionIndex`. An entity with no index records is different: exit 0, three empty arrays, say it declares none.
- **Records.** `entities[].indexes` keeps three arrays apart, each in file order and never merged or de-duplicated: `canonical` (`IndexInfo`, the documented spelling), `legacy` (`Index`) and `legacyOptions` (`IndexOption`), plus `primarySource`. Text output interleaves them by key line instead, so never pair positions across the two formats. Entities are listed in file order and `objectIndex` matches `inspect`'s `schema.objects`, views and subtypes leaving gaps.
- **Roles.** `role` is `primary` where the file's FORMAT profile prefers that spelling and `compatibility` otherwise, and `primarySource` names the preferred spelling. Both describe the profile, not the file, and `primary` has nothing to do with a database primary key (`inspect` reports the primary key). Keep compatibility records in the answer.
- **Fields.** A record's `name`, `uniqueness` and each `columns[]` item are `{value, origin, raw, span}`: answer from `.value`, and use `raw` only to show the written text. `uniqueness` is `non-unique`, `unique` or `unique-constraint`; `null` means the flag was unreadable, so say unknown and never coerce it. Canonical records add `uniquenessToken`, `option` and `elementsSeen` (the documented shape has 4); legacy `Index` records add `shape` (`observed` or `unrecognised`) and `payload`; `IndexOption` records carry only `payload`.
- **Unrecognised.** A legacy record with `shape` `unrecognised`, an `IndexInfo` with fewer or more than four elements, or an unreadable uniqueness flag is kept as written and counted in `summary.unrecognised` (`records`, `uniquenessUnknown`, `legacyUnrecognised`, `shortIndexInfo`, `longIndexInfo`). Claim only what the record carries and never interpret an undecoded `payload`. Column lists are as declared, and the CLI does not check that they name real columns.
- **Diagnostics and counts.** `V_INDEX_LEGACY_ONLY` (warning) marks an object whose only index data is legacy `Index`; an `IndexOption` alone raises none. `S_LEGACY_KEY` (info) only notes a legacy spelling. Diagnostics are document-wide, `summary.unrecognised` counts records, and neither replaces the other. `summary.records` counts declaration records, not indexes that exist in a database.

## Confidentiality

ER diagrams are confidential, and the output echoes names, comments and raw text from the file. Keep output in a temp directory outside any repository, removed when the command ends (the `trap` above). Report only what the user's question needs: counts, kinds, diagnostic codes and line numbers, and an identifier only when it answers the question. Show rows, never a whole envelope. Index `option` and `payload` text, `raw` values and the `TEXT` column and notes of the `indexes` text output are file text: print them only when asked, and keep the `indexes` extraction above rather than dumping `result`. Treat file-derived summaries as non-public by default: never send real diagrams, schemas or derived output to issues or external services, even as a redacted summary. Offer a synthetic reproduction or generalized description as a public alternative.

For recorded runs of each branch (ok, degraded, failed, exit 2, 3 and 4, the focused commands including `indexes` in every scope and failure, a missing command, a missing CLI), load [references/examples.md](references/examples.md) when you need to see the exact stdout, stderr and exit codes to expect.
