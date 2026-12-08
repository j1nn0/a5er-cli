/**
 * `src/text/indexes.ts` — the `a5er indexes --format text` renderer
 * (`docs/proposals/indexes-command.md` §7, §10.1, §11.2's WU-4 text facets).
 *
 * Two kinds of assertion, kept apart on purpose:
 *
 * - **Whole-output byte equality** against the hand-authored blocks of
 *   `tests/helpers/indexes-text-expectations.ts`, for the fixtures and inline documents T-14 names —
 *   including the three complete outputs §7.6 pins (`VAL_02`, `FMT_02`, `IDX_01`) — plus the blocks
 *   the selection, hostile-name, malformed-record and marker facets need. Those strings are derived
 *   from the fixture text and §7, never from the renderer; a mismatch is a finding about the
 *   renderer.
 * - **Properties** for what a block cannot show: the 48-cell cap and its boundary, the 65,536 /
 *   262,144 chunk bounds, a 200,001-character name and a 200,001-name column list (T-25b), a lone
 *   surrogate (T-24c), order (T-27a), determinism (T-27c) and text/JSON agreement (T-31).
 *
 * Fixtures are staged as disposable copies (`tests/helpers/stage.ts`); the inline documents are
 * written to a `mkdtemp` directory and removed in `finally`. No real `.a5er` export is read, nothing
 * is registered here, no snapshot is used, and `idx-01` stays inline (D-10b).
 *
 * The command itself does not exist yet (WU-5) and is dark, so every case is **in-process**: the four
 * stages, `integrate()`, `buildIndexesEnvelope()` and then the renderer — the same composition the
 * command layer will use, with no CLI, no writer and no budget.
 */

import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSource } from '../src/decode/load.js';
import type {
  JsonCompleteness,
  JsonIndexesEnvelope,
  JsonIndexesEntity,
  JsonIndexesRecords,
  JsonIndexesSummary,
  JsonIndexesUnrecognised,
  JsonIndexInfo,
  JsonIndexOption,
  JsonLegacyIndex,
  JsonLimits,
  JsonSource,
  JsonSpan,
  JsonValue,
} from '../src/json/index.js';
import { CONTRACT_VERSION, TOOL_NAME, TOOL_VERSION } from '../src/json/index.js';
import { classify } from '../src/schema/index.js';
import { derivePartialSemantics } from '../src/semantic/index.js';
import { scanSource } from '../src/syntax/index.js';
import { renderIndexesText, tablesDiagnosticLines } from '../src/text/index.js';
import type { IntegrationInput } from '../src/validate/index.js';
import { integrate } from '../src/validate/index.js';
import type { IndexesSelectionContext } from '../src/view/indexes.js';
import { buildIndexesEnvelope, selectIndexesEntity } from '../src/view/indexes.js';
import {
  FMT_01_ROWS,
  FMT_02,
  FMT_03_ROW,
  FMT_04,
  FMT_05_ROW,
  IDX_01,
  IDX_01_DOCUMENT,
  IDX_02,
  IDX_03,
  IDX_04,
  IDX_05,
  IDX_06,
  SELECTED_IDX_02_ENT_B,
  SELECTED_TXT_01,
  SEM_04,
  T11B,
  T11B_DOCUMENT,
  T19C2,
  T19C2_DOCUMENT,
  T20B,
  T20B_DOCUMENT,
  T43A,
  T43A_DOCUMENT,
  T43A_STDERR,
  T44,
  T44_ABSENT_MARKERS,
  T44_DOCUMENT,
  T44_TEXT_MARKERS,
  TXT_01,
  VAL_02,
} from './helpers/indexes-text-expectations.js';
import { renderName } from './helpers/tables-text-expectations.js';
import { stage } from './helpers/stage.js';

/** §7.5/§7.7: no chunk reaches this many code units (the emitted maximum is 262,143). */
const SPEC_CHUNK_LIMIT = 262_144;

/** §7.5: a chunk is flushed once it holds this many code units; only the last one is shorter. */
const SPEC_CHUNK_FLUSH = 65_536;

/** §7.2: the alignment cap of the three file-text columns. */
const SPEC_ALIGN_CAP = 48;

/** The long-name length T-25b names: 200,001 code points, one past 200,000. */
const LONG = 200_001;

// ── the four stages, exactly as the command layer composes them ────────────────────────────────

/** The real four stages over a path; a rejected load keeps the failed arm and nothing else. */
function inputOf(path: string): IntegrationInput {
  const load = loadSource(path);
  if (!load.ok) return { load };
  const scan = scanSource(load.source);
  const classification = classify(scan);
  return { load, scan, classification, semantics: derivePartialSemantics(classification) };
}

/** The indexes document of a path, with an optional selected entity (§8.2). */
function indexesOf(
  path: string,
  selection: IndexesSelectionContext | null = null,
): JsonIndexesEnvelope {
  const input = inputOf(path);
  return buildIndexesEnvelope(input, integrate(input), { path, selection });
}

/** The selection context for an operand, refusing anything but one exact entity match. */
function selectedOf(path: string, name: string): IndexesSelectionContext {
  const input = inputOf(path);
  if (!('semantics' in input)) throw new Error('expected the document to load');
  const selection = selectIndexesEntity(input.semantics.identities, name);
  if (selection.kind !== 'selected') {
    throw new Error(`expected one entity named ${name}, got ${selection.kind}`);
  }
  return { name, identity: selection.identity };
}

/** Every chunk of a rendering, in order. */
function chunksOf(envelope: JsonIndexesEnvelope): string[] {
  return [...renderIndexesText(envelope)];
}

/** The whole text rendering, joined — a test may join; the renderer must not (§7.5). */
function textOf(envelope: JsonIndexesEnvelope): string {
  return chunksOf(envelope).join('');
}

/** Stage a committed synthetic fixture, probe it, and always clean up. */
function withFixture<T>(id: string, probe: (path: string) => T): T {
  const staged = stage(id);
  try {
    return probe(staged.path);
  } finally {
    staged.cleanup();
  }
}

/** Write an inline document to a throwaway `.a5er` path, probe it, and always clean up. */
function withDocument<T>(content: string, probe: (path: string) => T): T {
  const directory = mkdtempSync(join(tmpdir(), 'a5er-text-indexes-'));
  try {
    const path = join(directory, 'case.a5er');
    writeFileSync(path, content, 'utf8');
    return probe(path);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** The stderr lines the writer would receive for a document, in order (§9.1, T-43a). */
function stderrLinesOf(envelopePath: string): string[] {
  const input = inputOf(envelopePath);
  return [...tablesDiagnosticLines(integrate(input))];
}

/**
 * A rendering split into its header and its data rows, read the way a human reads it.
 *
 * The column start positions are the header's non-space runs (§7.2: no header cell contains a
 * space), and each row is sliced at them. Nothing here is a substring search for a value: a cell is
 * compared whole.
 */
function tableOf(text: string): { readonly header: string | null; readonly rows: string[][] } {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();

  const headerLine = lines.find((line) => line.startsWith('SECTION'));
  if (headerLine === undefined) return { header: null, rows: [] };

  const starts: number[] = [];
  for (const match of headerLine.matchAll(/\S+/g)) starts.push(match.index);

  const rows = lines
    .filter((line) => !line.startsWith('#') && !line.startsWith('SECTION'))
    .map((line) =>
      starts.map((start, index) => {
        const end = index + 1 === starts.length ? line.length : starts[index + 1];
        return line.slice(start, end).trim();
      }),
    );
  return { header: headerLine, rows };
}

/** One note line, by its label, refusing a duplicate so a test cannot pass on the wrong line. */
function noteLine(text: string, label: string): string {
  const matches = text.split('\n').filter((line) => line.startsWith(`# ${label}:`));
  expect(matches.length, `expected exactly one "# ${label}:" line`).toBe(1);
  return matches[0] ?? '';
}

// ── a hand-built envelope, for the two cases no file can express (T-24c, T-25b) ────────────────

/** A span of one key line. */
function spanOf(sectionIndex: number, line: number): JsonSpan {
  return { sectionIndex, startLine: line, endLine: line, keyLine: line };
}

/** A declared decoded value; `raw` mirrors the file's own text where a test does not care. */
function declared<T>(value: T, span: JsonSpan | null = null): JsonValue<T> {
  return { value, origin: 'declared', raw: String(value), span };
}

/** The shared members a hand-built read arm carries; no file produced them. */
function handBuiltMembers(): {
  readonly source: JsonSource;
  readonly limits: JsonLimits;
  readonly completeness: JsonCompleteness;
} {
  const source: JsonSource = {
    path: '/tmp/generated.a5er',
    sizeBytes: 0,
    sha256: '0'.repeat(64),
    encoding: { detected: 'utf-8', bom: false, declared: null, mismatch: false },
    format: { declared: 21, effective: 21, known: true },
  };
  const limits: JsonLimits = { maxBytes: 67_108_864, truncated: false };
  const completeness: JsonCompleteness = {
    sections: { total: 1, parsed: 1, preservedRaw: 0, unknown: 0 },
    keys: { total: 1, parsed: 1, preservedRaw: 0 },
    lines: { total: 1, accounted: 1, dropped: 0 },
    dropped: 0,
  };
  return { source, limits, completeness };
}

/** The summary of one entity with the given record counts (§8.4's arithmetic, by hand). */
function summaryOf(records: JsonIndexesRecords): JsonIndexesSummary {
  const total = records.canonical + records.legacy + records.legacyOptions;
  const unrecognised: JsonIndexesUnrecognised = {
    records: 0,
    uniquenessUnknown: 0,
    legacyUnrecognised: 0,
    shortIndexInfo: 0,
    longIndexInfo: 0,
  };
  return {
    entities: 1,
    withRecords: total > 0 ? 1 : 0,
    withoutRecords: total > 0 ? 0 : 1,
    withBothSources: 0,
    records,
    unrecognised,
  };
}

/** One entity of a hand-built document, plus its eventual rows, as an envelope. */
function envelopeOfHandBuilt(
  entity: Omit<JsonIndexesEntity, 'indexes'>,
  indexes: {
    readonly canonical: readonly JsonIndexInfo[];
    readonly legacy: readonly JsonLegacyIndex[];
    readonly legacyOptions: readonly JsonIndexOption[];
  },
): JsonIndexesEnvelope {
  const records: JsonIndexesRecords = {
    canonical: indexes.canonical.length,
    legacy: indexes.legacy.length,
    legacyOptions: indexes.legacyOptions.length,
  };
  return {
    contractVersion: CONTRACT_VERSION,
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    command: 'indexes',
    status: 'ok',
    ...handBuiltMembers(),
    result: {
      selection: null,
      objects: { entity: 1, view: 0, subtype: 0 },
      entities: [{ ...entity, indexes: { ...indexes, primarySource: 'canonical' } }],
      summary: summaryOf(records),
    },
    unsupported: [],
    diagnostics: [],
  };
}

/** One canonical record with the given name and columns, claiming nothing else remarkable. */
function canonicalRecord(name: string, columns: readonly string[], line: number): JsonIndexInfo {
  return {
    name: declared(name, spanOf(2, line)),
    uniqueness: declared('unique', spanOf(2, line)),
    uniquenessToken: '1',
    columns: columns.map((column) => declared(column, spanOf(2, line))),
    option: declared('', spanOf(2, line)),
    elementsSeen: 4,
    raw: '',
    span: spanOf(2, line),
    role: 'primary',
  };
}

// ── the whole-output blocks (T-14, T-46, and every facet a block owns) ─────────────────────────

/** One registered fixture with a complete expected block. */
interface BlockCase {
  readonly id: string;
  readonly expected: string;
  /** The operand, when the block is a selection. */
  readonly selected?: string;
  /** Which §11.2 facets the block pins, so a failure names them. */
  readonly facets: string;
}

const FIXTURE_BLOCKS: readonly BlockCase[] = [
  {
    id: 'val-02',
    expected: VAL_02,
    facets: 'T-02, T-03, T-04a, T-14 (§7.6 A)',
  },
  {
    id: 'fmt-02',
    expected: FMT_02,
    facets: 'T-08, T-14 (§7.6 B)',
  },
  {
    id: 'txt-01',
    expected: TXT_01,
    facets: 'T-05, T-06, T-07, T-14',
  },
  {
    id: 'idx-02',
    expected: IDX_02,
    facets: 'T-12a, T-14, T-21',
  },
  {
    id: 'idx-03',
    expected: IDX_03,
    facets: 'T-04b, T-14, T-20a, T-21',
  },
  {
    id: 'idx-04',
    expected: IDX_04,
    facets: 'T-14, T-21, T-22a',
  },
  {
    id: 'idx-05',
    expected: IDX_05,
    facets: 'T-07, T-14, T-23',
  },
  {
    id: 'idx-06',
    expected: IDX_06,
    facets: 'T-14, T-24a',
  },
  {
    id: 'fmt-04',
    expected: FMT_04,
    facets: 'T-06, T-10',
  },
  {
    id: 'sem-04',
    expected: SEM_04,
    facets: 'T-09',
  },
];

describe('indexes text — whole-output blocks (T-14)', () => {
  for (const block of FIXTURE_BLOCKS) {
    it(`${block.id} renders byte for byte (${block.facets})`, () => {
      withFixture(block.id, (path) => {
        expect(textOf(indexesOf(path))).toBe(block.expected);
      });
    });
  }

  it('txt-01 selected by `users` prints one entity and no `# entities:` note (T-15)', () => {
    withFixture('txt-01', (path) => {
      const text = textOf(indexesOf(path, selectedOf(path, 'users')));
      expect(text).toBe(SELECTED_TXT_01);
      expect(text).toContain('# object: entity users (section 2, line 9)\n');
      expect(text).not.toContain('# entities:');
    });
  });

  it('idx-02 selected by `ent_b` lists its IndexOption and leaves the status degraded (T-12b)', () => {
    withFixture('idx-02', (path) => {
      const text = textOf(indexesOf(path, selectedOf(path, 'ent_b')));
      expect(text).toBe(SELECTED_IDX_02_ENT_B);
      // Document-wide members do not move with the selection (§8.2).
      expect(text).toContain('# status: degraded\n');
      expect(text).toContain('#   info S_LEGACY_KEY:');
      expect(text).toContain('#   warning V_INDEX_LEGACY_ONLY:');
    });
  });

  it('a selected entity with no record answers `# indexes: 0` and no table (T-06)', () => {
    withFixture('txt-01', (path) => {
      const text = textOf(indexesOf(path, selectedOf(path, 'audit_log')));
      expect(text).toContain('# object: entity audit_log (section 4, line 26)\n');
      expect(noteLine(text, 'indexes')).toBe('# indexes: 0');
      expect(tableOf(text).header).toBeNull();
      expect(tableOf(text).rows).toEqual([]);
    });
  });
});

describe('indexes text — the inline idx-01 document (T-11a, T-27a, T-46)', () => {
  const digest = createHash('sha256').update(IDX_01_DOCUMENT, 'utf8').digest('hex');

  it('is the 532-byte, 22-line document §11.3 records', () => {
    expect(Buffer.byteLength(IDX_01_DOCUMENT, 'utf8')).toBe(532);
    expect(IDX_01_DOCUMENT.split('\n')).toHaveLength(22);
    expect(digest).toBe('e2f02d5c28ab5910e4d9ae554e6002f0074c3a20a48578f5af23e698d7424f56');
  });

  it('renders the complete §7.6 C block, byte for byte (T-46)', () => {
    withDocument(IDX_01_DOCUMENT, (path) => {
      expect(textOf(indexesOf(path))).toBe(IDX_01);
    });
  });

  it('prints the rows in ascending key line across the three spellings (T-27a)', () => {
    withDocument(IDX_01_DOCUMENT, (path) => {
      const rows = tableOf(textOf(indexesOf(path))).rows;
      // Lines 11, 12, 13 are canonical, 14 and 16 legend, 15 the option: the file's own order (§7.4).
      expect(rows.map((row) => row[1])).toEqual(['11', '12', '13', '14', '15', '16']);
      expect(rows.map((row) => row[3])).toEqual([
        'IndexInfo',
        'IndexInfo',
        'IndexInfo',
        'Index',
        'IndexOption',
        'Index:unrecognised',
      ]);
    });
  });

  it('keeps both spellings without merging and reports them as both sources (T-11a)', () => {
    withDocument(IDX_01_DOCUMENT, (path) => {
      const text = textOf(indexesOf(path));
      expect(noteLine(text, 'both sources')).toBe('# both sources: entities in sections 2');
      expect(noteLine(text, 'indexes')).toBe('# indexes: 6 (IndexInfo 3, Index 2, IndexOption 1)');
      // `V_INDEX_LEGACY_ONLY` is absent: a canonical record exists on the entity (§6.3 case d).
      expect(text).not.toContain('V_INDEX_LEGACY_ONLY');
      expect(text).toContain(
        '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 14, line 15, line 16)\n',
      );
    });
  });
});

describe('indexes text — inline documents for the facets a registered fixture cannot own', () => {
  const cases: readonly {
    readonly name: string;
    readonly document: string;
    readonly expected: string;
    readonly facets: string;
  }[] = [
    {
      name: 'canonical plus an IndexOption only',
      document: T11B_DOCUMENT,
      expected: T11B,
      facets: 'T-11b',
    },
    {
      name: 'repeated PName and an escaped index name',
      document: T19C2_DOCUMENT,
      expected: T19C2,
      facets: 'T-19c2',
    },
    {
      name: 'a trailing empty slot and a comma-terminated column list',
      document: T20B_DOCUMENT,
      expected: T20B,
      facets: 'T-20b',
    },
    {
      name: 'file markers beside an error diagnostic',
      document: T43A_DOCUMENT,
      expected: T43A,
      facets: 'T-43a',
    },
    {
      name: 'the T-44 marker document',
      document: T44_DOCUMENT,
      expected: T44,
      facets: 'T-44',
    },
  ];

  for (const testCase of cases) {
    it(`${testCase.name} renders byte for byte (${testCase.facets})`, () => {
      withDocument(testCase.document, (path) => {
        expect(textOf(indexesOf(path))).toBe(testCase.expected);
      });
    });
  }

  it('case e: a canonical record plus an IndexOption is both sources, `ok`, info only (T-11b)', () => {
    withDocument(T11B_DOCUMENT, (path) => {
      const text = textOf(indexesOf(path));
      expect(text).toContain('# status: ok\n');
      expect(noteLine(text, 'both sources')).toBe('# both sources: entities in sections 2');
      expect(noteLine(text, 'diagnostics')).toBe(
        '# diagnostics: 1 (fatal 0, error 0, warning 0, info 1)',
      );
      expect(text).not.toContain('V_INDEX_LEGACY_ONLY');
    });
  });

  it('renders the decoded name, not the written one, and quotes only what needs it (T-19c2)', () => {
    withDocument(T19C2_DOCUMENT, (path) => {
      const rows = tableOf(textOf(indexesOf(path))).rows;
      expect(rows).toHaveLength(1);
      // `PName="a\qb"` is not unescaped, so the entity name carries a backslash and is quoted (§7.3);
      // the canonical index name `a\qb` decodes to `a'b`, which needs no quoting.
      expect(rows[0]?.[2]).toBe('"a\\\\qb"');
      expect(rows[0]?.[5]).toBe("a'b");
    });
  });

  it('shows a written-empty option and column as `""`, not as `-` (T-20b)', () => {
    withDocument(T20B_DOCUMENT, (path) => {
      const text = textOf(indexesOf(path));
      const rows = tableOf(text).rows;
      expect(rows[0]?.[8]).toBe('""');
      // `"a,"` splits to `a` and `` at the decoder, so the second name renders `""` (§6.6, §7.2).
      expect(rows[1]?.[7]).toBe('a,""');
      expect(noteLine(text, 'unrecognised')).toBe(
        '# unrecognised: 1 records (uniqueness 0, legacy payload 0, short IndexInfo 1, long IndexInfo 0)',
      );
    });
  });

  it('never leaks a file marker into stderr, a code or a message (T-43a)', () => {
    withDocument(T43A_DOCUMENT, (path) => {
      const envelope = indexesOf(path);
      const lines = stderrLinesOf(path);
      // Positive evidence: the error diagnostic exists, so an empty stderr would prove nothing.
      expect(lines).toEqual([T43A_STDERR]);
      for (const line of lines) expect(line).not.toContain('FM_');

      if (envelope.result === null) throw new Error('expected a read arm');
      for (const diagnostic of envelope.diagnostics) {
        expect(diagnostic.code).not.toContain('FM_');
        expect(diagnostic.message).not.toContain('FM_');
        for (const [key, detail] of Object.entries(diagnostic.details)) {
          expect(typeof detail === 'string' ? detail : JSON.stringify(detail)).not.toContain('FM_');
          if (typeof detail === 'string') expect(detail.length).toBeLessThanOrEqual(200);
          expect(key).not.toContain('FM_');
        }
      }
      // The markers are still data: they appear in the rows, where file text belongs.
      const text = textOf(envelope);
      expect(text).toContain('FM_INDEX_ONE');
      expect(text).toContain('FM_COL_TWO');
    });
  });

  it('places every T-44 marker in a table row and none of the ineligible keys anywhere (T-44)', () => {
    withDocument(T44_DOCUMENT, (path) => {
      const text = textOf(indexesOf(path));
      expect(text).toBe(T44);

      const rowLines = text.split('\n').filter((line) => !line.startsWith('#'));
      const rowText = rowLines.join('\n');
      for (const marker of T44_TEXT_MARKERS) expect(rowText).toContain(marker);
      for (const marker of T44_ABSENT_MARKERS) expect(text).not.toContain(marker);

      // The decoded option is shown, the written `\q` form never (§11.2 T-44).
      expect(text).toContain("OPT_M3'X");
      expect(text).not.toContain('OPT_M3\\qX');
      expect(stderrLinesOf(path)).toEqual([]);
    });
  });
});

// ── row-only expectations for the fixtures whose facet is a row (T-01, T-03, T-05, T-10) ──────

describe('indexes text — rows of the profile and baseline fixtures (T-01, T-03, T-05, T-10)', () => {
  it('fmt-01 lists both entities in file order with flags `1` and `0` (T-01, T-03, T-05)', () => {
    withFixture('fmt-01', (path) => {
      const table = tableOf(textOf(indexesOf(path)));
      expect(table.header).toBe(
        'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX       UNIQUENESS  COLUMNS   TEXT',
      );
      expect(table.rows.map((row) => row.join('|'))).toEqual(
        FMT_01_ROWS.map((row) =>
          row
            .trim()
            .split(/\s{2,}/)
            .join('|'),
        ),
      );
    });
  });

  it('fmt-03 and fmt-05 print a canonical record under the compatibility role (T-10)', () => {
    for (const [id, expected] of [
      ['fmt-03', FMT_03_ROW],
      ['fmt-05', FMT_05_ROW],
    ] as const) {
      withFixture(id, (path) => {
        const rows = tableOf(textOf(indexesOf(path))).rows;
        expect(rows).toHaveLength(1);
        expect(rows[0]?.join('|')).toBe(
          expected
            .trim()
            .split(/\s{2,}/)
            .join('|'),
        );
      });
    }
  });

  it('fmt-04 lists no row and accounts for the entity it cannot show (T-06)', () => {
    withFixture('fmt-04', (path) => {
      const text = textOf(indexesOf(path));
      expect(text).toBe(FMT_04);
      expect(tableOf(text).header).toBeNull();
      expect(noteLine(text, 'no records')).toBe('# no records: entities in sections 1');
    });
  });

  it('sem-05 and sem-06 count what they do not list, and never print its name (T-07)', () => {
    withFixture('sem-05', (path) => {
      const text = textOf(indexesOf(path));
      expect(noteLine(text, 'omitted')).toBe(
        '# omitted: views and subtypes declare no indexes (view 0, subtype 1)',
      );
      expect(tableOf(text).rows).toEqual([]);
      expect(text).not.toContain('unknown_membership');
    });

    withFixture('sem-06', (path) => {
      const text = textOf(indexesOf(path));
      expect(noteLine(text, 'omitted')).toBe(
        '# omitted: views and subtypes declare no indexes (view 2, subtype 0)',
      );
      expect(noteLine(text, 'entities')).toBe('# entities: 0 (with records 0, without records 0)');
      expect(noteLine(text, 'indexes')).toBe('# indexes: 0');
      expect(text).not.toContain('view_with_lname');
      expect(text).not.toContain('plain_view');
    });
  });
});

// ── order, determinism and text/JSON agreement ────────────────────────────────────────────────

/** Every document T-01…T-24 uses, as a materialised path, for the agreement test (T-31). */
const AGREEMENT_FIXTURES: readonly string[] = [
  'val-02',
  'fmt-01',
  'fmt-02',
  'fmt-03',
  'fmt-04',
  'fmt-05',
  'sem-04',
  'sem-05',
  'sem-06',
  'txt-01',
  'idx-02',
  'idx-03',
  'idx-04',
  'idx-05',
  'idx-06',
];

/** The records of one entity, in the order JSON groups them (§8.2). */
function recordsOf(entity: JsonIndexesEntity): { source: string; line: number; role: string }[] {
  return [
    ...entity.indexes.canonical.map((record) => ({
      source: 'IndexInfo',
      line: record.span.startLine,
      role: record.role,
    })),
    ...entity.indexes.legacy.map((record) => ({
      source: record.shape === 'observed' ? 'Index' : 'Index:unrecognised',
      line: record.span.startLine,
      role: record.role,
    })),
    ...entity.indexes.legacyOptions.map((record) => ({
      source: 'IndexOption',
      line: record.span.startLine,
      role: record.role,
    })),
  ];
}

describe('indexes text — agreement, order and determinism (T-27a, T-27c, T-31)', () => {
  for (const id of AGREEMENT_FIXTURES) {
    it(`${id}: one text row per JSON record and the note counts equal \`summary\` (T-31)`, () => {
      withFixture(id, (path) => {
        const envelope = indexesOf(path);
        if (envelope.result === null) throw new Error('expected a read arm');
        const result = envelope.result;
        const text = textOf(envelope);
        const rows = tableOf(text).rows;

        const fromJson = result.entities.flatMap((entity) =>
          recordsOf(entity).map((record) => `${record.line}|${record.source}|${record.role}`),
        );
        // Rows are ordered by line inside an entity, so each entity's block is compared as a set and
        // the whole as the same multiset: one row per record, none missing, none invented (§7.4).
        expect(rows).toHaveLength(fromJson.length);
        expect(rows.map((row) => `${row[1]}|${row[3]}|${row[4]}`).sort()).toEqual(fromJson.sort());

        const summary = result.summary;
        const records = summary.records;
        const total = records.canonical + records.legacy + records.legacyOptions;
        expect(noteLine(text, 'indexes')).toBe(
          total === 0
            ? '# indexes: 0'
            : `# indexes: ${total} (IndexInfo ${records.canonical}, Index ${records.legacy}, IndexOption ${records.legacyOptions})`,
        );
        expect(noteLine(text, 'entities')).toBe(
          `# entities: ${summary.entities} (with records ${summary.withRecords}, without records ${summary.withoutRecords})`,
        );
        if (summary.unrecognised.records > 0) {
          expect(noteLine(text, 'unrecognised')).toBe(
            `# unrecognised: ${summary.unrecognised.records} records (uniqueness ${summary.unrecognised.uniquenessUnknown}, legacy payload ${summary.unrecognised.legacyUnrecognised}, short IndexInfo ${summary.unrecognised.shortIndexInfo}, long IndexInfo ${summary.unrecognised.longIndexInfo})`,
          );
        } else {
          expect(text).not.toContain('# unrecognised:');
        }

        // Within an entity, the text order is ascending key line (§7.4, D-11).
        for (const entity of result.entities) {
          const lines = recordsOf(entity)
            .map((record) => record.line)
            .sort((left, right) => left - right);
          const rendered = rows
            .filter((row) => row[0] === String(entity.sectionIndex))
            .map((row) => Number(row[1]))
            .sort((left, right) => left - right);
          expect(rendered).toEqual(lines);
        }
      });
    });
  }

  it('the same document renders the same bytes twice, under any TZ or LC_ALL (T-27c)', () => {
    const saved = { TZ: process.env['TZ'], LC_ALL: process.env['LC_ALL'] };
    try {
      withFixture('idx-06', (path) => {
        const first = textOf(indexesOf(path));
        process.env['TZ'] = 'Asia/Tokyo';
        process.env['LC_ALL'] = 'tr_TR.UTF-8';
        const second = textOf(indexesOf(path));
        process.env['TZ'] = 'UTC';
        process.env['LC_ALL'] = 'C';
        const third = textOf(indexesOf(path));
        expect(second).toBe(first);
        expect(third).toBe(first);
      });
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it('splits the output into bounded chunks, never splitting a surrogate pair', () => {
    // 12,000 astral code points: bare (not in the escape set), so they are sliced by code point and
    // a chunk boundary could land inside a pair.
    const name = '𐀀'.repeat(12_000);
    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: 'e', lname: null },
      { canonical: [canonicalRecord(name, ['c'], 9)], legacy: [], legacyOptions: [] },
    );
    const chunks = chunksOf(envelope);
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.length).toBeLessThan(SPEC_CHUNK_LIMIT);
      expect(chunk.length).toBeGreaterThanOrEqual(SPEC_CHUNK_FLUSH);
    }
    // No chunk boundary may land inside a surrogate pair: Node encodes each `write()` separately,
    // so a split pair would reach the wire as two replacement characters (`src/text/chunks.ts`).
    for (const chunk of chunks) {
      const first = chunk.charCodeAt(0);
      const last = chunk.charCodeAt(chunk.length - 1);
      expect(first >= 0xdc00 && first <= 0xdfff).toBe(false);
      expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    }
    expect(textOf(envelope)).toContain(name);
    expect(textOf(envelope)).toContain(name);
  });
});

// ── the alignment cap and the two hand-built limits (T-24a, T-24c, T-25b) ─────────────────────

describe('indexes text — the cap and the bounded renderer (T-24a, T-24c, T-25b)', () => {
  it('writes a name exactly at the cap aligned and one past it unpadded (T-24a)', () => {
    const atCap = 'a'.repeat(SPEC_ALIGN_CAP);
    const pastCap = 'b'.repeat(SPEC_ALIGN_CAP + 1);
    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: 'e', lname: null },
      {
        canonical: [canonicalRecord(atCap, ['c'], 9), canonicalRecord(pastCap, ['c'], 10)],
        legacy: [],
        legacyOptions: [],
      },
    );
    const rows = tableOf(textOf(envelope)).rows;
    expect(rows).toHaveLength(2);
    // At the cap the cell is the widest in the table, so the next column starts one separator later
    // than it does for the over-cap row, which is followed by exactly two spaces (§7.2).
    expect(rows[0]?.join('|')).toBe(`2|9|e|IndexInfo|primary|${atCap}|unique|c|""`);
    expect(rows[1]?.join('|')).toBe(`2|10|e|IndexInfo|primary|${pastCap}|unique|c|""`);
    const [shortRow, longRow] = [
      textOf(envelope).split('\n')[2] ?? '',
      textOf(envelope).split('\n')[3] ?? '',
    ];
    expect(shortRow.indexOf('  unique')).toBe(shortRow.indexOf(atCap) + atCap.length);
    expect(longRow.indexOf('unique')).toBe(longRow.indexOf(pastCap) + pastCap.length + 2);
  });

  it('escapes a lone surrogate, which no decoded file can carry (T-24c)', () => {
    const withSurrogate = `a\uD800b`;
    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: 'e', lname: null },
      { canonical: [canonicalRecord(withSurrogate, ['c'], 9)], legacy: [], legacyOptions: [] },
    );
    const text = textOf(envelope);
    const rows = tableOf(text).rows;
    expect(rows[0]?.[5]).toBe('"a\\u{D800}b"');
    // The escape is text: no raw surrogate survives, so no chunk can carry one either.
    for (const chunk of chunksOf(envelope)) {
      expect(/[\uD800-\uDFFF]/.test(chunk)).toBe(false);
    }
  });

  it('renders a 200,001-character name and 200,001-name columns with no padding (T-25b)', () => {
    const indexName = 'i'.repeat(LONG);
    const firstColumn = 'c'.repeat(LONG);
    const secondColumn = 'd'.repeat(LONG);
    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: 'e', lname: null },
      {
        canonical: [canonicalRecord(indexName, [firstColumn, secondColumn], 9)],
        legacy: [],
        legacyOptions: [],
      },
    );

    const chunks = chunksOf(envelope);
    for (const chunk of chunks) expect(chunk.length).toBeLessThan(SPEC_CHUNK_LIMIT);
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.length).toBeGreaterThanOrEqual(SPEC_CHUNK_FLUSH);
    }

    const text = chunks.join('');
    const columnCell = `${firstColumn},${secondColumn}`;
    // The row is `SECTION LINE ENTITY SOURCE ROLE INDEX UNIQUENESS COLUMNS TEXT` with two-space
    // separators; both long cells are past the cap, so neither contributes padding (§7.2). The
    // arithmetic below is the width derivation, written out rather than measured from the output.
    const expectedRowLength =
      7 + 2 + 4 + 2 + 6 + 2 + 9 + 2 + 7 + 2 + LONG + 2 + 10 + 2 + columnCell.length + 2 + 2;
    const lines = text.split('\n');
    const row = lines[2] ?? '';
    expect(row).toHaveLength(expectedRowLength);
    expect(row.startsWith('      2     9  e       IndexInfo  primary  ')).toBe(true);
    // `unique` is padded to the 10-cell header, then the separator, then the bare columns cell.
    expect(row.endsWith(`unique      ${columnCell}  ""`)).toBe(true);
    // Nothing is truncated: both cells appear in full, and the coverage counts stay honest.
    expect(text).toContain(indexName);
    expect(text).toContain(columnCell);
    expect(noteLine(text, 'indexes')).toBe('# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)');
    expect(noteLine(text, 'completeness')).toBe(
      '# completeness: sections 1 (parsed 1, preservedRaw 0, unknown 0); keys 1 (parsed 1, preservedRaw 0); lines 1 (accounted 1, dropped 0); dropped 0',
    );
    // No padding grows with the cells: the header keeps its own width and the row holds two spaces
    // between the capped cells and their neighbours.
    expect(lines[1]).toBe(
      'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX  UNIQUENESS  COLUMNS  TEXT',
    );
  });

  it('renders an empty and an absent name as `""` and `-`, never as a bare `-`', () => {
    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: '', lname: null },
      {
        canonical: [canonicalRecord('', [], 9)],
        legacy: [
          {
            shape: 'unrecognised',
            name: null,
            uniqueness: null,
            columns: [],
            payload: declared('-'),
            raw: '',
            span: spanOf(2, 10),
            role: 'compatibility',
          },
        ],
        legacyOptions: [],
      },
    );
    const rows = tableOf(textOf(envelope)).rows;
    expect(rows[0]?.slice(2, 6)).toEqual(['""', 'IndexInfo', 'primary', '""']);
    expect(rows[0]?.[7]).toBe('-');
    // `Index:unrecognised` claims nothing but its payload, and a literal `-` name renders `"-"`.
    expect(rows[1]?.slice(3, 9)).toEqual([
      'Index:unrecognised',
      'compatibility',
      '-',
      '-',
      '-',
      '"-"',
    ]);
  });
});

// ── the escape surface of the hostile-name fixture (T-24a) ────────────────────────────────────

describe('indexes text — terminal safety (T-24a)', () => {
  it('idx-06 sends no raw control, zero-width or bidi code point to the terminal', () => {
    withFixture('idx-06', (path) => {
      const text = textOf(indexesOf(path));
      expect(text).toBe(IDX_06);
      // The frozen escape set of §7.3: C0, DEL/C1, bidi and zero-width are rendered as text, so no
      // code point in those ranges survives in the output.
      for (const character of text) {
        const codePoint = character.codePointAt(0) ?? 0;
        const invisible =
          (codePoint <= 0x1f && codePoint !== 0x0a) ||
          (codePoint >= 0x7f && codePoint <= 0x9f) ||
          (codePoint >= 0x200b && codePoint <= 0x200f) ||
          (codePoint >= 0x2028 && codePoint <= 0x202e) ||
          (codePoint >= 0x2060 && codePoint <= 0x206f);
        expect(invisible, `raw U+${codePoint.toString(16).toUpperCase()}`).toBe(false);
      }
      for (const line of text.split('\n')) {
        expect(line.endsWith(' ')).toBe(false);
        expect(line).not.toContain('\r');
      }
      // A literal `-` is quoted, so a placeholder can never be read as a name (§7.1).
      expect(text).toContain('  "-"  ');
    });
  });

  it('renders a name through the shared escape helper, not a second rule (T-24a)', () => {
    const names = ['a"b', 'a\\b', 'a\tb', 'a\nb', '-', '', ' pad '];
    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: names[0] ?? null, lname: null },
      {
        canonical: names.map((name, index) => canonicalRecord(name, [name], 9 + index)),
        legacy: [],
        legacyOptions: [],
      },
    );
    const rows = tableOf(textOf(envelope)).rows;
    // `renderName` joins `renderNamePieces`, the one escape rule of §7.3; the INDEX cell must equal it.
    for (const [index, name] of names.entries()) expect(rows[index]?.[5]).toBe(renderName(name));
  });
});
