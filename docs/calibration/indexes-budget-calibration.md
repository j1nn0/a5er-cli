# Indexes `indexColumnCountUpperBound` budget calibration (WU-7A)

## 1. Scope and status

This report proposes one candidate ceiling, `indexColumnCountUpperBound = 100000`,
for the dark `indexes` composition's resource budget. It is a **proposal only**.

- No approval is recorded here: no decision, no approver, no date, no approval URL.
- The `indexes` command stays dark: this report registers no command, adds no
  dispatch entry, no default pipeline, and no budget default. `COMMAND_TABLE`,
  `DEFAULT_RESOURCE_BUDGETS`, and all shipped profiles are untouched.
- The ceiling value is **not** wired anywhere by this report. Wiring it requires
  the separate WU-8 enable step and its own independent evaluation (see §16).
- Issue #27 (resource exhaustion on accepted inputs) stays open. This report
  makes no memory-safety claim and closes nothing (see §14).

## 2. Measured revision and environment

- Git revision: `f698f76adaa054aa9967f9f72cc071b0521d1f71`,
  branch `docs/wu7-indexes-budget-calibration`, working tree clean
  (`git status --porcelain` empty) at measurement time.
- OS/arch: Darwin 24.6.0 arm64; CPU Apple M4; 10 CPUs; 34359738368 bytes RAM.
- Runtime: node `v24.23.0`; `v8.getHeapStatistics().heap_size_limit` 4496293888;
  hard ulimits (`-Hn -Hc -Hf -Hv`) all `unlimited`.
- Package manager: pnpm `11.28.12`. `pnpm install --frozen-lockfile` reported
  `Already up to date`, exit 0.
- Build: `pnpm build` (`tsc -p tsconfig.json`), exit 0, on a clean tree at the
  named revision `f698f76`. The clean tree plus the named revision plus the
  successful build — corroborated by rebuilt `dist/` (gitignored) mtimes
  `2026-12-09T15:47:28+0900` and the byte-identical pilot re-run below — is
  the measured-revision basis; mtime alone is not claimed as proof.
- Behaviour proof: one Unit 1 pilot (`shape-c-dispersed.a5er`, text, pilot
  budget) re-run on the rebuilt revision produced byte-identical results to the
  pre-rebuild run (exit 0, measured 300, stdout 5235 B).
- Present checkout adds only this report file on top of the measured revision
  (`git diff f698f76 HEAD` shows no `src/` change), so every measured figure
  keeps `f698f76` as its basis. WU-7B follow-up runs (§§7.5, 12–13) used
  `/tmp/wu7b/review/dist`, whose sources are identical to the measured
  revision's `src/` (diff clean).
- Run commands (all under `/tmp`, nothing committed):
  `node /tmp/wu7a-gen.mjs`, `node /tmp/wu7a-gen2-scale.mjs`,
  `node /tmp/wu7a-gen3-boundary.mjs` (generators);
  `node /tmp/wu7a-runner-child.mjs --input … --stdout-file … --stderr-file … \
  --report-file … --format text|json --budget '<budget JSON>'` (one isolated
  child process per measurement);
  `node /tmp/wu7a-runner-parent*.mjs` (sequential drivers, per-run timeout
   60 s in Units 1–2 pilots, 300 s in Unit 2 ladder and Unit 3). WU-7B follow-up
   used `/tmp/wu7b/scripts/{gen.py,child.mjs,parent.mjs,mkjobs.py,measure-probe.mjs}`
   with per-platform jobs files (`jobs-mac24-*.json`, `jobs-mac26.json`,
   `jobs-linux24/26.json`) and run logs under `/tmp/wu7b/logs/`.
- Method (retained per run): each measurement is an independent child process
  through the real `runIndexesCommand` (real Phase A, projection,
  renderer/encoder, writer) into real file streams; parent records wall-clock
  time, peak RSS from `/usr/bin/time -l` (`ru_maxrss`, bytes), output bytes by
  summing writer-chunk `Buffer.byteLength` versus file size (streams, never
  concatenated); child heap is `v8.used_heap_size` before/after only.

## 3. Existing resource limits and candidate budget

Enforced source limits (`src/io/limits.ts`): `maxBytes` 67108864 (64 MiB),
`maxLines` 2000000, `maxLineLength` 4194304 (4 MiB, UTF-16 code units).

Pre-scan ceilings (tables profile values, reused for the `indexes` proposal):
`entityFieldOccurrences` 500000, `contentLineOccurrences` 1000000.

Post-scan ceilings inherited for the `indexes` proposal (D-5a): the prior four
gates keep the tables values — `composedColumnsUpperBound` 4194304,
`relationColumnCountUpperBound` 32768, `entityFieldOccurrences` 500000,
`contentLineOccurrences` 1000000 — compared, for `indexes`, in the fixed order
composed, relation, index — after the pre-scan pair entityField, contentLine
(see §4 for the full gate order).
`DEFAULT_RESOURCE_BUDGETS` ships only the `envelope` and `tables` profiles;
there is no `indexes` member, and this report adds none.

`relationValueLengthSquares` is excluded from the `indexes` budget by
construction: the `IndexesResourceBudget` type has no such member, so it can
never ride along into the admission decision.

Proposed candidate budget object (proposal only, never a default):

```json
{"profile":"indexes","composedColumnsUpperBound":4194304,
 "relationColumnCountUpperBound":32768,"entityFieldOccurrences":500000,
 "contentLineOccurrences":1000000,"indexColumnCountUpperBound":100000}
```

`withResourceBudget` requires exactly these six own keys for the `indexes`
profile; `observed <= ceiling` admits and a figure exactly at the ceiling is
admitted. Only admission refusal yields exactly one `E_LIMIT_BUDGET` fatal
(`severity: fatal`, fixed message
"The input would need more work than the processing budget allows",
`details = { counter, observed, ceiling }`, `construct: 'Source'`), a failed
envelope, and exit 1.

## 4. Measurement methodology and limitations

- The dark runner imports the real `runIndexesCommand`, `createPipeline`,
  `integrate`, and `measure` from the rebuilt `dist/` and injects
  `createPipeline(withResourceBudget(...))`. No CLI, no `COMMAND_TABLE`, no
  `dist/cli.js` `indexes` invocation exists, so the runner is the only driver.
- Pipeline order under test (see `src/pipeline.ts`): `loadSource` → pre-scan
  admission (`measureSourceShape`/`admitShape`) → `scanSource` →
  `measure(scan)` → post-scan admission (`admit`) →
  `classify`/`derivePartialSemantics`. A refused document passes `scanSource`
  and `measure(scan)` — the computation happens — and is then refused at
  post-scan admission; the refused arm retains no scan, classification, or
  semantics, so a post-hoc `measure()` on the refused input is impossible by
  construction (this is why the WU-7A runner records `measured: null` for
  K+1; the K+1 observation is instead probed independently, see §§11–12).
- One isolated child process per run, sequential, one at a time; per-run
  timeout (60 s pilots, 300 s ladder/boundary); `/tmp` disk monitored per run;
  stop at the first safety cap with the stop reason (never hit; see §7).
- Peak RSS is observed externally (`ru_maxrss`, bytes): via `/usr/bin/time -l`
  on macOS, via process-self `getrusage` on Linux (different observers; see
  §13). The child additionally reports heap before/after with the stated limit
  that it is **not** a peak: the pipeline is synchronous
  (`(path) => IntegrationInput`), so in-process interval timers cannot fire
  mid-run, and `heap.after` shows settled leftovers, not the mid-run peak
  (second envelope copy, transient decode arrays).
- Output integrity: writer-chunk byte sum versus file size must match
  (`counted==file`); exit code, `onPhaseACode`, stderr bytes, diagnostic
  counter/observed/ceiling, and completeness are recorded per run.
- Approximations are labeled: wall figures vary run to run (e.g. D-100k json
  3637 ms vs 3733 ms on the same host); no uniform variance figure is claimed.
  All figures below come from macOS (Node 24.23.0/26.14.0, arm64) or local Linux Docker (Node 24.22.3/26.14.0, aarch64); see §2 and §13 for the exact matrix. Windows, GitHub-hosted runners, and x86_64 remain unmeasured. Ratios are computed, not measured absolutes, where stated.
- Instrumented runs (WU-7B follow-up, macOS Node 24.23.0; two further instrumented jobs ran on macOS Node 26.14.0 with lower maxima, see §7.5) add, in the same child process:
  `v8.GCProfiler` pre-GC `usedHeapSize` maxima, per-chunk `used_heap_size`
  samples (`pipeline-start`, `phaseA-end`, `stdout/stderr-write-N`,
  `after-finish`), phase-A-end and exit heaps, and `--trace-gc` cross-check
  runs (normal mode plus the flag; same exits and outputs). Observed heap
  maxima are reported as observed maxima, never as bounds for arbitrary
  inputs; instrumented-run wall times are never used as normal-run
  performance figures (see §7.5).
- The WU-7A runner performed its independent character rescan, shape walk,
  `measure()`, and `integrate()` in the same child process as the command,
  so its `ru_maxrss` includes harness allocations (e.g. full-text split
  arrays) and may overstate the command-only peak — i.e. it is
  conservative-side for ceiling purposes. The WU-7B runner performs no
  independent rescan in-process (validation reads files after the run).
- JSON stdout bytes include the echoed input path (`source.path`): a
  28-character versus 39-character input path changes the K json output by
  exactly the 11-byte path-length delta (17322063 B vs 17322074 B).

## 5. Synthetic input generators

All inputs are synthetic, deterministic (no randomness), UTF-8 without BOM,
LF newlines, and contain no real data. No `.a5er` file is committed.

- `/tmp/wu7a-gen.mjs` (Unit 1): 4 tiny pilots, one per required shape.
- `/tmp/wu7a-gen2-scale.mjs` (Unit 2): 13-fixture scaling ladder
  (`/tmp/wu7a-data2/`, 26 runs with text+json).
- `/tmp/wu7a-gen3-boundary.mjs` (Unit 3): exact-K / exact-K+1 pair
  (`/tmp/wu7a-data3/`), 42 ms wall for both docs plus recipes and SHA-256.
- `/tmp/wu7b/scripts/gen.py` (WU-7B): independent regeneration of the 13-fixture
  ladder plus 3 supplementary within-K fixtures (`A-99997-5-100k`, `C-16666`,
  `D-33333`) and the unchanged boundary-pair inputs; prints per-file bytes,
  SHA-256, lines, maxLineLength, and the independent counters of §6.
  Byte-identical where shapes overlap (e.g. `B-20000` reproduces
  `k100000.a5er`, SHA-256 `e28b3db7…`).

Raw-value construction: a canonical line is
`IndexInfo="<name>",<flag>,"<col1>,<col2>,…","<option>"`; a legacy line is
`Index=<name>=<flag>,<col1>,<col2>,…` plus optional `IndexOption=` lines
(which the counter ignores). The observation counts commas over the whole raw
value after `IndexInfo=` / `Index=`, including name/flag/option separators.

## 6. Workload shapes and independent observation formulas

- Shape A, wide-column-list (incl. long index/column names): one entity, one
  canonical `IndexInfo` with N data columns. Observed = N + 3 (1 occurrence +
  N + 2 commas: name, flag, N − 1 in-list, option).
- Shape B, many-index-occurrences (short indexes, repeated keys): M canonical
  2-data-column lines in one entity. Observed = 5M (M occurrences + 4M commas).
- Shape C, many-entities dispersed: E entities with one 3-data-column
  canonical line each. Observed = 6E (E occurrences + 5E commas).
- Shape D, legacy-heavy (split/join, `S_LEGACY_KEY`/`S_DUPLICATE_KEY`):
  L legacy 2-data-column `Index=` lines. Observed = 3L (L occurrences + 2L
  commas). A zero-comma raw value still observes 1 (e.g. the low-comma
  legacy shape of §7.5: 100000 occurrences + 0 commas = 100000).
- Independent formula (truth check every admitted run): observed = Σ over the
  exact `IndexInfo`/`Index` occurrences in `[Entity]` sections of (1 + commas
  in that occurrence's raw value), equivalently numberOfOccurrences +
  totalCommas, recomputed by an independent character scan; it must equal
  `measure()`'s `counters.indexColumnCountUpperBound` (K: 20000 + 80000 =
  100000; K+1: 20000 + 80001 = 100001). Early generator expectations that
  counted only in-list commas were wrong (e.g. 200 not 203) and were
  corrected on the record; measured==independent in every admitted run.
- Relation to T-25c: committed `tests/indexes-command.test.ts:1186-1400` is
  the single-huge-line extreme — one 200001-character index name, 200001
  distinct columns, `WIDE_INDEX_LINE` 1688918 chars, staged file 1689040
  bytes, 9 lines, exit 0 both formats. Its derived observation is
  1 occurrence + (1 + 1 + 200000 + 1) commas = 200004. T-25c runs on `TABLES_PIPELINE`, which
  never reads `indexColumnCountUpperBound`, so no candidate K affects that
  test. The A-200k ladder rung (single ≈1.6 MB line, ≈1.5 MiB, obs 200000) is this
  unit's independent T-25c-scale verification.

## 7. Measurement results

### 7.1 Pilot table (Unit 1, pilot budget with index ceiling 1000000; all admitted, exit 0, phaseACode 0)

| run | shape | format | src bytes/lines/maxLine | canon/legacy/ent/dec | indep/meas | prior-4 observed | wall parent/child | peakRSS | heap before→after (NOT peak) | stdout B | stderr B |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 01 | A wide + long names | text | 2146/10/2026 | 1/0/1/1 | 203/203 | comp 0, rel 0, entF 0, contL 6 | 60.2/6.5 ms | 67272704 | 7549504→8246568 | 3032 | 0 |
| 02 | A wide + long names | json | 2146/10/2026 | 1/0/1/1 | 203/203 | comp 0, rel 0, entF 0, contL 6 | 53.5/8.4 ms | 66125824 | 7545992→9527400 | 28724 | 0 |
| 03 | B repeated keys | text | 7719/209/41 | 200/0/1/200 | 1000/1000 | comp 0, rel 0, entF 0, contL 205 | 54.9/10.7 ms | 70418432 | 7742416→12199640 | 16777 | 0 |
| 04 | B repeated keys | json | 7719/209/41 | 200/0/1/200 | 1000/1000 | comp 0, rel 0, entF 0, contL 205 | 70.4/24.2 ms | 73613312 | 7746984→10801496 | 164131 | 0 |
| 05 | C dispersed | text | 4722/255/42 | 50/0/50/50 | 300/300 | comp 0, rel 0, entF 0, contL 202 | 53.4/8.7 ms | 69566464 | 7680104→11682992 | 5235 | 0 |
| 06 | C dispersed | json | 4722/255/42 | 50/0/50/50 | 300/300 | comp 0, rel 0, entF 0, contL 202 | 61.6/10.0 ms | 70238208 | 7910752→10526320 | 59522 | 0 |
| 07 | D legacy | text | 5997/213/41 | 0/200/1/200 leg | 600/600 | comp 0, rel 0, entF 0, contL 209 | 57.0/14.0 ms | 71401472 | 7669304→9934800 | 23151 | 0 |
| 08 | D legacy | json | 5997/213/41 | 0/200/1/200 leg | 600/600 | comp 0, rel 0, entF 0, contL 209 | 75.9/31.7 ms | 71958528 | 7665856→10466880 | 273514 | 0 |

Every pilot: refusal null, counted==file, stdout complete, 0 timeouts/signals.
Diagnostics benign only (all runs carry one `D_BOM_MISSING` info; D runs
carry 408 info/warning diagnostics incl.
`S_LEGACY_KEY`/`V_INDEX_LEGACY_ONLY`/`S_DUPLICATE_KEY`, none on stderr).
Text total 48195 B vs json total 525891 B, ratio 10.912 (pilot scale).

### 7.2 Scaling table (Unit 2, pilot budget; every rung admitted, exit 0)

| shape | obs (measured) | text wallC | text out | text RSS (MiB) | json wallC | json out | json RSS (MiB) | json/text |
|---|---|---|---|---|---|---|---|---|
| A wide | 200 | 7 ms | 2995 B | 63.6 MiB | 9 ms | 28289 B | 62.9 MiB | 9.4x |
| A wide | 10000 | 23 ms | 61987 B | 81.8 MiB | 169 ms | 1224466 B | 85.4 MiB | 19.8x |
| A wide | 50000 | 80 ms | 351979 B | 112.6 MiB | 756 ms | 6254443 B | 107.2 MiB | 17.8x |
| A wide | 200000 (T-25c scale) | 293 ms | 1601973 B | 245.0 MiB | 2947 ms | 25604424 B | 234.4 MiB | 16.0x |
| B many-occ | 1000 | 10 ms | 17983 B | 67.9 MiB | 25 ms | 167730 B | 69.7 MiB | 9.3x |
| B many-occ | 10000 | 44 ms | 170989 B | 107.3 MiB | 188 ms | 1697899 B | 98.4 MiB | 9.9x |
| B many-occ | 100000 | 250 ms | 1720996 B | 271.6 MiB | 1812 ms | 17322068 B | 235.9 MiB | 10.1x |
| C dispersed | 300 | 10 ms | 5745 B | 66.9 MiB | 15 ms | 60817 B | 67.8 MiB | 10.6x |
| C dispersed | 5004 | 45 ms | 80235 B | 102.3 MiB | 143 ms | 1027361 B | 109.9 MiB | 12.8x |
| C dispersed | 50004 | 258 ms | 801080 B | 282.5 MiB | 1212 ms | 10537771 B | 265.6 MiB | 13.2x |
| D legacy | 600 | 12 ms | 24381 B | 67.6 MiB | 31 ms | 279512 B | 68.6 MiB | 11.5x |
| D legacy | 10002 | 66 ms | 386359 B | 109.7 MiB | 388 ms | 4685988 B | 104.9 MiB | 12.1x |
| D legacy | 100002 | 475 ms | 3946400 B | 337.4 MiB | 3733 ms | 47639606 B | 278.5 MiB | 12.1x |

Tendency: load is consistent with roughly linear growth in observation on every
shape in both formats over the measured range — finite points cannot prove
strict linearity beyond it; no cliff through 200k. Per-observation text cost: A ~1.5 µs,
B ~2.4 µs, C ~5 µs (entity overhead at 8334 entities), D ~4.7 µs
(diagnostics-heavy: 66676 diagnostics at 100k, all info/warning, none on
stderr). Text amplification: A ~8 B/obs, B ~17 B/obs, C ~16 B/obs,
D ~39 B/obs. Peak RSS 65978368–353828864 B (≈62.9–337.4 MiB; node baseline ≈62.9–70.2 MiB);
heap.after max 174782880 B (≈166.7 MiB, D-100k text; NOT a peak).

### 7.3 Text vs JSON cost at scale

JSON costs ~10–20x the stdout bytes and ~3–8x the wall time of text at equal
observation (D 12.1x/7.9x, B 10.1x/7.2x, C 13.2x/4.7x, A-200k 16.0x/10.1x).
The Unit 1 pilot ratio (10.9x) sits inside the scale range. Largest single
output: D-100k json 47639606 B (≈45.4 MiB) in 727 chunks, counted==file,
complete.

### 7.4 Failed, stopped, and unmeasured rows

No run failed, stopped, or was re-attempted in any unit: 8/8 pilots, 26/26
ladder rungs, and all WU-7B supplementary runs admitted (or refused, where
refusal was the expected outcome) with the expected exits; 4/4 boundary
executions behaved as designed (see §12); no timeout (max normal-run child
wall 5389 ms vs 300 s cap), no OOM, no abnormal exit, no generation failure,
no incomplete stdout. Newly measured since the original ladder: macOS Node
26.14.0 and local Linux aarch64 Docker (Node 24.22.3/26.14.0; NOT
GitHub-hosted runners) — see §7.5 and §13. Still unmeasured (not claimed):
Windows, GitHub-hosted runners, x86_64, and anything not listed as measured.
### 7.5 Supplementary within-K and instrumented measurements (WU-7B)

Supplementary shapes (all synthetic, deterministic, UTF-8 without BOM, LF):

- E1 low-comma legacy-heavy: 100000 × `Index=IX_000001`-style lines (zero
  commas → 1 obs each) in one entity = 100000; 1600119 B, 100009 lines,
  maxLine 41. The comma-free extreme of the counter: every occurrence
  contributes exactly 1.
- C1 dispersed single-column: 25000 entities × 1 single-column canonical
  `IndexInfo` (3 commas → 4 obs) = 100000; 2175072 B, 125005 lines,
  maxLine 41.
- E2 canonical low-comma: 100000 × bare `IndexInfo="IX_000001"` (0 commas →
  1 obs) = 100000; 2200119 B, 100009 lines, maxLine 41.
- C-16666 (`C-16666.a5er`): 16666 entities × 3-data-column canonical lines =
  99996; 1716670 B, 83335 lines, maxLine 50, SHA-256
  `a1e8ba8ac60b984b987e072393d2fd51f364d99e2ca19363cb1483982f9215d6`.
- D-33333 (`D-33333.a5er`): 33333 legacy 2-data-column lines + 4
  `IndexOption` lines = 99999; 1166852 B, 33346 lines, maxLine 41, SHA-256
  `67ae6258184e28876ec834459dbd2bdf47727a7ee0051112c93d6f1b71afeba1`.
- A-99997-5-100k: single 99997-data-column canonical line = 100000; 701090 B,
  10 lines, maxLine 700970, SHA-256
  `f99db80a381e17158d0b0e6b3aeff22a225f51164a06c8e321a8d045c6883d8f`.
- D-33334 (obs 100002) is a near-boundary reference, NOT a within-K value:
  it refuses under K=100000 (exactly one `E_LIMIT_BUDGET`) and was measured
  here under the pilot budget for cost comparison only (K-budget runs
  `n1-D100002-K-text/json` refuse with exit 1, exactly one `E_LIMIT_BUDGET`).

Supplementary normal runs (macOS Node 24.23.0; child wall = normal-run
performance; heap.after is NOT a peak):

| run (obs) | format | child wall | stdout B | peak RSS B | heap.after B (NOT peak) |
|---|---|---|---|---|---|
| E1 low-comma legacy (100000) | text | 987 ms | 12179298 | 563855360 | 380008952 |
| E1 low-comma legacy (100000) | json | 5388 ms | 86368657 | 397426688 | 238983296 |
| C1 25k entities (100000) | text | 580 ms | 2051010 | 468975616 | 263197696 |
| C1 25k entities (100000) | json | 2627 ms | 24812484 | 426229760 | 238056992 |
| E2 canon low-comma (100000) | text | 840 ms | 8101109 | 517390336 | 318340512 |
| E2 canon low-comma (100000) | json | 3961 ms | 39835032 | 374554624 | 206189968 |
| C-99996 (16666 ent) | text | 417 ms | 1600958 | 378585088 | 195086992 |
| D-99999 | text | 424 ms | 3946281 | 357335040 | 196277288 |
| C-99996 | json | 2025 ms | 21202761 | 350797824 | 152643960 |
| D-99999 | json | 3681 ms | 47638169 | 287358976 | 100593552 |
| A-100k (99997 cols) | text | 137 ms | 701981 | 172261376 | 43886680 |
| A-100k | json | 1447 ms | 12504454 | 159186944 | 58218736 |
| D-100002 pilot (ref) | text | 434 ms | 3946400 | 358006784 | 195886656 |
| D-100002 pilot (ref) | json | 3546 ms | 47639606 | 287096832 | 100269928 |

Cross-run maxima over all within-K measurements (each from a different run;
never one simultaneous run): peak RSS 563855360 B (E1 text, normal run); max
observed heap 413300176 B (GC pre-GC `usedHeapSize`, instrumented E1 text
run — NOT a bound for arbitrary inputs); child wall ≈5389 ms (E1 json,
normal run 5388 ms; instrumented 5401 ms, not a performance figure); stdout
86368657 B (E1 json, normal run).

Instrumented heap observations (macOS Node 24.23.0 unless marked mac26; GC = `v8.GCProfiler`
pre-GC `usedHeapSize` maxima; samples = per-chunk `used_heap_size`, phase-A
end and exit heaps; `--trace-gc` cross-check runs `t1-*` passed with
identical exits and outputs). Observed maxima are reported maxima, never
bounds; strict instantaneous maxima were not captured; instrumented walls
are not performance figures:

| run | GC pre-GC max B | samples max B @at | phase-A end B | exit heap B | maxTotal B | maxExternal / arrayBuffers B | peak RSS B |
|---|---|---|---|---|---|---|---|
| K text | 153957336 | 153953192@write-17 | 53590632 | 115858424 | 233504768 | 3152423 / 799489 | 282689536 |
| K json | 116814272 | 116810128@write-123 | 55968880 | 109011936 | 195559424 | 3480149 / 1127213 | 245022720 |
| K+1 text | 22202400 | 21585848@after-finish | 21461544 | 21663304 | 33505280 | 2497061 / 209667 | 89145344 |
| K+1 json | 22208376 | 22112696@write-1 | 21449840 | 21690880 | 33767424 | 2497061 / 209667 | 89948160 |
| A-100k text | 79447776 | 74934192@write-11 | 21632984 | 44109888 | 112214016 | 2693645 / 340714 | 173506560 |
| A-100k json | 66219528 | 66215384@write-176 | 21556704 | 58733776 | 103858176 | 3597451 / 1310057 | 160251904 |
| C-99996 text | 228455560 | 228451416@write-21 | 127539576 | 200771744 | 307298304 | 4672447 / 602847 | 384729088 |
| C-99996 json | 199299792 | 199295648@write-22 | 126682904 | 153391328 | 280100864 | 5065763 / 996160 | 349618176 |
| D-99999 text | 211321368 | 211316864@write-15 | 78216544 | 203069560 | 289439744 | 4515931 / 1061685 | 359235584 |
| D-99999 json | 152953984 | 152949840@write-471 | 77473704 | 101228840 | 234962944 | 4712844 / 1193039 | 287326208 |
| E1 text | 413300176 | 405954800@write-169 | 171914440 | 380755352 | 487047168 | 5408014 / 1454963 | 563855360 |
| E1 json | 255935096 | 256126872@after-finish | 172101432 | 257267976 | 337362944 | 5146148 / 1193093 | 397426688 |
| C1 text | 311626864 | 311622720@write-14 | 225375048 | 262668560 | 386449408 | 5196406 / 668403 | 468975616 |
| C1 json | 261878576 | 261874432@write-19 | 186750904 | 241479912 | 340410368 | 5524140 / 996137 | 426229760 |
| C-99996 text (mac26) | 211808768 | 211653992@write-5 | 134385712 | 178753208 | 247611392 | 4514634 / 406385 | 321110016 |
| D-99999 text (mac26) | 187143640 | 184191720@write-5 | 80249928 | 159310616 | 223936512 | 4423580 / 865195 | 288096256 |
E1/C1 rows pair heap figures from instrumented runs with `ru_maxrss` from the
paired normal runs (separate processes; same input, same budget). The
instrumented runs' own process-self `getrusage` maxima were 565837824 B (E1
text), 416186368 B (E1 json), 466124800 B (C1 text), 421560320 B (C1 json) —
same ballpark, different runs, never combined with another run's figures.

## 8. Comparison of candidate ceilings

Shortlist 50000 / 100000 / 200000. Admit/refuse per candidate is arithmetic
from measured observations (no candidate ceilings injected during scaling).

| criterion | K=50000 | K=100000 (recommended) | K=200000 |
|---|---|---|---|
| normal workload usability | admits fixtures (≤277) with big margin; refuses the synthetic 8.3k-entity class (C-50k, 50004) — the conservative choice | same fixtures margin; admits the synthetic heavy-normal baseline (≈5000 obs) with ≈20x arithmetic margin (20k 2-col indexes / 8k indexed entities still admit); the margin is arithmetic against that synthetic baseline, not derived from user distributions | same, larger arithmetic margin |
| 4-shape equality | refuses C-50k and everything above | admits C-50k, B-100k exactly (100000), A-50k; admits within-K supplementary shapes C-99996 (16666 entities), D-99999 (33333 legacy lines), and low-comma E1/C1/E2 100k classes (see §7.5); refuses D-100k (100002) and A-200k | admits every measured rung including A-200k (exactly at ceiling) and heavier near-boundary classes such as D-100002 (100002, arithmetic admission; measured under pilot budget, see §7.5); refuses only T-25c proper (200004) |
| peak heap/RSS (this machine) | Maxima over measured admitted ladder rungs: peak RSS 118046720 B (≈112.6 MiB) | cross-run maxima, each from a different run (never one simultaneous run): peak RSS 563855360 B (E1-legacy1 text, normal run) / max observed heap 413300176 B (GC pre-GC `usedHeapSize`, instrumented E1 text run; NOT a bound for arbitrary inputs); heap.before/after are NOT peaks | Admits everything K=100000 admits, so measured admitted costs include peak RSS 563855360 B (E1 text) and observed heap 413300176 B (instrumented E1 text). D-100002 measured 358006784 B under the pilot budget. No upper bound is claimed. |
| wall time (this machine) | Maxima over measured admitted ladder rungs: 80 ms text / 760 ms json child wall (normal runs) | Max measured within K: 987 ms text / approx 5389 ms JSON child wall (E1-legacy1, normal runs). D-100002 (434 ms / 3546 ms in the supplementary measurement) is a near-boundary reference refused under K. Instrumented-run walls are never used as performance figures. Never mix figures from different runs. | Includes 987 ms text / approx 5389 ms JSON (E1), 434 / 3546 ms (D-100002 supplementary measurement), and 293 / 2947 ms (A-200k). These are measured figures, not upper bounds. |
| stdout amplification | Scales with observation x a shape-dependent measured rate (empirical, not a bound). Low-comma shapes were not measured at K=50000 (their 100000 observations exceed it). | max measured 86368657 B (E1-legacy1 json, separate run); D-shape json at ~K measured 47639606 B (≈45.4 MiB output) | Includes 86368657 B (E1 JSON). D-shape JSON at 200000 is extrapolated at approximately 95 MB, not measured. |
| source-limit / prior-ceiling headroom | K generable in every shape far below maxLine/maxLines/maxBytes/pre-scan ceilings | same (single-line K+1 ≈800000 B < 4194304 maxLine; multi-line trivially) | same (single-line K+1 ≈1600000 B < 4194304 maxLine) |
| K/K+1 generability | exact-K and K+1 producible in all 4 shapes | same | same |
| WU-8 CI probe cost estimate | cheapest (K B-shape file ≈440000 B; K+1 refusal ~ms) | moderate (K B-shape file 880119 B; K json probe 17322063 B B-shape / 47639606 B D-shape; refusal ~26 ms child; 4-run parent totals 2.2–2.8 s across macOS/Linux Node 24/26, see §13) | dearest (K B-shape file ≈1600000 B; K json probe extrapolated, not measured; refusal ~ms) |
| headroom vs measured data | ceiling below 4 of 13 ladder rungs and below all within-K supplementary shapes (C-99996, D-99999, E1, C1, E2); stress rungs refuse: intended | ceiling at/above 11 of 13 rungs; A-200k/D-100k refuse; every supplementary within-K shape admits (C-99996, D-99999, E1, C1, E2) | ceiling == highest measured rung; D-100002 (100002) also admits arithmetically; nothing measured between 100002 and 200000 except A-200k at the ceiling |
| issue #27 residual risk | ceilings are operational proxies, not memory bounds; no memory-safety claim under ANY candidate; issue stays open | same; supplementary runs change nothing here | same |

## 9. Recommended candidate and rationale

Recommended candidate: **`indexColumnCountUpperBound = 100000`**.

- Admits every measured diverse synthetic shape within K (8k dispersed entities,
  repeated indexes, 50k wide columns, plus the within-K supplementary shapes
  of §7.5) with ≈20x arithmetic headroom over the synthetic heavy-normal
  baseline (≈5000 observations). The baseline and the margin are arithmetic
  against that synthetic baseline, not derived from user distributions, and
  no synthetic shape here is presented as representative of real user ER
  diagrams — so it does not over-restrict the measured classes.
- Refuses the T-25c single-line extreme class (200004 > 100000, with 2x
  margin) and the above-100000 legacy-flood class (D-100k at 100002 refuses; the at-ceiling E1 low-comma class at exactly 100000 admits) — the ceiling's stated purpose as a
  column-budget proxy against pathological inputs.
- Cost through the ceiling is measured, not assumed (normal runs, macOS:
  maximum observed text child wall 987 ms (E1-legacy1); linear with no cliff
  over the measured range — finite points cannot prove strict linearity beyond
  it). Treat JSON approx 5389 ms and peak RSS 563855360 B as measured-range
  maxima, never as bounds for arbitrary inputs. These measured maxima bound the
  probed inputs, not arbitrary-input worst cases.
  K/K+1 probes are cheaply generable under all earlier limits in every shape.
- Rejected 50000: the conservative choice — it refuses the measured 8.3k-entity
  dispersed class (C-50k, 50004 obs, 0.26 s text) and every supplementary
  within-K shape; the evidence gives no affirmative need for that strictness.
- Rejected 200000: no affirmative reason for the needed practicality — it
  admits the extreme single-line class the ceiling exists to bound and the
  heavier near-boundary D-100002 class, with nothing measured between 100002
  and 200000 except A-200k sitting exactly at the ceiling; maximizing K is
  not the goal.
- T-25c implication: a T-25c-scale document (derived observation ~200004)
  would refuse under the recommended ceiling. The committed T-25c test is
  unaffected: it runs on the tables pipeline, which never compares the index
  counter, so its exit-0 expectation holds regardless of this proposal.

## 10. K/K+1 reproducible boundary inputs

Shape B (many short canonical `IndexInfo` occurrences, repeated keys): the
cheapest probe shape — trivial generator, 880119-byte input (≈0.84 MiB),
uniform decode, no
warning diagnostics beyond `D_BOM_MISSING` info; it exercises the
repeated-key path (the single-giant-line path is already covered by T-25c and
the A-200k rung).

Document skeleton (both docs; UTF-8 without BOM, LF newlines; exactly two
blank lines precede `[Entity]`; the file ends with a single trailing LF,
which is the line terminator, not an extra blank line):

```text
# A5:ER FORMAT:21
<blank>
[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"
<blank>
<blank>
[Entity]
PName="many"
<20000 IndexInfo lines, see below>
Position="Main",100,100
<blank (= trailing newline)>
```

- Standard line (both docs except the K+1 last line):
  `IndexInfo="IX_B_<NNNNN>",0,"a<NNNNN>,b<NNNNN>",""` with NNNNN zero-padded
  to 5 digits, N = 1..20000. Raw value carries 4 commas → observes 1 + 4 = 5.
- K doc (`k100000.a5er`): 20000 standard lines → 20000 occurrences +
  80000 commas = **100000**. Lines counted: 5 header elements + (1 blank +
  1 `[Entity]` + 1 `PName` + 20000 keys + 1 `Position`) + trailing terminator
  = 20009 newline-terminated lines.
  bytes 880119, lines 20009, maxLineLength 43,
  SHA-256 `e28b3db73b474bb4a72f541d59243a4e5fb7cae342724455f7c15a1dd885ca23`.
- K+1 doc (`k100001.a5er`): 19999 standard lines plus a final 3-data-column
  line `IndexInfo="IX_B_20000",0,"a20000,b20000,c20000",""` (5 commas →
  observes 1 + 5 = 6) → 19999 × 5 + 6 = **100001** (20000 occurrences +
  80001 commas). The docs differ by exactly one added
  column. bytes 880126, lines 20009, maxLineLength 50,
  SHA-256 `e0f110153f08a8512ae0eaa5900c9960f4404900d1891caa2442b89ac943afe9`.

Executable generator (self-contained; regenerates both docs byte-identically):

```js
// node gen-boundary.mjs  ->  writes k100000.a5er, k100001.a5er
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const HEAD = ['# A5:ER FORMAT:21', '', '[Manager]', 'PageInfo="Main",3,"A4Landscape","$FFFFFF"', ''];
const pad5 = (i) => String(i).padStart(5, '0');
const std = (i) => `IndexInfo="IX_B_${pad5(i)}",0,"a${pad5(i)},b${pad5(i)}",""`;
const plus = (i) => `IndexInfo="IX_B_${pad5(i)}",0,"a${pad5(i)},b${pad5(i)},c${pad5(i)}",""`;
const build = (lines) => [...HEAD, '', '[Entity]', 'PName="many"', ...lines, 'Position="Main",100,100', ''].join('\n');
const k = [], k1 = [];
for (let i = 1; i <= 20000; i += 1) k.push(std(i));
for (let i = 1; i <= 19999; i += 1) k1.push(std(i));
k1.push(plus(20000));
for (const [name, lines] of [['k100000.a5er', k], ['k100001.a5er', k1]]) {
  const text = build(lines);
  writeFileSync(name, text);
  console.log(name, Buffer.byteLength(text, 'utf8'), createHash('sha256').update(text, 'utf8').digest('hex'));
}
```

Verify: compare printed SHA-256 values against the two recorded above, then
check the independent observation with `observed = Σ over the 20000 `IndexInfo=`
occurrences in `[Entity]` sections of (1 + commas in the raw value)` (must
print 100000 and 100001: 20000 + 80000 and 20000 + 80001) before running the
command.

## 11. Earlier-limit feasibility proof

Both boundary docs against every earlier gate (margins wide; nothing tripped):

| limit | ceiling | K doc | K+1 doc | margin |
|---|---|---|---|---|
| maxBytes | 67108864 | 880119 | 880126 | ≈66228738 B (≈66.2 MB decimal; 98.7% headroom) |
| maxLines | 2000000 | 20009 | 20009 | 1,979,991 lines (99.0%) |
| maxLineLength (UTF-16 units) | 4194304 | 43 | 50 | 4194254 units (99.99% headroom) |
| entityFieldOccurrences | 500000 | 0 | 0 | full (no `Field=` keys) |
| contentLineOccurrences | 1000000 | 20005 | 20005 | 979,995 (98.0%) |
| composedColumnsUpperBound | 4194304 | 0 | 0 | full (no `CommonField`) |
| relationColumnCountUpperBound | 32768 | 0 | 0 | full (no `Fields1`/`Fields2`) |

Prior-4 figures are identical for both docs. No read-limit refusal and no
prior-counter refusal occur: the only gate that fires on K+1 is
`indexColumnCountUpperBound`.
Independently probed through the real stages outside the refused arm
(`measure-probe`, same sources): K observes 100000 and admits; K+1 observes
100001 and refuses with `{counter: indexColumnCountUpperBound,
observed: 100001, ceiling: 100000}`; entityField 0/0, contentLine 20005/20005,
composed 0/0, relation 0/0. The K+1 document passes `scanSource` and
`measure(scan)` — the numbers above are measured, not assumed — and is
refused at post-scan admission.

The refusal `details` and the JSON envelope `details` are the SAME
measurement, not two independent pieces of evidence: one `E_LIMIT_BUDGET`
diagnostic object created by the pipeline, serialized once into the
envelope. The independent pieces of evidence are the character scan (§6)
and the measure-probe observation, which agree with it.

## 12. Boundary execution results

Separate child processes, candidate budget of §3 (index ceiling 100000). All four
executions below were re-validated by WU-7B on macOS Node 24.23.0/26.14.0 and
local Linux aarch64 Docker Node 24.22.3/26.14.0 (`n1`/`n2` jobs) plus
`--trace-gc` cross-checks (`t1` jobs): identical exits, phase-A codes,
stdout/stderr byte counts (K text 1720996 B, K json 17322074 B — 11 B more
than §12's 17322063 B for the 11-char-longer input path, see §4 — K+1 text
256 B, K+1 json 489 B, stderr 94 B), and the same refusal details.

- (a) K=100000 text: exit 0, `onPhaseACode` 0, admitted, no `E_LIMIT_BUDGET`
  (sole diagnostic is `D_BOM_MISSING` info), normal document envelope
  1720996 B in 27 chunks, counted==file, complete; wall parent 310.9 ms /
  child 241.0 ms; peakRSS 284508160 B; heap 11202696→116361600 (NOT peak).
- (a) K=100000 json: exit 0, admitted, 17322063 B envelope in 265 chunks,
  counted==file, complete; wall parent 1953.3 ms / child 1891.1 ms; peakRSS
  246530048 B; heap 12630160→74364472 (NOT peak).
- (b) K+1=100001 text: exit 1, `onPhaseACode` 1, refused, exactly one
  diagnostic — `E_LIMIT_BUDGET`, severity fatal, construct `Source`,
  details `{counter: indexColumnCountUpperBound, observed: 100001,
  ceiling: 100000}`; failed text envelope 256 B complete; stderr 94 B:
  `a5er: fatal: E_LIMIT_BUDGET: The input would need more work than the
  processing budget allows`; wall parent 80.4 ms / child 25.7 ms; peakRSS
  101548032 B.
- (b) K+1=100001 json: exit 1, refused; the 489 B stdout file parses as JSON
  with `command: "indexes"`, `status: "failed"`, `result: null`, and exactly
  one diagnostic carrying code `E_LIMIT_BUDGET`, severity `fatal`,
  `details.counter: "indexColumnCountUpperBound"`,
  `details.observed: 100001`, `details.ceiling: 100000`,
  `construct: "Source"`; same 94 B stderr line; counted==file, complete;
  wall parent 79.1 ms / child 25.3 ms; peakRSS 102367232 B.
- The K+1 observation is established by two independent computations agreeing
  with the single pipeline diagnostic: independent char scan 100001 ==
  measure-probe observation 100001 == refusal `details.observed` 100001 (the
  same diagnostic object the JSON envelope serializes; see §11 — the envelope
  details are not a second independent measurement). A direct `measure()` on
  the refused `IntegrationInput` is null by construction (no scan retained),
  not a third computation.
- Not-success checklist: none occurred — no read-limit or prior-counter
  refusal, no OOM, no timeout, no abnormal exit, no generation failure, no
  incomplete stdout, and K+1 was not admitted.

## 13. CI cost assessment

Measured K/K+1 4-run parent-wall totals (text+json, K admits + K+1 refuses):
macOS arm64 Node 24.23.0 ~2.2 s; macOS arm64 Node 26.14.0 ~2.3 s; local Linux
aarch64 Docker Node 24.22.3 ~2.8 s and Node 26.14.0 ~2.4 s (local containers,
NOT GitHub-hosted runners). Per-execution figures (macOS Node 24.23.0;
Linux figures are process-self `getrusage`, macOS figures external `time -l`):
generator 0.042 s wall for both docs plus recipes and SHA-256; inputs
880119 B + 880126 B; K text 241 ms child (311 ms parent, RSS 284508160 B,
out 1720996 B); K json 1891 ms child (RSS 246530048 B, out 17322063 B); K+1
refusal ~26 ms child (~80 ms parent, RSS 101548032 B text / 102367232 B json,
out 256 B / 489 B + 94 B stderr); heap.after max 116361600 B (K text), NOT a
peak; cleanup is file deletion (≈19043804 B of stdout output total, instant).
Ulimits and container caps were not captured in the WU-7B logs and are not
claimed here.

Existing GitHub Actions record (downloaded `ci.log`, timestamps verified): Test
step 57–87 s on Ubuntu (57 s node 26, 86 s node 24) and 91–103 s on Windows
(91 s node 24, 103 s node 26); whole jobs 79–142 s per the GH record (the
downloaded log's first-to-last timestamps span 76–139 s); job timeout 15 minutes
(900 s, `timeout-minutes: 15` in `.github/workflows/ci.yml`). Relation to the
suite: a text-only K/K+1 probe costs ~0.3 s; with K json ~2.2–2.8 s across
the four measured platform configurations — a small fraction of the recorded 57–103 s Test-step budget and negligible against the 15-minute job timeout. Probe cost
scales with the chosen shape (B-shape used here precisely to stay cheap; a
D-shape json probe at K measured 47639606 B output). Full-matrix
pre-calibration is not required: the WU-8 full-matrix CI is the final
feasibility gate.

Unmeasured (labeled, not claimed): Windows calibration, GitHub-hosted
calibration, x86_64, and anything not listed as measured. Now measured
(since the original ladder): macOS Node 26 and local Linux aarch64 Docker
(Node 24/26) — see §7.5. No workflow was added or changed in this work.
Out-of-band method to obtain the remaining figures: execute the same `/tmp`
scripts (generators, child, sequential driver with the candidate budget) on
matching hosts — e.g. `node:24` / `node:26` containers on Linux plus a
Windows Node host — and record before/after, or read the numbers off a WU-8
draft run if that unit adds a probe.

## 14. Residual risks and limitations

- Measured platforms: macOS arm64 (Node 24.23.0 and 26.14.0) and local Linux
aarch64 Docker (Node 24.22.3 and 26.14.0) — see §§7.5, 12–13. Not measured:
Windows, GitHub-hosted runners, x86_64, and anything not listed as
measured.
- The ceilings are operational proxies, not memory bounds (see
  `src/budget/admission.ts`): a proxy cannot bound memory, and the runtime's
  own limits are environment-specific. No memory-safety claim follows from
  this report under any candidate.
- Output amplification: json output at the ceiling reaches tens of megabytes; the largest measured single output is E1-legacy1 json at K with 86368657 B (≈82.4 MiB), not the D-shape (D-shape json at ~K measured 47639606 B, ≈45.4 MiB); probes and consumers should
prefer text or small shapes where output size matters.
- Heap-peak wording, reconciled with §7.5: no strict instantaneous mid-run heap
maximum was captured (synchronous pipeline; discrete GC events and samples
only — see §4). What exists instead: max observed heap 413300176 B (GC
pre-GC `usedHeapSize`, E1 text), per-chunk sample maxima (e.g.
405954800 B @stdout-write-169, same run), phase-A-end heaps (e.g.
171914440 B), and exit heaps. Peak RSS (external `ru_maxrss`, max
563855360 B) is a different quantity from heap before/after, from
`maxTotal`, and from external/ArrayBuffer allocations (max `maxExternal`
5524140 B and max `arrayBuffers` 1454963 B observed). Observed maxima are
reported maxima, never bounds for arbitrary
inputs.
- Issue #27 stays open with this report as input, not as closure: a ceiling
  refuses pathological documents earlier; it does not prove safety.

## 15. Reproduction instructions

Requires the repository at revision `f698f76` (or later, re-verify), node 24,
and pnpm 11:

1. `pnpm install --frozen-lockfile` then `pnpm build`; confirm `dist/`
   mtimes postdate the checkout and `git status --porcelain` is empty.
2. Save the §10 generator as `gen-boundary.mjs`, run
   `node gen-boundary.mjs`, and confirm both printed SHA-256 values match
   §10. Independently verify 100000 / 100001 with the comma-count formula.
3. Run each document through the real command in its own process with the
   §3 candidate budget, e.g. minimal verifier sketch (streams to files,
   prints exit/admitted/measured):

```js
// node verify-one.mjs <input.a5er> <out> <err> <text|json>
import { createWriteStream } from 'node:fs';
import { runIndexesCommand } from './dist/indexes-command.js';
import { createPipeline } from './dist/pipeline.js';
import { integrate, isLoadedInput } from './dist/validate/index.js';
import { measure } from './dist/budget/measure.js';
const [input, out, err, format] = process.argv.slice(2);
const budget = { profile: 'indexes', composedColumnsUpperBound: 4194304,
  relationColumnCountUpperBound: 32768, entityFieldOccurrences: 500000,
  contentLineOccurrences: 1000000, indexColumnCountUpperBound: 100000 };
const wrap = (ws) => ({ write: (c, cb) => ws.write(c, cb),
  once: (e, l) => ws.once(e, l), on: (e, l) => ws.on(e, l),
  off: (e, l) => ws.off(e, l),
  get errored() { return ws.errored; }, get destroyed() { return ws.destroyed; } });
const ows = createWriteStream(out), ews = createWriteStream(err);
const base = createPipeline(budget);
let captured = null;
const exit = await runIndexesCommand({ path: input, name: null, format,
  stdout: wrap(ows), stderr: wrap(ews), pipeline: (p) => (captured = base(p)) });
ows.end(); ews.end();
const integration = integrate(captured);
console.log(JSON.stringify({ exit, admitted: isLoadedInput(captured),
  measured: isLoadedInput(captured) ? measure(captured.scan).counters.indexColumnCountUpperBound : null,
  diagnostics: integration.diagnostics }));
```

4. Expected: `k100000.a5er` → exit 0, admitted, measured 100000, one
   `D_BOM_MISSING` info; `k100001.a5er` → exit 1, not admitted, exactly one
   `E_LIMIT_BUDGET` fatal with the §12 details. Parse the K+1 json stdout
   file and compare field by field against §12.
5. Full per-run harnesses used here (`wu7a-gen*.mjs`, `wu7a-runner-child.mjs`,
   `wu7a-runner-parent*.mjs`) lived in `/tmp` and are not committed; the
   method (§4), recipes (§10), and budget (§3) above are sufficient to
   reproduce every figure.
### 15.1 Scaling-ladder reproduction (practical sufficiency; no new framework)

The 13-rung ladder plus 3 supplementary within-K fixtures regenerate
byte-identically from these rules (the WU-7B `gen.py` implements exactly
them; the WU-7A `wu7a-gen2-scale.mjs` the 13 ladder rungs):

- Document envelope: `# A5:ER FORMAT:21`, blank, `[Manager]`,
  `PageInfo="Main",3,"A4Landscape","$FFFFFF"`, blank (header block), then
  entity blocks, then a single trailing LF (the terminator, not an extra
  blank line). Each entity block is exactly: one blank line, `[Entity]`,
  `PName="<name>"`, the keys, `Position="Main",100,100`. Lines counted =
  newline-terminated lines (trailing LF popped, no phantom line).
- Shape A (1 record/doc): `A-<N>-<pad>-<label>` with N data columns
  zero-padded to `pad` digits (`c000001` style), except 5 positions
  `(k+1)*N//6-1` (k = 0..4) replaced by `LONG_` + 189 `x` + `_` +
  3-digit index. Rungs: (197,3), (9997,4), (49997,5), (199997,6),
  (99997,5, supplementary). Index line:
  `IndexInfo="IX_WIDE_<label>",0,"<cols>",""` in one `PName="wide"` entity. File
  names encode the spec (`A:<N>:<pad>:<label>` → `A-<N>-<pad>-<label>.a5er`);
  the label carries N+3, the observation (e.g. `A-99997-5-100k`, obs 100000).
- Shape B (M records/doc): `B-<M>`, M lines
  `IndexInfo="IX_B_<5-digit>",0,"a<5-digit>,b<5-digit>",""` in one
  `PName="many"` entity. Rungs: 200, 2000, 20000 (= the K doc, same SHA).
- Shape C (E records/doc): `C-<E>`, E entities `ent_<5-digit>` each with one
  `IndexInfo="IX_C_<t>",0,"p<t>,q<t>,r<t>",""`. Rungs: 50, 834, 8334,
  16666 (supplementary).
- Shape D (L records/doc): `D-<L>`, L lines `Index=IX_L_<5-digit>=<flag>,la<5-digit>,lb<5-digit>`
  with 5-digit names plus exactly 4 `IndexOption=OPT_<2-digit>` lines in one
  `PName="legacy"` entity. Rungs: 200, 3334, 33334; plus D-33333
  (supplementary, obs 99999).
- Budgets: pilot rungs use the pilot budget (§7.1/§7.2 header; index ceiling
  1000000, everything admits); candidate-budget runs use §3 (index ceiling
  100000). Independent counter: for each line, if its section is `Entity`
  and its key is `IndexInfo`/`Index`, occurrences += 1 and commas += count of
  `,` in the raw value; observed = occurrences + commas (assert equal).
  `contentLineOccurrences` counts section headers plus non-blank non-comment
  lines; `entityFieldOccurrences` counts `Field=` keys in Entity sections
  (0 everywhere here).
- Runner composition: one isolated child process per (input, format, budget)
  through the real `runIndexesCommand` with an injected
  `createPipeline(withResourceBudget(...))` budget, stdout/stderr to real
  files (byte-counted, never concatenated), `time`-based external peak RSS
  on macOS (`/usr/bin/time -l`) vs process-self `getrusage` on Linux;
  WU-7B child additionally samples `used_heap_size` and runs GCProfiler in
  `instr` mode. Archive the inputs by SHA-256; the ladder table below is the
  acceptance list (WU-7B regeneration values):

| file | bytes | lines | maxLine | obs | occ | commas | SHA-256 |
|---|---|---|---|---|---|---|---|
| A-197-3-200.a5er | 2105 | 10 | 1985 | 200 | 1 | 199 | `801c72032297cf991b28490dc0616ccd48eef765af2cb833d1223ed349923f42` |
| A-9997-4-10k.a5er | 61097 | 10 | 60977 | 10000 | 1 | 9999 | `83832f4154af9c48d6615c417b2656f3965b9423869e996918b00252f71541ad` |
| A-49997-5-50k.a5er | 351089 | 10 | 350969 | 50000 | 1 | 49999 | `843846d832d3a2f5174442240d466b8512970e137ffcb61b539054aa0704b892` |
| A-199997-6-200k.a5er | 1601082 | 10 | 1600962 | 200000 | 1 | 199999 | `64e67213564538b7db0e33875dbd1708fdeb11f9830ebac8b8c312795465de7e` |
| B-200.a5er | 8919 | 209 | 43 | 1000 | 200 | 800 | `e9d030e5034cf97853a6948d5c80cb3ef942d335a32da4a141abb9620826684e` |
| B-2000.a5er | 88119 | 2009 | 43 | 10000 | 2000 | 8000 | `2f0df29d7118ca10d5907c1964f3edd07e8dc0eeea4ba65a43de2999074d6994` |
| B-20000.a5er | 880119 | 20009 | 43 | 100000 | 20000 | 80000 | `e28b3db73b474bb4a72f541d59243a4e5fb7cae342724455f7c15a1dd885ca23` |
| C-50.a5er | 5222 | 255 | 50 | 300 | 50 | 250 | `dba34adf909c002e521b834d56d7213f7d5a440dd5ca6c26a790aa487531e9aa` |
| C-834.a5er | 85974 | 4175 | 50 | 5004 | 834 | 4170 | `f70d8da236d6f7c8a801c8d012bc0fa2bf90a5259e94d282487d1cd90ac680e9` |
| C-8334.a5er | 858474 | 41675 | 50 | 50004 | 8334 | 41670 | `b8a1f55c86435771f23458bf7a2ab39f0d08096c9f226fec8eb5a182d0f022ac` |
| D-200.a5er | 7197 | 213 | 41 | 600 | 200 | 400 | `d55e153bdbf4d29d4d51e765ef4575879bd60cfdcb2c0b57802ab3de2591be02` |
| D-3334.a5er | 116887 | 3347 | 41 | 10002 | 3334 | 6668 | `aeefd5d64bae07d654de0d0298c56420de71b12be0045a649e8ae8fdf44ee802` |
| D-33334.a5er | 1166887 | 33347 | 41 | 100002 | 33334 | 66668 | `0f96b969d267b4016bd8b133db4bea1f97627b0f497f7193aa5938b0163f7e63` |
| A-99997-5-100k.a5er | 701090 | 10 | 700970 | 100000 | 1 | 99999 | `f99db80a381e17158d0b0e6b3aeff22a225f51164a06c8e321a8d045c6883d8f` |
| C-16666.a5er | 1716670 | 83335 | 50 | 99996 | 16666 | 83330 | `a1e8ba8ac60b984b987e072393d2fd51f364d99e2ca19363cb1483982f9215d6` |
| D-33333.a5er | 1166852 | 33346 | 41 | 99999 | 33333 | 66666 | `67ae6258184e28876ec834459dbd2bdf47727a7ee0051112c93d6f1b71afeba1` |

Supplementary shapes (key parameters only; same envelope/counter/runner
rules): E1 low-comma legacy-heavy (100000 × `Index=<6-digit name>`, 0
commas, 1 entity); C1 dispersed single-column (25000 entities × 1
3-comma canonical line); E2 canonical low-comma (100000 × bare
`IndexInfo="<name>"`, 0 commas, 1 entity). Byte/line/maxLine figures in
§7.5.

Unit 1 pilots (preliminary; out of strict scope — 4 tiny shapes, brief rules
only): A — 1 entity, 1 canonical line, 200 data columns with 5 × ~200-char
LONG names (obs 203); B — 1 entity, 200 × 2-data-column canonical lines
(obs 1000); C — 50 entities × 1 × 3-data-column canonical line (obs 300); D —
1 entity, 200 legacy 2-data-column lines + 4 `IndexOption` lines (obs 600).
UTF-8 no BOM, LF, same envelope and counter rules as above.

## 16. Pending independent review and approval

- This report records no approval: no decision, no approver, no date, no
  approval URL. The candidate value is a proposal awaiting evaluation.
- This revision incorporates the WU-7B conditional-review corrections E1–E7
  using already-acquired evidence only; no new measurements, no candidate
  change, no product-code change, and still no approval of any kind.
- Required next step: independent evaluation of this report by a reviewer who
  is not the WU-8 author (WU-7B), covering the recipe, the K/K+1
  observations, the earlier-limit proof, the boundary behaviour, and the CI
  cost, before any enable step.
- The ceiling value and any enabling change remain separate authorizations;
  neither is granted by this report, and this report changes no shipped
  behaviour on its own.
