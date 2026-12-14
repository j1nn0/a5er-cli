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
- **Execution:** sequential (concurrency 1); 20 s child timeout; 4 MiB hard cap
  per stream (observed maxima in the capture: stdout 19,804 bytes, stderr 91
  bytes — the cap was never reached, no timeouts, no signals); total capture
  wall time ≈ 25 s.

## Normalisation (the only one)

For non-empty JSON stdout the exact wire token `"version":"0.3.0"` — the value of
`tool.version` — must occur exactly once in the raw bytes (byte-level search,
count 0 or ≥ 2 fails the run) and is replaced with the fixed marker
`"version":"@@TOOL_VERSION@@"` before hashing. Text stdout and empty stdout are
hashed raw. `source.path` needs no normalisation: the CLI echoes the path as
given, and the capture passed a fixed relative file name with the staging
directory as cwd. No JSON parsing/re-serialisation, no global replacement, no
whitespace/newline/Unicode/key-order normalisation, no silent invalid-UTF-8
substitution.

## How to reproduce a capture

The capture is a temporary, purpose-built script — not a committed regeneration
command; the fence never auto-regenerates. In outline:

1. `git worktree add --detach <build-dir> b1c71aacf6be7ec88e75f2b336f5ebfbd51c4764`
2. In that worktree: `pnpm install --frozen-lockfile && pnpm build`; record
   Node/pnpm versions, OS/arch, locale and `pnpm-lock.yaml` SHA-256.
3. For every Part-A fixture: stage it through `tests/helpers/stage.ts`
   (`stage(id)`, or write the five byte modules' `BYTES` as `<id>.a5er`), with
   the staging directory as the CLI's cwd and the relative `<id>.a5er` in argv.
4. Run the exact matrix above with the explicit `dist/cli.js`, sequentially,
   capturing exit code and per-stream byte length and SHA-256; for JSON stdout,
   confirm and normalise the `tool.version` token as described above. Record the
   fixture SHA-256, the exact argv, and every digest.
5. Cross-check the approved base commit the same way; every run must match the
   baseline before it is committed.

A baseline change requires a separate administrator decision recorded with its
reason; a mismatch against this file is investigated as a regression candidate,
never regenerated to match the current build.
