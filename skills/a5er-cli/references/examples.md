# Recorded runs

Every case below ran the run block from SKILL.md, unchanged except for the `file=` line and the subcommand shown with it. The text output is verbatim except that trailing spaces are trimmed. Run from the repository root. Fixture paths exist only in a checkout of the a5er-cli repository. The block's own exit status equals the CLI's. For each case naming a `fixture`, before running its command execute `stage_dir=$(mktemp -d) || exit 99; cp "$fixture" "$stage_dir/input.a5er" || exit 99; file="$stage_dir/input.a5er"`. Afterwards run `rm -rf "$stage_dir"`. Never pass the committed fixture as input.

The cases down to "exit 2: unsupported --format value" are historical: they ran with CLI version 0.1.2 as published, which has only `inspect` and `validate` (its usage text lists just those two), and with the earlier form of the block, which skipped extraction only after exit 2 and used `exit 70` for a failed `mktemp`. Their stdout, stderr and exit codes are unchanged by the later block. The cases under "Focused commands" were recorded afterwards with the repository build at commit `650cfb4`, using the block as it was then. The section "indexes (package 0.3.0, measured)" at the end was recorded with the 0.3.0 build and the current block; it is the only section measured with 0.3.0.

## ok, nothing unsupported (inspect)

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er inspect "$file"
```

```text
exit=0
ok unsupported=0 {"sections":{"total":5,"parsed":5,"preservedRaw":0,"unknown":0},"keys":{"total":25,"parsed":25,"preservedRaw":0},"lines":{"total":37,"accounted":37,"dropped":0},"dropped":0}
info V_VIEW_COLUMNS_UNKNOWN line 35
(block exit status: 0)
```

## ok, with unsupported constructs (inspect)

```sh
fixture=tests/fixtures/synthetic/txt-04-unknown-section-key.a5er
# subcommand line in the block: a5er inspect "$file"
```

```text
exit=0
ok unsupported=4 {"sections":{"total":3,"parsed":2,"preservedRaw":1,"unknown":1},"keys":{"total":6,"parsed":3,"preservedRaw":3},"lines":{"total":13,"accounted":13,"dropped":0},"dropped":0}
unsupported {"index":0,"kind":"unknown-key","key":"MysteryKey"}
unsupported {"index":1,"kind":"unknown-key","key":"SecondMystery"}
unsupported {"index":2,"kind":"unknown-section","key":null}
unsupported {"index":3,"kind":"unknown-key","key":"Note"}
info S_UNKNOWN_KEY line 5
info S_UNKNOWN_KEY line 6
info S_UNKNOWN_SECTION line 9
(block exit status: 0)
```

## ok, subtype membership unsupported (inspect)

```sh
fixture=tests/fixtures/synthetic/sem-05-subtype.a5er
# subcommand line in the block: a5er inspect "$file"
```

```text
exit=0
ok unsupported=1 {"sections":{"total":3,"parsed":3,"preservedRaw":0,"unknown":0},"keys":{"total":9,"parsed":9,"preservedRaw":0},"lines":{"total":16,"accounted":16,"dropped":0},"dropped":0}
unsupported {"index":0,"kind":"subtype-membership","key":null}
info V_UNSUPPORTED_SUBTYPE_MEMBERSHIP line 12
(block exit status: 0)
```

## degraded, warnings only (validate, exit 0)

```sh
fixture=tests/fixtures/synthetic/sem-01-dangling-refs.a5er
# subcommand line in the block: a5er validate "$file"
```

```text
exit=0
degraded unsupported=0 {"sections":{"total":3,"parsed":3,"preservedRaw":0,"unknown":0},"keys":{"total":14,"parsed":14,"preservedRaw":0},"lines":{"total":21,"accounted":21,"dropped":0},"dropped":0}
warning V_DANGLING_ENTITY line 14
warning V_DANGLING_COLUMN line 16
warning V_DANGLING_PAGE line 21
(block exit status: 0)
```

## degraded, error diagnostic (validate, exit 3)

```sh
fixture=tests/fixtures/synthetic/sem-08-duplicate-pname.a5er
# subcommand line in the block: a5er validate "$file"
```

```text
exit=3
a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 12)
degraded unsupported=0 {"sections":{"total":3,"parsed":3,"preservedRaw":0,"unknown":0},"keys":{"total":7,"parsed":7,"preservedRaw":0},"lines":{"total":14,"accounted":14,"dropped":0},"dropped":0}
error V_DUPLICATE_OBJECT_NAME line 12
info V_VIEW_COLUMNS_UNKNOWN line 12
(block exit status: 3)
```

## same file under inspect: error diagnostic, exit 0

```sh
fixture=tests/fixtures/synthetic/sem-08-duplicate-pname.a5er
# subcommand line in the block: a5er inspect "$file"
```

```text
exit=0
a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 12)
degraded unsupported=0 {"sections":{"total":3,"parsed":3,"preservedRaw":0,"unknown":0},"keys":{"total":7,"parsed":7,"preservedRaw":0},"lines":{"total":14,"accounted":14,"dropped":0},"dropped":0}
error V_DUPLICATE_OBJECT_NAME line 12
info V_VIEW_COLUMNS_UNKNOWN line 12
(block exit status: 0)
```

## diagnostics are in line order, not severity order (inspect)

```sh
fixture=tests/fixtures/synthetic/val-08-continuation-line.a5er
# subcommand line in the block: a5er inspect "$file"
```

```text
exit=0
degraded unsupported=1 {"sections":{"total":2,"parsed":2,"preservedRaw":0,"unknown":0},"keys":{"total":4,"parsed":4,"preservedRaw":0},"lines":{"total":10,"accounted":10,"dropped":0},"dropped":0}
unsupported {"index":0,"kind":"multiline-value","key":null}
info V_VIEW_COLUMNS_UNKNOWN line 7
warning S_MALFORMED_LINE line 9
(block exit status: 0)
```

## failed envelope: unreadable path (inspect, exit 1)

```sh
file=/nonexistent/does-not-exist.a5er
# subcommand line in the block: a5er inspect "$file"
```

```text
exit=1
a5er: fatal: E_IO: The input could not be read
failed unsupported=0 null
fatal E_IO
(block exit status: 1)
```

## exit 2: missing operand

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er inspect
```

```text
exit=2
a5er: missing the file operand for inspect

Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er --help | --version
Run 'a5er --help' for details.
(block exit status: 2)
```

## exit 2: unsupported --format value

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er inspect --format yaml "$file"
```

```text
exit=2
a5er: unsupported --format value "yaml"; only json is supported

Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er --help | --version
Run 'a5er --help' for details.
(block exit status: 2)
```

## Focused commands (repository build, commit 650cfb4)

`a5er --version` prints `0.1.2` on this build too, the same string as the published package, so the version does not show which commands exist. The `tables`, `columns` and `relations` cases below use `--format json` and add the payload line from SKILL.md after the diagnostics loop (it drops `span`).

### tables --format json

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er tables --format json "$file"
```

```text
exit=0
ok unsupported=0 {"sections":{"total":5,"parsed":5,"preservedRaw":0,"unknown":0},"keys":{"total":25,"parsed":25,"preservedRaw":0},"lines":{"total":37,"accounted":37,"dropped":0},"dropped":0}
info V_VIEW_COLUMNS_UNKNOWN line 35
{"objects":3,"omitted":{"subtypes":{"count":0,"sectionIndexes":[]}}}
{"objectIndex":0,"sectionIndex":2,"kind":"entity","pname":"users","lname":"ユーザー","columns":{"status":"complete","reason":null,"declared":2,"common":0,"effective":2,"collisions":0}}
{"objectIndex":1,"sectionIndex":3,"kind":"entity","pname":"orders","lname":null,"columns":{"status":"complete","reason":null,"declared":2,"common":0,"effective":2,"collisions":0}}
{"objectIndex":2,"sectionIndex":5,"kind":"view","pname":"active_users","lname":null,"columns":{"status":"unknown","reason":"view-columns-not-stored","declared":null,"common":null,"effective":null,"collisions":null}}
(block exit status: 0)
```

The view's counts are `null`, not `0`: its columns are unknown.

### columns --format json: an entity

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er columns --format json "$file" users
```

```text
exit=0
ok unsupported=0 {"sections":{"total":5,"parsed":5,"preservedRaw":0,"unknown":0},"keys":{"total":25,"parsed":25,"preservedRaw":0},"lines":{"total":37,"accounted":37,"dropped":0},"dropped":0}
info V_VIEW_COLUMNS_UNKNOWN line 35
{"kind":"entity","sectionIndex":2,"pname":"users","lname":"ユーザー","columns":{"status":"complete","columns":[{"pname":"id","logicalName":"ユーザーID","source":"declared","collision":false},{"pname":"email","logicalName":"メール","source":"declared","collision":false}],"declared":[{"pname":"id","logicalName":"ユーザーID","source":"declared","collision":false},{"pname":"email","logicalName":"メール","source":"declared","collision":false}],"common":[],"collisions":[],"usingCommonColumns":{"value":1,"origin":"defaulted","raw":"","token":"absent"}}}
(block exit status: 0)
```

### columns --format json: a view, unknown columns

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er columns --format json "$file" active_users
```

```text
exit=0
ok unsupported=0 {"sections":{"total":5,"parsed":5,"preservedRaw":0,"unknown":0},"keys":{"total":25,"parsed":25,"preservedRaw":0},"lines":{"total":37,"accounted":37,"dropped":0},"dropped":0}
info V_VIEW_COLUMNS_UNKNOWN line 35
{"kind":"view","sectionIndex":5,"pname":"active_users","lname":null,"columns":{"status":"unknown","reason":"view-columns-not-stored"}}
(block exit status: 0)
```

There is no column list to report, and none is invented.

### columns: selection failure (exit 4)

```sh
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# subcommand line in the block: a5er columns --format json "$file" nosuch
```

```text
exit=4
a5er: error: no object is named "nosuch"
(block exit status: 4)
```

stdout is empty and the extraction is skipped. This is not an empty column list.

### relations --format json: a dangling endpoint

```sh
fixture=tests/fixtures/synthetic/sem-01-dangling-refs.a5er
# subcommand line in the block: a5er relations --format json "$file"
```

```text
exit=0
degraded unsupported=0 {"sections":{"total":3,"parsed":3,"preservedRaw":0,"unknown":0},"keys":{"total":14,"parsed":14,"preservedRaw":0},"lines":{"total":21,"accounted":21,"dropped":0},"dropped":0}
warning V_DANGLING_ENTITY line 14
warning V_DANGLING_COLUMN line 16
warning V_DANGLING_PAGE line 21
relations=1
{"sectionIndex":3,"sectionHeader":"[Relation]","pname":null,"from":{"declared":"orders","status":"resolved","candidates":1,"resolvedEntity":"orders"},"to":{"declared":"ghost_table","status":"dangling","candidates":0,"resolvedEntity":null},"fields1Count":1,"fields2Count":1,"relationType1":1,"relationType2":3,"cardinarity1":"Z","cardinarity2":"P","columnsAligned":true}
(block exit status: 0)
```

`columnsAligned` is `true` although `V_DANGLING_COLUMN` is reported: it compares slot counts only. Exit 0 and empty stderr go with `degraded` because every diagnostic is a warning.

### capability detection: the installed CLI lacks the command

Recorded with the published 0.1.2 package installed from npm into a temporary prefix and put first on `PATH`; run from the repository root. The request was to list the tables of the baseline fixture.

```sh
a5er --help | sed -n 3,7p
fixture=tests/fixtures/synthetic/fmt-01-baseline.a5er
# Stage the fixture as described above, then run:
a5er tables "$file"; echo "exit=$?"
```

```text
Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er --help
  a5er --version
a5er: unknown command "tables"

Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er --help | --version
Run 'a5er --help' for details.
exit=2
```

`--help` lacks `tables`, so the answer is that the installed CLI does not provide it, with the checkout route offered. The `.a5er` text is not read.

## missing CLI

Run in a shell where `a5er` is not on PATH (simulated by a subshell whose PATH is `/usr/bin:/bin`):

```sh
(PATH=/usr/bin:/bin; command -v a5er; echo "exit=$?")
```

```text
exit=1
```

## indexes (package 0.3.0, measured)

Every case in this section is a measured run of the repository build at commit `e06fd9c`: `a5er --version` printed `0.3.0`, on Node.js v24.24.0, macOS arm64. Each ran on a staged copy, the synthetic fixture copied byte-for-byte into a fresh temporary directory (the committed file is never the input). Each case's `fixture` names the source to stage as described above. The JSON cases ran the run block from SKILL.md with its `indexes` extraction lines inserted and only the subcommand line changed, so they print the extraction and not the envelope. The text cases show the exit code, stdout and stderr as three labelled parts. The fixtures are synthetic; a real diagram's output must not be recorded anywhere.

The budget refusal `E_LIMIT_BUDGET` for `indexes` (exactly one refusal at `indexColumnCountUpperBound` observed 100001 against the ceiling 100000; 100000 is admitted) is recorded by the repository's test T-39e and by `docs/calibration/indexes-budget-calibration.md`. It was not re-measured here, and no such file is staged.

The following is a synthetic JSON diagnostic, not another CLI run or a budget calibration. It demonstrates the same field-scoped diagnostic extraction as the run block; it exits 0 with empty stderr. For the actual refusal, stderr is the fixed line `a5er: fatal: E_LIMIT_BUDGET: The input would need more work than the processing budget allows`. Text stdout uses failure framing rather than structured JSON details.

```sh
printf '%s\n' '{"diagnostics":[{"severity":"fatal","code":"E_LIMIT_BUDGET","span":null,"details":{"counter":"indexColumnCountUpperBound","observed":100001,"ceiling":100000}}]}' |
  node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));
for(const d of j.diagnostics){console.log(d.severity,d.code,d.span?"line "+d.span.startLine:"");
if(d.code==="E_LIMIT_BUDGET"&&d.details){const {counter,observed,ceiling}=d.details;console.log("budget",JSON.stringify({counter,observed,ceiling}));}}'
```

```text
fatal E_LIMIT_BUDGET
budget {"counter":"indexColumnCountUpperBound","observed":100001,"ceiling":100000}
```

The CLI's verbatim omission notes in the text examples below describe the entity index listing, not every key in a view or subtype section. Index-style keys there are not entity index records; out-of-scope keys are preserved as unsupported.

### whole diagram: canonical records, one entity with none (exit 0)

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
# subcommand line in the block: a5er indexes --format json "$file"
```

```text
exit=0
ok unsupported=0 {"sections":{"total":7,"parsed":7,"preservedRaw":0,"unknown":0},"keys":{"total":33,"parsed":33,"preservedRaw":0},"lines":{"total":49,"accounted":49,"dropped":0},"dropped":0}
info V_VIEW_COLUMNS_UNKNOWN line 31
info V_VIEW_COLUMNS_UNKNOWN line 36
selection=null objects={"entity":3,"view":2,"subtype":0} summary={"entities":3,"withRecords":2,"withoutRecords":1,"withBothSources":0,"records":{"canonical":2,"legacy":0,"legacyOptions":0},"unrecognised":{"records":0,"uniquenessUnknown":0,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}
entity {"objectIndex":0,"pname":"users","primarySource":"canonical","canonical":1,"legacy":0,"legacyOptions":0}
 canonical {"line":14,"role":"primary","name":"users_ix1","uniqueness":"non-unique","uniquenessToken":"0","columns":["id"],"elementsSeen":4}
entity {"objectIndex":1,"pname":"orders","primarySource":"canonical","canonical":1,"legacy":0,"legacyOptions":0}
 canonical {"line":22,"role":"primary","name":"orders_ix1","uniqueness":"non-unique","uniquenessToken":"0","columns":["id"],"elementsSeen":4}
entity {"objectIndex":2,"pname":"audit_log","primarySource":"canonical","canonical":0,"legacy":0,"legacyOptions":0}
(block exit status: 0)
```

`audit_log` is listed with all counts 0 and no record lines: it declares no index record. The two views are counted in `objects` and never listed.

### one entity selected: composite columns, unique and unique-constraint (exit 0)

```sh
fixture=tests/fixtures/synthetic/val-02-index-multi-column.a5er
# subcommand line in the block: a5er indexes --format json "$file" users
```

```text
exit=0
ok unsupported=0 {"sections":{"total":2,"parsed":2,"preservedRaw":0,"unknown":0},"keys":{"total":7,"parsed":7,"preservedRaw":0},"lines":{"total":12,"accounted":12,"dropped":0},"dropped":0}
selection={"name":"users","sectionIndex":1} objects={"entity":1,"view":0,"subtype":0} summary={"entities":1,"withRecords":1,"withoutRecords":0,"withBothSources":0,"records":{"canonical":2,"legacy":0,"legacyOptions":0},"unrecognised":{"records":0,"uniquenessUnknown":0,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}
entity {"objectIndex":0,"pname":"users","primarySource":"canonical","canonical":2,"legacy":0,"legacyOptions":0}
 canonical {"line":7,"role":"primary","name":"users_ix1","uniqueness":"unique","uniquenessToken":"1","columns":["user_name","birthday"],"elementsSeen":4}
 canonical {"line":8,"role":"primary","name":"users_ix2","uniqueness":"unique-constraint","uniquenessToken":"2","columns":["user_name"],"elementsSeen":4}
(block exit status: 0)
```

`selection` echoes the operand with the section index, and `summary` counts the one listed entity. `users_ix1` lists two columns in declaration order. Uniqueness comes from the flag (`uniquenessToken` 1 and 2) and `elementsSeen` 4 is the documented shape; the names and flags prove nothing about a database.

### selected entity with no index records is a document, not a failure (exit 0)

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
# subcommand line in the block: a5er indexes --format json "$file" audit_log
```

```text
exit=0
ok unsupported=0 {"sections":{"total":7,"parsed":7,"preservedRaw":0,"unknown":0},"keys":{"total":33,"parsed":33,"preservedRaw":0},"lines":{"total":49,"accounted":49,"dropped":0},"dropped":0}
info V_VIEW_COLUMNS_UNKNOWN line 31
info V_VIEW_COLUMNS_UNKNOWN line 36
selection={"name":"audit_log","sectionIndex":4} objects={"entity":3,"view":2,"subtype":0} summary={"entities":1,"withRecords":0,"withoutRecords":1,"withBothSources":0,"records":{"canonical":0,"legacy":0,"legacyOptions":0},"unrecognised":{"records":0,"uniquenessUnknown":0,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}
entity {"objectIndex":2,"pname":"audit_log","primarySource":"canonical","canonical":0,"legacy":0,"legacyOptions":0}
(block exit status: 0)
```

Exit 0 and `withoutRecords` 1. Compare the exit 4 cases below, where the name selects nothing.

### legacy records under FORMAT 19, an IndexOption-only entity, an unknown flag (exit 0, degraded)

```sh
fixture=tests/fixtures/synthetic/idx-02-format19-legacy-option.a5er
# subcommand line in the block: a5er indexes --format json "$file"
```

```text
exit=0
degraded unsupported=0 {"sections":{"total":4,"parsed":4,"preservedRaw":0,"unknown":0},"keys":{"total":15,"parsed":15,"preservedRaw":0},"lines":{"total":27,"accounted":27,"dropped":0},"dropped":0}
info S_LEGACY_KEY line 10
warning V_INDEX_LEGACY_ONLY line 10
info S_LEGACY_KEY line 11
info S_LEGACY_KEY line 18
info S_LEGACY_KEY line 26
warning V_INDEX_LEGACY_ONLY line 26
selection=null objects={"entity":3,"view":0,"subtype":0} summary={"entities":3,"withRecords":3,"withoutRecords":0,"withBothSources":0,"records":{"canonical":0,"legacy":2,"legacyOptions":2},"unrecognised":{"records":1,"uniquenessUnknown":1,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}
entity {"objectIndex":0,"pname":"ent_a","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":1}
 legacy {"line":10,"role":"primary","shape":"observed","name":"ix1","uniqueness":"non-unique","columns":["c1"]}
 legacyOptions {"line":11,"role":"primary","shape":"undocumented"}
entity {"objectIndex":1,"pname":"ent_b","primarySource":"legacy","canonical":0,"legacy":0,"legacyOptions":1}
 legacyOptions {"line":18,"role":"primary","shape":"undocumented"}
entity {"objectIndex":2,"pname":"ent_c","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":26,"role":"primary","shape":"observed","name":"ix3","uniqueness":null,"columns":["a","b"]}
(block exit status: 0)
```

`primarySource` is `legacy` and the `role` of every record is `primary`, because the FORMAT profile prefers the legacy spelling. `ent_a` has an `Index` and an `IndexOption` as two separate records; `ent_b` has only an `IndexOption` and gets no `V_INDEX_LEGACY_ONLY`; `ent_c` has `uniqueness` `null`, so its flag is unknown, and `summary.unrecognised.uniquenessUnknown` counts it (see the summary line). The `IndexOption` records print no `name` or `uniqueness`; their payload is undocumented text and is left out of the extraction.

### legacy records under FORMAT 21: role compatibility (exit 0, degraded)

```sh
fixture=tests/fixtures/synthetic/sem-04-legacy-index-under-21.a5er
# subcommand line in the block: a5er indexes --format json "$file"
```

```text
exit=0
degraded unsupported=0 {"sections":{"total":2,"parsed":2,"preservedRaw":0,"unknown":0},"keys":{"total":7,"parsed":7,"preservedRaw":0},"lines":{"total":12,"accounted":12,"dropped":0},"dropped":0}
info S_LEGACY_KEY line 11
warning V_INDEX_LEGACY_ONLY line 11
selection=null objects={"entity":1,"view":0,"subtype":0} summary={"entities":1,"withRecords":1,"withoutRecords":0,"withBothSources":0,"records":{"canonical":0,"legacy":1,"legacyOptions":0},"unrecognised":{"records":0,"uniquenessUnknown":0,"legacyUnrecognised":0,"shortIndexInfo":0,"longIndexInfo":0}}
entity {"objectIndex":0,"pname":"legacy_orders_21","primarySource":"canonical","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":11,"role":"compatibility","shape":"observed","name":"legacy_ix1","uniqueness":"non-unique","columns":["user_id","created_at"]}
(block exit status: 0)
```

`primarySource` is `canonical` although the entity declares only a legacy `Index`, whose `role` is `compatibility`. The profile's preference is not a claim about the file; `V_INDEX_LEGACY_ONLY` is what says the entity has legacy index data only.

### canonical records the CLI keeps but does not repair (exit 0)

```sh
fixture=tests/fixtures/synthetic/idx-03-canonical-oddities.a5er
# subcommand line in the block: a5er indexes --format json "$file"
```

```text
exit=0
ok unsupported=0 {"sections":{"total":2,"parsed":2,"preservedRaw":0,"unknown":0},"keys":{"total":11,"parsed":11,"preservedRaw":0},"lines":{"total":16,"accounted":16,"dropped":0},"dropped":0}
selection=null objects={"entity":1,"view":0,"subtype":0} summary={"entities":1,"withRecords":1,"withoutRecords":0,"withBothSources":0,"records":{"canonical":6,"legacy":0,"legacyOptions":0},"unrecognised":{"records":4,"uniquenessUnknown":1,"legacyUnrecognised":0,"shortIndexInfo":3,"longIndexInfo":1}}
entity {"objectIndex":0,"pname":"t_odd","primarySource":"canonical","canonical":6,"legacy":0,"legacyOptions":0}
 canonical {"line":10,"role":"primary","name":"ix_two","uniqueness":"unique","uniquenessToken":"1","columns":[],"elementsSeen":2}
 canonical {"line":11,"role":"primary","name":"ix_five","uniqueness":"unique","uniquenessToken":"1","columns":["c1"],"elementsSeen":5}
 canonical {"line":12,"role":"primary","name":"ix","uniqueness":null,"uniquenessToken":null,"columns":[],"elementsSeen":1}
 canonical {"line":13,"role":"primary","name":"ix_empty","uniqueness":"non-unique","uniquenessToken":"0","columns":[],"elementsSeen":4}
 canonical {"line":14,"role":"primary","name":"ix_noopt","uniqueness":"unique","uniquenessToken":"1","columns":["c1"],"elementsSeen":3}
 canonical {"line":15,"role":"primary","name":"ix_space","uniqueness":"unique","uniquenessToken":"1","columns":["c1"," c2"],"elementsSeen":4}
(block exit status: 0)
```

Status `ok` and no diagnostic, yet four of six records are counted in `summary.unrecognised`: `ix_two` (2 elements, no columns), `ix_five` (5 elements) and `ix` (1 element, `uniqueness` `null`). `ix_space` keeps `" c2"` with its leading space. Nothing is trimmed, filled in or guessed.

### legacy records with an unknown flag or an unrecognised payload (exit 0, degraded)

```sh
fixture=tests/fixtures/synthetic/idx-04-legacy-boundary.a5er
# subcommand line in the block: a5er indexes --format json "$file"
```

```text
exit=0
degraded unsupported=0 {"sections":{"total":6,"parsed":6,"preservedRaw":0,"unknown":0},"keys":{"total":22,"parsed":22,"preservedRaw":0},"lines":{"total":41,"accounted":41,"dropped":0},"dropped":0}
info S_LEGACY_KEY line 12
warning V_INDEX_LEGACY_ONLY line 12
info S_LEGACY_KEY line 19
warning V_INDEX_LEGACY_ONLY line 19
info S_LEGACY_KEY line 26
warning V_INDEX_LEGACY_ONLY line 26
info S_LEGACY_KEY line 33
warning V_INDEX_LEGACY_ONLY line 33
info S_LEGACY_KEY line 40
warning V_INDEX_LEGACY_ONLY line 40
selection=null objects={"entity":5,"view":0,"subtype":0} summary={"entities":5,"withRecords":5,"withoutRecords":0,"withBothSources":0,"records":{"canonical":0,"legacy":5,"legacyOptions":0},"unrecognised":{"records":4,"uniquenessUnknown":2,"legacyUnrecognised":2,"shortIndexInfo":0,"longIndexInfo":0}}
entity {"objectIndex":0,"pname":"ent_1","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":12,"role":"primary","shape":"observed","name":"ix","uniqueness":null,"columns":["a","b"]}
entity {"objectIndex":1,"pname":"ent_2","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":19,"role":"primary","shape":"observed","name":"ix","uniqueness":null,"columns":["a"]}
entity {"objectIndex":2,"pname":"ent_3","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":26,"role":"primary","shape":"observed","name":"ix","uniqueness":"non-unique","columns":[]}
entity {"objectIndex":3,"pname":"ent_4","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":33,"role":"primary","shape":"unrecognised","name":null,"uniqueness":null,"columns":[]}
entity {"objectIndex":4,"pname":"ent_5","primarySource":"legacy","canonical":0,"legacy":1,"legacyOptions":0}
 legacy {"line":40,"role":"primary","shape":"unrecognised","name":null,"uniqueness":null,"columns":[]}
(block exit status: 0)
```

`ent_4` and `ent_5` have `shape` `unrecognised` with no `name`, `uniqueness` or columns: the CLI claims only the undecoded payload, which the extraction does not print. `ent_1` and `ent_2` read `observed` yet have `uniqueness` `null`.

### whole diagram as text (exit 0)

```sh
fixture=tests/fixtures/synthetic/val-02-index-multi-column.a5er
a5er indexes "$file"
```

```text
exit=0
stdout:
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
stderr: (empty)
```

Text is one table and `#` note lines. `TEXT` shows each `IndexInfo` option verbatim (here `""` and `UNIQUE`) and, for unrecognised records, the undecoded payload, so read JSON through the extraction when option text should stay out of the answer. In text the three spellings are interleaved by key line, one row per record.

### selected entity as text, no index records (exit 0)

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
a5er indexes "$file" audit_log
```

```text
exit=0
stdout:
# status: ok
# object: entity audit_log (section 4, line 26)
# indexes: 0
# omitted: views and subtypes declare no indexes (view 2, subtype 0)
# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise
# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record
# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here
# unsupported: 0
# diagnostics: 2 (fatal 0, error 0, warning 0, info 2)
#   info V_VIEW_COLUMNS_UNKNOWN: A view does not store its columns (line 31, line 36)
# completeness: sections 7 (parsed 7, preservedRaw 0, unknown 0); keys 33 (parsed 33, preservedRaw 0); lines 49 (accounted 49, dropped 0); dropped 0
stderr: (empty)
```

### exit 4 in text: the name is a view

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
a5er indexes "$file" active_users
```

```text
exit=4
stdout: (empty)
stderr:
a5er: error: "active_users" is a view (section 5); a view declares no indexes
```

### exit 4 in text: the empty name selects no entity

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
a5er indexes "$file" ""
```

```text
exit=4
stdout: (empty)
stderr:
a5er: error: no object is named ""
```

Absent and empty are different operands: no second word lists the whole diagram, while `""` selects only an entity whose `PName` is declared empty.

### exit 4: the name is a view

```sh
fixture=tests/fixtures/synthetic/idx-05-view-subtype-keys.a5er
# subcommand line in the block: a5er indexes --format json "$file" v_idx
```

```text
exit=4
a5er: error: "v_idx" is a view (section 3); a view declares no indexes
(block exit status: 4)
```

### exit 4: the name is a subtype

```sh
fixture=tests/fixtures/synthetic/idx-05-view-subtype-keys.a5er
# subcommand line in the block: a5er indexes --format json "$file" s_idx
```

```text
exit=4
a5er: error: "s_idx" is a subtype (section 4); a subtype declares no indexes
(block exit status: 4)
```

### exit 4: an entity and a view share the name

```sh
fixture=tests/fixtures/synthetic/sem-08-duplicate-pname.a5er
# subcommand line in the block: a5er indexes --format json "$file" twin
```

```text
exit=4
a5er: error: 2 objects are named "twin"; candidates are sections 2, 3
(block exit status: 4)
```

Selection by name cannot pick between them. The whole-diagram listing of this file still lists the entity (exit 0, one entity, no index records), identified by `pname` and `sectionIndex`.

### exit 4: the name differs only in case

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
# subcommand line in the block: a5er indexes --format json "$file" Users
```

```text
exit=4
a5er: error: no object is named "Users"
(block exit status: 4)
```

### exit 2: a third operand

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
# subcommand line in the block: a5er indexes --format json "$file" users extra
```

```text
exit=2
a5er: extra operand "extra"; at most one file and one name are read

Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er tables [--format text|json] <file>
  a5er columns [--format text|json] <file> <name>
  a5er relations [--format text|json] <file>
  a5er indexes [--format text|json] <file> [<name>]
  a5er --help | --version
Run 'a5er --help' for details.
(block exit status: 2)
```

### failed envelope: unreadable path (exit 1)

```sh
file=missing-file.a5er   # no such file
# subcommand line in the block: a5er indexes --format json "$file"
```

```text
exit=1
a5er: fatal: E_IO: The input could not be read
failed unsupported=0 null
fatal E_IO
no result: status=failed
(block exit status: 1)
```

### failed document in text (exit 1)

```sh
file=missing-file.a5er   # no such file
a5er indexes "$file"
```

```text
exit=1
stdout:
# status: failed
# indexes: none (status failed)
# unsupported: 0
# diagnostics: 1 (fatal 1, error 0, warning 0, info 0)
#   fatal E_IO: The input could not be read (file)
# completeness: none (status failed)
stderr:
a5er: fatal: E_IO: The input could not be read
```

Unlike exit 2 and 4, a failed read still writes a document, so check the exit code before treating stdout as an answer; here it carries no index facts.

### capability detection: the installed CLI lacks `indexes`

Measured with the published 0.2.0 package (the mise install directory for 0.2.0) (not 0.3.0), put first on `PATH`; staged fixture copy as above. The request was to list the indexes of `tests/fixtures/synthetic/txt-01-multi-table-view.a5er`. Both commands below exited 0 with empty stderr.

```sh
a5er --version
a5er --help | sed -n 3,9p
```

```text
0.2.0
Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er tables [--format text|json] <file>
  a5er columns [--format text|json] <file> <name>
  a5er relations [--format text|json] <file>
  a5er --help
```

The next command is shown for the record only: the Skill does not run a command that `--help` does not list.

```sh
fixture=tests/fixtures/synthetic/txt-01-multi-table-view.a5er
# Stage the fixture as described above, then run:
a5er indexes "$file"
```

```text
exit=2
stdout: (empty)
stderr:
a5er: unknown command "indexes"

Usage:
  a5er inspect [--format json] <file>
  a5er validate [--format json] <file>
  a5er tables [--format text|json] <file>
  a5er columns [--format text|json] <file> <name>
  a5er relations [--format text|json] <file>
  a5er --help | --version
Run 'a5er --help' for details.
```

`--help` lacks `indexes`, so the answer is that the installed CLI does not provide it, with the update route (`npm install -g @j1nn0/a5er-cli`, then recheck `a5er --version` and `a5er --help`) and the checkout route offered. The `.a5er` text is not read, and no other command stands in unless the user asks.
