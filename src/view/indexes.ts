/**
 * `view/indexes.ts` — the projection behind `a5er indexes`
 * (`docs/proposals/indexes-command.md` §8, §10.1).
 *
 * **What this module is.** The indexes document, built from the stage results `indexes` already
 * holds: `buildIndexesEnvelope(input, integration, { path, selection })` walks
 * `classification.sections` once, reads each entity's `decoded.indexes`, and emits the envelope.
 * Nothing is decoded, resolved or compared a second time: the records are `inspect`'s own, through
 * the same `jsonIndexes()`, so the two commands cannot publish a different index record for the
 * same file. `serialize()` is never built for this command, the file is never opened, and no stage
 * is re-run.
 *
 * **What it invents.** Nothing. Counts are counted (`length`), a position is taken from the
 * iteration (`objectIndex`), and the records are copied by the serializer they already use. The
 * command never merges a canonical and a legacy record, never de-duplicates, never reorders columns
 * and never claims two records are equivalent: `summary` adds counting to facts `inspect` publishes
 * (§6.3, §8.4).
 *
 * **Selection.** `selectIndexesEntity()` is `view/selection.ts`'s neutral walk with this command's
 * policy — entities only, because a `[View]` and a `[Subtype]` cannot carry index data (§8.2). The
 * builder takes the answer as an identity, exactly as `view/columns.ts` does, so what a failed
 * selection means for the exit code and for stderr stays the command layer's question: nothing here
 * writes, prints or exits.
 *
 * **Status and nulls.** Neither the stage results nor the records tie `status` to this document's
 * nulls, so the narrowing into the two arms of §8.5 is checked at run time and a contradiction
 * throws. That is a defect, not a finding about the file, and it happens before any output exists.
 *
 * No I/O, no `node:` import, no clock and no locale: the result depends on the input, on the
 * `Integration` of that same input, and on the echoed path.
 */

import type { Limits } from '../io/limits.js';
import type {
  JsonIndexesCommand,
  JsonIndexesEnvelope,
  JsonIndexesEntity,
  JsonIndexesObjects,
  JsonIndexesResult,
  JsonIndexesSummary,
  JsonSpan,
} from '../json/index.js';
import { CONTRACT_VERSION, TOOL_NAME, TOOL_VERSION } from '../json/index.js';
import { jsonIndexes, sharedEnvelopeMembers } from '../json/serialize.js';
import type { Span } from '../model/span.js';
import type { ClassifiedSection, DecodedIndexes } from '../schema/index.js';
import type { ObjectIdentity, ObjectKind } from '../semantic/index.js';
import type { Integration, IntegrationInput } from '../validate/index.js';
import { isLoadedInput } from '../validate/index.js';
import type { SelectionPolicy } from './selection.js';
import { selectObject } from './selection.js';

/** The one command whose document lists per-entity index records (§8.1). */
export const INDEXES_COMMAND: JsonIndexesCommand = 'indexes';

/** The document's keys, in emission order: the shared ten, with `result` in `schema`'s place. */
export const INDEXES_ENVELOPE_KEYS = [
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

/** `result`'s keys, in emission order. */
export const INDEXES_RESULT_KEYS = ['selection', 'objects', 'entities', 'summary'] as const;

/** The selected operand's keys, in emission order. */
export const INDEXES_SELECTION_KEYS = ['name', 'sectionIndex'] as const;

/** `result.objects`' keys, in emission order: every kind of `schema.objects`, subtypes included. */
export const INDEXES_OBJECTS_KEYS = ['entity', 'view', 'subtype'] as const;

/** One listed entity's keys, in emission order. */
export const INDEXES_ENTITY_KEYS = [
  'objectIndex',
  'sectionIndex',
  'span',
  'pname',
  'lname',
  'indexes',
] as const;

/** The copied span's keys, in emission order — the same four positions `JsonSpan` has. */
export const INDEXES_SPAN_KEYS = ['sectionIndex', 'startLine', 'endLine', 'keyLine'] as const;

/** `summary`'s keys, in emission order. */
export const INDEXES_SUMMARY_KEYS = [
  'entities',
  'withRecords',
  'withoutRecords',
  'withBothSources',
  'records',
  'unrecognised',
] as const;

/** `summary.records`' keys, in emission order. */
export const INDEXES_RECORDS_KEYS = ['canonical', 'legacy', 'legacyOptions'] as const;

/** `summary.unrecognised`' keys, in emission order. */
export const INDEXES_UNRECOGNISED_KEYS = [
  'records',
  'uniquenessUnknown',
  'legacyUnrecognised',
  'shortIndexInfo',
  'longIndexInfo',
] as const;

/**
 * The elements the documented `IndexInfo` shape has (`src/schema/indexinfo.ts`).
 *
 * A record with fewer or more raises no diagnostic (§6.1, D-4); the deviation is counted in
 * `summary.unrecognised` and the extra elements stay visible in the record's `raw`.
 */
const INDEXINFO_DOCUMENTED_ELEMENTS = 4;

/**
 * `indexes` answers for entities only: a `[View]` and a `[Subtype]` store no index data, so an exact
 * match on either is `ineligible` rather than a document with no records (§8.2).
 */
export const INDEXES_SELECTION_POLICY: SelectionPolicy = Object.freeze({
  eligibleKinds: ['Entity'] as readonly ObjectKind[],
});

/**
 * What the operand selected, in this command's arms.
 *
 * `all` is whole-diagram scope: no operand was given, and every entity is listed. `none`,
 * `ambiguous` and `ineligible` are answers the command layer turns into its own exit code and
 * stderr line (§9.2, WU-5); this module never decides either. `ineligible` carries the matched
 * section and kind so that wording can name what cannot have indexes.
 */
export type IndexesSelection =
  | { readonly kind: 'all' }
  | { readonly kind: 'selected'; readonly identity: ObjectIdentity }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous'; readonly sectionIndexes: readonly number[] }
  | { readonly kind: 'ineligible'; readonly sectionIndex: number; readonly objectKind: ObjectKind };

/**
 * The one entity whose decoded `PName` equals `name`, or why there is not exactly one.
 *
 * The walk is `view/selection.ts`'s: exact, decoded and case-sensitive, with zero matches and more
 * than one match answered before the eligibility question (§5.2). `name === null` is whole-diagram
 * scope and consults no identity at all.
 */
export function selectIndexesEntity(
  identities: readonly ObjectIdentity[],
  name: string | null,
): IndexesSelection {
  if (name === null) return { kind: 'all' };

  const selection = selectObject(identities, name, INDEXES_SELECTION_POLICY);
  switch (selection.kind) {
    case 'selected':
      return { kind: 'selected', identity: selection.identity };
    case 'none':
      return { kind: 'none' };
    case 'ambiguous':
      return { kind: 'ambiguous', sectionIndexes: selection.sectionIndexes };
    case 'ineligible':
      return {
        kind: 'ineligible',
        sectionIndex: selection.identity.sectionIndex,
        objectKind: selection.identity.kind,
      };
  }
}

/**
 * The identity a builder lists, with the operand echoed beside it.
 *
 * The command layer resolves the operand with `selectIndexesEntity()` and passes only the selected
 * arm here; the operand is argv text, never file text, and is echoed as it was written (§8.2).
 */
export interface IndexesSelectionContext {
  readonly name: string;
  readonly identity: ObjectIdentity;
}

/** The per-kind object counters, which also give each object its `schema.objects` position. */
interface ObjectTally {
  entity: number;
  view: number;
  subtype: number;
}

/**
 * Count one object section and return its position in `schema.objects` (§8.2).
 *
 * The position is taken before the increment and includes every kind, so a view or a subtype
 * declared earlier is one of the gaps a later entity's `objectIndex` skips: positions are the join
 * key back to the inspect envelope and are never renumbered.
 */
function placeObject(tally: ObjectTally, kind: 'Entity' | 'View' | 'Subtype'): number {
  const objectIndex = tally.entity + tally.view + tally.subtype;
  switch (kind) {
    case 'Entity':
      tally.entity += 1;
      break;
    case 'View':
      tally.view += 1;
      break;
    case 'Subtype':
      tally.subtype += 1;
      break;
    default:
      return assertNever(kind, 'object kind');
  }
  return objectIndex;
}

/**
 * A value the type system says cannot exist.
 *
 * The switches here are exhaustive over the projected unions, so a new arm becomes a compile error
 * rather than a silent fallback; this is the run-time half, for a value that reached here through an
 * untyped boundary. It is a defect and throws, like the status/nulls checks below.
 */
function assertNever(value: never, what: string): never {
  throw new TypeError(`unexpected ${what}: ${String(value)}`);
}

/** The four positions of a span, copied member by member into a new object (§8.2). */
function copySpan(span: JsonSpan): JsonSpan {
  return {
    sectionIndex: span.sectionIndex,
    startLine: span.startLine,
    endLine: span.endLine,
    keyLine: span.keyLine,
  };
}

/** The last declared text of one key, decoded, or `null` (the rule `tables` and `inspect` follow). */
function declaredText(section: ClassifiedSection, key: string): string | null {
  let value: string | null = null;
  for (const entry of section.entries) {
    if (entry.kind !== 'parsed') continue;
    const { occurrence } = entry;
    if (occurrence.spec.key !== key) continue;
    const decoded = occurrence.decoded;
    if (!decoded.ok) {
      value = null;
      continue;
    }
    const decodedValue = decoded.value.value;
    value = typeof decodedValue === 'string' ? decodedValue : null;
  }
  return value;
}

/** The `PName` lines of a section, in file order: more than one is a duplicate key. */
function pnameSpans(section: ClassifiedSection): Span[] {
  return section.entries.flatMap((entry) =>
    entry.kind === 'parsed' &&
    entry.occurrence.spec.key === 'PName' &&
    entry.occurrence.span !== null
      ? [entry.occurrence.span]
      : [],
  );
}

/** The header line as a one-line span; `ClassifiedSection.span.keyLine` is the header. */
function headerSpan(section: ClassifiedSection): Span {
  return {
    sectionIndex: section.index,
    startLine: section.span.keyLine,
    endLine: section.span.keyLine,
    keyLine: section.span.keyLine,
  };
}

/** The line an entity's span reports on: its last `PName` line, else its header (§8.2). */
function entitySpan(section: ClassifiedSection): Span {
  return pnameSpans(section).at(-1) ?? headerSpan(section);
}

/**
 * A section's decoded index records, which every classified section kind carries (§10.1).
 *
 * The decoder builds one `SectionDecoding` per classified section — object or not — so `indexes`
 * being absent is a contract violation of this tool, never a property of the file. It throws before
 * any byte is written, and it throws for **every** kind rather than for the entities a projection
 * happens to list: a check that only covered the listed rows would let a missing member on a view, a
 * manager or an entity the selection dropped become a silently empty or silently absent answer.
 *
 * The switch is exhaustive over `SectionKind`, so a new kind is a compile error rather than a silent
 * `default`. A value outside the union (an untyped boundary) throws instead of being skipped, and
 * `unknown` is an ordinary kind here: its keys stay `unsupported` evidence, which this guard does not
 * touch. Empty `canonical`/`legacy`/`legacyOptions` arrays are legal — a section may declare no
 * index record at all.
 */
function requireSectionIndexes(section: ClassifiedSection): DecodedIndexes {
  switch (section.kind) {
    case 'Manager':
    case 'Entity':
    case 'Relation':
    case 'View':
    case 'Subtype':
    case 'Shape':
    case 'Line':
    case 'Comment':
    case 'unknown':
      break;
    default:
      return assertNever(section.kind, `section kind of section ${String(section.index)}`);
  }

  const records: DecodedIndexes | undefined = section.decoded.indexes;
  if (records === undefined) {
    throw new Error(
      `indexes envelope: decoded indexes for section ${String(section.index)} is missing from the classification`,
    );
  }
  return records;
}

/**
 * Count what the listed entities declare (§8.4).
 *
 * Every number is derived from a record this document already publishes — its `shape`, its claimed
 * `uniqueness`, its `elementsSeen` — so the summary cannot disagree with the rows above it. The
 * arithmetic a test can re-derive from the file: `withRecords + withoutRecords === entities`,
 * `records.canonical + records.legacy + records.legacyOptions` equals the sum of the three array
 * lengths over the listed entities, and `unrecognised.records` is the size of the union of the four
 * non-exclusive categories, never their sum.
 */
function summarise(entities: readonly JsonIndexesEntity[]): JsonIndexesSummary {
  let withRecords = 0;
  let withBothSources = 0;
  let canonical = 0;
  let legacy = 0;
  let legacyOptions = 0;
  let records = 0;
  let uniquenessUnknown = 0;
  let legacyUnrecognised = 0;
  let shortIndexInfo = 0;
  let longIndexInfo = 0;

  for (const entity of entities) {
    const indexes = entity.indexes;
    const canonicalRecords = indexes.canonical;
    const legacyRecords = indexes.legacy;
    const optionRecords = indexes.legacyOptions;
    canonical += canonicalRecords.length;
    legacy += legacyRecords.length;
    legacyOptions += optionRecords.length;

    if (canonicalRecords.length + legacyRecords.length + optionRecords.length > 0) withRecords += 1;
    // At least one canonical `IndexInfo` and at least one legacy-spelling record; an `IndexOption`
    // alone is the legacy side, and the value says nothing about equivalence (§6.3, §8.4).
    if (canonicalRecords.length > 0 && legacyRecords.length + optionRecords.length > 0) {
      withBothSources += 1;
    }

    for (const record of canonicalRecords) {
      const short = record.elementsSeen < INDEXINFO_DOCUMENTED_ELEMENTS;
      const long = record.elementsSeen > INDEXINFO_DOCUMENTED_ELEMENTS;
      const unknown = record.uniqueness === null;
      if (short) shortIndexInfo += 1;
      if (long) longIndexInfo += 1;
      if (unknown) uniquenessUnknown += 1;
      // The four categories are not exclusive; the union counts this record once.
      if (short || long || unknown) records += 1;
    }

    for (const record of legacyRecords) {
      // An unrecognised payload claims no field at all, so its uniqueness is not "unknown"; it is
      // counted in `legacyUnrecognised` only (§8.4). `IndexOption` records are never unrecognised.
      const unclaimed = record.shape === 'unrecognised';
      const unknown = record.shape === 'observed' && record.uniqueness === null;
      if (unclaimed) legacyUnrecognised += 1;
      if (unknown) uniquenessUnknown += 1;
      if (unclaimed || unknown) records += 1;
    }
  }

  return {
    entities: entities.length,
    withRecords,
    withoutRecords: entities.length - withRecords,
    withBothSources,
    records: { canonical, legacy, legacyOptions },
    unrecognised: { records, uniquenessUnknown, legacyUnrecognised, shortIndexInfo, longIndexInfo },
  };
}

/**
 * The section a selected document may list, or an internal error (§8.2, §5.2).
 *
 * The projection did not perform the selection — `selectIndexesEntity()` did, for the command
 * layer — so this is the consistency check it can still make about the answer it was handed. All
 * five conditions must hold, and each failure is a defect in the call rather than a finding about
 * the file: no document is produced, and nothing is degraded into an empty selection.
 *
 * 1. `indexes` answers for entities only: a `[View]` or a `[Subtype]` identity is never an answer.
 * 2. The identity names a section this document actually has, and that section is an `[Entity]`.
 * 3. The operand and the identity are one answer — a name that did not match cannot list anything.
 * 4. The section's own final `PName` is the identity's name: `PName` is last-wins (§4.2), so an
 *    identity built from an earlier declaration, or from another document, cannot be listed.
 * 5. A section whose final `PName` is missing or uninterpretable is never a selected arm. Such an
 *    entity can be displayed by whole-diagram scope (`pname: null`) but has no identity to select,
 *    so accepting one here would invent the match the walk refused to make.
 *
 * A declared empty `PName` is a name and stays selectable by the empty operand; nothing is
 * normalised, no case is folded, and no message repeats file text (an internal error reaches stderr).
 */
function requireSelectedEntity(
  sections: readonly ClassifiedSection[],
  selection: IndexesSelectionContext,
): void {
  const { identity, name } = selection;

  if (identity.kind !== 'Entity') {
    throw new TypeError(`indexes envelope: a ${identity.kind} has no index record`);
  }

  const section = sections.find((candidate) => candidate.index === identity.sectionIndex);
  if (section === undefined) {
    throw new Error(
      `indexes envelope: section ${String(identity.sectionIndex)} is missing from the classification`,
    );
  }
  if (section.kind !== 'Entity') {
    throw new TypeError(
      `indexes envelope: section ${String(section.index)} is a ${section.kind}, not an Entity`,
    );
  }

  if (identity.pname !== name) {
    throw new Error(
      `indexes envelope: the operand for section ${String(section.index)} does not match the identity's name`,
    );
  }

  const declared = declaredText(section, 'PName');
  if (declared === null) {
    throw new Error(
      `indexes envelope: section ${String(section.index)} declares no usable PName to select`,
    );
  }
  if (declared !== identity.pname) {
    throw new Error(
      `indexes envelope: the identity for section ${String(section.index)} is not the name the section declares`,
    );
  }
}

/**
 * Build the indexes document from the stage results and their integration (§8.1–§8.5).
 *
 * One pass over `classification.sections` replaces the inspect envelope: an `[Entity]` becomes one
 * row in file order, and a `View` or `Subtype` is counted and cited by position instead of listed
 * (§8.2). An entity that declares no record is still a row, with three empty arrays, so "none
 * declared" is an answer and not an absence.
 *
 * The shared members come from `sharedEnvelopeMembers()`, the function the inspect envelope uses
 * too, over the same input and the same `Integration`: the two commands cannot state a different
 * `source`, `limits`, `unsupported`, `diagnostics` or `completeness` for the same bytes, and neither
 * document is built from the other. No diagnostic is added, removed or reworded here — `S_LEGACY_KEY`
 * and `V_INDEX_LEGACY_ONLY` are relayed as the pipeline produced them (§9.1).
 *
 * `status` decides the arm and a contradiction throws before any byte is produced: `failed` requires
 * a null `source` and `completeness`, `ok`/`degraded` requires both non-null (§8.5).
 */
export function buildIndexesEnvelope(
  input: IntegrationInput,
  integration: Integration,
  context: {
    readonly path: string;
    readonly limits?: Limits;
    /** The selected entity, or `null` for whole-diagram scope. A failed read uses neither. */
    readonly selection?: IndexesSelectionContext | null;
  },
): JsonIndexesEnvelope {
  const shared = sharedEnvelopeMembers(input, integration, context);
  const selection = context.selection ?? null;

  if (integration.status === 'failed') {
    // `source`, `result` and `completeness` are null exactly on this arm; a contradiction is a defect.
    if (shared.source !== null || shared.completeness !== null) {
      throw new TypeError('a failed envelope must have null source, result and completeness');
    }
    return {
      contractVersion: CONTRACT_VERSION,
      tool: { name: TOOL_NAME, version: TOOL_VERSION },
      command: INDEXES_COMMAND,
      status: 'failed',
      source: null,
      limits: shared.limits,
      result: null,
      unsupported: shared.unsupported,
      diagnostics: shared.diagnostics,
      completeness: null,
    };
  }

  if (!isLoadedInput(input) || shared.source === null || shared.completeness === null) {
    throw new TypeError(
      `an ${integration.status} envelope must have non-null source and completeness`,
    );
  }

  const sections = input.classification.sections;

  // Fail closed before anything is filtered or listed: every classified section — a listed entity, an
  // entity a selection drops, a view, a subtype, a manager, a relation, an unmodelled section — must
  // carry the decoder's index records (§10.1). A per-row check would cover only what this document
  // happens to show, so a missing member elsewhere would never be noticed by the command.
  for (const section of sections) requireSectionIndexes(section);
  if (selection !== null) requireSelectedEntity(sections, selection);

  const tally: ObjectTally = { entity: 0, view: 0, subtype: 0 };
  const entities: JsonIndexesEntity[] = [];

  for (const section of sections) {
    switch (section.kind) {
      case 'Entity': {
        const objectIndex = placeObject(tally, 'Entity');
        if (selection !== null && selection.identity.sectionIndex !== section.index) break;
        entities.push({
          objectIndex,
          sectionIndex: section.index,
          span: copySpan(entitySpan(section)),
          pname: declaredText(section, 'PName'),
          lname: declaredText(section, 'LName'),
          indexes: jsonIndexes(requireSectionIndexes(section)),
        });
        break;
      }
      case 'View':
        // Counted and cited by position; a view stores no index data, so it is never listed.
        placeObject(tally, 'View');
        break;
      case 'Subtype':
        placeObject(tally, 'Subtype');
        break;
      default:
        // `[Manager]`, relations and the unmodelled section kinds are not objects.
        break;
    }
  }

  if (selection !== null) {
    // (2) of `requireSelectedEntity()`: the document lists exactly the section the identity names.
    const listed = entities.at(0);
    if (
      entities.length !== 1 ||
      listed === undefined ||
      listed.sectionIndex !== selection.identity.sectionIndex
    ) {
      throw new TypeError(
        'indexes envelope: a selected document must list exactly the selected section',
      );
    }
  }

  const objects: JsonIndexesObjects = {
    entity: tally.entity,
    view: tally.view,
    subtype: tally.subtype,
  };

  const result: JsonIndexesResult = {
    selection:
      selection === null
        ? null
        : { name: selection.name, sectionIndex: selection.identity.sectionIndex },
    objects,
    entities,
    summary: summarise(entities),
  };

  return {
    contractVersion: CONTRACT_VERSION,
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    command: INDEXES_COMMAND,
    status: integration.status,
    source: shared.source,
    limits: shared.limits,
    result,
    unsupported: shared.unsupported,
    diagnostics: shared.diagnostics,
    completeness: shared.completeness,
  };
}
