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
- Build: `pnpm build` (`tsc -p tsconfig.json`), exit 0. Rebuilt `dist/`
  (gitignored) files carry mtime `2026-12-09T15:47:28+0900`, after the HEAD
  commit, proving the measured revision is the rebuilt HEAD revision.
- Behaviour proof: one Unit 1 pilot (`shape-c-dispersed.a5er`, text, pilot
  budget) re-run on the rebuilt revision produced byte-identical results to the
  pre-rebuild run (exit 0, measured 300, stdout 5235 B).
- Run commands (all under `/tmp`, nothing committed):
  `node /tmp/wu7a-gen.mjs`, `node /tmp/wu7a-gen2-scale.mjs`,
  `node /tmp/wu7a-gen3-boundary.mjs` (generators);
  `node /tmp/wu7a-runner-child.mjs --input … --stdout-file … --stderr-file … \
  --report-file … --format text|json --budget '<budget JSON>'` (one isolated
  child process per measurement);
  `node /tmp/wu7a-runner-parent*.mjs` (sequential drivers, per-run timeout
  60 s in Units 1–2 pilots, 300 s in Unit 2 ladder and Unit 3).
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
composed, relation, index (then the pre-scan pair entityField, contentLine).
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
- One isolated child process per run, sequential, one at a time; per-run
  timeout (60 s pilots, 300 s ladder/boundary); `/tmp` disk monitored per run;
  stop at the first safety cap with the stop reason (never hit; see §7).
- Peak RSS is observed externally (`ru_maxrss`); the child additionally reports
  heap before/after with the stated limit that it is **not** a peak: the
  pipeline is synchronous (`(path) => IntegrationInput`), so in-process
  interval timers cannot fire mid-run, and `heap.after` shows settled leftovers,
  not the mid-run peak (second envelope copy, transient decode arrays).
- Output integrity: writer-chunk byte sum versus file size must match
  (`counted==file`); exit code, `onPhaseACode`, stderr bytes, diagnostic
  counter/observed/ceiling, and completeness are recorded per run.
- Approximations are labeled: wall figures carry ~3% run-to-run variance
  (observed: D-100k json 3637 ms vs 3733 ms); all figures are single-platform
  (see §2); ratios are computed, not measured absolutes, where stated.

## 5. Synthetic input generators

All inputs are synthetic, deterministic (no randomness), UTF-8 without BOM,
LF newlines, and contain no real data. No `.a5er` file is committed.

- `/tmp/wu7a-gen.mjs` (Unit 1): 4 tiny pilots, one per required shape.
- `/tmp/wu7a-gen2-scale.mjs` (Unit 2): 13-fixture scaling ladder
  (`/tmp/wu7a-data2/`, 26 runs with text+json).
- `/tmp/wu7a-gen3-boundary.mjs` (Unit 3): exact-K / exact-K+1 pair
  (`/tmp/wu7a-data3/`), 42 ms wall for both docs plus recipes and SHA-256.

Raw-value construction: a canonical line is
`IndexInfo="<name>",<flag>,"<col1>,<col2>,…","<option>"`; a legacy line is
`Index=<name>=<flag>,<col1>,<col2>,…` plus optional `IndexOption=` lines
(which the counter ignores). The observation counts commas over the whole raw
value after `IndexInfo=` / `Index=`, including name/flag/option separators.

## 6. Workload shapes and independent observation formulas

- Shape A, wide-column-list (incl. long index/column names): one entity, one
  canonical `IndexInfo` with N data columns. Observed = N + 3.
- Shape B, many-index-occurrences (short indexes, repeated keys): M canonical
  2-data-column lines in one entity. Observed = 5M.
- Shape C, many-entities dispersed: E entities with one 3-data-column
  canonical line each. Observed = 6E.
- Shape D, legacy-heavy (split/join, `S_LEGACY_KEY`/`S_DUPLICATE_KEY`):
  L legacy 2-data-column `Index=` lines. Observed = 3L.
- Independent formula (truth check every run): observed =
  1 + total commas over `IndexInfo=`/`Index=` raw values, recomputed by an
  independent character scan; it must equal
  `measure()`'s `counters.indexColumnCountUpperBound`. Early generator
  expectations that counted only in-list commas were wrong (e.g. 200 not 203)
  and were corrected on the record; measured==independent in every run.
- Relation to T-25c: committed `tests/indexes-command.test.ts:1186-1400` is
  the single-huge-line extreme — one 200001-character index name, 200001
  distinct columns, `WIDE_INDEX_LINE` 1688918 chars, staged file 1689040
  bytes, 9 lines, exit 0 both formats. Its derived observation is
  1 + (1 + 1 + 200000 + 1) = 200004. T-25c runs on `TABLES_PIPELINE`, which
  never reads `indexColumnCountUpperBound`, so no candidate K affects that
  test. The A-200k ladder rung (single 1.6 MB line, obs 200000) is this
  unit's independent T-25c-scale verification.

## 7. Measurement results

### 7.1 Pilot table (Unit 1, pilot budget with index ceiling 1000000; all admitted, exit 0, phaseACode 0)

| run | shape | format | src bytes/lines/maxLine | canon/legacy/ent/dec | indep/meas | prior-4 observed | wall parent/child | peakRSS | heap before→after (NOT peak) | stdout B | stderr B |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 01 | A wide + long names | text | 2146/10/2026 | 1/0/1/1 | 203/203 | comp 0, rel 0, entF 0, contL 6 | 60.2/6.5 ms | 67272704 | 7549504→8246568 | 3032 | 0 |
| 02 | A wide + long names | json | 2146/10/2026 | 1/0/1/1 | 203/203 | comp 0, rel 0, entF 0, contL 6 | 53.5/8.4 ms | 66125824 | ~7.5M→~8.3M | 28724 | 0 |
| 03 | B repeated keys | text | 7719/209/41 | 200/0/1/200 | 1000/1000 | comp 0, rel 0, entF 0, contL 205 | 54.9/10.7 ms | 70418432 | ~7.6M→~9.9M | 16777 | 0 |
| 04 | B repeated keys | json | 7719/209/41 | 200/0/1/200 | 1000/1000 | comp 0, rel 0, entF 0, contL 205 | 70.4/24.2 ms | 73613312 | ~7.5M→~10.5M | 164131 | 0 |
| 05 | C dispersed | text | 4722/255/42 | 50/0/50/50 | 300/300 | comp 0, rel 0, entF 0, contL 202 | 53.4/8.7 ms | 69566464 | ~7.5M→~11.5M | 5235 | 0 |
| 06 | C dispersed | json | 4722/255/42 | 50/0/50/50 | 300/300 | comp 0, rel 0, entF 0, contL 202 | 61.6/10.0 ms | 70238208 | ~7.5M→~11.9M | 59522 | 0 |
| 07 | D legacy | text | 5997/213/41 | 0/200/1/200 leg | 600/600 | comp 0, rel 0, entF 0, contL 209 | 57.0/14.0 ms | 71401472 | 7669304→9934800 | 23151 | 0 |
| 08 | D legacy | json | 5997/213/41 | 0/200/1/200 leg | 600/600 | comp 0, rel 0, entF 0, contL 209 | 75.9/31.7 ms | 71958528 | 7665856→10466880 | 273514 | 0 |

Every pilot: refusal null, counted==file, stdout complete, 0 timeouts/signals.
Diagnostics benign only (all runs carry one `D_BOM_MISSING` info; D runs
carry 408 info/warning diagnostics incl.
`S_LEGACY_KEY`/`V_INDEX_LEGACY_ONLY`/`S_DUPLICATE_KEY`, none on stderr).
Text total 48195 B vs json total 525891 B, ratio 10.912 (pilot scale).

### 7.2 Scaling table (Unit 2, pilot budget; every rung admitted, exit 0)

| shape | obs (measured) | text wallC | text out | text RSS | json wallC | json out | json RSS | json/text |
|---|---|---|---|---|---|---|---|---|
| A wide | 200 | 7 ms | 2995 B | 63.6 MB | 9 ms | 28289 B | 62.9 MB | 9.4x |
| A wide | 10000 | 23 ms | 61987 B | 81.8 MB | 169 ms | 1224466 B | 85.4 MB | 19.8x |
| A wide | 50000 | 80 ms | 351979 B | 112.6 MB | 756 ms | 6254443 B | 107.2 MB | 17.8x |
| A wide | 200000 (T-25c scale) | 293 ms | 1601973 B | 245.0 MB | 2947 ms | 25604424 B | 234.4 MB | 16.0x |
| B many-occ | 1000 | 10 ms | 17983 B | 67.9 MB | 25 ms | 167730 B | 69.7 MB | 9.3x |
| B many-occ | 10000 | 44 ms | 170989 B | 107.3 MB | 188 ms | 1697899 B | 98.4 MB | 9.9x |
| B many-occ | 100000 | 250 ms | 1720996 B | 271.6 MB | 1812 ms | 17322068 B | 235.9 MB | 10.1x |
| C dispersed | 300 | 10 ms | 5745 B | 66.9 MB | 15 ms | 60817 B | 67.8 MB | 10.6x |
| C dispersed | 5004 | 45 ms | 80235 B | 102.3 MB | 143 ms | 1027361 B | 109.9 MB | 12.8x |
| C dispersed | 50004 | 258 ms | 801080 B | 282.5 MB | 1212 ms | 10537771 B | 265.6 MB | 13.2x |
| D legacy | 600 | 12 ms | 24381 B | 67.6 MB | 31 ms | 279512 B | 68.6 MB | 11.5x |
| D legacy | 10002 | 66 ms | 386359 B | 109.7 MB | 388 ms | 4685988 B | 104.9 MB | 12.1x |
| D legacy | 100002 | 475 ms | 3946400 B | 337.4 MB | 3733 ms | 47639606 B | 278.5 MB | 12.1x |

Tendency: load grows roughly linearly with observation on every shape in both
formats; no cliff through 200k. Per-observation text cost: A ~1.5 µs,
B ~2.4 µs, C ~5 µs (entity overhead at 8334 entities), D ~4.7 µs
(diagnostics-heavy: 66676 diagnostics at 100k, all info/warning, none on
stderr). Text amplification: A ~8 B/obs, B ~17 B/obs, C ~16 B/obs,
D ~39 B/obs. Peak RSS 63–340 MB (node baseline ~63–68 MB); heap.after max
175 MB (D-100k text).

### 7.3 Text vs JSON cost at scale

JSON costs ~10–20x the stdout bytes and ~3–8x the wall time of text at equal
observation (D 12.1x/7.9x, B 10.1x/7.2x, C 13.2x/4.7x, A-200k 16.0x/10.1x).
The Unit 1 pilot ratio (10.9x) sits inside the scale range. Largest single
output: D-100k json 47.6 MB in 727 chunks, counted==file, complete.

### 7.4 Failed, stopped, and unmeasured rows

No run failed, stopped, or was re-attempted in any unit: 8/8 pilots and 26/26
ladder rungs admitted with exit 0; 4/4 boundary executions behaved as designed
(see §12); no timeout (max child wall 3.7 s vs 300 s cap), no OOM, no abnormal
exit, no generation failure, no incomplete stdout. Unmeasured (not claimed):
any platform other than §2's macOS arm64 host, Node 26, and GitHub-hosted
runner behaviour (see §13).

## 8. Comparison of candidate ceilings

Shortlist 50000 / 100000 / 200000. Admit/refuse per candidate is arithmetic
from measured observations (no candidate ceilings injected during scaling).

| criterion | K=50000 | K=100000 (recommended) | K=200000 |
|---|---|---|---|
| normal workload usability | admits fixtures (≤277) and heavy-normal (1000s of obs) with big margin | same, plus ~20x headroom over heavy-normal (20k 2-col indexes / 8k indexed entities still admit) | same, larger margin |
| 4-shape equality | refuses C-50k (50004, 0.26 s text) and everything above: an 8k-entity diagram refused — over-restrictive for dispersed-legitimate shapes | admits C-50k, B-100k exactly (100000), A-50k; refuses D-100k (100002) and A-200k | admits every measured rung (A-200k admits exactly at ceiling); refuses only T-25c proper (200004) |
| peak heap/RSS (this machine) | ≤ ~113 MB RSS through ceiling | ≤ ~340 MB RSS / 175 MB heap.after through ceiling (100k rungs measured) | ≤ ~250 MB RSS through ceiling (200k A measured); nothing measured above |
| wall time (this machine) | ≤ 80 ms text / 760 ms json through ceiling | ≤ 475 ms text / 3.7 s json through ceiling | ≤ 293 ms text / 2.9 s json at ceiling; beyond unmeasured |
| stdout amplification | bounded by ceiling × per-shape rate | D-shape json at K ~48 MB worst case (probe-shape dependent) | D-shape json at K ~95 MB worst case |
| source-limit / prior-ceiling headroom | K generable in every shape far below maxLine/maxLines/maxBytes/pre-scan ceilings | same (single-line K+1 ~800 KB < 4.19 MB maxLine; multi-line trivially) | same (single-line K+1 ~1.6 MB < 4.19 MB) |
| K/K+1 generability | exact-K and K+1 producible in all 4 shapes | same | same |
| WU-8 CI probe cost estimate | cheapest (K file ~0.4–0.9 MB; K+1 refusal ~ms) | moderate (K file ~0.9 MB; K json probe B-shape ~17 MB / D-shape ~48 MB; refusal ~ms) | dearest (K file ~1.6 MB; K json probe up to ~95 MB D-shape) |
| headroom vs measured data | ceiling below 4 of 13 ladder rungs (stress rungs refuse: intended) | ceiling at/above 11 of 13 rungs; only A-200k/D-100k refuse | ceiling == highest measured rung (zero measured headroom above) |
| issue #27 residual risk | ceilings are operational proxies, not memory bounds; single-platform evidence; no memory-safety claim under ANY candidate | same | same |

## 9. Recommended candidate and rationale

Recommended candidate: **`indexColumnCountUpperBound = 100000`**.

- Admits every large-but-legitimate shape measured (8k dispersed entities, 20k
  repeated indexes, 50k wide columns) with ≥20x headroom over heavy-normal
  use, so it does not over-restrict normal use.
- Refuses the T-25c single-line extreme class (200004 > 100000, with 2x
  margin) and the 100k+ legacy-flood class — the ceiling's stated purpose as a
  column-budget proxy against pathological inputs.
- Cost through the ceiling is measured, not assumed, on this platform (≤0.5 s
  text, ≤3.7 s worst-case json, ≤340 MB RSS), linear with no cliff; K/K+1
  probes are cheaply generable under all earlier limits in every shape.
- Rejected 50000: refuses the C-50k-class dispersed diagram (50004 obs,
  0.26 s text) — over-restrictive for legitimate dispersed shapes.
- Rejected 200000: admits the extreme single-line class the ceiling exists to
  bound, with zero measured headroom above the ceiling (the highest rung sits
  exactly at it); maximizing K is not the goal.
- T-25c implication: a T-25c-scale document (derived observation ~200004)
  would refuse under the recommended ceiling. The committed T-25c test is
  unaffected: it runs on the tables pipeline, which never compares the index
  counter, so its exit-0 expectation holds regardless of this proposal.

## 10. K/K+1 reproducible boundary inputs

Shape B (many short canonical `IndexInfo` occurrences, repeated keys): the
cheapest probe shape — trivial generator, ~0.9 MB input, uniform decode, no
warning diagnostics beyond `D_BOM_MISSING` info; it exercises the
repeated-key path (the single-giant-line path is already covered by T-25c and
the A-200k rung).

Document skeleton (both docs; UTF-8 without BOM, LF newlines, trailing
newline):

```text
# A5:ER FORMAT:21
<blank>
[Manager]
PageInfo="Main",3,"A4Landscape","$FFFFFF"
<blank>
[Entity]
PName="many"
<20000 IndexInfo lines, see below>
Position="Main",100,100
<blank (= trailing newline)>
```

- Standard line (both docs except the K+1 last line):
  `IndexInfo="IX_B_<NNNNN>",0,"a<NNNNN>,b<NNNNN>",""` with NNNN zero-padded
  to 5 digits, N = 1..20000. Raw value carries 4 commas → observes 5.
- K doc (`k100000.a5er`): 20000 standard lines → 20000 × 5 = **100000**.
  bytes 880119, lines 20009, maxLineLength 43,
  SHA-256 `e28b3db73b474bb4a72f541d59243a4e5fb7cae342724455f7c15a1dd885ca23`.
- K+1 doc (`k100001.a5er`): 19999 standard lines plus a final 3-data-column
  line `IndexInfo="IX_B_20000",0,"a20000,b20000,c20000",""` (5 commas →
  observes 6) → 99995 + 6 = **100001**. The docs differ by exactly one added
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
check the independent observation with
`observed = 1 + total commas over IndexInfo= raw values` (must print 100000
and 100001) before running the command.

## 11. Earlier-limit feasibility proof

Both boundary docs against every earlier gate (margins wide; nothing tripped):

| limit | ceiling | K doc | K+1 doc | margin |
|---|---|---|---|---|
| maxBytes | 67108864 | 880119 | 880126 | ~66.2 MB (98.7% headroom) |
| maxLines | 2000000 | 20009 | 20009 | 1,979,991 lines (99.0%) |
| maxLineLength (UTF-16 units) | 4194304 | 43 | 50 | ~4.19 M chars |
| entityFieldOccurrences | 500000 | 0 | 0 | full (no `Field=` keys) |
| contentLineOccurrences | 1000000 | 20005 | 20005 | 979,995 (98.0%) |
| composedColumnsUpperBound | 4194304 | 0 | 0 | full (no `CommonField`) |
| relationColumnCountUpperBound | 32768 | 0 | 0 | full (no `Fields1`/`Fields2`) |

Prior-4 figures are identical for both docs. No read-limit refusal and no
prior-counter refusal occur: the only gate that fires on K+1 is
`indexColumnCountUpperBound`.

## 12. Boundary execution results

Separate child processes, candidate budget of §3 (index ceiling 100000):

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
- The K+1 observation is proven three ways (the refused document never
  reaches `measure()`, so a direct measured value is null by construction):
  independent char scan 100001 == refusal `details.observed` 100001 ==
  JSON envelope `details.observed` 100001.
- Not-success checklist: none occurred — no read-limit or prior-counter
  refusal, no OOM, no timeout, no abnormal exit, no generation failure, no
  incomplete stdout, and K+1 was not admitted.

## 13. CI cost assessment

Measured (local macOS arm64 M4, node v24.23.0 — **not** GitHub Actions
evidence): generator 0.042 s wall for both docs plus recipes and SHA-256;
inputs 880119 B + 880126 B; K text 241 ms child (311 ms parent, RSS 271 MB,
out 1.72 MB); K json 1891 ms child (RSS 235 MB, out 17.3 MB); K+1 refusal
~26 ms child (~80 ms parent, RSS ~97 MB, out 256 B / 489 B + 94 B stderr);
heap.after max 116 MB (K text), NOT a peak; cleanup is file deletion
(<20 MB total, instant).

Relation to the suite: a text-only K/K+1 probe costs ~0.3 s; with K json
~2.2 s — a small fraction of the ~60 s suite budget and negligible against
the 15-minute job timeout. Probe cost scales with the chosen shape (B-shape
used here precisely to stay cheap; a D-shape json probe at K would emit
~48 MB).

Unmeasured (labeled, not claimed): Ubuntu/Windows runners, Node 26 (local
node is v24.23, so major 24 is covered on macOS only), GitHub-hosted
CPU/memory behaviour, cold-cache install plus build inside CI. No workflow
was added or changed in this work. Out-of-band method to obtain these
figures: execute the same `/tmp` scripts (generators, child, sequential
driver with the candidate budget) on matching hosts — e.g. `node:24` /
`node:26` containers on Linux plus a Windows Node host — and record
before/after, or read the numbers off a WU-8 draft run if that unit adds a
probe.

## 14. Residual risks and limitations

- Single platform: every figure in §§7–13 was measured on one macOS arm64
  host (§2). Nothing about Ubuntu, Windows, Node 26, or CI runners is
  measured; §13 labels each unmeasured item.
- The ceilings are operational proxies, not memory bounds (see
  `src/budget/admission.ts`): a proxy cannot bound memory, and the runtime's
  own limits are environment-specific. No memory-safety claim follows from
  this report under any candidate.
- Output amplification: json output at the ceiling reaches tens of megabytes
  in the worst shape (D-shape json at K ~48 MB measured pace); probes and
  consumers should prefer text or small shapes where output size matters.
- Heap-peak approximation: no mid-run heap peak was captured (synchronous
  pipeline; see §4). Peaks are external RSS observations only.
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

## 16. Pending independent review and approval

- This report records no approval: no decision, no approver, no date, no
  approval URL. The candidate value is a proposal awaiting evaluation.
- Required next step: independent evaluation of this report by a reviewer who
  is not the WU-8 author (WU-7B), covering the recipe, the K/K+1
  observations, the earlier-limit proof, the boundary behaviour, and the CI
  cost, before any enable step.
- The ceiling value and any enabling change remain separate authorizations;
  neither is granted by this report, and this report changes no shipped
  behaviour on its own.
