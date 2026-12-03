/**
 * Stage 6 — the WU-3 facets of `docs/proposals/indexes-command.md` §11.2 that the five registered
 * `idx-*` fixtures own (§14 WU-3: T-04b, T-12a, T-12b, T-13, T-20a, T-21, T-22a, T-23, T-24b,
 * T-30, T-32, T-42).
 *
 * **Why these live here and not in `json-indexes-contract.test.ts`.** WU-2's file covers the
 * projection with existing fixtures and inline documents; a facet whose evidence is a *registered*
 * fixture belongs to the unit that registered it. Nothing in this file registers a fixture, edits an
 * expectation or relaxes a guard: every value below is re-derived from the fixture text quoted in
 * `docs/proposals/indexes-command.md` §11.3 (bytes, SHA-256, line numbers, element counts, tallies)
 * and from the format rules of §6/§8, and every assertion is an equality.
 *
 * **`idx-05`'s independent guard (T-23, last case).** `tests/fixtures-content.test.ts`'s
 * `S_UNKNOWN_KEY` rule demands a section header outside its five-name list, and `[Subtype]` satisfies
 * it only because that list happens to omit it — a coincidence, not a design. The case below asserts
 * the fixture's own shape (`[Subtype]` exists, the offending keys are on lines 15 and 22, the
 * `unsupported` raws are those lines verbatim) so that a later extension of `KNOWN_SECTIONS` fails
 * loudly here instead of passing silently there.
 */

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadSource } from '../src/decode/load.js';
import type { JsonEnvelope, JsonIndexesEnvelope, JsonIndexesEntity } from '../src/json/index.js';
import { encodeJson } from '../src/json/index.js';
import { DEFAULT_LIMITS } from '../src/io/limits.js';
import { classify } from '../src/schema/index.js';
import { derivePartialSemantics } from '../src/semantic/index.js';
import { scanSource } from '../src/syntax/index.js';
import type { IntegrationInput } from '../src/validate/index.js';
import { integrate, isLoadedInput } from '../src/validate/index.js';
import type { IndexesSelectionContext } from '../src/view/indexes.js';
import { buildIndexesEnvelope, selectIndexesEntity } from '../src/view/indexes.js';
import { FIXTURES } from './helpers/fixture-registry.js';
import { stage } from './helpers/stage.js';

const SYNTHETIC_DIR = fileURLToPath(new URL('./fixtures/synthetic/', import.meta.url));
const GOLDEN_DIR = fileURLToPath(new URL('./fixtures/json-goldens/', import.meta.url));

/** The five fixtures this unit registers, in registry order (D-10b). */
const NEW_IDS = ['idx-02', 'idx-03', 'idx-04', 'idx-05', 'idx-06'] as const;

/** Every fixture that owned bytes before WU-3: 39 synthetic + 5 byte modules. */
const ORIGINAL_IDS: readonly string[] = FIXTURES.filter(
  (spec) =>
    (spec.fixtureClass === 'synthetic' || spec.fixtureClass === 'bytes') &&
    !NEW_IDS.includes(spec.id as (typeof NEW_IDS)[number]),
)
  .map((spec) => spec.id)
  .sort();

function inputOf(path: string): IntegrationInput {
  const load = loadSource(path, { limits: DEFAULT_LIMITS });
  if (!load.ok) return { load };
  const scan = scanSource(load.source);
  const classification = classify(scan);
  return { load, scan, classification, semantics: derivePartialSemantics(classification) };
}

/** The `indexes` envelope of one path, in-process (the command is still dark, §10.2). */
function indexesOf(
  path: string,
  selection: IndexesSelectionContext | null = null,
): JsonIndexesEnvelope {
  const input = inputOf(path);
  return buildIndexesEnvelope(input, integrate(input), { path, selection });
}

/** The read arm, so a failed document fails the test with its own message. */
function readOf(
  document: JsonIndexesEnvelope,
): Extract<JsonIndexesEnvelope, { status: 'ok' | 'degraded' }> {
  if (document.result === null) throw new Error('expected a read arm, got the failed one');
  return document;
}

function entityOf(document: JsonIndexesEnvelope, pname: string): JsonIndexesEntity {
  const entity = readOf(document).result.entities.find((row) => row.pname === pname);
  if (entity === undefined) throw new Error(`expected a listed entity named ${pname}`);
  return entity;
}

function stageAnd<T>(id: string, body: (path: string) => T): T {
  const staged = stage(id);
  try {
    return body(staged.path);
  } finally {
    staged.cleanup();
  }
}

/** The committed inspect golden of one id, read from disk as the independent oracle. */
function goldenOf(id: string): JsonEnvelope {
  return JSON.parse(readFileSync(join(GOLDEN_DIR, `${id}.expected.json`), 'utf8')) as JsonEnvelope;
}

function encodedOf(document: JsonIndexesEnvelope): Buffer {
  const text = [...encodeJson(document)].join('');
  return Buffer.from(text, 'utf8');
}

function parsedOf(document: JsonIndexesEnvelope): JsonIndexesEnvelope {
  return JSON.parse(encodedOf(document).toString('utf8')) as JsonIndexesEnvelope;
}

function requireAt<T>(items: readonly T[], index: number): T {
  const item = items.at(index);
  if (item === undefined) throw new Error(`expected an item at index ${String(index)}`);
  return item;
}

function codesOf(document: JsonIndexesEnvelope): readonly string[] {
  return readOf(document).diagnostics.map((diagnostic) => diagnostic.code);
}

describe('indexes fixtures — the registered idx-* set (WU-3, §11.3)', () => {
  it('T-04b leaves an absent `IndexInfo` option defaulted, never declared', () => {
    stageAnd('idx-03', (path) => {
      const canonical = entityOf(indexesOf(path), 't_odd').indexes.canonical;

      // Line 10 is `IndexInfo="ix_two",1` (two elements) and line 14 `IndexInfo="ix_noopt",1,"c1"`
      // (three): both stop before the documented option element, so §6.1's tail default applies.
      const two = requireAt(canonical, 0);
      const three = requireAt(canonical, 4);
      for (const [record, elements] of [
        [two, 2],
        [three, 3],
      ] as const) {
        expect(record.span.keyLine).toBe(elements === 2 ? 10 : 14);
        expect(record.elementsSeen).toBe(elements);
        expect(record.option).toEqual({ value: '', origin: 'defaulted', raw: '', span: null });
      }
      // A written `""` is the other arm and keeps a span (line 13, the empty column list).
      const written = requireAt(canonical, 3);
      expect(written.option.origin).toBe('declared');
      expect(written.option.raw).toBe('""');
      expect(written.option.span?.keyLine).toBe(13);
    });
  });

  it('T-12a lists an `IndexOption` as its own row whose payload is the raw text', () => {
    stageAnd('idx-02', (path) => {
      const document = indexesOf(path);
      const entA = entityOf(document, 'ent_a');
      const entB = entityOf(document, 'ent_b');
      const entC = entityOf(document, 'ent_c');

      // `IndexOption="OPT1"` on line 11: the payload is the element as written, quotes included,
      // and it is never attached to the `Index` on the line above it (U7).
      expect(entA.indexes.legacyOptions).toHaveLength(1);
      const option = requireAt(entA.indexes.legacyOptions, 0);
      expect(option.shape).toBe('undocumented');
      expect(option.span.keyLine).toBe(11);
      expect(option.payload.value).toBe('"OPT1"');
      expect(option.payload.raw).toBe('"OPT1"');
      expect(option.payload.origin).toBe('declared');
      // The legacy `Index` on line 10 keeps its own payload and no option text.
      const legacy = requireAt(entA.indexes.legacy, 0);
      expect(legacy.payload.value).toBe('ix1=0,c1');
      expect(Object.keys(legacy)).not.toContain('option');
      // The option-only entity has one row and no definition; the third entity has none at all.
      expect(entB.indexes.legacyOptions.map((row) => row.span.keyLine)).toEqual([18]);
      expect(entB.indexes.legacy).toHaveLength(0);
      expect(entC.indexes.legacyOptions).toHaveLength(0);
    });
  });

  it('T-12b keeps an option-only entity selectable inside a degraded document', () => {
    stageAnd('idx-02', (path) => {
      const whole = indexesOf(path);
      const input = inputOf(path);
      if (!isLoadedInput(input)) throw new Error('idx-02 must load');
      const selection = selectIndexesEntity(input.semantics.identities, 'ent_b');
      if (selection.kind !== 'selected') throw new Error('expected `ent_b` to be selected');
      const selected = indexesOf(path, { name: 'ent_b', identity: selection.identity });

      // The row is listed with its option and with no definition of any kind.
      expect(readOf(selected).result.entities.map((row) => row.pname)).toEqual(['ent_b']);
      const entB = entityOf(selected, 'ent_b');
      expect(entB.indexes.canonical).toEqual([]);
      expect(entB.indexes.legacy).toEqual([]);
      expect(entB.indexes.legacyOptions.map((row) => row.span.keyLine)).toEqual([18]);

      // `ent_b` never carries the legacy-only warning: it declares no `Index` line at all, and the
      // two warnings belong to `ent_a` (line 10) and `ent_c` (line 26) — §6's per-object rule.
      const legacyOnly = readOf(selected).diagnostics.filter(
        (diagnostic) => diagnostic.code === 'V_INDEX_LEGACY_ONLY',
      );
      expect(legacyOnly.map((diagnostic) => diagnostic.details)).not.toContainEqual(
        expect.objectContaining({ object: 'ent_b' }),
      );
      // Selection narrows rows and the summary only: the document keeps its status and its findings.
      expect(readOf(selected).status).toBe('degraded');
      expect(readOf(selected).status).toBe(readOf(whole).status);
      expect(readOf(selected).diagnostics).toEqual(readOf(whole).diagnostics);
      expect(readOf(selected).result.objects).toEqual(readOf(whole).result.objects);
    });
  });

  it('T-13 reports `V_INDEX_LEGACY_ONLY` once per object that has a legacy `Index` and no `IndexInfo`', () => {
    stageAnd('idx-02', (path) => {
      const document = indexesOf(path);
      const reported = readOf(document)
        .diagnostics.filter((diagnostic) => diagnostic.code === 'V_INDEX_LEGACY_ONLY')
        .map((diagnostic) => diagnostic.details['object']);

      // `ent_a` (line 10) and `ent_c` (line 26) each declare one legacy `Index`; `ent_b` declares
      // only an `IndexOption`, which is not an index definition (U7). Not per line, not per option.
      expect(reported).toEqual(['ent_a', 'ent_c']);
      expect(reported).toHaveLength(2);
      // The info code is per legacy line, including the two option lines: four in total.
      expect(codesOf(document).filter((code) => code === 'S_LEGACY_KEY')).toHaveLength(4);
      expect(readOf(document).status).toBe('degraded');
    });
  });

  it('T-20a keeps short and long `IndexInfo` records whole, with no diagnostic', () => {
    stageAnd('idx-03', (path) => {
      const document = indexesOf(path);
      const tOdd = entityOf(document, 't_odd');
      const canonical = tOdd.indexes.canonical;

      // §11.3's per-line elements, derived from the listing: 2, 5, 1, 4, 3, 4.
      expect(canonical.map((record) => record.span.keyLine)).toEqual([10, 11, 12, 13, 14, 15]);
      expect(canonical.map((record) => record.elementsSeen)).toEqual([2, 5, 1, 4, 3, 4]);
      // A five-element record keeps the extra element only in its own `raw`.
      expect(requireAt(canonical, 1).raw).toBe('"ix_five",1,"c1","","extra"');
      // An absent flag claims nothing: `null`, and no token to read.
      const noFlag = requireAt(canonical, 2);
      expect(noFlag.uniqueness).toBeNull();
      expect(noFlag.uniquenessToken).toBeNull();
      expect(noFlag.span.keyLine).toBe(12);
      // A written empty list is an empty list, not a missing one.
      expect(requireAt(canonical, 3).columns).toEqual([]);
      // A padded second column keeps its padding in the decoded name (the element is one token).
      expect(requireAt(canonical, 5).columns.map((column) => column.value)).toEqual(['c1', ' c2']);
      // No diagnostic: §11 defines codes for `Field` arity, not for `IndexInfo` element counts.
      expect(readOf(document).diagnostics).toEqual([]);
      expect(readOf(document).status).toBe('ok');
    });
  });

  it('T-21 claims no uniqueness for a flag outside `0`–`2` or for an absent flag', () => {
    stageAnd('idx-03', (path) => {
      const document = indexesOf(path);
      const noFlag = requireAt(entityOf(document, 't_odd').indexes.canonical, 2);
      expect(noFlag.uniqueness).toBeNull();
      expect(noFlag.uniquenessToken).toBeNull();
      // One record claims no uniqueness, and the summary counts it without also counting a shape.
      expect(readOf(document).result.summary.unrecognised.uniquenessUnknown).toBe(1);
    });

    stageAnd('idx-02', (path) => {
      // `Index=ix3=7,a,b` on line 26: `7` is outside the documented flags, so the record claims no
      // uniqueness and the flag survives only inside the payload and the raw line (U7).
      const entC = entityOf(indexesOf(path), 'ent_c');
      const record = requireAt(entC.indexes.legacy, 0);
      expect(record.shape).toBe('observed');
      expect(record.uniqueness).toBeNull();
      expect(record.payload.value).toBe('ix3=7,a,b');
      expect(record.raw).toBe('ix3=7,a,b');
      expect(Object.keys(record)).not.toContain('uniquenessToken');
    });

    stageAnd('idx-04', (path) => {
      // The same flag value in the same spelling, one entity per line: `7` never becomes an enum.
      const document = indexesOf(path);
      const ent1 = requireAt(entityOf(document, 'ent_1').indexes.legacy, 0);
      expect(ent1.uniqueness).toBeNull();
      // Two observed records claim no uniqueness: `ix=7,a,b` (a flag outside the enum) and
      // `ix=,a` (an empty flag). The two unrecognised payloads are not counted here — their
      // uniqueness is not claimed at all, which `legacyUnrecognised` records instead.
      expect(readOf(document).result.summary.unrecognised.uniquenessUnknown).toBe(2);
    });
  });

  it('T-22a splits the legacy payloads at the observed/unrecognised boundary', () => {
    stageAnd('idx-04', (path) => {
      const document = indexesOf(path);
      const shapes = ['ent_1', 'ent_2', 'ent_3', 'ent_4', 'ent_5'].map((pname) => {
        const record = requireAt(entityOf(document, pname).indexes.legacy, 0);
        return { pname, shape: record.shape, record };
      });

      expect(shapes.map((entry) => entry.shape)).toEqual([
        'observed',
        'observed',
        'observed',
        'unrecognised',
        'unrecognised',
      ]);
      // Observed: a name before `=`, a flag (or none) and the columns that follow, all claimed.
      const [one, two, three, four, five] = shapes.map((entry) => entry.record);
      expect(one?.columns.map((column) => column.value)).toEqual(['a', 'b']);
      expect(two?.columns.map((column) => column.value)).toEqual(['a']);
      expect(three?.columns).toEqual([]);
      expect(three?.uniqueness?.value).toBe('non-unique');
      // Unrecognised: no `=` at index > 0, so only the payload is claimed — no name, no flag, no
      // columns invented from the text.
      for (const unrecognised of [four, five]) {
        if (unrecognised === undefined) throw new Error('expected five legacy records');
        expect(unrecognised.name).toBeNull();
        expect(unrecognised.uniqueness).toBeNull();
        expect(unrecognised.columns).toEqual([]);
      }
      expect(four?.payload.value).toBe('ix');
      expect(five?.payload.value).toBe('=0,a');
      // `legacyUnrecognised` counts exactly those two, and one entity per line keeps every
      // `S_LEGACY_KEY` distinct: the ten diagnostics are five legacy keys and five legacy-only.
      expect(readOf(document).result.summary.unrecognised.legacyUnrecognised).toBe(2);
      expect(codesOf(document).filter((code) => code === 'S_DUPLICATE_KEY')).toEqual([]);
      expect(codesOf(document)).toHaveLength(10);
    });
  });

  it('T-23 keeps index keys in `[View]`/`[Subtype]` as unknown-key evidence and lists none', () => {
    stageAnd('idx-05', (path) => {
      const document = indexesOf(path);
      const read = readOf(document);

      // Not listed: a view and a subtype are ineligible for this command (§8.2, T-07).
      expect(read.result.entities.map((row) => row.pname)).toEqual(['t_real']);
      expect(read.result.objects).toEqual({ entity: 1, view: 1, subtype: 1 });
      // The real entity's own record is listed, at line 9.
      const canonical = requireAt(read.result.entities, 0).indexes.canonical;
      expect(canonical.map((record) => record.span.keyLine)).toEqual([9]);

      // The four findings, in file order, and their severities: none of them is an error.
      expect(read.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity])).toEqual([
        ['V_VIEW_COLUMNS_UNKNOWN', 'info'],
        ['S_UNKNOWN_KEY', 'info'],
        ['V_UNSUPPORTED_SUBTYPE_MEMBERSHIP', 'info'],
        ['S_UNKNOWN_KEY', 'info'],
      ]);
      expect(read.diagnostics.map((diagnostic) => diagnostic.span?.keyLine)).toEqual([
        13, 15, 19, 22,
      ]);
      expect(read.status).toBe('ok');
      // Two `S_UNKNOWN_KEY`, one view finding, one subtype finding — and no invented code.
      expect(codesOf(document).filter((code) => code === 'S_UNKNOWN_KEY')).toHaveLength(2);
      expect(codesOf(document).filter((code) => code === 'V_VIEW_COLUMNS_UNKNOWN')).toHaveLength(1);
      expect(
        codesOf(document).filter((code) => code === 'V_UNSUPPORTED_SUBTYPE_MEMBERSHIP'),
      ).toHaveLength(1);

      // `unsupported` is evidence: the two key lines verbatim and the subtype header, in file order.
      expect(
        read.unsupported.map((record) => [record.kind, record.raw, record.span.keyLine]),
      ).toEqual([
        ['unknown-key', 'IndexInfo="v_ix",0,"c1","OPT"', 15],
        ['subtype-membership', '[Subtype]', 18],
        ['unknown-key', 'Index=s_ix=0,c1', 22],
      ]);
      // The key partition: 15 keys, 13 parsed, the two index keys preserved as raw text.
      expect(read.completeness.keys).toEqual({ total: 15, parsed: 13, preservedRaw: 2 });
      expect(read.completeness.sections).toEqual({
        total: 4,
        parsed: 4,
        preservedRaw: 0,
        unknown: 0,
      });
      expect(read.completeness.lines).toEqual({ total: 24, accounted: 24, dropped: 0 });

      // The independent guard (§11.3): the fixture really declares a `[Subtype]` section, and the
      // two preserved raw texts really are the lines quoted above. A later extension of
      // `fixtures-content.test.ts`'s `KNOWN_SECTIONS` breaks this instead of passing silently.
      const text = readFileSync(
        join(SYNTHETIC_DIR, 'idx-05-view-subtype-keys.a5er'),
        'utf8',
      ).replace(/^\uFEFF/, '');
      const lines = text.split('\n');
      expect(requireAt(lines, 17)).toBe('[Subtype]');
      expect(requireAt(lines, 14)).toBe('IndexInfo="v_ix",0,"c1","OPT"');
      expect(requireAt(lines, 21)).toBe('Index=s_ix=0,c1');
    });
  });

  it('T-24b encodes hostile names as valid JSON that round-trips, escapes only what it must', () => {
    stageAnd('idx-06', (path) => {
      const document = indexesOf(path);
      const entity = readOf(document).result.entities[0];
      if (entity === undefined) throw new Error('expected the hostile entity to be listed');
      const canonical = entity.indexes.canonical;

      // §11.3's eight records, in line order, every one with the documented four elements.
      expect(canonical.map((record) => record.span.keyLine)).toEqual([
        38, 40, 42, 44, 46, 48, 50, 52,
      ]);
      expect(canonical.map((record) => record.elementsSeen)).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);

      // The code points survive decoding, not just the bytes: RLO, NEL and ZWSP are real characters.
      expect(requireAt(canonical, 1).name.value).toBe('ix_controls\u202E\u0085\u200B');
      expect(requireAt(canonical, 1).columns.map((column) => column.value)).toEqual([
        'rlo\u202Eend',
        'nx\u0085ln',
        'zw\u200Bsp',
      ]);
      expect(requireAt(canonical, 2).name.value).toBe('ix_japanese名前');
      // `\Q`, `\\`, `\t` and `\n` are decoded escapes, and the 4096-character name is kept whole.
      // `\Q` is the format's escape for a double quote, so the decoded text carries `"`.
      expect(requireAt(canonical, 0).name.value).toBe('ix_escapes"and\\slashes');
      expect(requireAt(canonical, 0).columns.map((column) => column.value)).toEqual([
        'a"b',
        'a\\b',
        'a\tb',
        'a\nb',
      ]);
      expect(requireAt(canonical, 6).name.value).toBe('ix_long');
      expect(requireAt(canonical, 6).columns.map((column) => column.value)).toEqual([
        'n'.repeat(4096),
      ]);
      // A written empty name and a written empty list stay empty, never absent.
      expect(requireAt(canonical, 4).name.value).toBe('');
      expect(requireAt(canonical, 4).columns).toEqual([]);
      // `" pad "` keeps its padding on both sides (line 48, no trailing comma in the listing).
      expect(requireAt(canonical, 5).name.value).toBe(' ix_spaced ');
      expect(requireAt(canonical, 5).columns.map((column) => column.value)).toEqual([' pad ']);
      expect(requireAt(canonical, 5).raw).toBe('" ix_spaced ",0," pad ",""');

      // Valid JSON, and the parse is the same document: every escape and every raw code point
      // survives the encoder unchanged.
      const bytes = encodedOf(document);
      const text = bytes.toString('utf8');
      expect(() => JSON.parse(text)).not.toThrow();
      expect(parsedOf(document)).toEqual(readOf(document));

      // What the encoder must escape: the quote, the backslash and C0 controls. `\t` and `\n` are
      // C0, so they appear as the two-character escapes even though the value holds the control.
      expect(text).toContain('\\t');
      expect(text).toContain('\\n');
      expect(text).toContain('a\\\\b');
      // What it must not escape: C1, zero-width, bidi and astral code points stay raw UTF-8 bytes.
      // This documents that the JSON is not terminal-safe by itself (§7.3 is the text renderer's
      // job); the bytes below are the file's own characters.
      expect(bytes.includes(Buffer.from('\u202E', 'utf8'))).toBe(true);
      expect(bytes.includes(Buffer.from('\u0085', 'utf8'))).toBe(true);
      expect(bytes.includes(Buffer.from('\u200B', 'utf8'))).toBe(true);
      expect(bytes.includes(Buffer.from('名前', 'utf8'))).toBe(true);
      expect(text).not.toContain('\\u202');
      expect(text).not.toContain('\\u0085');
      expect(text).not.toContain('\\u200B');
    });
  });

  it('T-30 makes the projection deep-equal `inspect` for every new entity', () => {
    // The golden, not `serialize()`: this is the independent witness the projection is compared to.
    for (const id of NEW_IDS) {
      stageAnd(id, (path) => {
        const document = indexesOf(path);
        const golden = goldenOf(id);
        if (golden.schema === null) throw new Error(`${id} has no schema to compare`);
        for (const entity of readOf(document).result.entities) {
          const inspected = golden.schema.objects[entity.objectIndex];
          // `indexes` is the entity record's member: the projection lists entities only, so every
          // row it publishes joins to an `[Entity]` in `inspect`, never to a view or a subtype.
          if (inspected === undefined || inspected.kind !== 'entity') {
            throw new Error(`${id}: ${String(entity.objectIndex)} is not an entity object`);
          }
          expect(entity.indexes, `${id} ${String(entity.pname)}`).toEqual(inspected.indexes);
        }
      });
    }
  });

  it('T-32 derives the summary from the listed rows alone', () => {
    for (const id of ['idx-02', 'idx-03', 'idx-04'] as const) {
      stageAnd(id, (path) => {
        const read = readOf(indexesOf(path));
        const { summary, entities } = read.result;
        const records = entities.flatMap((entity) => [
          ...entity.indexes.canonical,
          ...entity.indexes.legacy,
          ...entity.indexes.legacyOptions,
        ]);

        // §8.4's identities, re-derived from the rows this document publishes.
        expect(summary.entities, id).toBe(entities.length);
        expect(summary.withRecords + summary.withoutRecords, id).toBe(summary.entities);
        expect(
          summary.records.canonical + summary.records.legacy + summary.records.legacyOptions,
          id,
        ).toBe(records.length);
        expect(summary.records.canonical, id).toBe(
          entities.reduce((total, entity) => total + entity.indexes.canonical.length, 0),
        );
        expect(summary.unrecognised.records, id).toBeLessThanOrEqual(records.length);
        // `IndexOption` is never `unrecognised`: it is undocumented by design (U7).
        expect(summary.unrecognised.legacyUnrecognised, id).toBe(
          entities.reduce(
            (total, entity) =>
              total + entity.indexes.legacy.filter((row) => row.shape === 'unrecognised').length,
            0,
          ),
        );
        // `objects` counts every object section, so it matches `inspect`'s object list exactly.
        const golden = goldenOf(id);
        expect(
          read.result.objects.entity + read.result.objects.view + read.result.objects.subtype,
          id,
        ).toBe(golden.schema?.objects.length);
        expect(read.status, id).toBe(golden.status);
      });
    }

    // The three concrete values §11.2 pins for the fixtures this unit registered.
    stageAnd('idx-02', (path) => {
      const { summary } = readOf(indexesOf(path)).result;
      expect(summary.records).toEqual({ canonical: 0, legacy: 2, legacyOptions: 2 });
      expect(summary.unrecognised).toEqual({
        records: 1,
        uniquenessUnknown: 1,
        legacyUnrecognised: 0,
        shortIndexInfo: 0,
        longIndexInfo: 0,
      });
    });
    stageAnd('idx-03', (path) => {
      const { summary } = readOf(indexesOf(path)).result;
      expect(summary.records).toEqual({ canonical: 6, legacy: 0, legacyOptions: 0 });
      // Three short (2/1/3 elements), one long (5), one with no uniqueness claim, and the union.
      expect(summary.unrecognised).toEqual({
        records: 4,
        uniquenessUnknown: 1,
        legacyUnrecognised: 0,
        shortIndexInfo: 3,
        longIndexInfo: 1,
      });
    });
    stageAnd('idx-04', (path) => {
      const { summary } = readOf(indexesOf(path)).result;
      expect(summary.records).toEqual({ canonical: 0, legacy: 5, legacyOptions: 0 });
      // Two observed records claim no uniqueness (`ix=7,a,b`, `ix=,a`) and two payloads are
      // unrecognised; the union is four records, the two categories are disjoint.
      expect(summary.unrecognised).toEqual({
        records: 4,
        uniquenessUnknown: 2,
        legacyUnrecognised: 2,
        shortIndexInfo: 0,
        longIndexInfo: 0,
      });
    });
  });

  it('T-42 keeps the pre-existing bytes and their goldens, and adds exactly five', () => {
    // The 44 original fixtures are still the bytes their committed goldens describe: the golden's
    // `source.sha256` is the pre-WU-3 digest and neither side moved. Combined with G-10's 98-run
    // fence (`tests/cli-byte-regression.test.ts`) this is the machine-checkable half of T-42; the
    // "diff shows only additions" half is a review fact about the pull request, not a test.
    expect(ORIGINAL_IDS).toHaveLength(44);
    for (const id of ORIGINAL_IDS) {
      const golden = goldenOf(id);
      const spec = FIXTURES.find((entry) => entry.id === id);
      if (spec === undefined) throw new Error(`${id} is not registered`);
      if (spec.fixtureClass !== 'synthetic') continue;
      const bytes = readFileSync(join(SYNTHETIC_DIR, spec.file));
      const digest = createHash('sha256').update(bytes).digest('hex');
      expect(digest, id).toBe(golden.source?.sha256);
      expect(bytes.byteLength, id).toBe(golden.source?.sizeBytes);
    }

    // The five new fixtures are the reviewed bytes: §11.3's sizes and SHA-256, rebuilt from its
    // listing, and their own goldens agree.
    const reviewed: readonly (readonly [string, string, number, string])[] = [
      [
        'idx-02',
        'idx-02-format19-legacy-option.a5er',
        551,
        'cfd5f57bf17041f479e21d458d3c872b95e3a1432b65fdedcdab97f4f1c33aa8',
      ],
      [
        'idx-03',
        'idx-03-canonical-oddities.a5er',
        412,
        '4f94711cd4c213234110bf3216ef246bfd94a6bded3717c3f4ae87a21229a327',
      ],
      [
        'idx-04',
        'idx-04-legacy-boundary.a5er',
        749,
        'a0a21ec09ef1e69a12d49d1700568ec95c8aff0df7764c4c8af0b5d1a7ab8b8f',
      ],
      [
        'idx-05',
        'idx-05-view-subtype-keys.a5er',
        426,
        'b9a9e233830fc93bb5310e238b3b5a1c5641b2f037c6b1eb792a497c1a8cdf6d',
      ],
      [
        'idx-06',
        'idx-06-hostile-names.a5er',
        9630,
        '73679f74954f9a9d4d63aecb37911347535134268ad50c66a40cd8f68ac894b6',
      ],
    ];
    for (const [id, file, size, digest] of reviewed) {
      const bytes = readFileSync(join(SYNTHETIC_DIR, file));
      expect(bytes.byteLength, id).toBe(size);
      expect(createHash('sha256').update(bytes).digest('hex'), id).toBe(digest);
      expect(goldenOf(id).source?.sha256, id).toBe(digest);
    }

    // The golden directory holds one golden per committed-byte fixture: 44 + 5.
    const goldenIds = readdirSync(GOLDEN_DIR)
      .filter((name) => name.endsWith('.expected.json'))
      .map((name) => name.replace('.expected.json', ''))
      .sort();
    expect(goldenIds).toHaveLength(49);
    expect(goldenIds).toEqual([...ORIGINAL_IDS, ...NEW_IDS].sort());
  });
});
