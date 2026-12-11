# a5er-cli

![a5er-cli — Read-only CLI for A5:SQL Mk-2 ER diagrams](docs/assets/a5er-cli-banner.webp)

A read-only command-line tool for A5:SQL Mk-2 ER diagram (`.a5er`) files. It parses one file and
writes either one JSON envelope or a short table listing, so a person, a script or an agent can read
a diagram without the GUI. The input file is never modified.

It provides six commands: `inspect` and `validate` write the JSON envelope, and the four listing
commands `tables`, `columns`, `relations` and `indexes` answer a narrower question in text by
default, or in one JSON envelope of their own shape with `--format json`. `a5er --help` lists the
commands the binary in hand actually provides.

- **Complete accounting:** the envelope holds entities, views, relations, diagnostics, unsupported
  constructs and completeness counts. A construct the parser does not model is kept verbatim in
  `unsupported` with its span, never reported as interpreted.
- **Traceable and machine-readable:** values carry their origin and raw text; `inspect` and
  `validate` write JSON, the four listing commands — `tables`, `columns`, `relations` and
  `indexes` — write text by default or JSON with `--format json`, and prose goes to stderr, never
  stdout.

> **Confidentiality:** ER diagrams are confidential, and an envelope echoes names, comments, raw
> text and the file's path. Every `--format json` envelope carries the same evidence; the `tables`
> text listing prints only the physical and logical names, the counts and the diagnostic lines, and
> the `indexes` text listing prints, beside those, each index option and each unrecognised legacy
> payload as the file wrote it. Do not commit, paste or quote a real `.a5er` file, an envelope or a
> listing produced from one; keep such output outside the repository and delete it when you are
> done. `.a5er` files are gitignored; only synthetic fixtures are tracked.

## Disclaimer

a5er-cli is an independent, unofficial project and is not affiliated with or endorsed by the author of A5:SQL Mk-2.

A5:SQL Mk-2 is developed by Masakazu Matsubara. For information about the original software, visit the [official website](https://a5m2.mmatsubara.com/).

## Installation

The executable is `a5er`, from the npm package `@j1nn0/a5er-cli`. It requires Node.js 24 or later.

```bash
npm install -g @j1nn0/a5er-cli
```

```bash
mise use -g 'npm:@j1nn0/a5er-cli'
```

To run from a source checkout (pnpm 11.28.12) instead:

```bash
git clone https://github.com/j1nn0/a5er-cli.git
cd a5er-cli
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js --version
```

In a checkout, use `node dist/cli.js` wherever this README says `a5er`. A published npm release can be
older than the checkout; see the note under Usage.

The v0.3.0 release is published on the public npm registry as `@j1nn0/a5er-cli@0.3.0`, and the
registry's `latest` tag resolves to `0.3.0`. It was installed from the registry into a temporary
project on Node.js 24.24.0 (macOS arm64): `a5er --version` printed `0.3.0`, `a5er --help` listed the
six commands, and all six ran against a synthetic `.a5er` file — `indexes` in its whole-diagram,
selected-entity and `--format json` forms, with a name that matches nothing exiting `4`. That is a
registry install on one OS and one Node.js version; it says nothing about another platform or
another Node.js release.

The v0.2.0 release was checked the same way earlier, on Node.js 24.22.3 and 26.8.1: `a5er
--version`, the five commands it listed under `a5er --help`, and the behaviour of selected commands.
Earlier still, v0.1.0 was verified from the public npm registry, from a locally built tarball, and
with mise on macOS arm64 (mise 2026.11.10), where only the installation and `a5er --version` were
checked. CI is a different kind of evidence: it runs the checkout on Linux and Windows, and its pack
smoke job installs a tarball built from that commit — not the registry package — to check
`--version`, `--help`, one `inspect`, one `validate` that exits `3` and one misused command that
exits `2`. No mise installation of v0.2.0 or v0.3.0 has been verified, and no other platform has
been verified separately. If mise does not yet resolve a just-published release as the latest, pin
the exact version (`npm:@j1nn0/a5er-cli@X.Y.Z`).

## Usage

`diagram.a5er` below stands for your own file. Each command reads exactly one file. Two commands
take an operand after it: `columns` requires the exact physical name of the one object to list, and
`indexes` accepts one optionally, naming one entity.

The commands below are those of the repository's current source. That source can be ahead of the
published npm package, and the version string does not tell them apart: run `a5er --help` to see
which commands the installed binary provides, and use a source checkout for any that it lacks.

```bash
a5er inspect diagram.a5er     # emit the JSON envelope
a5er validate diagram.a5er    # same envelope; also exits 3 on an error diagnostic
a5er tables diagram.a5er      # list the entities and views: one table plus notes
a5er tables --format json diagram.a5er   # the same listing as one JSON envelope
a5er columns diagram.a5er users          # one object's columns, by exact physical name
a5er columns --format json diagram.a5er users   # the same selection as one JSON envelope
a5er relations diagram.a5er            # every relation, with its endpoints' resolution
a5er relations --format json diagram.a5er   # the same listing as one JSON envelope
a5er indexes diagram.a5er              # every entity's index records, in file order
a5er indexes diagram.a5er users        # one entity's index records, by exact physical name
a5er indexes --format json diagram.a5er   # the whole-diagram listing as one JSON envelope
a5er indexes --format json diagram.a5er users   # the same selection as one JSON envelope
a5er --help                   # also -h, or run a5er with no arguments
a5er --version                # also -v
```

`--format` is per command. `inspect` and `validate` accept only `json`, which is also their default;
`tables`, `columns`, `relations` and `indexes` accept `text` (the default) or `json`.

`columns` and `indexes` take a name operand, and they select by it differently. Both compare it
exactly and case-sensitively against each object's decoded `PName`, with the surrounding double
quotes removed and escape sequences left as written — the operand is the file's own text minus its
quotes, not the value the decoder derived from it. `columns` accepts an entity or a view; `indexes`
accepts an entity only; view and subtype keys are not entity index records, and out-of-scope keys are preserved as unsupported. A name that matches
no object, more than one object — an entity and a view that share a name are two — or, for `indexes`,
a single view or subtype writes nothing to stdout in either format and exits 4. `indexes` is the only
listing command whose operand is optional: without it the whole diagram is listed, and an entity that
declares no index record is still listed, with exit 0. Absent and empty are different operands: no
second word lists the whole diagram, while `""` matches declared-empty names across all object kinds.
It selects only when exactly one object matches and that object is an entity; an entity and a view
sharing the empty name are ambiguous. An undeclared, null `PName` never matches `""`. Otherwise the
selection fails with exit 4 and empty stdout.

`relations` takes one file operand and no object-selection operand, and never exits 4: an empty
relation list is a complete answer. The commands the roadmap still holds back — such as `export` —
do not exist yet: any other word exits 2 with the usage text on stderr.

To read one field without keeping the envelope, pipe stdout only:

```bash
a5er inspect diagram.a5er | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).status"
```

`a5er` never modifies the input file. Results go to `stdout` and diagnostics to `stderr`, and that
output can contain confidential object names, comments, source paths and information derived from
them. What the caller does with it — redirect it to a file, log it, pipe it to another program — can
save or disclose it, including by leaving a file in a checkout that is committed later. Never commit
a real diagram or its output, and never share either. Do not merge stderr into stdout (`2>&1`): the
diagnostic prose would break JSON parsing.

## Output

`inspect` and `validate` write exactly one JSON envelope and a final newline to `stdout`. `tables`,
`columns`, `relations` and `indexes` normally write a table followed by notes — every note starts with
`#` — or, with `--format json`, one envelope of their own shape. A healthy `indexes` text result with no records
has no table header; a fatal read uses failure framing; a selection failure leaves stdout empty.
`--help` and `--version` print plain text to `stdout`, while a misused command exits 2 with the usage
text on `stderr` and nothing on `stdout`.
`stderr` carries one line per `fatal` or `error` diagnostic; `warning` and `info` findings appear
only in the envelope (and, in the text listings, in their notes).

Every envelope has the keys `contractVersion`, `tool`, `command`, `status`, `source`, `limits`,
`unsupported`, `diagnostics` and `completeness`, plus one payload key at the seventh position:
`schema` for `inspect` and `validate`, `result` for `tables`, `columns`, `relations` and `indexes`.
`status` is `ok`, `degraded` (readable, with findings) or `failed`. A `failed` envelope is still
valid JSON, with `source`, the payload and `completeness` set to `null`. A consumer selects its
decoder from `(command, contractVersion)`; `contractVersion` is versioned per command and
independently of the package. The full contract is in
[docs/architecture.md](docs/architecture.md#12-json-contract-initial), and the `tables` shape in
[docs/proposals/human-cli.md](docs/proposals/human-cli.md). `columns` reuses the inspected object's
own `effectiveColumns` record, so an entity's `complete`/`partial` arms and a view's `unknown` arm
mean exactly what they mean in an `inspect` envelope.

`relations` reuses the resolved relation records: `from`/`to` carry the declared name, the resolution
status, the candidate count and the resolved entity, and `fields1Count`/`fields2Count` are the
slot counts — `null` when the section carries no such list, never `0`. A relation with an
unresolved endpoint is a finding, not a failed read, so the exit code stays `0`.

`indexes` reuses the inspected object's own index records, so an entity's `indexes` in this
document are deep-equal to the same entity's `indexes` in an `inspect` envelope. `result` carries
`selection`, `objects`, `entities` and `summary`; `selection` is `null` for whole-diagram scope and
otherwise echoes the operand with the section index of the entity it matched. `objects` counts
entities, views and subtypes, so the three numbers add up to `inspect`'s `schema.objects` length even
when one entity is selected. `entities` lists every `[Entity]` in file order, or exactly the selected
one, each with an `objectIndex` that is a position in `inspect`'s `schema.objects` — views and
subtypes are the gaps and are never renumbered. `summary` counts the records and the unrecognised
evidence over the entities the document lists, so selecting one entity narrows the counts without
narrowing `objects`, `status`, `diagnostics`, `unsupported` or `completeness`. The JSON record arrays
keep file order within each source kind (`canonical`, `legacy`, `legacyOptions`); the text table
interleaves the three spellings by the record's own key line instead, so the two orders deliberately
differ and the pairing is one row per record, never one array position per row.

| Exit | Meaning                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `0`  | The read succeeded. `inspect`: any read that is not `failed`; `validate`: no `error` diagnostic                                                  |
| `1`  | Any `fatal` diagnostic; the envelope is `failed`                                                                                                 |
| `2`  | Incorrect usage; nothing on stdout, usage text on stderr, decided before any input is read                                                       |
| `3`  | `validate` only: an `error`-severity diagnostic; the envelope is `degraded`                                                                      |
| `4`  | `columns` and `indexes` only: the name selected no single object the command can answer for — `columns` accepts an entity or a view, `indexes` an entity only; nothing is written to stdout |
| `70` | `tables`, `columns`, `relations` and `indexes`: the output could not be generated; stdout must be discarded |
| `74` | `tables`, `columns`, `relations` and `indexes`: the stdout write failed for a reason other than a broken pipe, or stdout closed before the output completed |

`inspect` never exits 3: it reports what is in the file, while `validate` decides whether it is
acceptable. An `error` finding under `inspect` still exits 0 and appears on stderr.

Exit `0` reports the read's outcome, not whether `stdout` accepted any bytes or a reader received
them. The four listing commands use a bounded writer: a confirmed broken pipe (`EPIPE`) stops writing
and keeps the read's exit code, which need not be `0`. A reader disconnect alone does not guarantee
`EPIPE` or exit `0`. For `a5er tables big.a5er | head -n 3`, a shell without `pipefail` reports
`head`'s status rather than the CLI's. `inspect` and `validate` write directly and can instead end
with an unhandled `EPIPE` error. Output generation failure exits `70`; a non-`EPIPE` stdout write
failure or a clean early close exits `74`. The first confirmed terminal stdout state wins; `74`
outranks `70` in exit selection without overturning an already settled stdout state.

These codes describe the read and the attempt to write, not delivery. After `70`, after `74` and
after a pipe that closed early, `stdout` may hold any prefix of the output or nothing, so discard it
rather than parsing it. A consumer that needs the complete document must check the exit code and
then parse what it actually read: exit `0` on its own is not proof that the whole envelope arrived.

## Resource admission

A read runs against a processing budget, and a document that would need more downstream work than
that budget allows is refused before the later stages run. The refusal is the fatal diagnostic
`E_LIMIT_BUDGET`: exit `1`, a document whose `status` is `failed` with `source` and `completeness`
`null` (`result` `null` in a listing's JSON document, and the text failure framing in its text form),
and the fixed stderr line `a5er: fatal: E_LIMIT_BUDGET: The input would need more work than the processing budget allows`.
The JSON failed diagnostic's `details` contains the counter, observed figure and ceiling; text output
uses its failure framing instead. Any of the six commands can hit it.

There are three profiles. `inspect` and `validate` run on `envelope`, `tables`, `columns` and
`relations` on `tables`, and `indexes` on its own `indexes` profile, whose five ceilings are:

| Counter | Ceiling |
| --- | ---: |
| `composedColumnsUpperBound` | 4194304 |
| `relationColumnCountUpperBound` | 32768 |
| `entityFieldOccurrences` | 500000 |
| `contentLineOccurrences` | 1000000 |
| `indexColumnCountUpperBound` | 100000 |

The pre-scan pair (`entityFieldOccurrences`, `contentLineOccurrences`) is compared first; the three
post-scan counters follow in the fixed order composed, relation, index, and the first two reuse the
`tables` values. `indexColumnCountUpperBound` is the one the `indexes` profile adds: every raw
`IndexInfo` or `Index` value in an entity section scores `1` plus its literal comma count — every
comma in the whole value, with no distinction between names, options and column lists — and an
`IndexOption` is never counted. It is a conservative count of raw occurrences, not of the indexes or
the decoded columns a document declares. The ceilings and their exact definitions are in
[docs/architecture.md](docs/architecture.md#105-processing-budget-admission-gate) §10.5; the approved
record is [docs/calibration/indexes-budget.json](docs/calibration/indexes-budget.json), with its report
in [docs/calibration/indexes-budget-calibration.md](docs/calibration/indexes-budget-calibration.md).

**A ceiling is an admission gate, not a resource bound.** Every ceiling is a tentative operational
policy value: not a heap or RSS limit, not a bound on the output string or on wall time, and not a
guarantee that a document below it is cheap. Resource exhaustion on an accepted input remains
possible under all of them — that risk is
[issue #27](https://github.com/j1nn0/a5er-cli/issues/27), which stays open — and a legitimate but very
large document can be conservatively refused. The `envelope` and `tables` profiles are unchanged by
these values.

## Agent Skill

[`skills/a5er-cli/SKILL.md`](skills/a5er-cli/SKILL.md) is an agent skill that runs the CLI and reads
the envelope in a fixed order, so an agent answers only from what was parsed. Its expected outputs
for each case are in [`references/examples.md`](skills/a5er-cli/references/examples.md).

```bash
npx skills@latest add j1nn0/a5er-cli -s a5er-cli
```

The skill and the CLI are installed separately. The skill only invokes `a5er`, so install the CLI
and keep it on `PATH`. In a checkout, the skill documents the `node dist/cli.js` substitution.

The installer records the resolved commit in `skills-lock.json`. To restore that commit later, keep
the file and run `npx skills@latest experimental_install --frozen-lockfile`. Installing from the
default branch with `--agent '*' -y` has been verified.

## Development

CI runs these gates on Node.js 24 and 26 under Linux and Windows:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

## Documentation

- [Architecture](docs/architecture.md): modules, data model, diagnostics and the JSON contract
- [Format coverage](docs/format-coverage.md): what the specification defines, and what is unconfirmed
- [Parser evaluation](docs/parser-evaluation.md): why the parser is built from the specification
- [Test strategy](docs/test-strategy.md): test levels, fixture policy and quality gates
- [Golden provenance](docs/json-golden-provenance.md): one row per committed golden
- [A5:SQL Mk-2 ER Diagram File Specification](https://a5m2.mmatsubara.com/document/v2.21/a5er_specification.html)

## License

MIT License. See [LICENSE](LICENSE).
