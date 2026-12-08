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
  JsonIndexesResult,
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

/**
 * The expected text of the hand-built envelope `canonicalRecord()` builds: one entity `e` in
 * section 2 whose single canonical record sits on line 9, with `role: primary` and a declared-empty
 * option.
 *
 * Derived from §7, not from the renderer: the header is the first row's width derivation (ENTITY is
 * 6 cells because `ENTITY` is longer than `e`, SOURCE 9, ROLE 7, `INDEX` 5, `UNIQUENESS` 10,
 * `COLUMNS` 7), the notes are §7.5's fixed wording with one record and one entity, and the
 * completeness line repeats the hand-built `completeness` member. Only the row itself is a
 * parameter, because that is what each T-24c/T-25b case varies.
 */
function handBuiltDocument(row: string): string {
  return [
    '# status: ok',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX  UNIQUENESS  COLUMNS  TEXT',
    row,
    '# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)',
    '# completeness: sections 1 (parsed 1, preservedRaw 0, unknown 0); keys 1 (parsed 1, preservedRaw 0); lines 1 (accounted 1, dropped 0); dropped 0',
    '',
  ].join('\n');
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
    // §11.2's T-44 document is a BOM, 32 LF-terminated lines and a final LF: 619 bytes of input.
    expect(Buffer.byteLength(T44_DOCUMENT, 'utf8')).toBe(619);
    expect(T44_DOCUMENT.endsWith('\n')).toBe(true);
    expect(T44_DOCUMENT.startsWith('\uFEFF')).toBe(true);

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

/**
 * Every registered fixture the WU-4 text facets read: T-01…T-24's documents, plus `sem-08`, whose
 * duplicate physical name is the one `error`-severity case among them.
 */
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
  'sem-08',
  'txt-01',
  'idx-02',
  'idx-03',
  'idx-04',
  'idx-05',
  'idx-06',
];

/**
 * One document the shared text cases read, with the operand when it is a selection.
 *
 * T-31 (row order and agreement) and T-27c (determinism) both walk this table, so a case cannot be
 * covered by one facet and silently dropped from the other. Only synthetic fixtures are staged and
 * every inline document is written to a `mkdtemp` directory and removed afterwards.
 */
interface RenderCase {
  readonly label: string;
  /** Materialise the document and hand its path to the probe. */
  readonly withPath: <T>(probe: (path: string) => T) => T;
  /** The operand, when the case is a selection (§8.2). */
  readonly selected?: string;
}

const RENDER_CASES: readonly RenderCase[] = [
  ...AGREEMENT_FIXTURES.map((id): RenderCase => ({
    label: id,
    withPath: (probe) => withFixture(id, probe),
  })),
  { label: 'inline idx-01', withPath: (probe) => withDocument(IDX_01_DOCUMENT, probe) },
  { label: 'inline T-11b', withPath: (probe) => withDocument(T11B_DOCUMENT, probe) },
  { label: 'inline T-19c2', withPath: (probe) => withDocument(T19C2_DOCUMENT, probe) },
  { label: 'inline T-20b', withPath: (probe) => withDocument(T20B_DOCUMENT, probe) },
  { label: 'inline T-43a', withPath: (probe) => withDocument(T43A_DOCUMENT, probe) },
  { label: 'inline T-44', withPath: (probe) => withDocument(T44_DOCUMENT, probe) },
  {
    label: 'txt-01 selected by users',
    withPath: (probe) => withFixture('txt-01', probe),
    selected: 'users',
  },
  {
    label: 'idx-02 selected by ent_b',
    withPath: (probe) => withFixture('idx-02', probe),
    selected: 'ent_b',
  },
  {
    label: 'txt-01 selected by audit_log (no record)',
    withPath: (probe) => withFixture('txt-01', probe),
    selected: 'audit_log',
  },
];

/** The indexes document of one case, honouring its operand. */
function caseEnvelopeOf(path: string, renderCase: RenderCase): JsonIndexesEnvelope {
  return renderCase.selected === undefined
    ? indexesOf(path)
    : indexesOf(path, selectedOf(path, renderCase.selected));
}

/** The text of one case, rendered once. */
function caseTextOf(path: string, renderCase: RenderCase): string {
  return textOf(caseEnvelopeOf(path, renderCase));
}

/** One record's position in the text, as the ordered comparison names it. */
interface RowPosition {
  readonly rank: number;
  readonly section: number;
  readonly line: number;
  readonly source: string;
  readonly role: string;
}

/**
 * The order §7.4 and decision D-11 fix, derived here from the document's own facts.
 *
 * Entities by section, then within one entity records by ascending `span.startLine`, with the
 * impossible tie broken canonical → legacy `Index` → `IndexOption`. The JSON document groups the
 * records by source kind, so this list is deliberately not the JSON array order; it is written here,
 * in the test, so the renderer's own comparator is never reused to predict its output. A legacy
 * `Index` is named by its shape, because an `unrecognised` record prints a different `SOURCE` cell.
 */
function expectedRowOrder(result: JsonIndexesResult): string[] {
  const positions: RowPosition[] = [];
  for (const entity of [...result.entities].sort(
    (left, right) => left.sectionIndex - right.sectionIndex,
  )) {
    const records: RowPosition[] = [
      ...entity.indexes.canonical.map((record) => ({
        rank: 0,
        section: entity.sectionIndex,
        line: record.span.startLine,
        source: 'IndexInfo',
        role: record.role,
      })),
      ...entity.indexes.legacy.map((record) => ({
        rank: 1,
        section: entity.sectionIndex,
        line: record.span.startLine,
        source: record.shape === 'observed' ? 'Index' : 'Index:unrecognised',
        role: record.role,
      })),
      ...entity.indexes.legacyOptions.map((record) => ({
        rank: 2,
        section: entity.sectionIndex,
        line: record.span.startLine,
        source: 'IndexOption',
        role: record.role,
      })),
    ];
    records.sort((left, right) => left.line - right.line || left.rank - right.rank);
    positions.push(...records);
  }
  return positions.map(
    (position) => `${position.section}|${position.line}|${position.source}|${position.role}`,
  );
}

/** A rendering's `(section, line, source, role)` signatures, in the order it printed them. */
function rowSignatures(text: string): string[] {
  return tableOf(text).rows.map((row) => `${row[0]}|${row[1]}|${row[3]}|${row[4]}`);
}

describe('indexes text — agreement and order (T-27a, T-31)', () => {
  for (const renderCase of RENDER_CASES) {
    it(`${renderCase.label}: one row per record, in D-11 order, notes equal \`summary\` (T-31)`, () => {
      renderCase.withPath((path) => {
        const envelope = caseEnvelopeOf(path, renderCase);
        if (envelope.result === null) throw new Error('expected a read arm');
        const result = envelope.result;
        const text = textOf(envelope);
        const expected = expectedRowOrder(result);

        // Ordered, never sorted: a swap of two rows inside one entity has to fail here (§7.4, D-11).
        expect(rowSignatures(text)).toEqual(expected);

        const table = tableOf(text);
        expect(table.rows).toHaveLength(expected.length);
        // An entity with no record prints no table at all — not a header with no rows (§7.1 item 3).
        if (expected.length === 0) {
          expect(table.header).toBeNull();
          // `tableOf()` cannot see a headerless data row: with no `SECTION` line it returns no rows
          // whatever the physical lines hold. So the branch is also checked against the rendering
          // itself — every physical line is a note or blank, never a data row (§7.1's line classes).
          expect(text.split('\n').filter((line) => line !== '' && !line.startsWith('#'))).toEqual(
            [],
          );
        } else {
          expect(table.header).not.toBeNull();
        }

        const summary = result.summary;
        const records = summary.records;
        const total = records.canonical + records.legacy + records.legacyOptions;
        expect(noteLine(text, 'indexes')).toBe(
          total === 0
            ? '# indexes: 0'
            : `# indexes: ${total} (IndexInfo ${records.canonical}, Index ${records.legacy}, IndexOption ${records.legacyOptions})`,
        );
        if (result.selection === null) {
          // Whole-diagram scope: the counted notes exist, including the zero-record section list.
          expect(noteLine(text, 'entities')).toBe(
            `# entities: ${summary.entities} (with records ${summary.withRecords}, without records ${summary.withoutRecords})`,
          );
          if (summary.withoutRecords > 0) expect(text).toContain('# no records: entities in ');
          else expect(text).not.toContain('# no records:');
        } else {
          // A selection narrows the records and the counts, never the document-wide members (§8.2).
          expect(text).not.toContain('# entities:');
          expect(text).not.toContain('# no records:');
        }
        if (summary.unrecognised.records > 0) {
          expect(noteLine(text, 'unrecognised')).toBe(
            `# unrecognised: ${summary.unrecognised.records} records (uniqueness ${summary.unrecognised.uniquenessUnknown}, legacy payload ${summary.unrecognised.legacyUnrecognised}, short IndexInfo ${summary.unrecognised.shortIndexInfo}, long IndexInfo ${summary.unrecognised.longIndexInfo})`,
          );
        } else {
          expect(text).not.toContain('# unrecognised:');
        }
      });
    });
  }

  it('rejects two exchanged rows of one entity, which a set comparison accepts (T-31)', () => {
    withDocument(IDX_01_DOCUMENT, (path) => {
      const envelope = indexesOf(path);
      if (envelope.result === null) throw new Error('expected a read arm');
      const expected = expectedRowOrder(envelope.result);
      const text = textOf(envelope);
      expect(rowSignatures(text)).toEqual(expected);

      // A throwaway copy of the rendering with the records of lines 11 and 12 exchanged. The file is
      // untouched and the renderer is not consulted again: only the printed order changes.
      const lines = text.split('\n');
      expect(lines[2]?.startsWith('      2    11')).toBe(true);
      expect(lines[3]?.startsWith('      2    12')).toBe(true);
      const swapped = [...lines];
      const first = swapped[2] ?? '';
      swapped[2] = swapped[3] ?? '';
      swapped[3] = first;
      const swappedText = swapped.join('\n');

      // The ordered comparison fails...
      expect(rowSignatures(swappedText)).not.toEqual(expected);
      // ...while the multiset comparison this file used before the review still accepts it, which is
      // exactly why the sorted form could not detect an intra-entity swap.
      expect([...rowSignatures(swappedText)].sort()).toEqual([...expected].sort());
      expect(tableOf(swappedText).rows).toHaveLength(expected.length);
    });
  });

  it('renders the same bytes for every case under any TZ or LC_ALL (T-27c)', () => {
    const saved = {
      TZ: process.env['TZ'],
      LC_ALL: process.env['LC_ALL'],
      LANG: process.env['LANG'],
    };
    try {
      for (const renderCase of RENDER_CASES) {
        renderCase.withPath((path) => {
          const first = caseTextOf(path, renderCase);
          process.env['TZ'] = 'Asia/Tokyo';
          process.env['LC_ALL'] = 'tr_TR.UTF-8';
          process.env['LANG'] = 'tr_TR.UTF-8';
          const second = caseTextOf(path, renderCase);
          process.env['TZ'] = 'Pacific/Kiritimati';
          process.env['LC_ALL'] = 'C';
          process.env['LANG'] = 'C';
          const third = caseTextOf(path, renderCase);
          // The label is the failing case; the bytes are the whole rendering, not a header.
          expect(second, renderCase.label).toBe(first);
          expect(third, renderCase.label).toBe(first);
        });
      }
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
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

  it('renders a 200,001-character index name and a 200,001-name column list (T-25b)', () => {
    // §11.2 T-25a/T-25b: one 200,001-character index name and a column list of 200,001 names.
    const indexName = 'i'.repeat(LONG);
    const columnNames = Array.from({ length: LONG }, (_, index) => `c${index}`);
    expect(indexName).toHaveLength(200_001);
    expect(columnNames).toHaveLength(200_001);

    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: 'e', lname: null },
      {
        canonical: [canonicalRecord(indexName, columnNames, 9)],
        legacy: [],
        legacyOptions: [],
      },
    );

    // Only a test may join the cells; the renderer must not (§7.5).
    const columnsCell = columnNames.join(',');
    // §7.2's width derivation, written out: SECTION 7, LINE 4, ENTITY 6 (the header is longer than
    // `e`), SOURCE 9, ROLE 7, INDEX 5 (`INDEX` is the widest cell that fits the cap), UNIQUENESS 10,
    // COLUMNS 7, and a last cell that is never padded. Both long cells are past the 48-cell cap, so
    // each is written in full and followed by exactly one two-space separator.
    const expectedRow =
      '      2' +
      '  ' +
      '   9' +
      '  ' +
      'e     ' +
      '  ' +
      'IndexInfo' +
      '  ' +
      'primary' +
      '  ' +
      indexName +
      '  ' +
      'unique    ' +
      '  ' +
      columnsCell +
      '  ' +
      '""';
    const expected = handBuiltDocument(expectedRow);

    const chunks = chunksOf(envelope);
    const text = chunks.join('');
    // The whole document, byte for byte: order, cell count, separators and padding all have to match.
    expect(text).toBe(expected);
    const lines = text.split('\n');
    expect(lines[2]).toBe(expectedRow);
    // The row is exactly the derived width, so no cell was padded past the cap.
    expect(lines[2]).toHaveLength(
      7 + 2 + 4 + 2 + 6 + 2 + 9 + 2 + 7 + 2 + LONG + 2 + 10 + 2 + columnsCell.length + 2 + 2,
    );
    // The header keeps its own width: no padding grew with the cells (§7.2).
    expect(lines[1]).toBe(
      'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX  UNIQUENESS  COLUMNS  TEXT',
    );
    // The cells are not truncated and the bounded stream holds its promises (§7.5, T-25b).
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThan(SPEC_CHUNK_LIMIT);
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.length).toBeGreaterThanOrEqual(SPEC_CHUNK_FLUSH);
    }
    expect(noteLine(text, 'indexes')).toBe('# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)');
    expect(noteLine(text, 'completeness')).toBe(
      '# completeness: sections 1 (parsed 1, preservedRaw 0, unknown 0); keys 1 (parsed 1, preservedRaw 0); lines 1 (accounted 1, dropped 0); dropped 0',
    );
  });

  it('keeps every chunk in bounds and never splits a surrogate pair at a real boundary (T-25b)', () => {
    // 40,000 astral code points are 80,000 UTF-16 code units: past the 65,536-unit flush threshold,
    // so the rendering is several chunks and each internal boundary is a real one. The code point is
    // bare (not in the escape set, no whitespace), so it is written as it is (§7.3).
    const name = '𐀀'.repeat(40_000);
    expect(name).toHaveLength(80_000);

    const envelope = envelopeOfHandBuilt(
      { objectIndex: 0, sectionIndex: 2, span: spanOf(2, 7), pname: 'e', lname: null },
      { canonical: [canonicalRecord(name, ['c'], 9)], legacy: [], legacyOptions: [] },
    );

    // The 40,000-cell name is past the cap, so INDEX contributes 5 cells (its header) and the name is
    // written in full followed by one separator; COLUMNS is `c` padded to its 7-cell header.
    const expectedRow = `      2     9  e       IndexInfo  primary  ${name}  unique      c        ""`;
    const expected = handBuiltDocument(expectedRow);

    const chunks = chunksOf(envelope);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThan(SPEC_CHUNK_LIMIT);
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.length).toBeGreaterThanOrEqual(SPEC_CHUNK_FLUSH);
    }
    // No chunk boundary may land inside a pair: the writer encodes each chunk separately, so a split
    // pair would reach the wire as two replacement characters (`src/text/chunks.ts`).
    for (const chunk of chunks) {
      const first = chunk.charCodeAt(0);
      const last = chunk.charCodeAt(chunk.length - 1);
      expect(first >= 0xdc00 && first <= 0xdfff).toBe(false);
      expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    }
    // Encoding each chunk on its own is what the writer does; the concatenation must equal the bytes
    // of the hand-derived document, which a split pair could not (§7.4, §7.5).
    const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, 'utf8')));
    expect(bytes.equals(Buffer.from(expected, 'utf8'))).toBe(true);
    expect(chunks.join('')).toBe(expected);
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
