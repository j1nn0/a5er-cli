/**
 * `text/indexes.ts` — the `a5er indexes --format text` renderer
 * (`docs/proposals/indexes-command.md` §7, §10.1, §13.1 D-11, WU-4).
 *
 * **What it is.** A pure function of a `JsonIndexesEnvelope`: it formats the document
 * `view/indexes.ts` already settled and adds no fact to it. It never reads the file, never runs a
 * stage, never consults the clock, the locale, the environment or the terminal width, and it never
 * reinterprets a record — the role, the shape, the `unrecognised` verdict and every count are the
 * decoder's and the projection's, relayed.
 *
 * **Layout (§7.1).** A status note; when one entity was selected, an object note; the table (header
 * and one row per record, only when a record exists); the count notes; the conditional notes of
 * §7.5; `# omitted:`; the three legend lines; then the shared `# unsupported:`, `# diagnostics:` and
 * `# completeness:` renderers. Notes start with `#`, the header starts with a letter and a data row
 * starts with a blank or a digit, so the three line classes can never be confused. Every line is
 * LF-terminated; there is no blank line, no CR and no trailing whitespace.
 *
 * **The table (§7.2).** `SECTION  LINE  ENTITY  SOURCE  ROLE  INDEX  UNIQUENESS  COLUMNS  TEXT`:
 *
 * | Cell | Value |
 * |---|---|
 * | `SECTION` | the entity's section index, right-aligned |
 * | `LINE` | the record's key line, right-aligned |
 * | `ENTITY` | the entity `PName` as a file-name cell |
 * | `SOURCE` | `IndexInfo`, `Index`, `Index:unrecognised` or `IndexOption` — fixed vocabulary |
 * | `ROLE` | the decoder's `primary` / `compatibility` |
 * | `INDEX` | the index name as a file-name cell, `-` when nothing is claimed |
 * | `UNIQUENESS` | `non-unique`, `unique`, `unique-constraint`, `unrecognised`, or `-` |
 * | `COLUMNS` | the names joined by `,`, each a file-name cell, `-` when the list is empty |
 * | `TEXT` | the `IndexInfo` option as a file-name cell; `-` for an `observed` `Index`; the raw payload of an `Index:unrecognised` or an `IndexOption` |
 *
 * `-` is the only placeholder, a written-empty value renders `""` and a literal name `-` renders
 * `"-"`, so a placeholder can never be read as data (§7.1). The three file-text columns are capped
 * at 48 display cells: a wider cell contributes nothing to the column width and is written in full
 * followed by the two-space separator, so one long name cannot make the padding grow with the file
 * (`PNAME_ALIGN_CAP`, `renderedNameWidth`). The last column is never padded.
 *
 * **Order (D-11).** Entities in the document's order (file order) and, within one entity, records in
 * ascending `span.startLine` — the file's own interleaving of the three spellings — with ties broken
 * canonical → legacy → legacy option. The JSON document groups by source kind, so this order is
 * deliberately **not** the JSON array order; §11.2's T-31 checks one-to-one agreement instead.
 * Nothing is merged, de-duplicated or compared: two records with the same name and columns stay two
 * rows (§6.3).
 *
 * **What is never printed (§7.3).** `details`, `Query`, `Comment`, the record `raw`, the path, and
 * the text of a view or a subtype key. File text appears only in name cells, and diagnostic messages
 * go through `escapeText` inside the shared helper. The frozen escape set of `escape.ts` is the only
 * escaping rule: no new one is introduced here.
 *
 * **Nothing is joined (§7.5).** Cells and note lists are emitted piece by piece, widths are computed
 * arithmetically (`renderedNameWidth`, `displayWidth`) and `chunkPieces` is the only accumulator, so
 * a 200,001-character name costs no padding and no whole row ever exists as a string.
 */

import type {
  JsonIndexesEntity,
  JsonIndexesEnvelope,
  JsonIndexesSummary,
  JsonIndexInfo,
  JsonIndexOption,
  JsonLegacyIndex,
} from '../json/index.js';
import { NOTE_PREFIX } from '../view/tables.js';
import { chunkPieces } from './chunks.js';
import { renderNamePieces, renderedNameWidth } from './escape.js';
import {
  PNAME_ALIGN_CAP,
  completenessNotePieces,
  diagnosticsNotePieces,
  unsupportedNotePieces,
} from './tables.js';
import { displayWidth } from './width.js';

/** Two spaces separate every column, the same separator the other renderers use (§7.2). */
const COLUMN_SEPARATOR = '  ';

/** One record that claims nothing: `IndexOption` and an `unrecognised` legacy `Index` (§7.2). */
const UNCLAIMED = '-';

/** The uniqueness shown for a record whose flag is absent or outside `0`–`2` (§7.2). */
const UNRECOGNISED = 'unrecognised';

/** `Index` separates the names of one `COLUMNS` cell; the decoder splits on the same character. */
const COLUMN_NAME_SEPARATOR = ',';

/** The header row, in column order (§7.2). */
const HEADER: readonly Cell[] = [
  plainCell('SECTION', 'right'),
  plainCell('LINE', 'right'),
  plainCell('ENTITY'),
  plainCell('SOURCE'),
  plainCell('ROLE'),
  plainCell('INDEX'),
  plainCell('UNIQUENESS'),
  plainCell('COLUMNS'),
  plainCell('TEXT'),
];

/** One piece of a cell: file text (escaped and capped) or a constant this renderer owns. */
type CellPart =
  | { readonly file: true; readonly text: string | null }
  | { readonly file: false; readonly text: string };

/** One cell: its pieces, the edge it is aligned to, and whether the 48-cell cap bounds it. */
interface Cell {
  readonly parts: readonly CellPart[];
  readonly align: 'left' | 'right';
  readonly capped: boolean;
}

/** A cell of fixed text or a number this renderer formatted: never file text, never capped. */
function plainCell(text: string, align: 'left' | 'right' = 'left'): Cell {
  return { parts: [{ file: false, text }], align, capped: false };
}

/**
 * A cell of file text; `null` renders as `-`, `''` as `""` and a bare `-` as `"-"`, the conventions
 * `tables` already uses, so a missing value can never be read as a name (§7.1).
 */
function fileCell(text: string | null): Cell {
  return { parts: [{ file: true, text }], align: 'left', capped: true };
}

/** `COLUMNS`: one file-name cell per name, joined by `,`; an empty list is `-` (§7.2). */
function columnsCell(names: readonly string[]): Cell {
  if (names.length === 0) return plainCell(UNCLAIMED);

  const parts: CellPart[] = [];
  for (const [index, name] of names.entries()) {
    if (index > 0) parts.push({ file: false, text: COLUMN_NAME_SEPARATOR });
    parts.push({ file: true, text: name });
  }
  return { parts, align: 'left', capped: true };
}

/** The documented flag values, in the vocabulary the model uses (§6.1). */
function uniquenessText(uniqueness: JsonIndexInfo['uniqueness']): string {
  return uniqueness === null ? UNRECOGNISED : uniqueness.value;
}

/** One record of one entity, with the rank its tie-break and its `SOURCE` cell need (§7.4). */
type Row =
  | { readonly kind: 'canonical'; readonly record: JsonIndexInfo }
  | { readonly kind: 'legacy'; readonly record: JsonLegacyIndex }
  | { readonly kind: 'legacyOption'; readonly record: JsonIndexOption };

/** The tie-break order of §7.4: canonical, legacy `Index`, `IndexOption`. */
const RANK: Readonly<Record<Row['kind'], number>> = {
  canonical: 0,
  legacy: 1,
  legacyOption: 2,
};

/**
 * One entity's records in text order (§7.4, D-11).
 *
 * The document groups them by source kind; the text prints them by line, because that is the file's
 * own order and it shows an `IndexOption` beside the lines it follows without claiming a link. The
 * sort is total: distinct records have distinct key lines, and the kind rank breaks the impossible
 * tie deterministically rather than by array order.
 */
function rowsOf(entity: JsonIndexesEntity): Row[] {
  const indexes = entity.indexes;
  const rows: Row[] = [
    ...indexes.canonical.map((record): Row => ({ kind: 'canonical', record })),
    ...indexes.legacy.map((record): Row => ({ kind: 'legacy', record })),
    ...indexes.legacyOptions.map((record): Row => ({ kind: 'legacyOption', record })),
  ];
  rows.sort(
    (left, right) =>
      left.record.span.startLine - right.record.span.startLine ||
      RANK[left.kind] - RANK[right.kind],
  );
  return rows;
}

/** The `SOURCE` cell: which spelling the record was written in, never file text (§7.2). */
function sourceCell(row: Row): Cell {
  switch (row.kind) {
    case 'canonical':
      return plainCell('IndexInfo');
    case 'legacyOption':
      return plainCell('IndexOption');
    case 'legacy':
      return plainCell(row.record.shape === 'observed' ? 'Index' : 'Index:unrecognised');
  }
}

/** One row's cells, in header order (§7.2). */
function rowCells(entity: JsonIndexesEntity, row: Row): readonly Cell[] {
  const section = plainCell(String(entity.sectionIndex), 'right');
  const line = plainCell(String(row.record.span.startLine), 'right');
  const entityCell = fileCell(entity.pname);

  switch (row.kind) {
    case 'canonical': {
      const record = row.record;
      return [
        section,
        line,
        entityCell,
        sourceCell(row),
        plainCell(record.role),
        fileCell(record.name.value),
        plainCell(uniquenessText(record.uniqueness)),
        columnsCell(record.columns.map((column) => column.value)),
        // An option the file did not write is `-`; one it wrote empty is `""` (§6.1, §7.2).
        fileCell(record.option.origin === 'defaulted' ? null : record.option.value),
      ];
    }
    case 'legacy': {
      const record = row.record;
      if (record.shape === 'unrecognised') {
        // Nothing but the undecoded payload is claimed, so no name, flag or column is shown (§6.2).
        return [
          section,
          line,
          entityCell,
          sourceCell(row),
          plainCell(record.role),
          plainCell(UNCLAIMED),
          plainCell(UNCLAIMED),
          plainCell(UNCLAIMED),
          fileCell(record.payload.value),
        ];
      }
      return [
        section,
        line,
        entityCell,
        sourceCell(row),
        plainCell(record.role),
        fileCell(record.name === null ? null : record.name.value),
        plainCell(uniquenessText(record.uniqueness)),
        columnsCell(record.columns.map((column) => column.value)),
        // A legacy `Index` has no option element at all; the file's text is not an option (§6.2).
        plainCell(UNCLAIMED),
      ];
    }
    case 'legacyOption': {
      const record = row.record;
      // Undocumented: only the raw payload, and never attached to an `Index` (§6.2, §7.2).
      return [
        section,
        line,
        entityCell,
        sourceCell(row),
        plainCell(record.role),
        plainCell(UNCLAIMED),
        plainCell(UNCLAIMED),
        plainCell(UNCLAIMED),
        fileCell(record.payload.value),
      ];
    }
  }
}

/** The display width of one cell, before any padding. */
function cellWidth(cell: Cell): number {
  let width = 0;
  for (const part of cell.parts) {
    width += part.file ? renderedNameWidth(part.text) : displayWidth(part.text);
  }
  return width;
}

/**
 * Pass 1: the widths, as numbers (§7.2).
 *
 * A capped cell wider than the alignment cap contributes nothing, so the padding never grows with a
 * file's text; the cell itself is still written in full. Every other column holds a number or a
 * fixed word, so its width is bounded by the vocabulary.
 */
function measure(widths: number[], cells: readonly Cell[]): void {
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    const current = widths[index];
    if (cell === undefined || current === undefined) continue;
    const width = cellWidth(cell);
    if (cell.capped && width > PNAME_ALIGN_CAP) continue;
    if (width > current) widths[index] = width;
  }
}

/** One cell: its padding on the side it is aligned to, then its pieces (the last cell is bare). */
function* cellPieces(cell: Cell, width: number, last: boolean): Generator<string, void, undefined> {
  const own = cellWidth(cell);
  const relaxed = cell.capped && own > PNAME_ALIGN_CAP;
  const pad = last || relaxed ? 0 : Math.max(0, width - own);
  if (cell.align === 'right' && pad > 0) yield ' '.repeat(pad);
  for (const part of cell.parts) {
    if (part.file) yield* renderNamePieces(part.text);
    else yield part.text;
  }
  if (cell.align !== 'right' && pad > 0) yield ' '.repeat(pad);
}

/** Emit one line of the table. */
function* linePieces(
  cells: readonly Cell[],
  widths: readonly number[],
): Generator<string, void, undefined> {
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (cell === undefined) continue;
    if (index > 0) yield COLUMN_SEPARATOR;
    yield* cellPieces(cell, widths[index] ?? 0, index === cells.length - 1);
  }
  yield '\n';
}

/** The object note of a selected document: the kind, the escaped name, and where it was declared. */
function* objectNotePieces(entity: JsonIndexesEntity): Generator<string, void, undefined> {
  yield `${NOTE_PREFIX} object: entity `;
  yield* renderNamePieces(entity.pname);
  yield ` (section ${String(entity.sectionIndex)}, line ${String(entity.span.startLine)})\n`;
}

/**
 * `# indexes: …` — record counts, never a claim that an object "has indexes" (§7.5).
 *
 * An `IndexOption` is a record and is counted as one, which is why the three per-source counts are
 * spelled out: the total alone would read as three definitions. Zero records has its own short form.
 */
function indexesNote(summary: JsonIndexesSummary): string {
  const records = summary.records;
  const total = records.canonical + records.legacy + records.legacyOptions;
  if (total === 0) return `${NOTE_PREFIX} indexes: 0\n`;
  return (
    `${NOTE_PREFIX} indexes: ${String(total)} (IndexInfo ${String(records.canonical)}, ` +
    `Index ${String(records.legacy)}, IndexOption ${String(records.legacyOptions)})\n`
  );
}

/** `# entities: E (with records W, without records X)` — whole-diagram scope only (§7.5). */
function entitiesNote(summary: JsonIndexesSummary): string {
  return (
    `${NOTE_PREFIX} entities: ${String(summary.entities)} ` +
    `(with records ${String(summary.withRecords)}, ` +
    `without records ${String(summary.withoutRecords)})\n`
  );
}

/** The listed entities with no record of any kind, in file order (§7.5). */
function sectionsWithoutRecords(entities: readonly JsonIndexesEntity[]): number[] {
  const sectionIndexes: number[] = [];
  for (const entity of entities) {
    const indexes = entity.indexes;
    if (indexes.canonical.length + indexes.legacy.length + indexes.legacyOptions.length > 0) {
      continue;
    }
    sectionIndexes.push(entity.sectionIndex);
  }
  return sectionIndexes;
}

/**
 * The listed entities that declare both a canonical record and a legacy-spelling one (§6.3, §7.5).
 *
 * A statement about the file's spellings: the records are listed separately and are never compared,
 * and an `IndexOption` counts as the legacy side because that is the spelling it was written in.
 */
function sectionsWithBothSources(entities: readonly JsonIndexesEntity[]): number[] {
  const sectionIndexes: number[] = [];
  for (const entity of entities) {
    const indexes = entity.indexes;
    if (indexes.canonical.length === 0) continue;
    if (indexes.legacy.length + indexes.legacyOptions.length === 0) continue;
    sectionIndexes.push(entity.sectionIndex);
  }
  return sectionIndexes;
}

/**
 * The section numbers of a note, in file order, emitted item by item.
 *
 * `tables`' `sectionListPieces()` cannot be used verbatim here: it writes `section 2` for a single
 * number, while §7.5 spells both notes `sections` (`# both sources: entities in sections 2`) and
 * §7.6 C pins `# no records: entities in sections 3` with one section each, byte for byte (T-46).
 * So the word is this note's fixed text and only the number list is shared in shape. The list is
 * never joined: a long one is a long line, not a long string.
 */
function* sectionNumbersPieces(
  sectionIndexes: readonly number[],
): Generator<string, void, undefined> {
  let first = true;
  for (const sectionIndex of sectionIndexes) {
    if (!first) yield ', ';
    first = false;
    yield String(sectionIndex);
  }
}

/**
 * `# unrecognised: R records (…)` — the projection's own counts, relayed (§7.5, §8.4).
 *
 * `R` is the size of the **union** of the four categories, not their sum, so a short record with an
 * unknown flag is counted once here and once in each of its categories.
 */
function unrecognisedNote(summary: JsonIndexesSummary): string {
  const unknown = summary.unrecognised;
  return (
    `${NOTE_PREFIX} unrecognised: ${String(unknown.records)} records ` +
    `(uniqueness ${String(unknown.uniquenessUnknown)}, ` +
    `legacy payload ${String(unknown.legacyUnrecognised)}, ` +
    `short IndexInfo ${String(unknown.shortIndexInfo)}, ` +
    `long IndexInfo ${String(unknown.longIndexInfo)})\n`
  );
}

/** The three fixed legend lines of §7.5; wording only, no data. */
const LEGEND: readonly string[] = [
  `${NOTE_PREFIX} source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise\n`,
  `${NOTE_PREFIX} text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record\n`,
  `${NOTE_PREFIX} not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here\n`,
];

/**
 * Every line of the document, as pieces, in the order §7.1 fixes.
 *
 * The failed arm prints the status, the `none (status failed)` counts, the diagnostics group and
 * `none (status failed)` completeness — no table, no record counts and no legend, exactly as
 * `tables` does. A read arm prints everything else, including the `# omitted:` accounting that says
 * what was not listed and why.
 */
function* textPieces(envelope: JsonIndexesEnvelope): Generator<string, void, undefined> {
  yield `${NOTE_PREFIX} status: ${envelope.status}\n`;

  const result = envelope.result;
  if (result === null) {
    yield `${NOTE_PREFIX} indexes: none (status failed)\n`;
    yield* unsupportedNotePieces(envelope.unsupported);
    yield* diagnosticsNotePieces(envelope.diagnostics);
    yield* completenessNotePieces(envelope.completeness);
    return;
  }

  const summary = result.summary;
  const selection = result.selection;

  // A selected document lists exactly one entity, and its note says which one (§7.1 item 2).
  if (selection !== null) {
    const selected = result.entities.at(0);
    if (selected !== undefined) yield* objectNotePieces(selected);
  }

  // The table: header and one row per record, in the file's own order (D-11).
  const rows = result.entities.flatMap((entity) =>
    rowsOf(entity).map((row) => rowCells(entity, row)),
  );
  if (rows.length > 0) {
    const widths = HEADER.map((cell) => cellWidth(cell));
    for (const cells of rows) measure(widths, cells);
    yield* linePieces(HEADER, widths);
    for (const cells of rows) yield* linePieces(cells, widths);
  }

  yield indexesNote(summary);

  if (selection === null) {
    yield entitiesNote(summary);
    // Section numbers only: the entity names of a note are never printed (§7.5).
    const withoutRecords = sectionsWithoutRecords(result.entities);
    if (summary.withoutRecords > 0 && withoutRecords.length > 0) {
      yield `${NOTE_PREFIX} no records: entities in sections `;
      yield* sectionNumbersPieces(withoutRecords);
      yield '\n';
    }
  }

  const bothSources = sectionsWithBothSources(result.entities);
  if (bothSources.length > 0) {
    yield `${NOTE_PREFIX} both sources: entities in sections `;
    yield* sectionNumbersPieces(bothSources);
    yield '\n';
  }

  if (summary.unrecognised.records > 0) yield unrecognisedNote(summary);

  yield (
    `${NOTE_PREFIX} omitted: views and subtypes declare no indexes ` +
      `(view ${String(result.objects.view)}, subtype ${String(result.objects.subtype)})\n`
  );
  for (const line of LEGEND) yield line;

  yield* unsupportedNotePieces(envelope.unsupported);
  yield* diagnosticsNotePieces(envelope.diagnostics);
  yield* completenessNotePieces(envelope.completeness);
}

/**
 * Render an indexes document as text (`--format text`, the default).
 *
 * The iterable is lazy: widths are measured when the consumer pulls the first chunk and each line is
 * produced on demand, so nothing is built ahead of the writer. The bytes depend on the envelope
 * alone — no terminal, no environment, no locale (§7.4).
 */
export function renderIndexesText(envelope: JsonIndexesEnvelope): Iterable<string> {
  return chunkPieces(textPieces(envelope));
}
