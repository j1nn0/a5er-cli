/**
 * `admit(measure, budget)` — the admission gate (F4, U5-ADMIT1).
 *
 * Eight axes, and nothing about the pipeline: `src/pipeline.ts` is exercised by its own tests and
 * no `E_LIMIT_BUDGET` diagnostic, envelope or exit code is asserted here.
 *
 * 1. **defaults** — the ceilings this build applies are written out from the unit's specification
 *    (2²⁷, 2¹⁹, 2²², 2¹⁵ and the four pre-scan counts) and pinned exactly, so a silent change fails
 *    here rather than in a golden;
 *    the table and each profile object are also frozen at runtime, not only `as const`;
 * 2. **profiles** — `tables` carries no Σ`L²` member at all, so its absence is asserted structurally
 *    (`in`-checks, a forged extra member, and an observation that would be invalid if it were read)
 *    rather than through a comparison against `Number.MAX_SAFE_INTEGER`; the discriminant is also a
 *    runtime value, so an unknown, empty, mistyped or missing profile throws instead of becoming
 *    the `tables` arm;
 * 3. **the boundary is a comparison** — `observed <= ceiling` admits and `observed > ceiling` refuses,
 *    exactly at the ceiling too, on every counter of both profiles;
 * 4. **order** — on the envelope profile Σ`L²` is decided first, so a document over both reports the
 *    relation value proxy; on `tables` the composed bound is decided first, so a document over both
 *    reports the reason that profile already reported. Every observation a profile reads is proved
 *    comparable before the first comparison;
 * 5. **contract violations throw** — an observation that is not a non-negative safe integer and a
 *    ceiling that is not a positive safe integer raise `ResourceAdmissionError`, never a refusal, and
 *    nothing is clamped, rounded or saturated into a comparable number;
 * 6. **the error carries no input** — the message is fixed per fault, names only the counter, and
 *    repeats neither the observation nor the ceiling;
 * 7. **purity** — a deeply frozen measurement and budget are admitted, the inputs are not written to,
 *    and the same pair always gives the same answer;
 * 8. **the pre-scan shape** — `admitShape()` applies the same comparison and the same budget
 *    validation to the two figures `measureSourceShape()` counts before the scan, refusing `Field=`
 *    occurrences before content lines and proving both figures before comparing either.
 *
 * The expectations are derived from the specification and from hand-written numbers, never from the
 * module's own output, and no document is read or generated: a ceiling of `Number.MAX_SAFE_INTEGER`
 * and an observation one past it are decided without a file.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type {
  Admission,
  EnvelopeResourceBudget,
  IndexesResourceBudget,
  ResourceBudget,
  ResourceMeasure,
  TablesResourceBudget,
} from '../src/budget/index.js';
import {
  admit,
  admitShape,
  DEFAULT_RESOURCE_BUDGETS,
  ResourceAdmissionError,
  withResourceBudget,
} from '../src/budget/index.js';
import { createPipeline } from '../src/pipeline.js';
import type { SourceShape } from '../src/syntax/index.js';

/** Σ`L²` ceiling for `inspect`/`validate`: 2²⁷, from the unit's specification. */
const ENVELOPE_RELATION_CEILING = 134_217_728;
/** Composed-column ceiling for `inspect`/`validate`: 2¹⁹. */
const ENVELOPE_COMPOSED_CEILING = 524_288;
/** Composed-column ceiling for `tables`: 2²² — four times the envelope profile's, no Σ`L²` cap. */
const TABLES_COMPOSED_CEILING = 4_194_304;
/**
 * Retained relation-column ceiling for `tables`: 2¹⁵, the F4-D1 design's approved value.
 *
 * A column budget: one `Fields1`/`Fields2` value scores `1 + its literal commas`, so a long name
 * costs nothing extra and the whole committed corpus (at most 2 columns) sits far below it.
 */
const TABLES_RELATION_COLUMN_CEILING = 32_768;
/** `Field=` occurrences ceiling for `inspect`/`validate`: 200,000, from the U5-ADMIT2 spec. */
const ENVELOPE_ENTITY_FIELD_CEILING = 200_000;
/** Content-line ceiling for `inspect`/`validate`: 400,000. */
const ENVELOPE_CONTENT_CEILING = 400_000;
/** `Field=` occurrences ceiling for `tables`: 500,000 — the projection builds no envelope. */
const TABLES_ENTITY_FIELD_CEILING = 500_000;
/** Content-line ceiling for `tables`: 1,000,000. */
const TABLES_CONTENT_CEILING = 1_000_000;

const ENVELOPE_BUDGET: EnvelopeResourceBudget = {
  profile: 'envelope',
  relationValueLengthSquares: ENVELOPE_RELATION_CEILING,
  composedColumnsUpperBound: ENVELOPE_COMPOSED_CEILING,
  entityFieldOccurrences: ENVELOPE_ENTITY_FIELD_CEILING,
  contentLineOccurrences: ENVELOPE_CONTENT_CEILING,
};

const TABLES_BUDGET: TablesResourceBudget = {
  profile: 'tables',
  composedColumnsUpperBound: TABLES_COMPOSED_CEILING,
  relationColumnCountUpperBound: TABLES_RELATION_COLUMN_CEILING,
  entityFieldOccurrences: TABLES_ENTITY_FIELD_CEILING,
  contentLineOccurrences: TABLES_CONTENT_CEILING,
};
/**
 * Test-local `indexes` ceilings: explicit positive safe integers, never a shipped default and
 * never a `0`/negative sentinel (a sentinel cannot be constructed and a positive placeholder
 * would be a real ceiling, so none exists outside these literals).
 */
const INDEXES_COMPOSED_CEILING = 1_000;
const INDEXES_RELATION_COLUMN_CEILING = 2_000;
const INDEXES_ENTITY_FIELD_CEILING = 3_000;
const INDEXES_CONTENT_CEILING = 4_000;
const INDEXES_COLUMN_CEILING = 5_000;

/** Test-local `indexes` budget: the five `tables` members plus `indexColumnCountUpperBound`. */
const INDEXES_BUDGET: IndexesResourceBudget = {
  profile: 'indexes',
  composedColumnsUpperBound: INDEXES_COMPOSED_CEILING,
  relationColumnCountUpperBound: INDEXES_RELATION_COLUMN_CEILING,
  entityFieldOccurrences: INDEXES_ENTITY_FIELD_CEILING,
  contentLineOccurrences: INDEXES_CONTENT_CEILING,
  indexColumnCountUpperBound: INDEXES_COLUMN_CEILING,
};

/**
 * A measurement carrying the figures admission reads and nothing else.
 *
 * `admit()` consults `counters.relationValueLengthSquares` (envelope only),
 * `bounds.composedColumnsUpperBound.upperBound` and `counters.relationColumnCountUpperBound`
 * (`tables` and `indexes`) plus `counters.indexColumnCountUpperBound` (`indexes` only); the other
 * counters, the slot bound and the scan's `accounting` are not part of the decision. Building the
 * smallest record that answers those questions is what lets a boundary sit at
 * `Number.MAX_SAFE_INTEGER` without a document that large — the cast is the shortcut, not a
 * relaxation: `admit()` reads the same members.
 *
 * The relation- and index-column counts default to `0`, the value a document with no such value
 * has, so a case about another figure does not have to state them.
 */
function measureWith(
  relationValueLengthSquares: number,
  composedUpperBound: number,
  relationColumnCountUpperBound = 0,
  indexColumnCountUpperBound = 0,
): ResourceMeasure {
  return {
    counters: {
      relationValueLengthSquares,
      relationColumnCountUpperBound,
      indexColumnCountUpperBound,
    },
    bounds: { composedColumnsUpperBound: { upperBound: composedUpperBound } },
    accounting: {},
  } as unknown as ResourceMeasure;
}

/** The same measurement with its two levels of nesting frozen, for the purity axis. */
function frozenMeasure(
  relationValueLengthSquares: number,
  composedUpperBound: number,
  relationColumnCountUpperBound = 0,
  indexColumnCountUpperBound = 0,
): ResourceMeasure {
  return Object.freeze({
    counters: Object.freeze({
      relationValueLengthSquares,
      relationColumnCountUpperBound,
      indexColumnCountUpperBound,
    }),
    bounds: Object.freeze({
      composedColumnsUpperBound: Object.freeze({ upperBound: composedUpperBound }),
    }),
    accounting: Object.freeze({}),
  }) as unknown as ResourceMeasure;
}

/** The measurement fields a refusal repeats, in the details shape `E_LIMIT_BUDGET` uses. */
function refusalOf(
  relationValueLengthSquares: number,
  composedUpperBound: number,
  budget: ResourceBudget,
  relationColumnCountUpperBound = 0,
  indexColumnCountUpperBound = 0,
): Admission {
  return admit(
    measureWith(
      relationValueLengthSquares,
      composedUpperBound,
      relationColumnCountUpperBound,
      indexColumnCountUpperBound,
    ),
    budget,
  );
}

describe('admission — the defaults this build applies', () => {
  it('caps two figures on the envelope profile and two on tables', () => {
    expect(DEFAULT_RESOURCE_BUDGETS.envelope).toEqual(ENVELOPE_BUDGET);
    expect(DEFAULT_RESOURCE_BUDGETS.tables).toEqual(TABLES_BUDGET);
  });

  it('states the four post-scan ceilings as positive safe integers, each a power of two', () => {
    for (const [counter, value] of [
      [
        'envelope.relationValueLengthSquares',
        DEFAULT_RESOURCE_BUDGETS.envelope.relationValueLengthSquares,
      ],
      [
        'envelope.composedColumnsUpperBound',
        DEFAULT_RESOURCE_BUDGETS.envelope.composedColumnsUpperBound,
      ],
      [
        'tables.composedColumnsUpperBound',
        DEFAULT_RESOURCE_BUDGETS.tables.composedColumnsUpperBound,
      ],
      [
        'tables.relationColumnCountUpperBound',
        DEFAULT_RESOURCE_BUDGETS.tables.relationColumnCountUpperBound,
      ],
    ] as const) {
      expect(Number.isSafeInteger(value), counter).toBe(true);
      expect(value, counter).toBeGreaterThan(0);
      // A power of two is what the specification's figures are; a typo'd digit would not be one.
      expect(Math.log2(value), counter).toBe(Math.round(Math.log2(value)));
    }
    expect(ENVELOPE_RELATION_CEILING).toBe(2 ** 27);
    expect(ENVELOPE_COMPOSED_CEILING).toBe(2 ** 19);
    expect(TABLES_COMPOSED_CEILING).toBe(2 ** 22);
    expect(TABLES_RELATION_COLUMN_CEILING).toBe(2 ** 15);
  });

  it('states the four pre-scan ceilings as positive safe integers, at their approved values', () => {
    // Counts of lines a linear walk visits: round numbers, not powers of two, and pinned to the
    // U5-ADMIT2 specification's values so a silent edit fails here rather than in a golden.
    for (const [counter, value] of [
      ['envelope.entityFieldOccurrences', DEFAULT_RESOURCE_BUDGETS.envelope.entityFieldOccurrences],
      ['envelope.contentLineOccurrences', DEFAULT_RESOURCE_BUDGETS.envelope.contentLineOccurrences],
      ['tables.entityFieldOccurrences', DEFAULT_RESOURCE_BUDGETS.tables.entityFieldOccurrences],
      ['tables.contentLineOccurrences', DEFAULT_RESOURCE_BUDGETS.tables.contentLineOccurrences],
    ] as const) {
      expect(Number.isSafeInteger(value), counter).toBe(true);
      expect(value, counter).toBeGreaterThan(0);
    }
    expect(ENVELOPE_ENTITY_FIELD_CEILING).toBe(200_000);
    expect(ENVELOPE_CONTENT_CEILING).toBe(400_000);
    expect(TABLES_ENTITY_FIELD_CEILING).toBe(500_000);
    expect(TABLES_CONTENT_CEILING).toBe(1_000_000);
  });

  it('leaves ΣL² off the tables and indexes profiles structurally, not as a large ceiling', () => {
    expect('relationValueLengthSquares' in DEFAULT_RESOURCE_BUDGETS.tables).toBe(false);
    expect('relationValueLengthSquares' in DEFAULT_RESOURCE_BUDGETS.indexes).toBe(false);
    // Five keys for tables, six for indexes — the discriminant plus ceilings — and the envelope profile gained nothing.
    // The exact member sets are the contract this unit extends.
    expect('relationColumnCountUpperBound' in DEFAULT_RESOURCE_BUDGETS.envelope).toBe(false);
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS.tables).sort()).toEqual([
      'composedColumnsUpperBound',
      'contentLineOccurrences',
      'entityFieldOccurrences',
      'profile',
      'relationColumnCountUpperBound',
    ]);
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS.envelope).sort()).toEqual([
      'composedColumnsUpperBound',
      'contentLineOccurrences',
      'entityFieldOccurrences',
      'profile',
      'relationValueLengthSquares',
    ]);
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS.indexes).sort()).toEqual([
      'composedColumnsUpperBound',
      'contentLineOccurrences',
      'entityFieldOccurrences',
      'indexColumnCountUpperBound',
      'profile',
      'relationColumnCountUpperBound',
    ]);
    // The profile every default names is the one it is filed under.
    for (const profile of ['envelope', 'tables', 'indexes'] as const) {
      expect(DEFAULT_RESOURCE_BUDGETS[profile].profile).toBe(profile);
    }
  });
  it('is typed as exactly the three shipped profiles', () => {
    // Compile-time proof, checked by the build and typecheck gates: this resolves
    // only when the exported defaults type carries exactly envelope, tables and indexes, so
    // a fourth key on the object literal fails before any test runs.
    type Defaults = typeof DEFAULT_RESOURCE_BUDGETS;
    type Equal<X, Y> =
      (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
    const exact: Equal<keyof Defaults, 'envelope' | 'tables' | 'indexes'> = true;
    expect(exact).toBe(true);
  });

  it('is frozen at runtime, the table and each profile object alike', () => {
    // `as const` is a compile-time claim. The runtime claim is a freeze, so a process that has
    // loaded the module compares against the numbers this file states whatever a caller does.
    expect(Object.isFrozen(DEFAULT_RESOURCE_BUDGETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_RESOURCE_BUDGETS.envelope)).toBe(true);
    expect(Object.isFrozen(DEFAULT_RESOURCE_BUDGETS.tables)).toBe(true);
    expect(Object.isFrozen(DEFAULT_RESOURCE_BUDGETS.indexes)).toBe(true);
    expect(Object.isExtensible(DEFAULT_RESOURCE_BUDGETS)).toBe(false);
    expect(Object.isExtensible(DEFAULT_RESOURCE_BUDGETS.envelope)).toBe(false);
    expect(Object.isExtensible(DEFAULT_RESOURCE_BUDGETS.tables)).toBe(false);
    expect(Object.isExtensible(DEFAULT_RESOURCE_BUDGETS.indexes)).toBe(false);
  });

  it('cannot be mutated: a write or a delete throws and the numbers stay as they were', () => {
    // Module code is strict, so an assignment to a frozen property is a TypeError rather than a
    // silent no-op — the difference between a caller's ceiling and the shipped one is loud.
    const outer = DEFAULT_RESOURCE_BUDGETS as unknown as Record<string, unknown>;
    const envelope = DEFAULT_RESOURCE_BUDGETS.envelope as unknown as Record<string, unknown>;

    expect(() => {
      outer['envelope'] = { profile: 'envelope', relationValueLengthSquares: 1 };
    }).toThrow(TypeError);
    expect(() => {
      outer['relationships'] = { profile: 'tables', composedColumnsUpperBound: 1 };
    }).toThrow(TypeError);
    expect(() => {
      envelope['relationValueLengthSquares'] = 1;
    }).toThrow(TypeError);
    expect(() => {
      delete envelope['composedColumnsUpperBound'];
    }).toThrow(TypeError);

    // And after every attempt, the same numbers a decision would read.
    expect(DEFAULT_RESOURCE_BUDGETS.envelope).toEqual(ENVELOPE_BUDGET);
    expect(DEFAULT_RESOURCE_BUDGETS.tables).toEqual(TABLES_BUDGET);
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS).sort()).toEqual(['envelope', 'indexes', 'tables']);
  });
});

describe('admission — withResourceBudget', () => {
  it('returns the ceilings it was given, as a fresh object', () => {
    expect(withResourceBudget(ENVELOPE_BUDGET)).toEqual(ENVELOPE_BUDGET);
    expect(withResourceBudget(TABLES_BUDGET)).toEqual(TABLES_BUDGET);
    expect(withResourceBudget(ENVELOPE_BUDGET)).not.toBe(ENVELOPE_BUDGET);
    expect(withResourceBudget(TABLES_BUDGET)).not.toBe(TABLES_BUDGET);
  });

  it('accepts Number.MAX_SAFE_INTEGER and refuses everything past a valid setting', () => {
    const safe = { ...ENVELOPE_BUDGET, relationValueLengthSquares: Number.MAX_SAFE_INTEGER };
    const resolved = withResourceBudget(safe);
    if (resolved.profile !== 'envelope') throw new Error('the envelope profile was not kept');
    expect(resolved.relationValueLengthSquares).toBe(Number.MAX_SAFE_INTEGER);

    for (const invalid of [
      0,
      -1,
      -Number.MAX_SAFE_INTEGER,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      2 ** 53,
    ]) {
      expect(() =>
        withResourceBudget({ ...ENVELOPE_BUDGET, relationValueLengthSquares: invalid }),
      ).toThrow(ResourceAdmissionError);
      expect(() =>
        withResourceBudget({ ...TABLES_BUDGET, composedColumnsUpperBound: invalid }),
      ).toThrow(ResourceAdmissionError);
    }
  });

  it('refuses a ceiling whose type is not a number', () => {
    for (const invalid of ['10', null, undefined, true, {}, []]) {
      expect(() =>
        withResourceBudget({
          profile: 'tables',
          composedColumnsUpperBound: invalid,
          entityFieldOccurrences: 1,
          contentLineOccurrences: 1,
        } as unknown as ResourceBudget),
      ).toThrow(ResourceAdmissionError);
      // The two pre-scan ceilings are checked by the same rule as the post-scan ones.
      for (const member of ['entityFieldOccurrences', 'contentLineOccurrences'] as const) {
        expect(() =>
          withResourceBudget({
            profile: 'tables',
            composedColumnsUpperBound: 1,
            entityFieldOccurrences: 1,
            contentLineOccurrences: 1,
            [member]: invalid,
          } as unknown as ResourceBudget),
        ).toThrow(ResourceAdmissionError);
      }
    }
  });

  it('drops a member the profile does not declare instead of carrying it into the decision', () => {
    // A forged ΣL² ceiling on a tables budget: 0 would be invalid if this profile had one, so the
    // fact that neither call throws is the proof that the member is never read.
    const forged = {
      profile: 'tables',
      composedColumnsUpperBound: 10,
      relationColumnCountUpperBound: 40,
      entityFieldOccurrences: 20,
      contentLineOccurrences: 30,
      relationValueLengthSquares: 0,
    } as unknown as ResourceBudget;

    const applied = withResourceBudget(forged);

    expect('relationValueLengthSquares' in applied).toBe(false);
    expect(applied).toEqual({
      profile: 'tables',
      composedColumnsUpperBound: 10,
      relationColumnCountUpperBound: 40,
      entityFieldOccurrences: 20,
      contentLineOccurrences: 30,
    });
  });
});
describe('admission — the indexes profile', () => {
  it('accepts indexes with exactly its six members, as a fresh object', () => {
    expect(Object.keys(INDEXES_BUDGET).sort()).toEqual(
      [
        'composedColumnsUpperBound',
        'contentLineOccurrences',
        'entityFieldOccurrences',
        'indexColumnCountUpperBound',
        'profile',
        'relationColumnCountUpperBound',
      ].sort(),
    );
    expect('relationValueLengthSquares' in INDEXES_BUDGET).toBe(false);

    expect(withResourceBudget(INDEXES_BUDGET)).toEqual(INDEXES_BUDGET);
    expect(withResourceBudget(INDEXES_BUDGET)).not.toBe(INDEXES_BUDGET);
  });

  it('is registered: the shipped defaults carry an indexes member', () => {
    expect('indexes' in DEFAULT_RESOURCE_BUDGETS).toBe(true);
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS).sort()).toEqual(['envelope', 'indexes', 'tables']);
  });

  it('matches the approved record canonical form (T-45c)', () => {
    const text = readFileSync(
      new URL('../docs/calibration/indexes-budget.json', import.meta.url),
      'utf8',
    );
    const record = JSON.parse(text) as { profile: string; ceilings: Record<string, unknown> };
    const expected = { profile: record.profile, ...record.ceilings };
    expect(Object.keys(DEFAULT_RESOURCE_BUDGETS).sort()).toEqual(['envelope', 'indexes', 'tables']);
    expect(DEFAULT_RESOURCE_BUDGETS.indexes).toEqual(expected);
  });

  it('accepts every profile this build applies, including indexes, and still rejects the bad ones', () => {
    expect(withResourceBudget(INDEXES_BUDGET)).toEqual(INDEXES_BUDGET);
    expect(withResourceBudget(ENVELOPE_BUDGET)).toEqual(ENVELOPE_BUDGET);
    expect(withResourceBudget(TABLES_BUDGET)).toEqual(TABLES_BUDGET);

    for (const profile of ['Envelope', 'TABLES', '', 'both', 0, null, undefined] as const) {
      expect(() =>
        withResourceBudget({ ...INDEXES_BUDGET, profile } as unknown as ResourceBudget),
      ).toThrow('admission: the budget names a profile this build does not apply');
    }
  });

  it('rejects an indexes budget with a missing member', () => {
    for (const member of [
      'composedColumnsUpperBound',
      'relationColumnCountUpperBound',
      'entityFieldOccurrences',
      'contentLineOccurrences',
      'indexColumnCountUpperBound',
    ] as const) {
      const { [member]: _dropped, ...rest } = INDEXES_BUDGET;
      expect(() => withResourceBudget(rest as unknown as ResourceBudget), member).toThrow(
        ResourceAdmissionError,
      );
    }
  });

  it('rejects an indexes budget carrying a member the profile does not declare', () => {
    // A forged ΣL² ceiling on an indexes budget is a construction-time fault: unlike envelope
    // and tables, the indexes arm requires exactly the six declared own keys.
    const forged = {
      ...INDEXES_BUDGET,
      relationValueLengthSquares: 0,
    } as unknown as ResourceBudget;

    let thrown: unknown = null;
    try {
      withResourceBudget(forged);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ResourceAdmissionError);
    expect((thrown as Error).message).toBe(
      'admission: the indexes budget carries members this build does not apply',
    );
    expect((thrown as Error).message).not.toContain('relationValueLengthSquares');
    expect((thrown as Error).message).not.toMatch(/\d/);
  });

  it('rejects an indexes budget carrying an unknown extra member', () => {
    const forged = {
      ...INDEXES_BUDGET,
      typoMember: 1,
    } as unknown as ResourceBudget;

    let thrown: unknown = null;
    try {
      withResourceBudget(forged);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ResourceAdmissionError);
    expect((thrown as Error).message).toBe(
      'admission: the indexes budget carries members this build does not apply',
    );
    expect((thrown as Error).message).not.toContain('typoMember');
    expect((thrown as Error).message).not.toMatch(/\d/);
  });

  it('rejects an indexes budget missing one declared member', () => {
    const { indexColumnCountUpperBound: _dropped, ...rest } = INDEXES_BUDGET;
    expect(() => withResourceBudget(rest as unknown as ResourceBudget)).toThrow(
      'admission: the indexes budget carries members this build does not apply',
    );
  });

  it('fails pipeline construction itself for a raw indexes budget with an extra member', () => {
    const forged = {
      ...INDEXES_BUDGET,
      typoMember: 1,
    } as unknown as ResourceBudget;
    expect(() => createPipeline(forged)).toThrow(ResourceAdmissionError);
    expect(() => createPipeline(forged)).toThrow(
      'admission: the indexes budget carries members this build does not apply',
    );
  });
  it('rejects own keys a joined-string comparison cannot see', () => {
    const expectedMessage =
      'admission: the indexes budget carries members this build does not apply';

    // A non-enumerable extra: invisible to Object.keys, present in the own keys.
    const nonEnumerable = { ...INDEXES_BUDGET };
    Object.defineProperty(nonEnumerable, 'hidden', { value: 1, enumerable: false });
    expect(() => withResourceBudget(nonEnumerable as unknown as ResourceBudget)).toThrow(
      expectedMessage,
    );
    expect(() => createPipeline(nonEnumerable as unknown as ResourceBudget)).toThrow(
      ResourceAdmissionError,
    );

    // A symbol extra: invisible to Object.keys, present in the own keys.
    const symbolic = { ...INDEXES_BUDGET, [Symbol('extra')]: 1 } as unknown as ResourceBudget;
    expect(() => withResourceBudget(symbolic)).toThrow(expectedMessage);

    // A comma-joined decoy key plus non-enumerable required keys: the joined text
    // matches the six-member expectation while seven own properties exist.
    const decoy: Record<string | symbol, unknown> = {};
    Object.defineProperty(
      decoy,
      [
        'composedColumnsUpperBound',
        'contentLineOccurrences',
        'entityFieldOccurrences',
        'indexColumnCountUpperBound',
        'profile',
        'relationColumnCountUpperBound',
      ].join(','),
      { value: 1, enumerable: true },
    );
    for (const member of [
      'profile',
      'composedColumnsUpperBound',
      'relationColumnCountUpperBound',
      'entityFieldOccurrences',
      'contentLineOccurrences',
      'indexColumnCountUpperBound',
    ] as const) {
      Object.defineProperty(decoy, member, { value: INDEXES_BUDGET[member], enumerable: false });
    }
    expect(() => withResourceBudget(decoy as unknown as ResourceBudget)).toThrow(expectedMessage);
  });

  it('rejects an indexes ceiling that is not a positive safe integer', () => {
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      for (const member of [
        'composedColumnsUpperBound',
        'relationColumnCountUpperBound',
        'entityFieldOccurrences',
        'contentLineOccurrences',
        'indexColumnCountUpperBound',
      ] as const) {
        expect(
          () => withResourceBudget({ ...INDEXES_BUDGET, [member]: invalid }),
          `${String(member)} = ${String(invalid)}`,
        ).toThrow(ResourceAdmissionError);
        expect(
          () => admit(measureWith(1, 1), { ...INDEXES_BUDGET, [member]: invalid }),
          `${String(member)} = ${String(invalid)}`,
        ).toThrow(ResourceAdmissionError);
      }
    }
  });

  it('refuses a non-number indexes ceiling without comparing', () => {
    for (const invalid of ['10', null, undefined, true, {}, []]) {
      for (const member of [
        'composedColumnsUpperBound',
        'relationColumnCountUpperBound',
        'entityFieldOccurrences',
        'contentLineOccurrences',
        'indexColumnCountUpperBound',
      ] as const) {
        expect(() =>
          withResourceBudget({ ...INDEXES_BUDGET, [member]: invalid } as unknown as ResourceBudget),
        ).toThrow(ResourceAdmissionError);
      }
    }
  });

  it('reports an indexes fault as a construction-time ResourceAdmissionError in fixed value-free text', () => {
    let thrown: unknown = null;
    try {
      withResourceBudget({ ...INDEXES_BUDGET, indexColumnCountUpperBound: 0 });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ResourceAdmissionError);
    expect(thrown).not.toBeInstanceOf(TypeError);
    expect((thrown as Error).name).toBe('ResourceAdmissionError');
    expect((thrown as Error).message).toBe(
      'admission: the indexColumnCountUpperBound ceiling is not a positive safe integer',
    );
    // The message carries no figure: a construction-time fault never becomes an `E_LIMIT_BUDGET`
    // refusal, which is the only path that repeats an observed figure and its ceiling.
    expect((thrown as Error).message).not.toMatch(/\d/);
  });

  it('throws for an unknown profile even when the shape carries indexes members', () => {
    const budget = {
      profile: 'Indexes',
      composedColumnsUpperBound: 1,
      relationColumnCountUpperBound: 1,
      entityFieldOccurrences: 1,
      contentLineOccurrences: 1,
      indexColumnCountUpperBound: 1,
    } as unknown as ResourceBudget;

    expect(() => withResourceBudget(budget)).toThrow(
      'admission: the budget names a profile this build does not apply',
    );
  });
});
describe('admission — the indexes post-scan gate', () => {
  const PERMISSIVE = 1_000_000;
  const indexesWith = (indexCeiling: number): IndexesResourceBudget => ({
    profile: 'indexes',
    composedColumnsUpperBound: PERMISSIVE,
    relationColumnCountUpperBound: PERMISSIVE,
    entityFieldOccurrences: PERMISSIVE,
    contentLineOccurrences: PERMISSIVE,
    indexColumnCountUpperBound: indexCeiling,
  });

  it('admits 0 and exactly at the ceiling', () => {
    expect(admit(measureWith(0, 0, 0, 0), indexesWith(1))).toEqual({ admitted: true });
    expect(admit(measureWith(0, 0, 0, 1), indexesWith(1))).toEqual({ admitted: true });
  });

  it('refuses observed greater than 1 at ceiling observed-minus-1 and admits at ceiling observed', () => {
    for (const observed of [2, 3, 5, 12]) {
      expect(admit(measureWith(0, 0, 0, observed), indexesWith(observed - 1))).toEqual({
        admitted: false,
        counter: 'indexColumnCountUpperBound',
        observed,
        ceiling: observed - 1,
      });
      expect(admit(measureWith(0, 0, 0, observed), indexesWith(observed))).toEqual({
        admitted: true,
      });
    }
  });

  it('states the index boundary in both directions', () => {
    const S = 1_000;
    for (const observed of [S - 1, S]) {
      expect(admit(measureWith(0, 0, 0, observed), indexesWith(S)), String(observed)).toEqual({
        admitted: true,
      });
    }
    expect(admit(measureWith(0, 0, 0, S + 1), indexesWith(S))).toEqual({
      admitted: false,
      counter: 'indexColumnCountUpperBound',
      observed: S + 1,
      ceiling: S,
    });
    expect(admit(measureWith(0, 0, 0, S), indexesWith(S - 1))).toEqual({
      admitted: false,
      counter: 'indexColumnCountUpperBound',
      observed: S,
      ceiling: S - 1,
    });
  });

  it('decides composed, then relation, then index', () => {
    const overComposed = {
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: INDEXES_COMPOSED_CEILING + 1,
      ceiling: INDEXES_COMPOSED_CEILING,
    };
    const overRelation = {
      admitted: false,
      counter: 'relationColumnCountUpperBound',
      observed: INDEXES_RELATION_COLUMN_CEILING + 1,
      ceiling: INDEXES_RELATION_COLUMN_CEILING,
    };
    const overIndex = {
      admitted: false,
      counter: 'indexColumnCountUpperBound',
      observed: INDEXES_COLUMN_CEILING + 1,
      ceiling: INDEXES_COLUMN_CEILING,
    };

    expect(
      refusalOf(
        0,
        INDEXES_COMPOSED_CEILING + 1,
        INDEXES_BUDGET,
        INDEXES_RELATION_COLUMN_CEILING + 1,
        INDEXES_COLUMN_CEILING + 1,
      ),
    ).toEqual(overComposed);
    expect(
      refusalOf(
        0,
        INDEXES_COMPOSED_CEILING + 1,
        INDEXES_BUDGET,
        INDEXES_RELATION_COLUMN_CEILING + 1,
        INDEXES_COLUMN_CEILING,
      ),
    ).toEqual(overComposed);
    expect(
      refusalOf(
        0,
        INDEXES_COMPOSED_CEILING,
        INDEXES_BUDGET,
        INDEXES_RELATION_COLUMN_CEILING + 1,
        INDEXES_COLUMN_CEILING + 1,
      ),
    ).toEqual(overRelation);
    expect(
      refusalOf(
        0,
        INDEXES_COMPOSED_CEILING,
        INDEXES_BUDGET,
        INDEXES_RELATION_COLUMN_CEILING,
        INDEXES_COLUMN_CEILING + 1,
      ),
    ).toEqual(overIndex);
    expect(
      refusalOf(
        0,
        INDEXES_COMPOSED_CEILING,
        INDEXES_BUDGET,
        INDEXES_RELATION_COLUMN_CEILING,
        INDEXES_COLUMN_CEILING,
      ),
    ).toEqual({ admitted: true });
  });

  it('proves all three indexes observations before the first comparison', () => {
    expect(() => refusalOf(0, INDEXES_COMPOSED_CEILING + 1, INDEXES_BUDGET, Number.NaN, 0)).toThrow(
      'admission: relationColumnCountUpperBound is not a non-negative safe integer',
    );
    expect(() => refusalOf(0, INDEXES_COMPOSED_CEILING + 1, INDEXES_BUDGET, 0, Number.NaN)).toThrow(
      'admission: indexColumnCountUpperBound is not a non-negative safe integer',
    );
    expect(() =>
      refusalOf(
        0,
        INDEXES_COMPOSED_CEILING,
        INDEXES_BUDGET,
        INDEXES_RELATION_COLUMN_CEILING + 1,
        Number.NaN,
      ),
    ).toThrow('admission: indexColumnCountUpperBound is not a non-negative safe integer');
  });

  it('never reads squares on indexes, and never reads the index count on envelope or tables', () => {
    expect(admit(measureWith(Number.NaN, 0, 0, 0), INDEXES_BUDGET)).toEqual({ admitted: true });
    expect(admit(measureWith(0, 0, 0, Number.NaN), ENVELOPE_BUDGET)).toEqual({ admitted: true });
    expect(admit(measureWith(0, 0, 0, Number.NaN), TABLES_BUDGET)).toEqual({ admitted: true });
    expect(admit(measureWith(0, 0, Number.NaN, 0), ENVELOPE_BUDGET)).toEqual({ admitted: true });
  });

  it('rejects an invalid index observation without refusing', () => {
    for (const invalid of [
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      2 ** 53,
    ]) {
      expect(() => admit(measureWith(0, 0, 0, invalid), INDEXES_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
    }
    for (const invalid of ['10', null, undefined, true, {}, []]) {
      const measurement = {
        counters: {
          relationValueLengthSquares: 0,
          relationColumnCountUpperBound: 0,
          indexColumnCountUpperBound: invalid,
        },
        bounds: { composedColumnsUpperBound: { upperBound: 0 } },
        accounting: {},
      } as unknown as ResourceMeasure;
      expect(() => admit(measurement, INDEXES_BUDGET)).toThrow(ResourceAdmissionError);
    }
    const missing = {
      counters: { relationValueLengthSquares: 0, relationColumnCountUpperBound: 0 },
      bounds: { composedColumnsUpperBound: { upperBound: 0 } },
      accounting: {},
    } as unknown as ResourceMeasure;
    expect(() => admit(missing, INDEXES_BUDGET)).toThrow(ResourceAdmissionError);
  });
});
describe('admission — the profile is a runtime value, not only a type', () => {
  it('accepts exactly the two profiles this build applies', () => {
    expect(withResourceBudget(ENVELOPE_BUDGET)).toEqual(ENVELOPE_BUDGET);
    expect(withResourceBudget(TABLES_BUDGET)).toEqual(TABLES_BUDGET);
    expect(admit(measureWith(1, 1), ENVELOPE_BUDGET)).toEqual({ admitted: true });
    expect(admit(measureWith(1, 1), TABLES_BUDGET)).toEqual({ admitted: true });
  });

  it('throws for an unknown, empty, differently cased or non-string profile', () => {
    // Each of these would have been *admitted as `tables`* by an `if (profile === 'envelope') …
    // else` discriminant, so each one is asserted to throw rather than to be decided.
    const profiles: unknown[] = [
      'Envelope',
      'TABLES',
      'ENVELOPE',
      'envelope ',
      'tables\n',
      '',
      'relationships',
      'both',
      0,
      1,
      true,
      null,
      undefined,
      {},
      [],
    ];

    for (const profile of profiles) {
      const budget = {
        profile,
        relationValueLengthSquares: 10,
        composedColumnsUpperBound: 10,
      } as unknown as ResourceBudget;

      expect(() => withResourceBudget(budget), String(profile)).toThrow(ResourceAdmissionError);
      expect(() => admit(measureWith(1, 1), budget), String(profile)).toThrow(
        ResourceAdmissionError,
      );
    }
  });

  it('throws for a budget with no profile member at all, and for a non-object', () => {
    for (const budget of [
      {},
      { composedColumnsUpperBound: 10 },
      { relationValueLengthSquares: 10, composedColumnsUpperBound: 10 },
      null,
      undefined,
      'tables',
      0,
      true,
      [],
    ]) {
      expect(() => withResourceBudget(budget as unknown as ResourceBudget)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admit(measureWith(1, 1), budget as unknown as ResourceBudget)).toThrow(
        ResourceAdmissionError,
      );
    }
  });

  it('states the profile fault in fixed text that repeats no value', () => {
    const message = 'admission: the budget names a profile this build does not apply';
    const budget = {
      profile: 'Envelope',
      composedColumnsUpperBound: 10,
    } as unknown as ResourceBudget;

    let thrown: unknown;
    try {
      withResourceBudget(budget);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ResourceAdmissionError);
    expect(thrown).not.toBeInstanceOf(TypeError);
    expect((thrown as Error).message).toBe(message);
    expect((thrown as Error).name).toBe('ResourceAdmissionError');
    expect(message).not.toContain('Envelope');
    expect(message).not.toMatch(/\d/);
  });
});

describe('admission — the envelope profile', () => {
  it('admits ΣL² exactly at the ceiling and refuses one more', () => {
    expect(refusalOf(ENVELOPE_RELATION_CEILING, 0, ENVELOPE_BUDGET)).toEqual({ admitted: true });
    expect(refusalOf(ENVELOPE_RELATION_CEILING + 1, 0, ENVELOPE_BUDGET)).toEqual({
      admitted: false,
      counter: 'relationValueLengthSquares',
      observed: ENVELOPE_RELATION_CEILING + 1,
      ceiling: ENVELOPE_RELATION_CEILING,
    });
  });

  it('admits the composed bound exactly at the ceiling and refuses one more', () => {
    expect(refusalOf(0, ENVELOPE_COMPOSED_CEILING, ENVELOPE_BUDGET)).toEqual({ admitted: true });
    expect(refusalOf(0, ENVELOPE_COMPOSED_CEILING + 1, ENVELOPE_BUDGET)).toEqual({
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: ENVELOPE_COMPOSED_CEILING + 1,
      ceiling: ENVELOPE_COMPOSED_CEILING,
    });
  });

  it('decides ΣL² first when both figures are past their ceilings', () => {
    expect(
      refusalOf(ENVELOPE_RELATION_CEILING + 1, ENVELOPE_COMPOSED_CEILING + 1, ENVELOPE_BUDGET),
    ).toEqual({
      admitted: false,
      counter: 'relationValueLengthSquares',
      observed: ENVELOPE_RELATION_CEILING + 1,
      ceiling: ENVELOPE_RELATION_CEILING,
    });
  });

  it('admits a measurement that is under both, and reports nothing but the decision', () => {
    const admission = admit(
      measureWith(ENVELOPE_RELATION_CEILING - 1, ENVELOPE_COMPOSED_CEILING - 1),
      ENVELOPE_BUDGET,
    );

    expect(admission).toEqual({ admitted: true });
    expect(Object.keys(admission)).toEqual(['admitted']);
  });

  it('orders ΣL² before the composed bound on every combination of the two', () => {
    const overRelationValues = {
      admitted: false,
      counter: 'relationValueLengthSquares',
      observed: ENVELOPE_RELATION_CEILING + 1,
      ceiling: ENVELOPE_RELATION_CEILING,
    };
    const overComposed = {
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: ENVELOPE_COMPOSED_CEILING + 1,
      ceiling: ENVELOPE_COMPOSED_CEILING,
    };

    // ΣL² over, composed within: the relation value proxy.
    expect(
      refusalOf(ENVELOPE_RELATION_CEILING + 1, ENVELOPE_COMPOSED_CEILING, ENVELOPE_BUDGET),
    ).toEqual(overRelationValues);
    // ΣL² within, composed over: the composition bound.
    expect(
      refusalOf(ENVELOPE_RELATION_CEILING, ENVELOPE_COMPOSED_CEILING + 1, ENVELOPE_BUDGET),
    ).toEqual(overComposed);
    // Both over: the first counter in this profile's order, never the second.
    expect(
      refusalOf(ENVELOPE_RELATION_CEILING + 1, ENVELOPE_COMPOSED_CEILING + 1, ENVELOPE_BUDGET),
    ).toEqual(overRelationValues);
  });
});

describe('admission — the tables profile', () => {
  it('admits the composed bound exactly at its own ceiling and refuses one more', () => {
    expect(refusalOf(0, TABLES_COMPOSED_CEILING, TABLES_BUDGET)).toEqual({ admitted: true });
    expect(refusalOf(0, TABLES_COMPOSED_CEILING + 1, TABLES_BUDGET)).toEqual({
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: TABLES_COMPOSED_CEILING + 1,
      ceiling: TABLES_COMPOSED_CEILING,
    });
    // The envelope profile's ceiling is not this one: a figure between the two is refused here.
    expect(refusalOf(0, ENVELOPE_COMPOSED_CEILING + 1, TABLES_BUDGET).admitted).toBe(true);
  });

  it('never reads ΣL²: a value that is the envelope ceiling plus one is admitted', () => {
    expect(refusalOf(ENVELOPE_RELATION_CEILING + 1, 0, TABLES_BUDGET)).toEqual({ admitted: true });
    expect(refusalOf(Number.MAX_SAFE_INTEGER, 0, TABLES_BUDGET)).toEqual({ admitted: true });
    // And an observation that would be a contract violation if it were read is not read either:
    expect(refusalOf(Number.NaN, 0, TABLES_BUDGET)).toEqual({ admitted: true });
  });

  it('decides the relation-column count exactly at its own ceiling and refuses one more', () => {
    expect(refusalOf(0, 0, TABLES_BUDGET, TABLES_RELATION_COLUMN_CEILING)).toEqual({
      admitted: true,
    });
    expect(refusalOf(0, 0, TABLES_BUDGET, TABLES_RELATION_COLUMN_CEILING + 1)).toEqual({
      admitted: false,
      counter: 'relationColumnCountUpperBound',
      observed: TABLES_RELATION_COLUMN_CEILING + 1,
      ceiling: TABLES_RELATION_COLUMN_CEILING,
    });
  });

  it('states the relation-column boundary in both directions', () => {
    // Both directions are needed: a comparison with the wrong operator, or against the wrong member,
    // can pass one of them alone. Here the varied parameter is the observation, then the ceiling.
    const S = 1_000;
    const withCeiling = (ceiling: number): TablesResourceBudget => ({
      ...TABLES_BUDGET,
      relationColumnCountUpperBound: ceiling,
    });

    for (const observed of [S - 1, S]) {
      expect(refusalOf(0, 0, withCeiling(S), observed), String(observed)).toEqual({
        admitted: true,
      });
    }
    expect(refusalOf(0, 0, withCeiling(S), S + 1)).toEqual({
      admitted: false,
      counter: 'relationColumnCountUpperBound',
      observed: S + 1,
      ceiling: S,
    });

    expect(refusalOf(0, 0, withCeiling(S - 1), S)).toEqual({
      admitted: false,
      counter: 'relationColumnCountUpperBound',
      observed: S,
      ceiling: S - 1,
    });
    for (const ceiling of [S, S + 1]) {
      expect(refusalOf(0, 0, withCeiling(ceiling), S), String(ceiling)).toEqual({
        admitted: true,
      });
    }
  });

  it('decides the composed bound before the relation-column count', () => {
    // The order is what keeps today's refusal reason: a document over both reports the composed
    // bound, exactly as it did before this counter existed.
    const overComposed = {
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: TABLES_COMPOSED_CEILING + 1,
      ceiling: TABLES_COMPOSED_CEILING,
    };
    const overColumns = {
      admitted: false,
      counter: 'relationColumnCountUpperBound',
      observed: TABLES_RELATION_COLUMN_CEILING + 1,
      ceiling: TABLES_RELATION_COLUMN_CEILING,
    };

    expect(
      refusalOf(0, TABLES_COMPOSED_CEILING + 1, TABLES_BUDGET, TABLES_RELATION_COLUMN_CEILING + 1),
    ).toEqual(overComposed);
    expect(
      refusalOf(0, TABLES_COMPOSED_CEILING + 1, TABLES_BUDGET, TABLES_RELATION_COLUMN_CEILING),
    ).toEqual(overComposed);
    expect(
      refusalOf(0, TABLES_COMPOSED_CEILING, TABLES_BUDGET, TABLES_RELATION_COLUMN_CEILING + 1),
    ).toEqual(overColumns);
    expect(
      refusalOf(0, TABLES_COMPOSED_CEILING, TABLES_BUDGET, TABLES_RELATION_COLUMN_CEILING),
    ).toEqual({ admitted: true });
  });

  it('never reads the relation-column count on the envelope profile', () => {
    // Profile separation is behavioural, not only structural: a value that would be a contract
    // violation on `tables` changes nothing here because the envelope branch never reads it.
    expect(refusalOf(0, 0, ENVELOPE_BUDGET, Number.NaN)).toEqual({ admitted: true });
  });
});

describe('admission — contract violations throw, they never become a refusal', () => {
  it('proves both envelope observations before it compares either of them', () => {
    // A document over ΣL² whose composed bound is unreadable is a defect in this tool's own
    // measurement, so the answer is neither of the two refusals: it throws.
    expect(() => refusalOf(ENVELOPE_RELATION_CEILING + 1, Number.NaN, ENVELOPE_BUDGET)).toThrow(
      'admission: composedColumnsUpperBound is not a non-negative safe integer',
    );
    expect(() => refusalOf(Number.NaN, ENVELOPE_COMPOSED_CEILING + 1, ENVELOPE_BUDGET)).toThrow(
      'admission: relationValueLengthSquares is not a non-negative safe integer',
    );
    // `tables` reads the composed bound and the relation-column count only, so an unreadable ΣL² is
    // not a fault there: the two profiles do not validate each other's counters.
    expect(refusalOf(Number.NaN, TABLES_COMPOSED_CEILING + 1, TABLES_BUDGET)).toEqual({
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: TABLES_COMPOSED_CEILING + 1,
      ceiling: TABLES_COMPOSED_CEILING,
    });
    expect(refusalOf(Number.NaN, TABLES_COMPOSED_CEILING, TABLES_BUDGET)).toEqual({
      admitted: true,
    });
  });

  it('proves both tables observations before it compares either of them', () => {
    // Either figure being unreadable is a defect in this tool's own measurement, so the answer is
    // not a refusal about the document: it throws, whichever figure comes first in the order.
    expect(() => refusalOf(0, Number.NaN, TABLES_BUDGET, 1)).toThrow(
      'admission: composedColumnsUpperBound is not a non-negative safe integer',
    );
    expect(() => refusalOf(0, 0, TABLES_BUDGET, Number.NaN)).toThrow(
      'admission: relationColumnCountUpperBound is not a non-negative safe integer',
    );
    expect(() => refusalOf(0, TABLES_COMPOSED_CEILING + 1, TABLES_BUDGET, Number.NaN)).toThrow(
      'admission: relationColumnCountUpperBound is not a non-negative safe integer',
    );
  });
  it('refuses to compare an observation that is not a non-negative safe integer', () => {
    for (const invalid of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -1,
      -Number.MAX_SAFE_INTEGER,
      1.5,
      2 ** 53,
    ]) {
      expect(() => admit(measureWith(invalid, 0), ENVELOPE_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admit(measureWith(0, invalid), ENVELOPE_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admit(measureWith(0, invalid), TABLES_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admit(measureWith(0, 0, invalid), TABLES_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
    }
  });

  it('refuses to compare an observation whose type is not a number', () => {
    // Built member by member: an absent argument would fall back to the helper's default and never
    // reach `checkedObserved()`, which is exactly the case `undefined` must still exercise.
    const withColumns = (value: unknown): ResourceMeasure =>
      ({
        counters: { relationValueLengthSquares: 0, relationColumnCountUpperBound: value },
        bounds: { composedColumnsUpperBound: { upperBound: 0 } },
        accounting: {},
      }) as unknown as ResourceMeasure;

    for (const invalid of ['10', null, undefined, true, {}, []]) {
      expect(() => admit(measureWith(invalid as unknown as number, 0), ENVELOPE_BUDGET)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admit(measureWith(0, invalid as unknown as number), TABLES_BUDGET)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admit(withColumns(invalid), TABLES_BUDGET)).toThrow(ResourceAdmissionError);
    }
  });

  it('throws on an invalid ceiling rather than admitting or refusing against it', () => {
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() =>
        admit(measureWith(1, 1), { ...ENVELOPE_BUDGET, composedColumnsUpperBound: invalid }),
      ).toThrow(ResourceAdmissionError);
      expect(() =>
        admit(measureWith(1, 1), { ...ENVELOPE_BUDGET, relationValueLengthSquares: invalid }),
      ).toThrow(ResourceAdmissionError);
      expect(() =>
        admit(measureWith(1, 1), { ...TABLES_BUDGET, composedColumnsUpperBound: invalid }),
      ).toThrow(ResourceAdmissionError);
      expect(() =>
        admit(measureWith(1, 1), {
          ...TABLES_BUDGET,
          relationColumnCountUpperBound: invalid,
        }),
      ).toThrow(ResourceAdmissionError);
    }
  });

  it('accepts Number.MAX_SAFE_INTEGER as a ceiling and decides its two neighbours', () => {
    const ceiling = Number.MAX_SAFE_INTEGER;
    const budget: ResourceBudget = {
      profile: 'envelope',
      relationValueLengthSquares: ceiling,
      composedColumnsUpperBound: ceiling,
      entityFieldOccurrences: ceiling,
      contentLineOccurrences: ceiling,
    };

    expect(admit(measureWith(ceiling, ceiling), budget)).toEqual({ admitted: true });
    expect(admit(measureWith(ceiling - 1, ceiling - 1), budget)).toEqual({ admitted: true });
    // One past a comparable ceiling cannot be observed exactly either, so the deny edge that *can*
    // be reached is a ceiling one below the maximum.
    const below: ResourceBudget = { ...budget, composedColumnsUpperBound: ceiling - 1 };
    expect(admit(measureWith(0, ceiling), below)).toEqual({
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: ceiling,
      ceiling: ceiling - 1,
    });
  });
});

describe('admission — the error is typed, fixed and input-free', () => {
  it('carries its own type, name and the measure module contract', () => {
    let error: unknown;
    try {
      admit(measureWith(Number.NaN, 0), ENVELOPE_BUDGET);
    } catch (thrown) {
      error = thrown;
    }

    expect(error).toBeInstanceOf(ResourceAdmissionError);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('ResourceAdmissionError');
  });

  it('states one fixed message per fault, naming the counter and no value', () => {
    const observed = 4_242_424;
    const ceiling = 4_242_423;

    expect(() => admit(measureWith(observed + 0.5, 0), ENVELOPE_BUDGET)).toThrow(
      'admission: relationValueLengthSquares is not a non-negative safe integer',
    );
    expect(() => admit(measureWith(0, Number.NaN), ENVELOPE_BUDGET)).toThrow(
      'admission: composedColumnsUpperBound is not a non-negative safe integer',
    );
    expect(() =>
      admit(measureWith(0, 0), { ...ENVELOPE_BUDGET, composedColumnsUpperBound: ceiling }),
    ).not.toThrow();
    expect(() =>
      admit(measureWith(0, 0), {
        ...ENVELOPE_BUDGET,
        composedColumnsUpperBound: observed + 0.5,
      }),
    ).toThrow('admission: the composedColumnsUpperBound ceiling is not a positive safe integer');

    // The messages above are the whole text: neither figure appears in them.
    for (const message of [
      'admission: relationValueLengthSquares is not a non-negative safe integer',
      'admission: composedColumnsUpperBound is not a non-negative safe integer',
      'admission: the composedColumnsUpperBound ceiling is not a positive safe integer',
    ]) {
      expect(message).not.toContain(String(observed));
      expect(message).not.toContain(String(ceiling));
      expect(message).not.toMatch(/\d/);
    }
  });

  it('never rounds a fractional observation onto a ceiling', () => {
    // 10 is admitted and 11 is refused, so 10.5 must land on neither side: it throws.
    const budget: ResourceBudget = {
      profile: 'tables',
      composedColumnsUpperBound: 10,
      relationColumnCountUpperBound: 10,
      entityFieldOccurrences: 100,
      contentLineOccurrences: 200,
    };
    expect(admit(measureWith(0, 10), budget)).toEqual({ admitted: true });
    expect(() => admit(measureWith(0, 10.5), budget)).toThrow(ResourceAdmissionError);
    expect(admit(measureWith(0, 11), budget)).toEqual({
      admitted: false,
      counter: 'composedColumnsUpperBound',
      observed: 11,
      ceiling: 10,
    });
  });
});

describe('admission — purity', () => {
  it('decides a deeply frozen measurement and budget', () => {
    expect(admit(frozenMeasure(7, 9), Object.freeze({ ...TABLES_BUDGET }))).toEqual({
      admitted: true,
    });
    expect(
      admit(frozenMeasure(ENVELOPE_RELATION_CEILING + 1, 0), Object.freeze({ ...ENVELOPE_BUDGET })),
    ).toEqual({
      admitted: false,
      counter: 'relationValueLengthSquares',
      observed: ENVELOPE_RELATION_CEILING + 1,
      ceiling: ENVELOPE_RELATION_CEILING,
    });
  });

  it('does not write to either input', () => {
    const budget = { ...ENVELOPE_BUDGET };
    const before = { ...budget };
    const measurement = measureWith(3, 4);

    admit(measurement, budget);

    expect({ ...budget }).toEqual(before);
    expect(measurement.counters.relationValueLengthSquares).toBe(3);
    expect(measurement.bounds.composedColumnsUpperBound.upperBound).toBe(4);
    // The measurement is not given an `admitted` member, and the refusal is a new object.
    expect('admitted' in measurement).toBe(false);
    expect(refusalOf(3, 4, budget)).not.toBe(refusalOf(3, 4, budget));
  });

  it('is deterministic: the same pair gives an equal answer twice', () => {
    const pairs: Array<[number, number, ResourceBudget]> = [
      [0, 0, ENVELOPE_BUDGET],
      [ENVELOPE_RELATION_CEILING, ENVELOPE_COMPOSED_CEILING, ENVELOPE_BUDGET],
      [ENVELOPE_RELATION_CEILING + 1, 0, ENVELOPE_BUDGET],
      [0, ENVELOPE_COMPOSED_CEILING + 1, ENVELOPE_BUDGET],
      [Number.MAX_SAFE_INTEGER, 0, TABLES_BUDGET],
      [0, TABLES_COMPOSED_CEILING + 1, TABLES_BUDGET],
    ];

    for (const [squares, composed, budget] of pairs) {
      expect(admit(measureWith(squares, composed), budget)).toEqual(
        admit(measureWith(squares, composed), budget),
      );
    }
  });
});

// ── the pre-scan shape (U5-ADMIT2) ────────────────────────────────────────

/**
 * A shape carrying the two figures `admitShape()` reads.
 *
 * `lines` is the pre-scan accounting and is not part of the decision; it holds the empty partition
 * so the record is a real `SourceShape` rather than a cast.
 */
function shapeWith(entityFieldOccurrences: number, contentLineOccurrences: number): SourceShape {
  return {
    lines: { total: 0, sectionHeaders: 0, keys: 0, comments: 0, blank: 0, raw: 0 },
    entityFieldOccurrences,
    contentLineOccurrences,
  };
}

describe('admission — the pre-scan shape', () => {
  it('admits each figure exactly at its own profile’s ceiling and refuses one more', () => {
    for (const [budget, entityCeiling, contentCeiling] of [
      [ENVELOPE_BUDGET, ENVELOPE_ENTITY_FIELD_CEILING, ENVELOPE_CONTENT_CEILING],
      [TABLES_BUDGET, TABLES_ENTITY_FIELD_CEILING, TABLES_CONTENT_CEILING],
    ] as const) {
      expect(admitShape(shapeWith(entityCeiling, contentCeiling), budget)).toEqual({
        admitted: true,
      });
      expect(admitShape(shapeWith(entityCeiling + 1, contentCeiling), budget)).toEqual({
        admitted: false,
        counter: 'entityFieldOccurrences',
        observed: entityCeiling + 1,
        ceiling: entityCeiling,
      });
      expect(admitShape(shapeWith(entityCeiling, contentCeiling + 1), budget)).toEqual({
        admitted: false,
        counter: 'contentLineOccurrences',
        observed: contentCeiling + 1,
        ceiling: contentCeiling,
      });
    }
  });

  it('reports the Field occurrences first when both figures are past their ceilings', () => {
    for (const [budget, entityCeiling, contentCeiling] of [
      [ENVELOPE_BUDGET, ENVELOPE_ENTITY_FIELD_CEILING, ENVELOPE_CONTENT_CEILING],
      [TABLES_BUDGET, TABLES_ENTITY_FIELD_CEILING, TABLES_CONTENT_CEILING],
    ] as const) {
      expect(admitShape(shapeWith(entityCeiling + 1, contentCeiling + 1), budget)).toEqual({
        admitted: false,
        counter: 'entityFieldOccurrences',
        observed: entityCeiling + 1,
        ceiling: entityCeiling,
      });
    }
  });

  it('reads each profile’s own ceilings, not the other profile’s', () => {
    // A figure between the two Field ceilings: refused for the envelope, admitted for tables.
    const between = ENVELOPE_ENTITY_FIELD_CEILING + 1;
    expect(between).toBeLessThanOrEqual(TABLES_ENTITY_FIELD_CEILING);
    expect(admitShape(shapeWith(between, 0), ENVELOPE_BUDGET).admitted).toBe(false);
    expect(admitShape(shapeWith(between, 0), TABLES_BUDGET).admitted).toBe(true);
  });

  it('proves both observations before it compares either of them', () => {
    // A shape over the Field ceiling whose content figure is unreadable is a defect in this tool's
    // own walk, so the answer is neither of the two refusals: it throws.
    expect(() =>
      admitShape(shapeWith(ENVELOPE_ENTITY_FIELD_CEILING + 1, Number.NaN), ENVELOPE_BUDGET),
    ).toThrow('admission: contentLineOccurrences is not a non-negative safe integer');
    expect(() => admitShape(shapeWith(Number.NaN, 0), ENVELOPE_BUDGET)).toThrow(
      'admission: entityFieldOccurrences is not a non-negative safe integer',
    );
  });

  it('refuses to compare an observation that is not a non-negative safe integer', () => {
    for (const invalid of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -1,
      -Number.MAX_SAFE_INTEGER,
      1.5,
      2 ** 53,
    ]) {
      expect(() => admitShape(shapeWith(invalid, 0), ENVELOPE_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admitShape(shapeWith(0, invalid), TABLES_BUDGET), String(invalid)).toThrow(
        ResourceAdmissionError,
      );
    }
  });

  it('refuses to compare an observation whose type is not a number', () => {
    for (const invalid of ['10', null, undefined, true, {}, []]) {
      expect(() => admitShape(shapeWith(invalid as unknown as number, 0), ENVELOPE_BUDGET)).toThrow(
        ResourceAdmissionError,
      );
      expect(() => admitShape(shapeWith(0, invalid as unknown as number), TABLES_BUDGET)).toThrow(
        ResourceAdmissionError,
      );
    }
  });

  it('throws on an invalid pre-scan ceiling rather than deciding against it', () => {
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      for (const member of ['entityFieldOccurrences', 'contentLineOccurrences'] as const) {
        expect(() =>
          admitShape(shapeWith(1, 1), { ...ENVELOPE_BUDGET, [member]: invalid }),
        ).toThrow(ResourceAdmissionError);
        expect(() => admitShape(shapeWith(1, 1), { ...TABLES_BUDGET, [member]: invalid })).toThrow(
          ResourceAdmissionError,
        );
      }
    }
  });

  it('resolves the budget the same way admit() does, so an unknown profile throws', () => {
    const budget = {
      profile: 'Envelope',
      relationValueLengthSquares: 10,
      composedColumnsUpperBound: 10,
      entityFieldOccurrences: 10,
      contentLineOccurrences: 10,
    } as unknown as ResourceBudget;

    expect(() => admitShape(shapeWith(0, 0), budget)).toThrow(
      'admission: the budget names a profile this build does not apply',
    );
  });

  it('accepts Number.MAX_SAFE_INTEGER as a ceiling and decides its neighbours', () => {
    const ceiling = Number.MAX_SAFE_INTEGER;
    const budget: ResourceBudget = {
      profile: 'envelope',
      relationValueLengthSquares: ceiling,
      composedColumnsUpperBound: ceiling,
      entityFieldOccurrences: ceiling,
      contentLineOccurrences: ceiling,
    };

    expect(admitShape(shapeWith(ceiling, ceiling), budget)).toEqual({ admitted: true });
    // One past a comparable ceiling cannot be observed exactly either, so the deny edge that can be
    // reached is a ceiling one below the maximum.
    const below: ResourceBudget = { ...budget, contentLineOccurrences: ceiling - 1 };
    expect(admitShape(shapeWith(0, ceiling), below)).toEqual({
      admitted: false,
      counter: 'contentLineOccurrences',
      observed: ceiling,
      ceiling: ceiling - 1,
    });
  });

  it('is deterministic and writes to neither input', () => {
    const budget = { ...TABLES_BUDGET };
    const before = { ...budget };
    const shape = shapeWith(TABLES_ENTITY_FIELD_CEILING + 1, 0);
    const lines = { ...shape.lines };

    expect(admitShape(shape, budget)).toEqual(admitShape(shape, budget));
    expect({ ...budget }).toEqual(before);
    expect(shape.entityFieldOccurrences).toBe(TABLES_ENTITY_FIELD_CEILING + 1);
    expect(shape.lines).toEqual(lines);
    expect('admitted' in shape).toBe(false);
  });

  it('states one fixed message per pre-scan fault, naming the counter and no value', () => {
    expect(() => admitShape(shapeWith(Number.NaN, 0), ENVELOPE_BUDGET)).toThrow(
      'admission: entityFieldOccurrences is not a non-negative safe integer',
    );
    expect(() => admitShape(shapeWith(0, Number.NaN), ENVELOPE_BUDGET)).toThrow(
      'admission: contentLineOccurrences is not a non-negative safe integer',
    );
    expect(() =>
      admitShape(shapeWith(0, 0), { ...ENVELOPE_BUDGET, entityFieldOccurrences: 0 }),
    ).toThrow('admission: the entityFieldOccurrences ceiling is not a positive safe integer');
    expect(() =>
      admitShape(shapeWith(0, 0), { ...ENVELOPE_BUDGET, contentLineOccurrences: 0 }),
    ).toThrow('admission: the contentLineOccurrences ceiling is not a positive safe integer');
  });
});
