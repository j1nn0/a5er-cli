/**
 * `tests/json-indexes-contract.test.ts` — the `indexes` JSON document and the bounded encoder
 * (`docs/proposals/indexes-command.md` §6, §8, §9.1, and the WU-2 JSON facets of §11.2).
 *
 * What this file pins, in-process (no CLI, no text renderer, no `indexes` command module):
 *
 * 1. **The records are `inspect`'s own** — `result.entities[i].indexes` deep-equals
 *    `schema.objects[objectIndex].indexes`, and every shared member equals `inspect`'s for the same
 *    bytes, so the projection can neither add nor drop an index fact nor a diagnostic (T-17, T-29a,
 *    T-30).
 * 2. **The ten-key envelope and every nested key set**, read back from the encoder's own bytes in
 *    emission order (T-28), with `contractVersion` `0.1.0` and `command` `indexes`.
 * 3. **The projection's own claims** — per-kind `objects` counts, `objectIndex` gaps across views and
 *    subtypes, zero-record entities listed, `selection`, and the `summary` arithmetic including the
 *    union-counted `unrecognised.records` (T-05, T-06, T-07, T-15, T-32).
 * 4. **Both spellings, never merged** — canonical, legacy `Index`, legacy `IndexOption`, and the
 *    `FORMAT`-dependent `role`/`primarySource` rows of §6.4 (T-08, T-09, T-10, T-11a, T-11b, T-12c).
 * 5. **Degenerate and preserved data** — declared-empty vs absent `PName`, repeated `PName`, escape
 *    differences, a trailing empty slot, duplicate and undeclared columns, repeated `Index` lines
 *    (T-19a, T-19b, T-19c1, T-20b, T-22b, T-26).
 * 6. **The encoder's promises** — chunks under 262,144 code units, output equal to
 *    `JSON.stringify(document, strictReplacer) + '\n'`, DEL and U+2028 kept as raw bytes (the
 *    `idx-06` code points are WU-3's), and determinism (T-24b, T-25a, T-27b, T-27c).
 * 7. **Confidentiality bookkeeping** — no marker leaks into a message, code or disallowed `details`
 *    member, and each marker appears only at the JSON paths §11.2's T-44 oracle lists (T-43a, T-44).
 *
 * Fixtures are the registered synthetic ones, staged as disposable copies through
 * `tests/helpers/stage.ts`; the inline documents are written to a `mkdtemp` directory per test and
 * removed in `finally`. No real `.a5er` export is read, no `idx-*` fixture is registered (that is
 * WU-3), and no expectation here comes from the projection: the counts, spans and line numbers are
 * derived from the fixture text and the proposal, and the byte comparisons use `JSON.stringify`.
 */

import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSource } from '../src/decode/load.js';
import type {
  JsonEnvelope,
  JsonIndexesEntity,
  JsonIndexesEnvelope,
  JsonIndexesResult,
  JsonValue,
} from '../src/json/index.js';
import {
  CONTRACT_VERSION,
  TOOL_NAME,
  TOOL_VERSION,
  encodeJson,
  serialize,
} from '../src/json/index.js';
import { strictReplacer } from '../src/json/serialize.js';
import { COMMAND_TABLE } from '../src/commands.js';
import { DEFAULT_LIMITS } from '../src/io/limits.js';
import type { ClassifiedSection } from '../src/schema/index.js';
import { classify } from '../src/schema/index.js';
import type { ObjectIdentity, ObjectKind } from '../src/semantic/index.js';
import { derivePartialSemantics } from '../src/semantic/index.js';
import { scanSource } from '../src/syntax/index.js';
import type { IntegrationInput, LoadedIntegrationInput } from '../src/validate/index.js';
import { integrate, isLoadedInput } from '../src/validate/index.js';
import type { IndexesSelectionContext } from '../src/view/indexes.js';
import { buildIndexesEnvelope, selectIndexesEntity } from '../src/view/indexes.js';
import { assertCodes } from './helpers/assert-codes.js';
import { FIXTURES } from './helpers/fixture-registry.js';
import {
  FUZZ_ID,
  FUZZ_MUTANTS,
  GENERATED_BUILDERS,
  buildFuzzMutants,
} from './helpers/generated.js';
import { stage } from './helpers/stage.js';
import * as enc03 from './fixtures/bytes/enc-03-sjis.js';
import * as enc04 from './fixtures/bytes/enc-04-undecodable.js';
import * as enc05 from './fixtures/bytes/enc-05-utf16le.js';
import * as hst02 from './fixtures/bytes/hst-02-binary.js';
import * as hst05 from './fixtures/bytes/hst-05-mixed-eol.js';

// ── §8.1–§8.4's key sets, written out rather than imported from the module under test ─────────────

/** §8.1: the ten top-level keys, in emission order. `schema` is absent by type and by bytes. */
const SPEC_ENVELOPE_KEYS = [
  'contractVersion',
  'tool',
  'command',
  'status',
  'source',
  'limits',
  'result',
  'unsupported',
  'diagnostics',
  'completeness',
] as const;

/** §8.2: `result`'s keys, in emission order. */
const SPEC_RESULT_KEYS = ['selection', 'objects', 'entities', 'summary'] as const;

/** §8.2: a selection's keys. */
const SPEC_SELECTION_KEYS = ['name', 'sectionIndex'] as const;

/** §8.2: `result.objects`' keys — the three object kinds `schema.objects` can hold. */
const SPEC_OBJECTS_KEYS = ['entity', 'view', 'subtype'] as const;

/** §8.2: one listed entity's keys, in emission order. */
const SPEC_ENTITY_KEYS = [
  'objectIndex',
  'sectionIndex',
  'span',
  'pname',
  'lname',
  'indexes',
] as const;

/** §8.2: the copied span's four positions. */
const SPEC_SPAN_KEYS = ['sectionIndex', 'startLine', 'endLine', 'keyLine'] as const;

/** §8.4: `summary`'s keys, in emission order. */
const SPEC_SUMMARY_KEYS = [
  'entities',
  'withRecords',
  'withoutRecords',
  'withBothSources',
  'records',
  'unrecognised',
] as const;

/** §8.4: `summary.records`' keys. */
const SPEC_RECORDS_KEYS = ['canonical', 'legacy', 'legacyOptions'] as const;

/** §8.4: `summary.unrecognised`' keys. */
const SPEC_UNRECOGNISED_KEYS = [
  'records',
  'uniquenessUnknown',
  'legacyUnrecognised',
  'shortIndexInfo',
  'longIndexInfo',
] as const;

/** §8.3: the four arrays/members `JsonIndexes` publishes, in `inspect`'s order. */
const SPEC_INDEXES_KEYS = ['canonical', 'legacy', 'legacyOptions', 'primarySource'] as const;

/** §8.3/§6.1: one canonical record's keys. */
const SPEC_CANONICAL_KEYS = [
  'name',
  'uniqueness',
  'uniquenessToken',
  'columns',
  'option',
  'elementsSeen',
  'raw',
  'span',
  'role',
] as const;

/** §8.3/§6.2: one legacy `Index`'s keys. */
const SPEC_LEGACY_KEYS = [
  'shape',
  'name',
  'uniqueness',
  'columns',
  'payload',
  'raw',
  'span',
  'role',
] as const;

/** §8.3/§6.2: one legacy `IndexOption`'s keys. */
const SPEC_LEGACY_OPTION_KEYS = ['shape', 'payload', 'raw', 'span', 'role'] as const;

/** §8.3: `JsonValue<T>`'s keys; `span` is `null` only for a defaulted value (§6.1). */
const SPEC_VALUE_KEYS = ['value', 'origin', 'raw', 'span'] as const;

/** §8.5/§11.2 T-25a: the chunk bound, written out rather than taken from the module under test. */
const SPEC_CHUNK_LIMIT = 262_144;

/** §6.1: the documented `IndexInfo` shape has four elements. */
const SPEC_INDEXINFO_ELEMENTS = 4;

// ── the four stages, exactly as the command layer composes them ──────────────────────────────────

/** The real four stages over a path; a rejected load keeps the failed arm and nothing else. */
function inputOf(path: string): IntegrationInput {
  const load = loadSource(path, { limits: DEFAULT_LIMITS });
  if (!load.ok) return { load };
  const scan = scanSource(load.source);
  const classification = classify(scan);
  return { load, scan, classification, semantics: derivePartialSemantics(classification) };
}

/** The inspect envelope of a path — the oracle every parity assertion compares against. */
function inspectOf(path: string): JsonEnvelope {
  return serialize(inputOf(path), { command: 'inspect', path });
}

/** A loaded input, or a clear failure: every guard test needs the classification, not just a path. */
function loadedOf(path: string): LoadedIntegrationInput {
  const input = inputOf(path);
  if (!isLoadedInput(input)) throw new Error('expected the fixture to load');
  return input;
}

/** The identities a loaded document declares — the only input a selection walk reads. */
function identitiesOf(path: string): readonly ObjectIdentity[] {
  return loadedOf(path).semantics.identities;
}

/**
 * A loaded input with one classified section deliberately broken — in memory only.
 *
 * The type contract says `decoded.indexes` is always present and `kind` is a closed union, so the two
 * fail-closed guards can only be reached by stepping outside it on purpose. This is the single cast in
 * this file, it is confined to building a *broken* input that no file can produce, and it writes
 * nothing: the guards must throw rather than ship a silent answer.
 */
function withBrokenSection(
  input: LoadedIntegrationInput,
  sectionIndex: number,
  patch: {
    readonly kind?: string;
    readonly omitIndexes?: boolean;
    readonly dropPnameDecoding?: boolean;
  },
): IntegrationInput {
  const sections = input.classification.sections.map((section) => {
    if (section.index !== sectionIndex) return section;
    const decoded: Record<string, unknown> = { ...section.decoded };
    if (patch.omitIndexes === true) delete decoded['indexes'];
    const entries =
      patch.dropPnameDecoding === true
        ? section.entries.map((entry) =>
            entry.kind === 'parsed' && entry.occurrence.spec.key === 'PName'
              ? {
                  kind: 'parsed' as const,
                  occurrence: {
                    ...entry.occurrence,
                    // `PName` is a plain string in the registry, so a file cannot reach this: the
                    // undecodable branch is proved in memory, like the missing-indexes one.
                    decoded: {
                      ok: false as const,
                      invalid: {
                        reason: 'not-a-boolean' as const,
                        raw: entry.occurrence.raw,
                        span: entry.occurrence.span,
                      },
                      diagnostics: [],
                    },
                  },
                }
              : entry,
          )
        : section.entries;
    const broken: Record<string, unknown> = {
      ...section,
      kind: patch.kind ?? section.kind,
      decoded,
      entries,
    };
    return broken as unknown as ClassifiedSection;
  });
  return { ...input, classification: { ...input.classification, sections } };
}

/** Build an in-memory document with one broken section; the original integration is reused. */
function buildBroken(
  input: LoadedIntegrationInput,
  path: string,
  sectionIndex: number,
  patch: {
    readonly kind?: string;
    readonly omitIndexes?: boolean;
    readonly dropPnameDecoding?: boolean;
  },
  selection: IndexesSelectionContext | null = null,
): () => JsonIndexesEnvelope {
  const broken = withBrokenSection(input, sectionIndex, patch);
  return () => buildIndexesEnvelope(broken, integrate(input), { path, selection });
}

/** Write several in-memory documents to one throwaway directory, probe them, and clean up. */
function withFiles<T>(
  files: readonly { readonly name: string; readonly bytes: Uint8Array }[],
  probe: (paths: readonly string[]) => T,
): T {
  const directory = mkdtempSync(join(tmpdir(), 'a5er-indexes-files-'));
  try {
    const paths = files.map((file) => {
      const path = join(directory, file.name);
      writeFileSync(path, file.bytes);
      return path;
    });
    return probe(paths);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/**
 * How many documents `eachRegisteredDocument()` visits, derived from the same three sources.
 *
 * Nothing is pinned: the number is `synthetic + bytes + the builder family sizes + fuzz mutants`, so a
 * fixture or a generator change moves it and the two fixture-wide tests fail until they are re-run,
 * rather than silently covering less.
 */
function expectedDocumentCases(): number {
  const synthetic = FIXTURES.filter((spec) => spec.fixtureClass === 'synthetic').length;
  const built = Object.values(GENERATED_BUILDERS).reduce(
    (total, build) => total + build().length,
    0,
  );
  return synthetic + BYTE_FIXTURES.length + built + FUZZ_MUTANTS;
}

/** The read arm's `result`, refusing a failed document so a test says which arm it expects. */
function resultOf(document: JsonIndexesEnvelope): JsonIndexesResult {
  return readOf(document).result;
}

/** Build a document for one selection context; the guards are what the P2-2 tests are about. */
function buildWithSelection(
  path: string,
  selection: IndexesSelectionContext,
): () => JsonIndexesEnvelope {
  return () => indexesOf(path, selection);
}

/**
 * A document with one section of every classified kind, plus a legitimate `[Bogus]` section.
 *
 * `[Bogus]` is **not** the off-union case: the scanner classifies an unrecognised header as `unknown`,
 * which is an ordinary kind whose keys stay `unsupported` evidence (§7.5). The off-union kind is the
 * in-memory patch of `withBrokenSection()`, which no file can produce.
 */
function allKindsDocument(): string {
  return [
    '\uFEFF# A5:ER FORMAT:21',
    '',
    '[Manager]',
    'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
    '',
    '[Entity]',
    'PName="e"',
    INLINE_FIELD,
    'IndexInfo="ix",0,"a",""',
    'Position="Main",10,10',
    '',
    '[View]',
    'PName="v"',
    'Query="SELECT 1"',
    'Position="Main",20,20',
    '',
    '[Subtype]',
    'PName="s"',
    'SharedMode=0',
    'CompleteCategory=0',
    'Position="Main",30,30',
    'ZOrder=1',
    '',
    '[Relation]',
    'Entity1="e"',
    'Entity2="e"',
    'Fields1="a"',
    'Fields2="a"',
    'RelationType1=2',
    'RelationType2=4',
    'Cardinarity1="P"',
    'Cardinarity2="Z"',
    'Position="Main",0,1,1,1,R,R,""',
    '',
    '[Shape]',
    'PName="sh"',
    'ShapeType="rect"',
    'Position="Main",40,40',
    '',
    '[Line]',
    'PName="l"',
    'Position="Main",50,50',
    '',
    '[Comment]',
    'PName="c"',
    'Position="Main",60,60',
    'Width=10',
    'Height=10',
    '',
    '[Bogus]',
    'Whatever=1',
    'Position="Main",70,70',
    '',
  ].join('\n');
}

/** The five byte fixtures, as modules: their bytes are written to a temporary `.a5er` per test. */
const BYTE_FIXTURES = [enc03, enc04, enc05, hst02, hst05] as const;

/**
 * One materialised document of a registered fixture, with a label for the failure message.
 *
 * `basis` names where the bytes came from, so a failing case says which fixture and which member of a
 * generated family it is.
 */
interface DocumentCase {
  readonly label: string;
  readonly path: string;
}

/**
 * Fixture classes this file can turn into a `path`.
 *
 * `synthetic` is staged by id through `tests/helpers/stage.ts`; `bytes` and `generated` are written
 * from the modules that own them (`tests/fixtures/bytes/*`, `tests/helpers/generated.ts`). The other
 * two registered classes have no bytes to write at all: `injected` (`res-02`) is an injected short
 * read whose evidence is a fabricated `SourceHandle`, and `catalog-wide` (`imm-01`) is a property of
 * the whole catalog rather than a document. The coverage test below fails if a fixture appears in a
 * class this list does not decide about, so the basis can never silently shrink.
 */
const MATERIALISABLE_CLASSES: readonly string[] = ['synthetic', 'bytes', 'generated'];

/**
 * Every registered fixture document this file can materialise, one case per `.a5er` file.
 *
 * The set is read from the registry and the generators at run time — nothing is registered here, no
 * case is a synthetic expectation and no number is pinned. With the registry of this commit that is
 * 39 `synthetic` fixtures, 5 `bytes` fixtures, the 8 documents of the 4 `generated` builders, and the
 * 200 seeded `fuzz-01` mutants: 252 documents. `res-02` and `imm-01` cannot become a path (see
 * `MATERIALISABLE_CLASSES`) and are named in the coverage test rather than skipped in silence.
 */
function eachRegisteredDocument(probe: (document: DocumentCase) => void): void {
  for (const spec of FIXTURES) {
    if (spec.fixtureClass !== 'synthetic') continue;
    withFixture(spec.id, (path) => probe({ label: spec.id, path }));
  }

  withFiles(
    BYTE_FIXTURES.map((fixture) => ({ name: `${fixture.ID}.a5er`, bytes: fixture.BYTES })),
    (paths) => {
      for (const [index, path] of paths.entries()) {
        probe({ label: BYTE_FIXTURES[index]?.ID ?? `bytes:${String(index)}`, path });
      }
    },
  );

  for (const [id, build] of Object.entries(GENERATED_BUILDERS)) {
    withFiles(build(), (paths) => {
      for (const path of paths) probe({ label: `${id}:${basename(path)}`, path });
    });
  }

  // `fuzz-01` is 200 seeded mutations of `fmt-01`; every mutant is a whole document, so every one is
  // a case of its own rather than a single sample of the family.
  const staged = stage('fmt-01');
  try {
    const mutants = buildFuzzMutants(readFileSync(staged.path));
    withFiles(
      mutants.map((mutant) => ({
        name: `fuzz-01-${String(mutant.index)}.a5er`,
        bytes: mutant.bytes,
      })),
      (paths) => {
        for (const [index, path] of paths.entries()) {
          probe({ label: `fuzz-01:${String(index)}`, path });
        }
      },
    );
  } finally {
    staged.cleanup();
  }
}

/** The indexes envelope of a path, with an optional selected entity. */
function indexesOf(
  path: string,
  selection: IndexesSelectionContext | null = null,
): JsonIndexesEnvelope {
  const input = inputOf(path);
  return buildIndexesEnvelope(input, integrate(input), { path, selection });
}

/** The encoded chunks of an indexes document, in order. */
function chunksOf(document: JsonIndexesEnvelope): string[] {
  return [...encodeJson(document)];
}

/** The encoded document as one string. */
function jsonOf(document: JsonIndexesEnvelope): string {
  return chunksOf(document).join('');
}

/** The encoded document parsed back, which is what a consumer receives. */
function parsedOf(document: JsonIndexesEnvelope): JsonIndexesEnvelope {
  return JSON.parse(jsonOf(document)) as JsonIndexesEnvelope;
}

/** The read arm of a document, refusing the failed one so the tests say which they expect. */
function readOf(
  document: JsonIndexesEnvelope,
): Extract<JsonIndexesEnvelope, { status: 'ok' | 'degraded' }> {
  if (document.result === null) throw new Error('expected a read arm, got the failed one');
  return document;
}

/** One item, or a clear failure — `noUncheckedIndexedAccess` keeps `[0]` optional. */
function requireAt<T>(items: readonly T[], index: number): T {
  const item = items.at(index);
  if (item === undefined) throw new Error(`expected an item at index ${String(index)}`);
  return item;
}

/** The one entity section of a document, by decoded `PName`. */
function entityOf(document: JsonIndexesEnvelope, pname: string | null): JsonIndexesEntity {
  const entity = readOf(document).result.entities.find((row) => row.pname === pname);
  if (entity === undefined) throw new Error(`expected a listed entity named ${String(pname)}`);
  return entity;
}

/** Stage a registered synthetic fixture for one test and remove the copy afterwards. */
function withFixture<T>(id: string, body: (path: string) => T): T {
  const staged = stage(id);
  try {
    return body(staged.path);
  } finally {
    staged.cleanup();
  }
}

/** Write one inline synthetic document for one test and remove it afterwards. */
function withInline<T>(text: string, body: (path: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'a5er-indexes-contract-'));
  try {
    const path = join(dir, 'inline.a5er');
    writeFileSync(path, Buffer.from(text, 'utf8'));
    return body(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A `[Manager]` block, so no inline document is degraded by a dangling page reference. */
const MANAGER_BLOCK = ['', '[Manager]', 'PageInfo="Main",3,"A4Landscape","$FFFFFF"', ''] as const;

/** One `Field` line the inline entities reuse: it declares the column `a`. */
const INLINE_FIELD = 'Field="a","a","Integer","",,"","",$FFFFFFFF,""';

/** An inline document: a BOM (so nothing is degraded by its absence), one FORMAT, the given lines. */
function inlineDocument(format: string, ...lines: readonly string[]): string {
  return [`\uFEFF# A5:ER FORMAT:${format}`, ...lines, ''].join('\n');
}

/**
 * §11.3's `idx-01` document, reconstructed from the proposal's listing.
 *
 * The proposal states 532 bytes, SHA-256 `e2f02d5c…f56`, no final LF, and the line numbers quoted
 * below; the test asserts those bytes, so the inline document is provably the one whose measured
 * facts §7.6 C and T-46 report.
 */
const IDX01_LINES = [
  '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="t_one"',
  'Field="col one","c1","Integer","",,"","",$FFFFFFFF,""',
  'Field="col two","c2","Integer","",,"","",$FFFFFFFF,""',
  'Field="col three","c3","Integer","",,"","",$FFFFFFFF,""',
  'IndexInfo="ix_a",1,"c1,c2","WITH (x=1)"',
  'IndexInfo="ix_b",7,"c3",""',
  'IndexInfo="ix_c",0',
  'Index=ix_old=0,c1',
  'IndexOption=IXOP_MARKER',
  'Index=not-a-known-shape',
  'Position="Main",10,10',
  '',
  '[Entity]',
  'PName="t_two"',
  'Field="only","c9","Integer","",,"","",$FFFFFFFF,""',
  'Position="Main",20,20',
] as const;

/** §11.3's `idx-01` bytes: a BOM and LF lines, no final LF. */
const IDX01_DOCUMENT = `\uFEFF${IDX01_LINES.join('\n')}`;

/**
 * §11.2's T-44 document, line for line: distinct markers in a canonical name, a canonical column, a
 * canonical option, a legacy name/payload, an `IndexOption`, a view key and a subtype key.
 *
 * The BOM, the LF endings, the 32 lines and the final LF are the proposal's; every line number the
 * oracle quotes is asserted below.
 */
const T44_LINES = [
  '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="ENT_M0"',
  'Field="col","COL_M2","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'IndexInfo="NAME_M1",1,"COL_M2","OPT_M3\\qX"',
  'Index=LEGN_M4=0,COL_M2',
  'IndexOption=IXOP_M5',
  'Position="Main",10,10',
  '',
  '[Entity]',
  'PName="ENT_L"',
  'Field="col","COL_M2","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'Index=LEGL_M8=0,COL_M2',
  'Position="Main",20,20',
  '',
  '[View]',
  'PName="v_m6"',
  'Query="SELECT 1"',
  'IndexInfo="VIEWIX_M6",0,"COL_M2","VIEWOPT_M6"',
  'Position="Main",30,30',
  '',
  '[Subtype]',
  'PName="s_m7"',
  'SharedMode=0',
  'CompleteCategory=0',
  'Index=SUBIX_M7=0,COL_M2',
  'Position="Main",40,40',
  'ZOrder=1',
] as const;

/** §11.2's T-44 bytes: a BOM, LF lines and a final LF. */
const T44_DOCUMENT = `\uFEFF${T44_LINES.join('\n')}\n`;

/** Every `[Entity]`, `[View]` and `[Subtype]` of an inspect envelope, flat and in file order. */
function inspectObjectsOf(envelope: JsonEnvelope): readonly unknown[] {
  if (envelope.schema === null) throw new Error('expected the inspect envelope to carry a schema');
  return envelope.schema.objects;
}

/** The `inspect` object at one `objectIndex`, as the parity assertions read it. */
interface InspectObjectView {
  readonly kind: string;
  readonly sectionIndex: number;
  readonly pname: { readonly value: string } | null;
  readonly lname: { readonly value: string } | null;
  readonly indexes: unknown;
  readonly span: unknown;
}

/** Narrow inspect's object union to the members every kind has (kind, span, names, indexes). */
function inspectObjectAt(envelope: JsonEnvelope, objectIndex: number): InspectObjectView {
  const object = requireAt(inspectObjectsOf(envelope), objectIndex);
  return object as InspectObjectView;
}

/** The codes of a document, in integration order — either envelope's diagnostics qualify. */
function codesOf(document: {
  readonly diagnostics: readonly { readonly code: string }[];
}): string[] {
  return document.diagnostics.map((diagnostic) => diagnostic.code);
}

/** The witness lines of a document's diagnostics, for the span assertions. */
function diagnosticLinesOf(document: {
  readonly diagnostics: readonly { readonly span: { readonly keyLine: number } | null }[];
}): (number | null)[] {
  return document.diagnostics.map((diagnostic) =>
    diagnostic.span === null ? null : diagnostic.span.keyLine,
  );
}

describe('indexes JSON — canonical records (§6.1, §8.3)', () => {
  it('T-01 lists one canonical single-column record with its role and declared column', () => {
    withFixture('fmt-01', (path) => {
      const document = indexesOf(path);
      const users = entityOf(document, 'users');
      const record = requireAt(users.indexes.canonical, 0);

      expect(users.indexes.canonical).toHaveLength(1);
      expect(users.indexes.legacy).toHaveLength(0);
      expect(users.indexes.legacyOptions).toHaveLength(0);
      expect(users.indexes.primarySource).toBe('canonical');
      expect(record.name.value).toBe('users_ix1');
      // §8.3: `raw` is the token as written, so a canonical name keeps its quotes.
      expect(record.name.raw).toBe('"users_ix1"');
      expect(record.role).toBe('primary');
      expect(record.columns.map((column) => column.value)).toEqual(['id', 'email']);
      expect(record.columns.map((column) => column.raw)).toEqual(['id', 'email']);
      expect(record.columns.every((column) => column.origin === 'declared')).toBe(true);
      expect(record.elementsSeen).toBe(SPEC_INDEXINFO_ELEMENTS);
      expect(record.span).toEqual({ sectionIndex: 2, startLine: 13, endLine: 13, keyLine: 13 });

      // The same facet on the other entity: a single-column primary record (`orders_ix1`, line 20).
      const orders = entityOf(document, 'orders');
      const single = requireAt(orders.indexes.canonical, 0);

      expect(orders.indexes.canonical).toHaveLength(1);
      expect(orders.indexes.legacy).toHaveLength(0);
      expect(orders.indexes.legacyOptions).toHaveLength(0);
      expect(orders.indexes.primarySource).toBe('canonical');
      expect(single.name.value).toBe('orders_ix1');
      expect(single.name.raw).toBe('"orders_ix1"');
      expect(single.role).toBe('primary');
      expect(single.columns.map((column) => column.value)).toEqual(['user_id']);
      expect(single.columns.map((column) => column.raw)).toEqual(['user_id']);
      expect(single.uniqueness?.value).toBe('non-unique');
      expect(single.uniquenessToken).toBe('0');
      expect(single.elementsSeen).toBe(SPEC_INDEXINFO_ELEMENTS);
      expect(single.span).toEqual({ sectionIndex: 3, startLine: 20, endLine: 20, keyLine: 20 });
      expect(orders.span).toEqual({ sectionIndex: 3, startLine: 17, endLine: 17, keyLine: 17 });
    });
  });

  it('T-02 keeps a comma-separated column list as its declared names, in order', () => {
    withFixture('val-02', (path) => {
      const users = entityOf(indexesOf(path), 'users');
      const first = requireAt(users.indexes.canonical, 0);
      const second = requireAt(users.indexes.canonical, 1);

      // One quoted element holding `user_name,birthday` is two names, never three fragments.
      expect(first.columns.map((column) => column.value)).toEqual(['user_name', 'birthday']);
      expect(second.columns.map((column) => column.value)).toEqual(['user_name']);
      expect(first.span.keyLine).toBe(7);
      expect(second.span.keyLine).toBe(8);
    });
  });

  it('T-03 decodes the three documented flags and keeps the declared token', () => {
    withFixture('fmt-01', (path) => {
      const document = indexesOf(path);
      const unique = requireAt(entityOf(document, 'users').indexes.canonical, 0);
      const nonUnique = requireAt(entityOf(document, 'orders').indexes.canonical, 0);

      expect(unique.uniqueness?.value).toBe('unique');
      expect(unique.uniquenessToken).toBe('1');
      expect(nonUnique.uniqueness?.value).toBe('non-unique');
      expect(nonUnique.uniquenessToken).toBe('0');
    });

    withFixture('val-02', (path) => {
      const users = entityOf(indexesOf(path), 'users');
      expect(requireAt(users.indexes.canonical, 0).uniqueness?.value).toBe('unique');
      expect(requireAt(users.indexes.canonical, 1).uniqueness?.value).toBe('unique-constraint');
      expect(requireAt(users.indexes.canonical, 1).uniquenessToken).toBe('2');
    });
  });

  it('T-04a publishes the option text and the quoted element it came from', () => {
    withFixture('val-02', (path) => {
      const users = entityOf(indexesOf(path), 'users');
      const empty = requireAt(users.indexes.canonical, 0).option;
      const ddl = requireAt(users.indexes.canonical, 1).option;

      // Written `""` at the end of the line: declared, with the quotes restored in `raw`.
      expect(empty).toEqual({ value: '', origin: 'declared', raw: '""', span: empty.span });
      expect(empty.span?.keyLine).toBe(7);
      expect(ddl.value).toBe('UNIQUE');
      expect(ddl.raw).toBe('"UNIQUE"');
      expect(ddl.origin).toBe('declared');
      expect(ddl.span?.keyLine).toBe(8);
    });
  });
});

describe('indexes JSON — ordering and scope (§8.2, §8.5)', () => {
  it('T-05 lists entities in section order and records in file order', () => {
    withFixture('fmt-01', (path) => {
      const result = readOf(indexesOf(path)).result;
      expect(result.entities.map((entity) => entity.pname)).toEqual(['users', 'orders']);
      expect(result.entities.map((entity) => entity.sectionIndex)).toEqual([2, 3]);
      expect(result.entities.map((entity) => entity.objectIndex)).toEqual([0, 1]);
      expect(requireAt(result.entities, 1).indexes.canonical.map((r) => r.span.keyLine)).toEqual([
        20,
      ]);
    });

    withFixture('txt-01', (path) => {
      const result = readOf(indexesOf(path)).result;
      expect(result.entities.map((entity) => entity.sectionIndex)).toEqual([2, 3, 4]);
      expect(result.entities.map((entity) => entity.span.keyLine)).toEqual([9, 18, 26]);
    });
  });

  it('T-06 lists an entity with no records and three empty arrays', () => {
    withFixture('txt-01', (path) => {
      const document = indexesOf(path);
      const auditLog = entityOf(document, 'audit_log');

      expect(auditLog.objectIndex).toBe(2);
      expect(auditLog.indexes.canonical).toEqual([]);
      expect(auditLog.indexes.legacy).toEqual([]);
      expect(auditLog.indexes.legacyOptions).toEqual([]);
      // The entity still contributes to the summary, as "no records" rather than as absent.
      expect(readOf(document).result.summary).toEqual({
        entities: 3,
        withRecords: 2,
        withoutRecords: 1,
        withBothSources: 0,
        records: { canonical: 2, legacy: 0, legacyOptions: 0 },
        unrecognised: {
          records: 0,
          uniquenessUnknown: 0,
          legacyUnrecognised: 0,
          shortIndexInfo: 0,
          longIndexInfo: 0,
        },
      });
    });

    // `fmt-04` is the same case with nothing but an entity: no Field, no index key at all.
    withFixture('fmt-04', (path) => {
      const document = indexesOf(path);
      const hole = entityOf(document, 'hole');

      expect(hole.indexes.canonical).toEqual([]);
      expect(hole.indexes.legacy).toEqual([]);
      expect(hole.indexes.legacyOptions).toEqual([]);
      expect(hole.indexes.primarySource).toBe('legacy');
      expect(readOf(document).result.summary).toEqual({
        entities: 1,
        withRecords: 0,
        withoutRecords: 1,
        withBothSources: 0,
        records: { canonical: 0, legacy: 0, legacyOptions: 0 },
        unrecognised: {
          records: 0,
          uniquenessUnknown: 0,
          legacyUnrecognised: 0,
          shortIndexInfo: 0,
          longIndexInfo: 0,
        },
      });
    });
  });

  it('T-07 counts views and subtypes in `objects` and never lists them', () => {
    withFixture('sem-05', (path) => {
      const document = indexesOf(path);
      const result = readOf(document).result;
      const objects = inspectObjectsOf(inspectOf(path));

      // entity `subtype_member` + subtype `unknown_membership`; the subtype is a row gap, not a row.
      expect(result.objects).toEqual({ entity: 1, view: 0, subtype: 1 });
      expect(result.entities.map((entity) => entity.pname)).toEqual(['subtype_member']);
      expect(objects).toHaveLength(2);
      expect(inspectObjectAt(inspectOf(path), 1).kind).toBe('subtype');
      // A subtype can never be selected: the walk answers `ineligible`, not an empty document.
      expect(selectIndexesEntity(identitiesOf(path), 'unknown_membership')).toEqual({
        kind: 'ineligible',
        sectionIndex: 3,
        objectKind: 'Subtype',
      });
    });

    withFixture('sem-06', (path) => {
      const result = readOf(indexesOf(path)).result;

      expect(result.objects).toEqual({ entity: 0, view: 2, subtype: 0 });
      expect(result.entities).toEqual([]);
      expect(result.summary.entities).toBe(0);
      expect(result.summary.withoutRecords).toBe(0);
    });

    withFixture('txt-01', (path) => {
      const result = readOf(indexesOf(path)).result;
      expect(result.objects).toEqual({ entity: 3, view: 2, subtype: 0 });
      expect(result.objects.entity + result.objects.view + result.objects.subtype).toBe(
        inspectObjectsOf(inspectOf(path)).length,
      );
      // Every listed row points at an entity of `schema.objects`, and the gaps are the rest.
      const listed = new Set(result.entities.map((entity) => entity.objectIndex));
      for (const [objectIndex] of inspectObjectsOf(inspectOf(path)).entries()) {
        if (!listed.has(objectIndex)) {
          expect(['view', 'subtype']).toContain(inspectObjectAt(inspectOf(path), objectIndex).kind);
        }
      }
    });
  });
});

describe('indexes JSON — format profiles and both spellings (§6.2–§6.4)', () => {
  it('T-08 relays a FORMAT:19 legacy `Index` with its diagnostics', () => {
    withFixture('fmt-02', (path) => {
      const document = indexesOf(path);
      const entity = entityOf(document, 'legacy_orders');
      const record = requireAt(entity.indexes.legacy, 0);

      expect(document.status).toBe('degraded');
      assertCodes(codesOf(document), ['S_LEGACY_KEY', 'V_INDEX_LEGACY_ONLY']);
      expect(entity.indexes.canonical).toEqual([]);
      expect(entity.indexes.primarySource).toBe('legacy');
      expect(record.shape).toBe('observed');
      expect(record.name?.value).toBe('legacy_orders_ix1');
      // The legacy grammar has no quoting, so the raw token is the name itself.
      expect(record.name?.raw).toBe('legacy_orders_ix1');
      expect(record.uniqueness?.value).toBe('non-unique');
      expect(record.columns.map((column) => column.value)).toEqual(['id']);
      expect(record.payload.value).toBe('legacy_orders_ix1=0,id');
      expect(record.span).toEqual({ sectionIndex: 1, startLine: 7, endLine: 7, keyLine: 7 });
      expect(record.role).toBe('primary');
    });
  });

  it('T-09 relays a legacy `Index` written under FORMAT:21 as compatibility', () => {
    withFixture('sem-04', (path) => {
      const document = indexesOf(path);
      const record = requireAt(entityOf(document, 'legacy_orders_21').indexes.legacy, 0);

      expect(document.status).toBe('degraded');
      assertCodes(codesOf(document), ['S_LEGACY_KEY', 'V_INDEX_LEGACY_ONLY']);
      expect(record.name?.value).toBe('legacy_ix1');
      expect(record.columns.map((column) => column.value)).toEqual(['user_id', 'created_at']);
      expect(record.span.keyLine).toBe(11);
      // FORMAT:21 prefers the canonical spelling, so the legacy one is the compatibility role even
      // though it is the only record in the file (§6.4).
      expect(record.role).toBe('compatibility');
      expect(entityOf(document, 'legacy_orders_21').indexes.primarySource).toBe('canonical');
    });
  });

  it('T-10 derives role and primarySource from the declared FORMAT alone', () => {
    withFixture('fmt-01', (path) => {
      // FORMAT:21: canonical is primary, legacy compatibility.
      const users = entityOf(indexesOf(path), 'users');
      expect(users.indexes.primarySource).toBe('canonical');
      expect(requireAt(users.indexes.canonical, 0).role).toBe('primary');
    });

    withFixture('fmt-03', (path) => {
      // No FORMAT line: the absent-version policy treats it as legacy (< 21).
      const entity = entityOf(indexesOf(path), 'no_header');
      expect(entity.indexes.primarySource).toBe('legacy');
      expect(requireAt(entity.indexes.canonical, 0).role).toBe('compatibility');
    });

    withFixture('fmt-05', (path) => {
      // FORMAT:99, above every documented version: the same policy applies.
      const entity = entityOf(indexesOf(path), 'future_format');
      expect(entity.indexes.primarySource).toBe('legacy');
      expect(requireAt(entity.indexes.canonical, 0).role).toBe('compatibility');
    });

    withFixture('fmt-04', (path) => {
      // FORMAT:20 (the hole in the version map): `primarySource` only, because no record exists.
      const entity = entityOf(indexesOf(path), 'hole');
      expect(entity.indexes).toEqual({
        canonical: [],
        legacy: [],
        legacyOptions: [],
        primarySource: 'legacy',
      });
    });
  });

  it('T-11a keeps a canonical and a legacy record side by side, with no merge or dedupe', () => {
    withInline(IDX01_DOCUMENT, (path) => {
      const document = indexesOf(path);
      const tOne = entityOf(document, 't_one');

      expect(tOne.indexes.canonical.map((record) => record.name.value)).toEqual([
        'ix_a',
        'ix_b',
        'ix_c',
      ]);
      expect(tOne.indexes.legacy.map((record) => record.name?.value ?? null)).toEqual([
        'ix_old',
        null,
      ]);
      expect(tOne.indexes.legacyOptions.map((record) => record.payload.value)).toEqual([
        'IXOP_MARKER',
      ]);
      // Both spellings on one entity is a `withBothSources` fact and nothing else: no diagnostic
      // says the two records describe one object, and the canonical list is untouched by the legacy.
      expect(readOf(document).result.summary.withBothSources).toBe(1);
      assertCodes(codesOf(document), [
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'S_DUPLICATE_KEY',
        'S_LEGACY_KEY',
      ]);
      expect(codesOf(document)).not.toContain('V_INDEX_LEGACY_ONLY');
    });
  });

  it('T-11b counts a canonical record plus an `IndexOption` alone as both sources, status ok', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      'IndexInfo="ix",1,"a",""',
      'IndexOption=OPT',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const entity = entityOf(document, 'e');

      expect(document.status).toBe('ok');
      assertCodes(codesOf(document), ['S_LEGACY_KEY']);
      expect(entity.indexes.legacy).toEqual([]);
      expect(entity.indexes.legacyOptions).toHaveLength(1);
      expect(requireAt(entity.indexes.legacyOptions, 0).payload.value).toBe('OPT');
      expect(readOf(document).result.summary.withBothSources).toBe(1);
      expect(readOf(document).result.summary.records).toEqual({
        canonical: 1,
        legacy: 0,
        legacyOptions: 1,
      });
    });
  });

  it('T-12c lists an `IndexOption`-only entity alone: status ok, one info code, no warning', () => {
    for (const [format, role, primarySource] of [
      ['19', 'primary', 'legacy'],
      ['21', 'compatibility', 'canonical'],
    ] as const) {
      const text = inlineDocument(
        format,
        ...MANAGER_BLOCK,
        '[Entity]',
        'PName="e"',
        INLINE_FIELD,
        'IndexOption=OPT',
        'Position="Main",10,10',
      );

      withInline(text, (path) => {
        const document = indexesOf(path);
        const entity = entityOf(document, 'e');
        const option = requireAt(entity.indexes.legacyOptions, 0);

        expect(document.status).toBe('ok');
        assertCodes(codesOf(document), ['S_LEGACY_KEY']);
        expect(document.diagnostics.every((diagnostic) => diagnostic.severity === 'info')).toBe(
          true,
        );
        expect(entity.indexes.canonical).toEqual([]);
        expect(entity.indexes.legacy).toEqual([]);
        expect(entity.indexes.primarySource).toBe(primarySource);
        expect(option.shape).toBe('undocumented');
        expect(option.payload.value).toBe('OPT');
        expect(option.role).toBe(role);
        // An `IndexOption` is a record but never a definition, so it is counted in one place only.
        expect(readOf(document).result.summary).toMatchObject({
          entities: 1,
          withRecords: 1,
          withoutRecords: 0,
          withBothSources: 0,
          records: { canonical: 0, legacy: 0, legacyOptions: 1 },
          unrecognised: {
            records: 0,
            uniquenessUnknown: 0,
            legacyUnrecognised: 0,
            shortIndexInfo: 0,
            longIndexInfo: 0,
          },
        });
      });
    }
  });

  it('T-22b keeps a repeated `Index` line and relays `S_DUPLICATE_KEY` as the only warning', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      'IndexInfo="ix",0,"a",""',
      'Index=dup=0,a',
      'Index=dup=0,a',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const entity = entityOf(document, 'e');

      // Both records are kept: the repeat is a diagnostic about the key, never a filter (§6.2).
      expect(entity.indexes.legacy.map((record) => record.name?.value)).toEqual(['dup', 'dup']);
      expect(entity.indexes.legacy.map((record) => record.span.keyLine)).toEqual([10, 11]);
      assertCodes(codesOf(document), ['S_LEGACY_KEY', 'S_DUPLICATE_KEY', 'S_LEGACY_KEY']);
      expect(
        document.diagnostics
          .filter((diagnostic) => diagnostic.severity !== 'info')
          .map((diagnostic) => diagnostic.code),
      ).toEqual(['S_DUPLICATE_KEY']);
      expect(document.status).toBe('degraded');
    });
  });
});

describe('indexes JSON — selection (§8.2, §5.2)', () => {
  it('T-15 lists exactly the selected entity and keeps the document-level object count', () => {
    withFixture('txt-01', (path) => {
      const selection = selectIndexesEntity(identitiesOf(path), 'orders');
      if (selection.kind !== 'selected') throw new Error('expected `orders` to be selected');

      const whole = indexesOf(path);
      const selected = indexesOf(path, { name: 'orders', identity: selection.identity });

      expect(readOf(whole).result.selection).toBeNull();
      expect(readOf(whole).result.entities).toHaveLength(3);

      expect(readOf(selected).result.selection).toEqual({ name: 'orders', sectionIndex: 3 });
      expect(Object.keys(readOf(selected).result.selection as object)).toEqual([
        ...SPEC_SELECTION_KEYS,
      ]);
      expect(readOf(selected).result.entities.map((entity) => entity.pname)).toEqual(['orders']);
      // `objects` is document-wide: a selection narrows the rows and the summary, nothing else.
      expect(readOf(selected).result.objects).toEqual(readOf(whole).result.objects);
      expect(readOf(selected).result.summary.entities).toBe(1);
      expect(readOf(selected).diagnostics).toEqual(readOf(whole).diagnostics);
      expect(readOf(selected).status).toBe(readOf(whole).status);
    });
  });

  it('T-19a treats a declared-empty `PName` as the empty name, and two of them as ambiguous', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName=""',
      INLINE_FIELD,
      'IndexInfo="ix1",0,"a",""',
      'Position="Main",10,10',
      '',
      '[Entity]',
      'PName=""',
      INLINE_FIELD,
      'Position="Main",20,20',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);

      // A declared empty name is a name: it is listed as `''`, never as `null` (§5.2).
      expect(readOf(document).result.entities.map((entity) => entity.pname)).toEqual(['', '']);
      expect(selectIndexesEntity(identitiesOf(path), '')).toEqual({
        kind: 'ambiguous',
        sectionIndexes: [2, 3],
      });

      // An index name is never an object name: the operand matches `PName` only (§5.2).
      expect(selectIndexesEntity(identitiesOf(path), 'ix1')).toEqual({ kind: 'none' });
    });
  });

  it('T-19b lists an entity that declares no `PName` as `pname: null`, never selectable', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      INLINE_FIELD,
      'IndexInfo="ix1",0,"a",""',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);

      expect(readOf(document).result.entities.map((entity) => entity.pname)).toEqual([null]);
      // The record is still published: an absent name does not hide an index (§10.1).
      expect(
        requireAt(requireAt(readOf(document).result.entities, 0).indexes.canonical, 0).name.value,
      ).toBe('ix1');
      // No identity exists for it, so every operand is `none` — the entity is never selectable.
      expect(selectIndexesEntity(identitiesOf(path), 'a')).toEqual({ kind: 'none' });
      expect(selectIndexesEntity(identitiesOf(path), '')).toEqual({ kind: 'none' });
    });
  });

  it('T-19c1 takes the last `PName` and keeps `PName` escapes apart from index-name escapes', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="a\\qb"',
      'PName="a\\qb"',
      INLINE_FIELD,
      'IndexInfo="a\\qb",0,"a",""',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const entity = requireAt(readOf(document).result.entities, 0);
      const record = requireAt(entity.indexes.canonical, 0);

      // The last declaration wins, which is also the span the row reports.
      expect(entity.pname).toBe('a\\qb');
      expect(entity.span).toEqual({ sectionIndex: 2, startLine: 8, endLine: 8, keyLine: 8 });
      // A canonical index name is unescaped; a `PName` is only unquoted, so the two differ.
      expect(record.name.value).toBe("a'b");
      expect(record.name.raw).toBe('"a\\qb"');
      expect(selectIndexesEntity(identitiesOf(path), 'a\\qb')).toMatchObject({
        kind: 'selected',
      });
      expect(selectIndexesEntity(identitiesOf(path), 'aqb')).toEqual({ kind: 'none' });
    });
  });
});

describe('indexes JSON — degenerate and preserved records (§6.1, §6.2, §6.6)', () => {
  it('T-20b marks a trailing empty slot as declared with a real span, without a new diagnostic', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      'IndexInfo="ix",1,"a",',
      'IndexInfo="ix2",1,"a,",""',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const entity = entityOf(document, 'e');
      const trailing = requireAt(entity.indexes.canonical, 0);
      const commaList = requireAt(entity.indexes.canonical, 1);

      // Written `,` at the end: the slot exists, so it is declared and carries the line's span.
      expect(trailing.option.value).toBe('');
      expect(trailing.option.origin).toBe('declared');
      expect(trailing.option.raw).toBe('');
      expect(trailing.option.span).toEqual({
        sectionIndex: 2,
        startLine: 9,
        endLine: 9,
        keyLine: 9,
      });
      // A list ending in a comma has a declared empty *name* too, not a dropped slot.
      expect(commaList.columns.map((column) => [column.value, column.raw, column.origin])).toEqual([
        ['a', 'a', 'declared'],
        ['', '', 'declared'],
      ]);
      expect(commaList.columns.map((column) => column.span?.keyLine)).toEqual([10, 10]);
      // Both records have the documented four elements, so neither is counted as short or long.
      expect([trailing.elementsSeen, commaList.elementsSeen]).toEqual([
        SPEC_INDEXINFO_ELEMENTS,
        SPEC_INDEXINFO_ELEMENTS,
      ]);
      expect(readOf(document).result.summary.unrecognised).toEqual({
        records: 0,
        uniquenessUnknown: 0,
        legacyUnrecognised: 0,
        shortIndexInfo: 0,
        longIndexInfo: 0,
      });
      assertCodes(codesOf(document), []);
    });
  });

  it('T-26 shows duplicate names, a repeated column and an undeclared column as written', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      'IndexInfo="dup",0,"a",""',
      'IndexInfo="dup",0,"a,a",""',
      'IndexInfo="other",0,"nowhere",""',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const records = entityOf(document, 'e').indexes.canonical;

      expect(records.map((record) => record.name.value)).toEqual(['dup', 'dup', 'other']);
      expect(requireAt(records, 1).columns.map((column) => column.value)).toEqual(['a', 'a']);
      // Column resolution is out of scope by decision D-8: the name is shown, nothing checks it.
      expect(requireAt(records, 2).columns.map((column) => column.value)).toEqual(['nowhere']);
      // And nothing about it becomes a diagnostic: the list equals what `inspect` reports.
      assertCodes(codesOf(document), []);
      expect(document.diagnostics).toEqual(inspectOf(path).diagnostics);
      expect(readOf(document).status).toBe('ok');
    });
  });

  it('T-24b keeps DEL and U+2028 as raw bytes in otherwise valid JSON', () => {
    // A 4,096-character name plus the two code points `idx-06` does not carry (DEL and U+2028, the
    // ones §11.2 asks WU-2 to add inline). The C1, zero-width and bidi cases arrive with `idx-06` in
    // WU-3, through this same encoder; `inspect`'s escaping rules are not changed here (§8.8).
    const longName = `ix${'\u2028'}del${'\u007f'}${'n'.repeat(4_096)}`;
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      `IndexInfo="${longName}\\q\\\\\\t",0,"a",""`,
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const json = jsonOf(document);
      const record = requireAt(entityOf(document, 'e').indexes.canonical, 0);

      // Escapes that the decoder applies: `\q` → `'`, `\\` → `\`, `\t` → a tab.
      expect(record.name.value).toBe(`${longName}'\\\t`);
      // The document is valid JSON and round-trips exactly.
      expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(document, strictReplacer)));
      expect(parsedOf(document).result?.entities[0]?.pname).toBe('e');
      // These code points are *not* escaped: the encoder escapes `"`, `\` and C0 only, so raw bytes
      // reach stdout and JSON is not terminal-safe (§8.8). Asserted on the emitted text itself.
      expect(json.includes('\u2028')).toBe(true);
      expect(json.includes('\u007f')).toBe(true);
      expect(json.includes('\\u2028')).toBe(false);
      expect(json.includes('\\u007f')).toBe(false);
      // C0, quote and backslash are escaped, as `JSON.stringify` escapes them.
      expect(json.includes('\\t')).toBe(true);
      expect(json.includes('\\\\')).toBe(true);
      assertCodes(codesOf(document), []);
    });
  });

  it('T-27b groups the record arrays by source kind, each in file order', () => {
    withInline(IDX01_DOCUMENT, (path) => {
      const tOne = entityOf(indexesOf(path), 't_one');

      // The file interleaves the spellings (11,12,13 canonical; 14 legacy; 15 option; 16 legacy);
      // JSON groups them by source kind and never flattens the three arrays into one order.
      expect(tOne.indexes.canonical.map((record) => record.span.keyLine)).toEqual([11, 12, 13]);
      expect(tOne.indexes.legacy.map((record) => record.span.keyLine)).toEqual([14, 16]);
      expect(tOne.indexes.legacyOptions.map((record) => record.span.keyLine)).toEqual([15]);
    });
  });

  it('T-27c is deterministic across runs and independent of TZ and LC_ALL', () => {
    withFixture('txt-01', (path) => {
      const first = jsonOf(indexesOf(path));
      const second = jsonOf(indexesOf(path));
      expect(second).toBe(first);

      const tz = process.env['TZ'];
      const locale = process.env['LC_ALL'];
      try {
        process.env['TZ'] = 'Pacific/Kiritimati';
        process.env['LC_ALL'] = 'tr_TR.UTF-8';
        expect(jsonOf(indexesOf(path))).toBe(first);
      } finally {
        if (tz === undefined) delete process.env['TZ'];
        else process.env['TZ'] = tz;
        if (locale === undefined) delete process.env['LC_ALL'];
        else process.env['LC_ALL'] = locale;
      }
    });
  });

  it('T-32 keeps the §8.4 arithmetic and counts `unrecognised.records` as the union', () => {
    const fixtureIds = [
      'fmt-01',
      'fmt-02',
      'fmt-03',
      'fmt-04',
      'fmt-05',
      'val-02',
      'sem-04',
      'sem-05',
      'sem-06',
      'sem-08',
      'txt-01',
    ] as const;

    for (const id of fixtureIds) {
      withFixture(id, (path) => {
        const document = indexesOf(path);
        const result = readOf(document).result;
        const summary = result.summary;

        expect(summary.entities).toBe(result.entities.length);
        expect(summary.withRecords + summary.withoutRecords).toBe(summary.entities);

        const canonical = result.entities.flatMap((entity) => entity.indexes.canonical);
        const legacy = result.entities.flatMap((entity) => entity.indexes.legacy);
        const options = result.entities.flatMap((entity) => entity.indexes.legacyOptions);

        expect(summary.records.canonical).toBe(canonical.length);
        expect(summary.records.legacy).toBe(legacy.length);
        expect(summary.records.legacyOptions).toBe(options.length);

        // Re-derived from the published records: five non-exclusive categories, one union size.
        const short = canonical.filter((r) => r.elementsSeen < SPEC_INDEXINFO_ELEMENTS).length;
        const long = canonical.filter((r) => r.elementsSeen > SPEC_INDEXINFO_ELEMENTS).length;
        const unknownCanonical = canonical.filter((r) => r.uniqueness === null).length;
        const unknownLegacy = legacy.filter(
          (r) => r.shape === 'observed' && r.uniqueness === null,
        ).length;
        const unclaimed = legacy.filter((r) => r.shape === 'unrecognised').length;
        const union =
          canonical.filter(
            (r) => r.uniqueness === null || r.elementsSeen !== SPEC_INDEXINFO_ELEMENTS,
          ).length +
          legacy.filter((r) => r.shape === 'unrecognised' || r.uniqueness === null).length;

        expect(summary.unrecognised.shortIndexInfo).toBe(short);
        expect(summary.unrecognised.longIndexInfo).toBe(long);
        expect(summary.unrecognised.uniquenessUnknown).toBe(unknownCanonical + unknownLegacy);
        expect(summary.unrecognised.legacyUnrecognised).toBe(unclaimed);
        expect(summary.unrecognised.records).toBe(union);
        // `IndexOption` is never unrecognised, so it can never reach the union either.
        expect(summary.unrecognised.legacyUnrecognised).toBeLessThanOrEqual(legacy.length);

        expect(
          result.entities.filter(
            (entity) =>
              entity.indexes.canonical.length > 0 &&
              entity.indexes.legacy.length + entity.indexes.legacyOptions.length > 0,
          ).length,
        ).toBe(summary.withBothSources);

        // The object count is `inspect`'s, so no object kind is silently missing from the document.
        expect(result.objects.entity + result.objects.view + result.objects.subtype).toBe(
          inspectObjectsOf(inspectOf(path)).length,
        );
      });
    }

    // The proposal's worked example: `IndexInfo="ix"` alone is short *and* unknown, one record.
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      'IndexInfo="ix"',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      expect(readOf(document).result.summary.unrecognised).toEqual({
        records: 1,
        uniquenessUnknown: 1,
        legacyUnrecognised: 0,
        shortIndexInfo: 1,
        longIndexInfo: 0,
      });
      expect(readOf(document).result.summary.records).toEqual({
        canonical: 1,
        legacy: 0,
        legacyOptions: 0,
      });
    });
  });
});

describe('indexes JSON — envelope contract (§8.1–§8.3, §8.5)', () => {
  it('T-28 emits the ten keys and every nested key set, in order, at version 0.1.0', () => {
    for (const id of ['val-02', 'fmt-02', 'txt-01'] as const) {
      withFixture(id, (path) => {
        const document = indexesOf(path);
        const json = jsonOf(document);
        const parsed = JSON.parse(json) as Record<string, unknown>;

        expect(Object.keys(parsed)).toEqual([...SPEC_ENVELOPE_KEYS]);
        expect(parsed['contractVersion']).toBe('0.1.0');
        expect(CONTRACT_VERSION).toBe('0.1.0');
        expect(parsed['command']).toBe('indexes');
        expect(parsed['tool']).toEqual({ name: TOOL_NAME, version: TOOL_VERSION });
        // `schema` is forbidden by type (see `tests/types/indexes-envelope.types.ts`) and absent here.
        expect('schema' in parsed).toBe(false);
        expect(json.includes('"schema"')).toBe(false);

        const result = parsed['result'] as Record<string, unknown>;
        expect(Object.keys(result)).toEqual([...SPEC_RESULT_KEYS]);
        expect(Object.keys(result['objects'] as object)).toEqual([...SPEC_OBJECTS_KEYS]);
        expect(Object.keys(result['summary'] as object)).toEqual([...SPEC_SUMMARY_KEYS]);
        const summary = result['summary'] as Record<string, unknown>;
        expect(Object.keys(summary['records'] as object)).toEqual([...SPEC_RECORDS_KEYS]);
        expect(Object.keys(summary['unrecognised'] as object)).toEqual([...SPEC_UNRECOGNISED_KEYS]);
        expect(result['selection']).toBeNull();

        const rows = result['entities'] as readonly Record<string, unknown>[];
        for (const row of rows) {
          expect(Object.keys(row)).toEqual([...SPEC_ENTITY_KEYS]);
          expect(Object.keys(row['span'] as object)).toEqual([...SPEC_SPAN_KEYS]);
          const indexes = row['indexes'] as Record<string, unknown>;
          expect(Object.keys(indexes)).toEqual([...SPEC_INDEXES_KEYS]);
          expect(['canonical', 'legacy']).toContain(indexes['primarySource']);
          for (const record of indexes['canonical'] as readonly Record<string, unknown>[]) {
            expect(Object.keys(record)).toEqual([...SPEC_CANONICAL_KEYS]);
            expect(Object.keys(record['name'] as object)).toEqual([...SPEC_VALUE_KEYS]);
            expect(Object.keys(record['option'] as object)).toEqual([...SPEC_VALUE_KEYS]);
            expect(Object.keys(record['span'] as object)).toEqual([...SPEC_SPAN_KEYS]);
          }
          for (const record of indexes['legacy'] as readonly Record<string, unknown>[]) {
            expect(Object.keys(record)).toEqual([...SPEC_LEGACY_KEYS]);
            expect(Object.keys(record['payload'] as object)).toEqual([...SPEC_VALUE_KEYS]);
          }
          for (const record of indexes['legacyOptions'] as readonly Record<string, unknown>[]) {
            expect(Object.keys(record)).toEqual([...SPEC_LEGACY_OPTION_KEYS]);
            expect(Object.keys(record['payload'] as object)).toEqual([...SPEC_VALUE_KEYS]);
          }
        }

        // No member is `undefined`, and the encoder's output is `JSON.stringify`'s plus one newline.
        expect(json).toBe(JSON.stringify(document, strictReplacer) + '\n');
        expect(json.endsWith('\n')).toBe(true);
        expect(json.includes('undefined')).toBe(false);
        expect(Object.keys(parsed['limits'] as object)).toEqual(['maxBytes', 'truncated']);
      });
    }
  });

  it('T-29a reports the same shared members as `inspect` for every registered fixture', () => {
    // Every materialisable registered fixture and every document of a generated family: the ids and
    // the case count are read from the registry and the generators, never pinned here.
    let verified = 0;

    eachRegisteredDocument(({ label, path }) => {
      const document = indexesOf(path);
      const inspect = inspectOf(path);

      // Same path string, same limits, same admission outcome — and for the failed arm the same
      // three nulls: the projection neither adds nor drops a member on either arm.
      expect(document.source, label).toEqual(inspect.source);
      expect(document.limits, label).toEqual(inspect.limits);
      expect(document.unsupported, label).toEqual(inspect.unsupported);
      expect(document.diagnostics, label).toEqual(inspect.diagnostics);
      expect(document.completeness, label).toEqual(inspect.completeness);
      expect(document.status, label).toBe(inspect.status);
      if (document.status === 'failed') {
        expect(document.source, label).toBeNull();
        expect(document.result, label).toBeNull();
        expect(document.completeness, label).toBeNull();
      } else {
        expect(document.source?.path, label).toBe(path);
      }
      verified += 1;
    });

    expect(verified).toBe(expectedDocumentCases());
  });

  it('T-30 publishes each entity’s index records deep-equal to `inspect`’s, for every registered fixture', () => {
    // The same set as T-29a. A failed arm is asserted as such and never asked for entities it cannot
    // have; a read arm with no entities keeps the (empty) row list and still checks `objects`.
    let verified = 0;
    let readArms = 0;
    let readArmsWithEntities = 0;
    let failedArms = 0;

    eachRegisteredDocument(({ label, path }) => {
      const document = indexesOf(path);
      const inspect = inspectOf(path);

      if (document.result === null) {
        failedArms += 1;
        expect(document.status, label).toBe('failed');
        expect(inspect.schema, label).toBeNull();
        return;
      }

      readArms += 1;
      const result = document.result;
      const objects = inspectObjectsOf(inspect);

      // The rows are exactly the entity objects, in `schema.objects` order: the gaps are the views
      // and the subtypes, and no position is renumbered (§8.2).
      const entityPositions = objects.flatMap((_, objectIndex) =>
        inspectObjectAt(inspect, objectIndex).kind === 'entity' ? [objectIndex] : [],
      );
      expect(
        result.entities.map((entity) => entity.objectIndex),
        label,
      ).toEqual(entityPositions);
      expect(result.objects.entity, label).toBe(entityPositions.length);
      if (result.entities.length > 0) readArmsWithEntities += 1;

      for (const entity of result.entities) {
        const object = inspectObjectAt(inspect, entity.objectIndex);

        expect(object.kind, label).toBe('entity');
        expect(entity.sectionIndex, label).toBe(object.sectionIndex);
        expect(entity.span, label).toEqual(object.span);
        // Every copied span is a one-line span: `startLine`, `endLine` and `keyLine` agree, and
        // `keyLine` is the line the token was read from (§6.1, §8.2).
        expect(entity.span.startLine, label).toBe(entity.span.keyLine);
        expect(entity.span.endLine, label).toBe(entity.span.keyLine);
        expect(entity.pname, label).toBe(object.pname === null ? null : object.pname.value);
        expect(entity.lname, label).toBe(object.lname === null ? null : object.lname.value);
        // Deep-equal, deliberately not reference-equal: the records are re-created per call.
        expect(entity.indexes, label).toEqual(object.indexes);
        expect(entity.indexes, label).not.toBe(object.indexes);
        for (const record of [
          ...entity.indexes.canonical,
          ...entity.indexes.legacy,
          ...entity.indexes.legacyOptions,
        ]) {
          expect(record.span.startLine, label).toBe(record.span.keyLine);
          expect(record.span.endLine, label).toBe(record.span.keyLine);
          expect(record.span.sectionIndex, label).toBe(entity.sectionIndex);
        }
      }

      verified += 1;
    });

    const expected = expectedDocumentCases();
    expect(verified + failedArms).toBe(expected);
    expect(readArms + failedArms).toBe(expected);
    // Not every registered document is a diagram with entities: the empty family, the limit refusals
    // and the byte fixtures contribute failed or entity-less read arms. The count is stated from what
    // the corpus actually is, never assumed.
    expect(readArms).toBeGreaterThan(0);
    expect(readArmsWithEntities).toBeGreaterThan(0);
  });

  it('T-17 relays the diagnostic codes `inspect` reports, adding none', () => {
    for (const id of ['fmt-02', 'sem-04', 'fmt-01', 'sem-08', 'txt-01'] as const) {
      withFixture(id, (path) => {
        const document = indexesOf(path);
        assertCodes(codesOf(document), codesOf(inspectOf(path)));
        expect(diagnosticLinesOf(document)).toEqual(diagnosticLinesOf(inspectOf(path)));
        // `status` is a function of the diagnostic severities alone (§8.5).
        const severities = new Set(document.diagnostics.map((diagnostic) => diagnostic.severity));
        const expected =
          severities.has('fatal') || severities.has('error') || severities.has('warning')
            ? 'degraded'
            : 'ok';
        expect(document.status).toBe(expected);
      });
    }
  });

  it('§8.5 keeps the ten keys and the three nulls on the failed arm', () => {
    // A missing file is the pipeline's failed arm: no source, no projection, no counts (§8.5). The
    // exit code and the stderr line belong to the command layer (WU-5), so only the document is
    // asserted here.
    const path = join(tmpdir(), 'a5er-indexes-contract-missing', 'absent.a5er');
    const document = indexesOf(path);
    const json = jsonOf(document);
    const parsed = JSON.parse(json) as Record<string, unknown>;

    expect(document.status).toBe('failed');
    expect(document.source).toBeNull();
    expect(document.result).toBeNull();
    expect(document.completeness).toBeNull();
    expect(document.limits.truncated).toBe(false);
    expect(document.unsupported).toEqual([]);
    assertCodes(codesOf(document), ['E_IO']);

    expect(Object.keys(parsed)).toEqual([...SPEC_ENVELOPE_KEYS]);
    expect(parsed['result']).toBeNull();
    expect(parsed['source']).toBeNull();
    expect(parsed['completeness']).toBeNull();
    expect(parsed['command']).toBe('indexes');
    expect(json.endsWith('\n')).toBe(true);
    // The shared members are still `inspect`'s for the same bytes (§8.1).
    expect(document.diagnostics).toEqual(inspectOf(path).diagnostics);
    expect(document.limits).toEqual(inspectOf(path).limits);
    expect(document.unsupported).toEqual(inspectOf(path).unsupported);
    expect(document.status).toBe(inspectOf(path).status);
  });

  it('T-25a chunks a 200,001-character name and a 200,001-name list below the cap', () => {
    const nameLength = 200_001;
    const longName = 'n'.repeat(nameLength);
    const span = { sectionIndex: 2, startLine: 9, endLine: 9, keyLine: 9 };
    const declared = (value: string): JsonValue<string> => ({
      value,
      origin: 'declared',
      raw: `"${value}"`,
      span,
    });

    // Hand-built, fed straight to the encoder: no pipeline, no budget, no generated helper.
    const document: JsonIndexesEnvelope = {
      contractVersion: CONTRACT_VERSION,
      tool: { name: TOOL_NAME, version: TOOL_VERSION },
      command: 'indexes',
      status: 'ok',
      source: {
        path: '/tmp/synthetic-large.a5er',
        sizeBytes: 1024,
        sha256: '0'.repeat(64),
        encoding: { detected: 'utf-8', bom: true, declared: 'UTF8', mismatch: false },
        format: { declared: 21, effective: 21, known: true },
      },
      limits: { maxBytes: DEFAULT_LIMITS.maxBytes, truncated: false },
      result: {
        selection: null,
        objects: { entity: 1, view: 0, subtype: 0 },
        entities: [
          {
            objectIndex: 0,
            sectionIndex: 2,
            span,
            pname: 'e',
            lname: null,
            indexes: {
              canonical: [
                {
                  name: declared(longName),
                  uniqueness: null,
                  uniquenessToken: null,
                  columns: Array.from({ length: nameLength }, (_, index) =>
                    declared(String(index % 10)),
                  ),
                  option: { value: '', origin: 'defaulted', raw: '', span: null },
                  elementsSeen: SPEC_INDEXINFO_ELEMENTS,
                  raw: `"${longName}"`,
                  span,
                  role: 'primary',
                },
              ],
              legacy: [],
              legacyOptions: [],
              primarySource: 'canonical',
            },
          },
        ],
        summary: {
          entities: 1,
          withRecords: 1,
          withoutRecords: 0,
          withBothSources: 0,
          records: { canonical: 1, legacy: 0, legacyOptions: 0 },
          unrecognised: {
            records: 0,
            uniquenessUnknown: 0,
            legacyUnrecognised: 0,
            shortIndexInfo: 0,
            longIndexInfo: 0,
          },
        },
      },
      unsupported: [],
      diagnostics: [],
      completeness: {
        sections: { total: 2, parsed: 2, preservedRaw: 0, unknown: 0 },
        keys: { total: 3, parsed: 3, preservedRaw: 0 },
        lines: { total: 10, accounted: 10, dropped: 0 },
        dropped: 0,
      },
    };

    const chunks = chunksOf(document);

    expect(chunks.length).toBeGreaterThan(1);
    expect(Math.max(...chunks.map((chunk) => chunk.length))).toBeLessThan(SPEC_CHUNK_LIMIT);
    expect(chunks.join('')).toBe(JSON.stringify(document, strictReplacer) + '\n');
    // The huge values survive whole: the name and the list are not truncated by the encoder.
    expect(chunks.join('').includes(longName)).toBe(true);
    expect(document.result?.entities[0]?.indexes.canonical[0]?.columns).toHaveLength(nameLength);
  });
});

describe('indexes JSON — registered-fixture coverage (P2-3)', () => {
  it('P2-3 reaches every registered fixture, or names the two that have no document', () => {
    const registered = FIXTURES.map((spec) => spec.id).sort();
    const materialisable = FIXTURES.filter((spec) =>
      MATERIALISABLE_CLASSES.includes(spec.fixtureClass),
    );
    const withoutDocument = FIXTURES.filter(
      (spec) => !MATERIALISABLE_CLASSES.includes(spec.fixtureClass),
    );

    // The registered fixtures with no `.a5er` bytes to write, named rather than skipped in silence.
    expect(withoutDocument.map((spec) => spec.id).sort()).toEqual(['imm-01', 'res-02']);
    expect(materialisable.length + withoutDocument.length).toBe(registered.length);

    // Each materialisable class has exactly one source in this file, and it covers the whole class:
    // a fixture added to `bytes` or `generated` without its module fails here instead of shrinking
    // T-29a/T-30 without a failed assertion.
    const byteIds = FIXTURES.filter((spec) => spec.fixtureClass === 'bytes')
      .map((spec) => spec.id)
      .sort();
    expect(BYTE_FIXTURES.map((fixture) => fixture.ID).sort()).toEqual(byteIds);

    const generatedIds = FIXTURES.filter((spec) => spec.fixtureClass === 'generated')
      .map((spec) => spec.id)
      .sort();
    expect([...Object.keys(GENERATED_BUILDERS), FUZZ_ID].sort()).toEqual(generatedIds);

    const syntheticIds = FIXTURES.filter((spec) => spec.fixtureClass === 'synthetic')
      .map((spec) => spec.id)
      .sort();
    expect(syntheticIds.length).toBeGreaterThan(0);

    // The document count is derived, never pinned: generated families and the fuzz mutants are
    // multi-file, so it exceeds the id count.
    expect(expectedDocumentCases()).toBeGreaterThan(materialisable.length);
    expect(expectedDocumentCases()).toBe(
      syntheticIds.length +
        byteIds.length +
        Object.values(GENERATED_BUILDERS).reduce((total, build) => total + build().length, 0) +
        FUZZ_MUTANTS,
    );
  });
});

describe('indexes JSON — fail-closed classification guard (P2-1)', () => {
  /** The kinds `allKindsDocument()` declares, in file order — read off its headers, not off output. */
  const ALL_KINDS = [
    'Manager',
    'Entity',
    'View',
    'Subtype',
    'Relation',
    'Shape',
    'Line',
    'Comment',
    'unknown',
  ] as const;

  it('P2-1 verifies decoded indexes on every classified kind, listed or not', () => {
    withInline(allKindsDocument(), (path) => {
      const input = loadedOf(path);

      expect(input.classification.sections.map((section) => section.kind)).toEqual([...ALL_KINDS]);
      // Every one of these kinds is legitimate: the healthy document builds without a throw.
      expect(() => indexesOf(path)).not.toThrow();

      // Breaking any one of them — the manager, the entity, the view, the subtype, the relation, the
      // unmodelled sections, or the `unknown` section — must fail the whole document, whether or not
      // that section ever becomes a row.
      for (const section of input.classification.sections) {
        expect(
          buildBroken(input, path, section.index, { omitIndexes: true }),
          `section ${String(section.index)} (${section.kind})`,
        ).toThrow(/indexes envelope: decoded indexes for section \d+ is missing/);
      }
    });
  });

  it('P2-1 verifies an entity the selection drops as well as the one it keeps', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="one"',
      INLINE_FIELD,
      'IndexInfo="ix1",0,"a",""',
      'Position="Main",10,10',
      '',
      '[Entity]',
      'PName="two"',
      INLINE_FIELD,
      'IndexInfo="ix2",0,"a",""',
      'Position="Main",20,20',
    );

    withInline(text, (path) => {
      const input = loadedOf(path);
      const selection = selectIndexesEntity(input.semantics.identities, 'one');
      if (selection.kind !== 'selected') throw new Error('expected `one` to be selected');
      const context = { name: 'one', identity: selection.identity };

      // The healthy document lists one row with the selection and two without it.
      expect(readOf(indexesOf(path, context)).result.entities.map((row) => row.pname)).toEqual([
        'one',
      ]);
      expect(readOf(indexesOf(path)).result.entities.map((row) => row.pname)).toEqual([
        'one',
        'two',
      ]);

      // The dropped entity is not exempt: a projection that only checked its own rows would miss it.
      expect(buildBroken(input, path, 3, { omitIndexes: true }, context)).toThrow(
        /indexes envelope: decoded indexes for section 3 is missing/,
      );
      // And so is the kept one, with or without a selection.
      expect(buildBroken(input, path, 2, { omitIndexes: true }, context)).toThrow(
        /indexes envelope: decoded indexes for section 2 is missing/,
      );
      expect(buildBroken(input, path, 2, { omitIndexes: true })).toThrow(
        /indexes envelope: decoded indexes for section 2 is missing/,
      );
    });
  });

  it('P2-1 refuses an off-union section kind instead of skipping it', () => {
    withInline(allKindsDocument(), (path) => {
      const input = loadedOf(path);

      // A kind outside `SectionKind` cannot come from a file (`[Bogus]` is `unknown`, above); it can
      // only arrive through an untyped boundary, and it must throw rather than fall into `default`.
      expect(buildBroken(input, path, 2, { kind: 'Bogus' })).toThrow(
        /unexpected section kind of section 2: Bogus/,
      );
      expect(buildBroken(input, path, 1, { kind: 'NotASection' })).toThrow(
        /unexpected section kind of section 1: NotASection/,
      );
    });
  });

  it('P2-1 accepts empty record sets and ordinary non-object sections, with and without a selection', () => {
    // A document of nothing but views: two legal zero-record sections and no entity at all.
    withFixture('sem-06', (path) => {
      const document = indexesOf(path);
      expect(readOf(document).result.objects).toEqual({ entity: 0, view: 2, subtype: 0 });
      expect(readOf(document).result.entities).toEqual([]);
    });

    // A subtype-only gap and an entity with no records.
    withFixture('sem-05', (path) => {
      expect(readOf(indexesOf(path)).result.objects).toEqual({ entity: 1, view: 0, subtype: 1 });
    });
    withFixture('fmt-04', (path) => {
      const row = requireAt(readOf(indexesOf(path)).result.entities, 0);
      expect(row.indexes.canonical).toEqual([]);
      expect(row.indexes.legacy).toEqual([]);
      expect(row.indexes.legacyOptions).toEqual([]);
    });

    // Manager, relation, shape, line and comment beside one entity, whole-diagram and selected.
    withInline(allKindsDocument(), (path) => {
      const whole = readOf(indexesOf(path)).result;
      expect(whole.objects).toEqual({ entity: 1, view: 1, subtype: 1 });
      expect(whole.entities.map((row) => row.pname)).toEqual(['e']);

      const selection = selectIndexesEntity(identitiesOf(path), 'e');
      if (selection.kind !== 'selected') throw new Error('expected `e` to be selected');
      const selected = resultOf(indexesOf(path, { name: 'e', identity: selection.identity }));
      expect(selected.selection).toEqual({ name: 'e', sectionIndex: 2 });
      expect(selected.entities.map((row) => row.pname)).toEqual(['e']);
      expect(selected.objects).toEqual(whole.objects);
    });
  });

  it('P2-1 keeps a legitimate `unknown` section and its unsupported retention', () => {
    withInline(allKindsDocument(), (path) => {
      const document = indexesOf(path);
      const inspect = inspectOf(path);

      // `[Bogus]` is classified as `unknown`, which is a kind, not a defect: its keys stay
      // `unsupported` evidence and not one diagnostic is invented (§9.1).
      expect(document.status).toBe('ok');
      expect(document.unsupported).toEqual(inspect.unsupported);
      expect(document.unsupported.map((entry) => entry.kind)).toContain('unknown-section');
      expect(document.unsupported.filter((entry) => entry.sectionKind === 'unknown')).toHaveLength(
        3,
      );
      expect(codesOf(document)).toEqual(codesOf(inspect));
    });
  });
});

describe('indexes JSON — selection identity consistency (P2-2)', () => {
  /** A hand-built identity: the builder must refuse answers the walk itself would never give. */
  function identityOf(
    pname: string,
    sectionIndex: number,
    kind: ObjectKind = 'Entity',
  ): ObjectIdentity {
    return { pname, kind, sectionIndex, sectionHeader: `[${kind}]`, spans: [], placements: 0 };
  }

  it('P2-2 accepts the answer `selectIndexesEntity()` produced', () => {
    withFixture('fmt-01', (path) => {
      const selection = selectIndexesEntity(identitiesOf(path), 'users');
      if (selection.kind !== 'selected') throw new Error('expected `users` to be selected');

      const document = resultOf(indexesOf(path, { name: 'users', identity: selection.identity }));

      expect(document.selection).toEqual({ name: 'users', sectionIndex: 2 });
      expect(document.entities.map((row) => row.pname)).toEqual(['users']);
      // §5.2: the walk's own answers are untouched — case, last-wins and ambiguity all unchanged.
      expect(selectIndexesEntity(identitiesOf(path), 'USERS')).toEqual({ kind: 'none' });
    });
  });

  it('P2-2 refuses an identity from another document that reuses a section number', () => {
    withFixture('fmt-01', (path) => {
      // Section 2 of fmt-01 declares `users`; an identity naming `ghost` there is not this document's
      // answer, even though the operand and the identity agree with each other.
      expect(buildWithSelection(path, { name: 'ghost', identity: identityOf('ghost', 2) })).toThrow(
        /indexes envelope: the identity for section 2 is not the name the section declares/,
      );
    });
  });

  it('P2-2 refuses a view or subtype identity, and an entity identity pointing at one', () => {
    withFixture('fmt-01', (path) => {
      // `active_users` is a view (section 5); `indexes` answers for entities only.
      expect(
        buildWithSelection(path, {
          name: 'active_users',
          identity: identityOf('active_users', 5, 'View'),
        }),
      ).toThrow(/indexes envelope: a View has no index record/);

      // An identity that claims `Entity` for the view's section is just as inconsistent.
      expect(
        buildWithSelection(path, {
          name: 'active_users',
          identity: identityOf('active_users', 5),
        }),
      ).toThrow(/indexes envelope: section 5 is a View, not an Entity/);
    });

    withFixture('sem-05', (path) => {
      expect(
        buildWithSelection(path, {
          name: 'unknown_membership',
          identity: identityOf('unknown_membership', 3, 'Subtype'),
        }),
      ).toThrow(/indexes envelope: a Subtype has no index record/);
    });
  });

  it('P2-2 refuses an operand that is not the identity’s name', () => {
    withFixture('fmt-01', (path) => {
      // Both names exist; the pair is what is wrong. `orders` is section 3, not 2.
      expect(
        buildWithSelection(path, { name: 'orders', identity: identityOf('users', 2) }),
      ).toThrow(/indexes envelope: the operand for section 2 does not match the identity's name/);
    });
  });

  it('P2-2 refuses a section number the document does not have', () => {
    withFixture('fmt-01', (path) => {
      expect(
        buildWithSelection(path, { name: 'users', identity: identityOf('users', 99) }),
      ).toThrow(/indexes envelope: section 99 is missing from the classification/);
    });
  });

  it('P2-2 refuses a selected section whose `PName` is absent', () => {
    // Absent `PName`: a legal entity for whole-diagram display, with no identity to select.
    const absent = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      INLINE_FIELD,
      'IndexInfo="ix",0,"a",""',
      'Position="Main",10,10',
    );

    withInline(absent, (path) => {
      const document = resultOf(indexesOf(path));
      expect(document.entities.map((row) => row.pname)).toEqual([null]);
      expect(selectIndexesEntity(identitiesOf(path), 'anything')).toEqual({ kind: 'none' });
      expect(
        buildWithSelection(path, { name: 'anything', identity: identityOf('anything', 2) }),
      ).toThrow(/indexes envelope: section 2 declares no usable PName to select/);
    });
  });

  it('P2-2 refuses a selected section whose `PName` did not decode', () => {
    // An unterminated quote still yields a value (`"broken` keeps its quote), so the token cannot be
    // made uninterpretable from a file: `PName` is a plain string in the registry. The branch is
    // therefore proved in memory — the same branch an absent `PName` takes, reached the other way.
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="e"',
      INLINE_FIELD,
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const input = loadedOf(path);
      // The healthy document selects the entity, so only the decoding is what fails below.
      expect(buildWithSelection(path, { name: 'e', identity: identityOf('e', 2) })).not.toThrow();
      expect(
        buildBroken(
          input,
          path,
          2,
          { dropPnameDecoding: true },
          { name: 'e', identity: identityOf('e', 2) },
        ),
      ).toThrow(/indexes envelope: section 2 declares no usable PName to select/);
    });
  });

  it('P2-2 keeps a declared empty `PName` selectable by the empty operand', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName=""',
      INLINE_FIELD,
      'IndexInfo="ix",0,"a",""',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const selection = selectIndexesEntity(identitiesOf(path), '');
      if (selection.kind !== 'selected') throw new Error('expected the empty name to be selected');

      const document = resultOf(indexesOf(path, { name: '', identity: selection.identity }));
      expect(document.selection).toEqual({ name: '', sectionIndex: 2 });
      expect(document.entities.map((row) => row.pname)).toEqual(['']);
    });
  });

  it('P2-2 keeps last-wins selection and refuses an identity built from an earlier `PName`', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="old"',
      'PName="new"',
      INLINE_FIELD,
      'IndexInfo="ix",0,"a",""',
      'Position="Main",10,10',
    );

    withInline(text, (path) => {
      const selection = selectIndexesEntity(identitiesOf(path), 'new');
      if (selection.kind !== 'selected') throw new Error('expected `new` to be selected');

      const document = resultOf(indexesOf(path, { name: 'new', identity: selection.identity }));
      expect(document.selection).toEqual({ name: 'new', sectionIndex: 2 });
      expect(document.entities.map((row) => row.pname)).toEqual(['new']);
      expect(requireAt(document.entities, 0).span.keyLine).toBe(8);

      // The earlier declaration is not the section's name any more (§4.2 last-wins).
      expect(buildWithSelection(path, { name: 'old', identity: identityOf('old', 2) })).toThrow(
        /indexes envelope: the identity for section 2 is not the name the section declares/,
      );
      // And the walk never offers it either.
      expect(selectIndexesEntity(identitiesOf(path), 'old')).toEqual({ kind: 'none' });
    });
  });
});

describe('indexes JSON — confidentiality bookkeeping (§8.8, §9.1)', () => {
  it('T-43a keeps file markers out of every message, code and disallowed `details` member', () => {
    const text = inlineDocument(
      '21',
      ...MANAGER_BLOCK,
      '[Entity]',
      'PName="twin"',
      INLINE_FIELD,
      'IndexInfo="FM_NAME",1,"FM_COL","FM_OPT"',
      'Position="Main",10,10',
      '',
      '[View]',
      'PName="twin"',
      'Query="SELECT 1"',
      'Position="Main",20,20',
    );

    withInline(text, (path) => {
      const document = indexesOf(path);
      const json = jsonOf(document);

      // The `error`-severity finding is what makes the stderr no-leak check (T-43a) observable; the
      // JSON facet pins the diagnostic itself and the fact that it carries no file text.
      expect(document.status).toBe('degraded');
      const duplicate = document.diagnostics.find(
        (diagnostic) => diagnostic.code === 'V_DUPLICATE_OBJECT_NAME',
      );
      if (duplicate === undefined) throw new Error('expected V_DUPLICATE_OBJECT_NAME');
      expect(duplicate.severity).toBe('error');

      for (const diagnostic of document.diagnostics) {
        const text = [
          diagnostic.code,
          diagnostic.message,
          diagnostic.construct ?? '',
          ...Object.keys(diagnostic.details),
          ...Object.values(diagnostic.details).map((detail) => String(detail)),
        ].join(' ');
        expect(text).not.toContain('FM_NAME');
        expect(text).not.toContain('FM_COL');
        expect(text).not.toContain('FM_OPT');
      }

      // §8.8: a `details` value may name the object, view, subtype or key, and nothing longer than
      // 200 characters; a marker anywhere else in `details` would already have failed above.
      const markerBearingKeys = ['object', 'view', 'subtype', 'key'];
      for (const diagnostic of document.diagnostics) {
        for (const [key, detail] of Object.entries(diagnostic.details)) {
          const value = String(detail);
          expect(value.length).toBeLessThanOrEqual(200);
          for (const marker of ['FM_NAME', 'FM_COL', 'FM_OPT']) {
            if (!value.includes(marker)) continue;
            expect(markerBearingKeys).toContain(key);
          }
        }
      }

      // The projection kept the records: the markers are in the document, not dropped (§9.1).
      const record = requireAt(entityOf(document, 'twin').indexes.canonical, 0);
      expect(record.name.value).toBe('FM_NAME');
      expect(record.columns.map((column) => column.value)).toEqual(['FM_COL']);
      expect(record.option.value).toBe('FM_OPT');
      expect(json.includes('FM_NAME')).toBe(true);
      // And the diagnostic parity with `inspect` still holds: nothing is added or reworded.
      expect(document.diagnostics).toEqual(inspectOf(path).diagnostics);
    });
  });

  it('T-44 places each marker only at the JSON paths the oracle lists', () => {
    expect(T44_DOCUMENT.split('\n').length - 1).toBe(32);

    withInline(T44_DOCUMENT, (path) => {
      const document = indexesOf(path);
      const result = readOf(document).result;

      // The document itself: five sections, both entities listed, nothing unrecognised.
      expect(result.objects).toEqual({ entity: 2, view: 1, subtype: 1 });
      expect(result.entities.map((entity) => entity.pname)).toEqual(['ENT_M0', 'ENT_L']);
      expect(result.entities.map((entity) => entity.span)).toEqual([
        { sectionIndex: 2, startLine: 7, endLine: 7, keyLine: 7 },
        { sectionIndex: 3, startLine: 15, endLine: 15, keyLine: 15 },
      ]);
      expect(result.summary).toEqual({
        entities: 2,
        withRecords: 2,
        withoutRecords: 0,
        withBothSources: 1,
        records: { canonical: 1, legacy: 2, legacyOptions: 1 },
        unrecognised: {
          records: 0,
          uniquenessUnknown: 0,
          legacyUnrecognised: 0,
          shortIndexInfo: 0,
          longIndexInfo: 0,
        },
      });

      // Diagnostics, derived by counting the document: three legacy keys, one legacy-only entity,
      // one view without columns, two unmodelled keys, one subtype membership.
      assertCodes(codesOf(document), [
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'V_INDEX_LEGACY_ONLY',
        'V_VIEW_COLUMNS_UNKNOWN',
        'S_UNKNOWN_KEY',
        'V_UNSUPPORTED_SUBTYPE_MEMBERSHIP',
        'S_UNKNOWN_KEY',
      ]);
      expect(diagnosticLinesOf(document)).toEqual([10, 11, 17, 17, 21, 23, 27, 30]);
      expect(requireAt(document.diagnostics, 3).code).toBe('V_INDEX_LEGACY_ONLY');

      // `unsupported` keeps the two unmodelled key lines and the subtype membership verbatim.
      expect(document.unsupported.map((entry) => entry.kind)).toEqual([
        'unknown-key',
        'subtype-membership',
        'unknown-key',
      ]);
      expect(document.unsupported.map((entry) => entry.raw)).toEqual([
        'IndexInfo="VIEWIX_M6",0,"COL_M2","VIEWOPT_M6"',
        '[Subtype]',
        'Index=SUBIX_M7=0,COL_M2',
      ]);
      expect(document.unsupported.map((entry) => entry.span)).toEqual([
        { sectionIndex: 4, startLine: 23, endLine: 23, keyLine: 23 },
        { sectionIndex: 5, startLine: 26, endLine: 26, keyLine: 26 },
        { sectionIndex: 5, startLine: 30, endLine: 30, keyLine: 30 },
      ]);
      expect(document.completeness).toEqual({
        sections: { total: 5, parsed: 5, preservedRaw: 0, unknown: 0 },
        keys: { total: 21, parsed: 19, preservedRaw: 2 },
        lines: { total: 32, accounted: 32, dropped: 0 },
        dropped: 0,
      });

      // The records, with the spans and roles the proposal derives from the text.
      const entM0 = requireAt(result.entities, 0);
      const entL = requireAt(result.entities, 1);
      expect(entM0.indexes.canonical.map((record) => [record.span.keyLine, record.role])).toEqual([
        [9, 'primary'],
      ]);
      expect(entM0.indexes.legacy.map((record) => [record.span.keyLine, record.role])).toEqual([
        [10, 'compatibility'],
      ]);
      expect(
        entM0.indexes.legacyOptions.map((record) => [record.span.keyLine, record.role]),
      ).toEqual([[11, 'compatibility']]);
      expect(entL.indexes.legacy.map((record) => [record.span.keyLine, record.role])).toEqual([
        [17, 'compatibility'],
      ]);
      expect(entM0.indexes.primarySource).toBe('canonical');
      expect(entL.indexes.primarySource).toBe('canonical');

      // The oracle's path table, marker by marker. Every path containing a marker must be one of the
      // listed ones: nothing reaches a message, a code or a record it does not belong to.
      const parsed = parsedOf(document);
      const paths = (marker: string): string[] => pathsContaining(parsed, marker).sort();

      expect(paths('NAME_M1')).toEqual(
        [
          'result.entities[0].indexes.canonical[0].name.raw',
          'result.entities[0].indexes.canonical[0].name.value',
          'result.entities[0].indexes.canonical[0].raw',
        ].sort(),
      );
      expect(paths('COL_M2')).toEqual(
        [
          'result.entities[0].indexes.canonical[0].columns[0].raw',
          'result.entities[0].indexes.canonical[0].columns[0].value',
          'result.entities[0].indexes.canonical[0].raw',
          'result.entities[0].indexes.legacy[0].columns[0].raw',
          'result.entities[0].indexes.legacy[0].columns[0].value',
          'result.entities[0].indexes.legacy[0].payload.raw',
          'result.entities[0].indexes.legacy[0].payload.value',
          'result.entities[0].indexes.legacy[0].raw',
          'result.entities[1].indexes.legacy[0].columns[0].raw',
          'result.entities[1].indexes.legacy[0].columns[0].value',
          'result.entities[1].indexes.legacy[0].payload.raw',
          'result.entities[1].indexes.legacy[0].payload.value',
          'result.entities[1].indexes.legacy[0].raw',
          'unsupported[0].raw',
          'unsupported[2].raw',
        ].sort(),
      );
      expect(paths('OPT_M3')).toEqual(
        [
          'result.entities[0].indexes.canonical[0].option.raw',
          'result.entities[0].indexes.canonical[0].option.value',
          'result.entities[0].indexes.canonical[0].raw',
        ].sort(),
      );
      expect(paths('LEGN_M4')).toEqual(
        [
          'result.entities[0].indexes.legacy[0].name.raw',
          'result.entities[0].indexes.legacy[0].name.value',
          'result.entities[0].indexes.legacy[0].payload.raw',
          'result.entities[0].indexes.legacy[0].payload.value',
          'result.entities[0].indexes.legacy[0].raw',
        ].sort(),
      );
      expect(paths('IXOP_M5')).toEqual(
        [
          'result.entities[0].indexes.legacyOptions[0].payload.raw',
          'result.entities[0].indexes.legacyOptions[0].payload.value',
          'result.entities[0].indexes.legacyOptions[0].raw',
        ].sort(),
      );
      expect(paths('LEGL_M8')).toEqual(
        [
          'result.entities[1].indexes.legacy[0].name.raw',
          'result.entities[1].indexes.legacy[0].name.value',
          'result.entities[1].indexes.legacy[0].payload.raw',
          'result.entities[1].indexes.legacy[0].payload.value',
          'result.entities[1].indexes.legacy[0].raw',
        ].sort(),
      );
      // A view or subtype key line is `unsupported` evidence and never a record of this command.
      expect(paths('VIEWIX_M6')).toEqual(['unsupported[0].raw']);
      expect(paths('VIEWOPT_M6')).toEqual(['unsupported[0].raw']);
      expect(paths('SUBIX_M7')).toEqual(['unsupported[2].raw']);

      expect(paths('ENT_M0')).toEqual(['result.entities[0].pname']);
      expect(paths('ENT_L')).toEqual(
        ['result.entities[1].pname', 'diagnostics[3].details.object'].sort(),
      );
      expect(paths('v_m6')).toEqual(['diagnostics[4].details.view']);
      expect(paths('s_m7')).toEqual(['diagnostics[6].details.subtype']);

      // The decoded option, not the written one: `\q` is gone from `value` and kept in `raw`.
      expect(requireAt(entM0.indexes.canonical, 0).option.value).toBe("OPT_M3'X");
      expect(requireAt(entM0.indexes.canonical, 0).option.raw).toBe('"OPT_M3\\qX"');
    });
  });
});

describe('indexes JSON — worked example C (§7.6 C, §11.3)', () => {
  it('T-46 reproduces the `idx-01` bytes and their six records with the measured summary', () => {
    // The proposal's own evidence for the inline document: 532 bytes, this digest, no final LF.
    const bytes = Buffer.from(IDX01_DOCUMENT, 'utf8');
    expect(bytes.length).toBe(532);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      'e2f02d5c28ab5910e4d9ae554e6002f0074c3a20a48578f5af23e698d7424f56',
    );
    expect(IDX01_DOCUMENT.endsWith('\n')).toBe(false);
    expect(IDX01_LINES).toHaveLength(22);

    withInline(IDX01_DOCUMENT, (path) => {
      const document = indexesOf(path);
      const result = readOf(document).result;

      expect(document.status).toBe('degraded');
      assertCodes(codesOf(document), [
        'S_LEGACY_KEY',
        'S_LEGACY_KEY',
        'S_DUPLICATE_KEY',
        'S_LEGACY_KEY',
      ]);
      expect(diagnosticLinesOf(document)).toEqual([14, 15, 16, 16]);
      expect(codesOf(document)).not.toContain('V_INDEX_LEGACY_ONLY');

      expect(result.objects).toEqual({ entity: 2, view: 0, subtype: 0 });
      expect(result.entities.map((entity) => [entity.pname, entity.sectionIndex])).toEqual([
        ['t_one', 2],
        ['t_two', 3],
      ]);

      const tOne = requireAt(result.entities, 0);
      const tTwo = requireAt(result.entities, 1);
      expect(tTwo.indexes).toEqual({
        canonical: [],
        legacy: [],
        legacyOptions: [],
        primarySource: 'canonical',
      });
      expect(tOne.indexes.primarySource).toBe('canonical');

      // Line 11: `IndexInfo="ix_a",1,"c1,c2","WITH (x=1)"`.
      const ixA = requireAt(tOne.indexes.canonical, 0);
      expect(ixA.name.value).toBe('ix_a');
      expect(ixA.uniqueness?.value).toBe('unique');
      expect(ixA.uniquenessToken).toBe('1');
      expect(ixA.columns.map((column) => column.value)).toEqual(['c1', 'c2']);
      expect(ixA.option.value).toBe('WITH (x=1)');
      expect(ixA.option.raw).toBe('"WITH (x=1)"');
      expect(ixA.option.origin).toBe('declared');
      expect(ixA.elementsSeen).toBe(4);
      expect(ixA.span.keyLine).toBe(11);

      // Line 12: `IndexInfo="ix_b",7,"c3",""` — an out-of-range flag keeps its token.
      const ixB = requireAt(tOne.indexes.canonical, 1);
      expect(ixB.name.value).toBe('ix_b');
      expect(ixB.uniqueness).toBeNull();
      expect(ixB.uniquenessToken).toBe('7');
      expect(ixB.columns.map((column) => column.value)).toEqual(['c3']);
      expect(ixB.option.origin).toBe('declared');
      expect(ixB.option.raw).toBe('""');
      expect(ixB.elementsSeen).toBe(4);
      expect(ixB.span.keyLine).toBe(12);

      // Line 13: `IndexInfo="ix_c",0` — two elements, so the option is the documented default.
      const ixC = requireAt(tOne.indexes.canonical, 2);
      expect(ixC.name.value).toBe('ix_c');
      expect(ixC.uniqueness?.value).toBe('non-unique');
      expect(ixC.columns).toEqual([]);
      expect(ixC.option).toEqual({ value: '', origin: 'defaulted', raw: '', span: null });
      expect(ixC.elementsSeen).toBe(2);
      expect(ixC.span.keyLine).toBe(13);

      // Line 14: `Index=ix_old=0,c1` — the observed legacy shape, columns kept in order.
      const legacy = requireAt(tOne.indexes.legacy, 0);
      expect(legacy.shape).toBe('observed');
      expect(legacy.name?.value).toBe('ix_old');
      expect(legacy.uniqueness?.value).toBe('non-unique');
      expect(legacy.columns.map((column) => column.value)).toEqual(['c1']);
      expect(legacy.payload.value).toBe('ix_old=0,c1');
      expect(legacy.span.keyLine).toBe(14);

      // Line 16: `Index=not-a-known-shape` — no field is claimed, only the payload.
      const unrecognised = requireAt(tOne.indexes.legacy, 1);
      expect(unrecognised.shape).toBe('unrecognised');
      expect(unrecognised.name).toBeNull();
      expect(unrecognised.uniqueness).toBeNull();
      expect(unrecognised.columns).toEqual([]);
      expect(unrecognised.payload.value).toBe('not-a-known-shape');
      expect(unrecognised.span.keyLine).toBe(16);

      // Line 15: `IndexOption=IXOP_MARKER` — undocumented, never attached to an `Index`.
      const option = requireAt(tOne.indexes.legacyOptions, 0);
      expect(option.shape).toBe('undocumented');
      expect(option.payload.value).toBe('IXOP_MARKER');
      expect(option.span.keyLine).toBe(15);

      expect(result.summary).toEqual({
        entities: 2,
        withRecords: 1,
        withoutRecords: 1,
        withBothSources: 1,
        records: { canonical: 3, legacy: 2, legacyOptions: 1 },
        unrecognised: {
          records: 3,
          uniquenessUnknown: 1,
          legacyUnrecognised: 1,
          shortIndexInfo: 1,
          longIndexInfo: 0,
        },
      });
    });
  });
});

describe('indexes is not a registered command (§14 WU-2)', () => {
  it('is absent from the dispatch table, so the CLI still answers `unknown command "indexes"`', () => {
    // WU-2 adds the projection only; argv and dispatch are WU-5's. The unknown-word path itself is
    // `tests/cli-argv.test.ts`'s, which needs no new CLI code here.
    expect(Object.keys(COMMAND_TABLE).sort()).toEqual(['columns', 'relations', 'tables']);
    expect((COMMAND_TABLE as Readonly<Record<string, unknown>>)['indexes']).toBeUndefined();
  });
});

// ── helpers used by the marker oracle ───────────────────────────────────────────────────────────

/** Every JSON path whose string value contains `marker`, in walk order. */
function pathsContaining(value: unknown, marker: string, path = ''): string[] {
  if (typeof value === 'string') return value.includes(marker) ? [path] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      pathsContaining(item, marker, `${path}[${String(index)}]`),
    );
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) =>
      pathsContaining(child, marker, path === '' ? key : `${path}.${key}`),
    );
  }
  return [];
}
