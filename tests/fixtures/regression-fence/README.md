# Normal-listings regression fence — baseline provenance

Provenance of `normal-listings-baseline.jsonl`, the stored expectation file behind
`tests/cli-normal-listings-regression.test.ts` (design r3,
`docs/proposals/detailed-listings.md` §15.3, decided D-8). This file records how the
baseline was captured and verified; the fence itself never regenerates it.

## What the baseline is

574 runs of the four normal-mode listing commands against the released v0.3.0 build:

| Part | Runs | Basis |
|---|---:|---|
| A | 294 | 49 golden-backed fixtures (44 synthetic + 5 bytes) × {`tables`, `relations`, `indexes`} × {`text`, `json`} |
| B | 264 | 66 distinct (fixture, decoded PName) candidates from the 49 goldens × {`columns`, `indexes`} × {`text`, `json`} |
| C | 8 | `sem-07` × {non-existent name `no_such_object`, empty name `""`} × 2 commands × 2 formats |
| D | 8 | `enc-04` and `hst-02` (fatal reads) with fixed operand `no_such_object` × 2 commands × 2 formats |

The 66 Part-B candidates were enumerated from the 49 committed goldens' decoded
`PName` values (`schema.objects[].pname.value`), one record per distinct
(fixture, name) pair — 61 distinct spellings, `users`, `orders` and `active_users`
recurring on different fixtures; `sem-08`'s entity/view pair `twin` is one
ambiguous candidate. The count is data in the JSONL, not something the fence
re-derives from CLI output. `no_such_object` (Parts C/D) is a fixed sentinel
operand: nothing in the goldens is named it, and a fatal read (Part D) is judged
before selection, so the operand value is not observable in its outputs.

## Capture provenance

- **Baseline source:** published `v0.3.0` tag — annotated tag object
  `6f1bf7020e51c3a90e9092226749d0728143f31b`, peeled commit
  `b1c71aacf6be7ec88e75f2b336f5ebfbd51c4764`, package version 0.3.0,
  `CONTRACT_VERSION` 0.1.0.
- **Build recipe (both builds):** `pnpm install --frozen-lockfile` + `pnpm build`
  in isolated `git worktree` checkouts; `dist/cli.js` invoked through an explicit
  Node executable — never through PATH.
- **Environment:** macOS 15.8.3 (Darwin, arm64); Node.js v24.24.0; pnpm 11.28.12;
  locale `ja_JP.UTF-8`; `pnpm-lock.yaml` SHA-256
  `224a0e83ba7073ce20e6a36740e5e8bdfa4ce1224bf88bfa2094704cffa5ad33`
  (identical lockfile for both builds).
- **Tag build `dist/cli.js`** SHA-256
  `486d5563cdce2d5243d0334584a755ea8c1cb0fef8d27af21ef3e00c2e40c1ac`.
- **Cross-check against the approved base.** The same matrix was executed against
  the approved base commit `eeb6fc78ceb4d4333e489c3c4ccbc6ca0bacc7b9`
  (`dist/cli.js` SHA-256
  `556bc758bf2f883eb1ec4f598348823f7458db6f233a9c7353877557faeb457d`)
  **before** the baseline was committed. All 574 runs matched the tag build on
  exit code and on stdout/stderr byte length and SHA-256, confirming on actual
  output that the tag→base `src/` delta is output-neutral (comments only, per the
  design's earlier §Status judgement).
- **Execution:** sequential (concurrency 1); 20 s child timeout; 4 MiB receive
  cap per stream (observed maxima in the capture: stdout 19,804 bytes raw /
  19,815 bytes normalised, stderr 91 bytes — the cap was never reached, no
  timeouts, no signals); total capture wall time ≈ 25 s.

## What the historical capture script did, and did not

The capture was performed by a temporary script (`/tmp/a5er-wu1/capture.mts`,
kept outside the repository). Its actual characteristics, stated without
retrospective embellishment:

- sequential `spawnSync` runs, child timeout 20 s, `maxBuffer` 4 MiB, staging
  copies per fixture (cwd = the staging directory, relative `<id>.a5er` argv);
- the `tool.version` token was normalised through a UTF-8 string conversion
  (`stdout.toString('utf8')`, `split`/`replace` on the string, re-encoded), not
  byte-level;
- the script did not check the printed `tool.version` against `package.json`
  inside its own code (the token was built from the CLI's `--version` output;
  the independent review added the manifest cross-check);
- it had no replay-level deadline beyond the per-child timeout;
- it recorded raw and normalised lengths and digests, argv, exit, and fixture
  SHA-256 for every run.

Parts of the capture-time console output were not preserved; the record
`/tmp/a5er-wu1/baseline-tag.jsonl` and the script itself are the surviving
evidence. The independent review then reproduced the whole capture and its
comparisons from committed sources (see the next section), so the surviving
evidence is sufficient.

## Independent review confirmation

The independent reviewer checked out the tag, the approved base and the review
HEAD separately, built each independently, and confirmed:

- **574/574 equality for all three** — tag, approved base and review HEAD —
  against the committed baseline (exit codes, raw stdout/stderr and normalised
  stdout length + SHA-256), with the tag/base captures also matching their
  original raw stdout evidence;
- **strict UTF-8 validity** of all 270 non-empty JSON stdout documents
  (`TextDecoder` with `fatal: true`);
- **manifest agreement**: each build's printed `tool.version` equals its
  `package.json` version;
- **byte-exact normalisation**: replacing exactly the `tool.version` value bytes
  with the marker reproduces the committed pins;
- **independent builds equal the capture builds**: `dist/cli.js` digests of the
  reviewer's own builds match the recorded capture digests;
- **fixture digests unchanged** across execution (staged bytes verified before
  and after every replay).

These confirmations uphold the current baseline; the historical script's
limitations listed above do not invalidate it.

## Baseline integrity in the fence

The fence pins the accepted bytes: `BASELINE_SHA256 =
ae789660a1ace6948f87f33af65636a822862fb7350d3df0a100ae22531eade5`. `loadBaseline`
reads the file as raw bytes, verifies this digest BEFORE any parsing, and refuses
to parse or replay on mismatch (the error names both digests; zero runs start).
Tamper detection over memory copies (duplicated record replacing another, a
changed Part-B candidate, changed Part-C/D operands, an extra argv element, a
changed exit code with the count intact) is covered by dedicated tests. Any
future baseline change needs an explicit administrator decision recorded with
its reason, and the pinned digest is changed together with the file, never
independently.

## Normalisation (the only one)

For non-empty JSON stdout the normalisation is scoped to the exact top-level
`tool` member, located by the fixed wire form — the bytes must begin with
`{"contractVersion":"<digits/dots>","tool":{"name":"@j1nn0/a5er-cli","version":"`
— and the version value ends at the first quote with the tool object closing
right after it. The value must byte-equal the expected manifest version passed
in (the production call passes `PACKAGE_VERSION`, never a hard-coded version),
and is replaced — the value bytes only — with `@@TOOL_VERSION@@`. Everything
else in the document is preserved byte-for-byte: other `version` members, data
values, an `@@TOOL_VERSION@@` marker appearing as data, key order. A missing
version, a different value, a malformed tool structure, or a duplicate `version`
inside the tool object fails the run instead of being skipped. Text stdout and
empty stdout are hashed raw. No JSON parsing/re-serialisation, no global
replacement, no whitespace/newline/Unicode/key-order normalisation, no silent
invalid-UTF-8 substitution, no per-chunk normalisation (chunks are concatenated
first, exactly as the fence retains them).

Accounting, stated precisely: the 4 MiB stream cap is a receive truncation
threshold that kills the child — the chunk in flight when the cap is hit can
push the observed received total past the threshold, so it is not a strict
memory or total-received ceiling. Stdout is retained in a bounded buffer and
normalised and hashed at comparison time (digest over the retained prefix only,
which equals the full output when no cap is hit); stderr is hashed per chunk
with no buffer (digest over all received bytes). Observed maxima across the
whole matrix: raw stdout 19,804 B, normalised stdout 19,815 B (the 11 B delta is
the marker replacement), stderr 91 B. A partial digest is never presented as the
digest of a complete CLI output.

`source.path` needs no normalisation: the CLI echoes the path as given, and the
capture passed a fixed relative file name with the staging directory as cwd.

## Reproducing the capture

The historical capture is not a committed regeneration command, and the fence
never auto-regenerates. Distinguish the two procedures:

**Historical procedure (as actually performed, kept for record):** the
`/tmp/a5er-wu1/capture.mts` script described above — sequential `spawnSync`,
UTF-8 string normalisation, no replay deadline, no in-script manifest check.

**Recommended reproduction procedure (what to do if a new capture is ever
authorised):**

1. `git worktree add --detach <build-dir> <commit>`; inside it
   `pnpm install --frozen-lockfile && pnpm build`; record Node/pnpm versions,
   OS/arch, and the `pnpm-lock.yaml` SHA-256.
2. Set the child environment explicitly: `TZ=UTC`, `LANG=C` (the fence and the
   capture apply these; they override the parent shell's locale for the child
   only — the parent locale, e.g. `ja_JP.UTF-8`, is recorded but is not inherited
   into output). Note what each applies to: `TZ=UTC` for the child's date
   formatting; `LANG=C` for the child's locale-dependent behaviour. Output bytes
   themselves are ASCII/UTF-8 content the CLI produces; no locale-sensitive
   transformation is applied by the fence.
3. Stage every fixture through the committed helpers with a TypeScript loader
   for the helper imports (NodeNext's `./fixture-registry.js` specifiers need a
   resolver fallback under Node type-stripping — the historical capture used a
   tiny custom resolver hook; `--experimental-strip-types --loader`), staging
   copies into disposable directories (cwd = the staging directory, relative
   `<id>.a5er` in the fixed argv form `[command, '--format', format,
   '<id>.a5er', (operand)]`).
4. Invoke the CLI with an explicit Node executable and the explicit
   `dist/cli.js` path — never through PATH.
5. Record, per run: the exact argv, exit code, and per-stream byte length and
   SHA-256; verify each staged fixture's SHA-256 before and after execution;
   verify the build's printed version equals the `package.json` version inside
   the capture script itself.
6. Apply the normalisation rule exactly as described above (byte-level, scoped
   to the top-level tool member, expected version passed in, one replacement);
   a zero or repeated occurrence is a failure, never a skip.
7. Replay the full matrix with an execution deadline (the fence uses 300 s with
   20 s per child and 4 MiB per-stream receive caps) before the baseline is
   committed, and cross-check the approved base commit the same way.

A baseline change requires a separate administrator decision recorded with its
reason; a mismatch against this file is investigated as a regression candidate,
never regenerated to match the current build.
