/**
 * Enable guard for the dark `indexes` command (WU-6, T-39c guard half).
 *
 * All registered states use injected inputs only; the real table is never given
 * an `indexes` entry. The production assertion at the end runs the guard over the
 * real imports and must pass while the command stays dark.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { withResourceBudget } from '../src/budget/index.js';
import type { ResourceBudget } from '../src/budget/index.js';
import { COMMAND_TABLE, resolveCommand } from '../src/commands.js';
import type { ViewCommandName } from '../src/commands.js';
import { DEFAULT_RESOURCE_BUDGETS } from '../src/budget/index.js';
import { indexesEnableViolations } from '../src/indexes-guard.js';

/** Synthetic report bytes; the digest below is computed from these bytes only. */
const REPORT_BYTES = new TextEncoder().encode('synthetic calibration report bytes');

function digestOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** A valid record whose digest matches `REPORT_BYTES`. */
function validRecord(): Record<string, unknown> {
  return {
    schema: 1,
    profile: 'indexes',
    ceilings: {
      composedColumnsUpperBound: 100,
      relationColumnCountUpperBound: 200,
      entityFieldOccurrences: 300,
      contentLineOccurrences: 400,
      indexColumnCountUpperBound: 500,
    },
    calibration: {
      report: 'docs/calibration/report.md',
      sha256: digestOf(REPORT_BYTES),
    },
    approval: {
      decision: 'approved',
      approver: 'Reviewer',
      date: '2026-01-01',
      url: 'https://example.invalid/review/1',
    },
  };
}

/** A valid indexes budget matching `validRecord()` ceilings, resolved once. */
function matchingBudget(): ResourceBudget {
  return withResourceBudget({
    profile: 'indexes',
    composedColumnsUpperBound: 100,
    relationColumnCountUpperBound: 200,
    entityFieldOccurrences: 300,
    contentLineOccurrences: 400,
    indexColumnCountUpperBound: 500,
  });
}

function readMatching(): Uint8Array {
  return REPORT_BYTES;
}

describe('indexes enable guard — the nine states', () => {
  it('(i) unregistered, no default, record absent passes', () => {
    expect(
      indexesEnableViolations({
        table: {},
        defaults: {},
        record: undefined,
        readReportBytes: () => {
          throw new Error('must not read');
        },
      }),
    ).toEqual([]);
  });

  it('(ii) unregistered, no default, record present passes', () => {
    expect(
      indexesEnableViolations({
        table: {},
        defaults: {},
        record: validRecord(),
        readReportBytes: () => {
          throw new Error('must not read');
        },
      }),
    ).toEqual([]);
  });

  it('(iii) registered, matching record, canonical identical budget, digest match passes', () => {
    const budget = matchingBudget();
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: validRecord(),
        readReportBytes: readMatching,
      }),
    ).toEqual([]);
  });

  it('(iv) registered, record absent fails', () => {
    const budget = matchingBudget();
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: undefined,
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
  });

  it('(v) registered, non-approved decision fails', () => {
    const budget = matchingBudget();
    const record = validRecord();
    const approval = { ...(record['approval'] as Record<string, unknown>), decision: 'rejected' };
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: { ...record, approval },
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
  });

  it('(vi) registered, digest mismatch fails', () => {
    const budget = matchingBudget();
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: validRecord(),
        readReportBytes: () => new TextEncoder().encode('different bytes'),
      }),
    ).not.toEqual([]);
  });

  it('(vii) registered, ceiling or profile mismatch fails', () => {
    const budget = matchingBudget();
    const ceilings = {
      ...((validRecord()['ceilings'] ?? {}) as Record<string, unknown>),
      indexColumnCountUpperBound: 501,
    };
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: { ...validRecord(), ceilings },
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
  });

  it('(viii) registered, table budget a copy instead of the identical object fails', () => {
    const budget = matchingBudget();
    const copy: ResourceBudget = { ...budget };
    expect(
      indexesEnableViolations({
        table: { indexes: { budget: copy } },
        defaults: { indexes: budget },
        record: validRecord(),
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
  });

  it('(ix) unregistered, default present fails', () => {
    expect(
      indexesEnableViolations({
        table: {},
        defaults: { indexes: matchingBudget() },
        record: undefined,
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
  });
});

describe('indexes enable guard — defects fail closed', () => {
  it('rejects missing members, invalid ceilings, malformed records, and report-read failures', () => {
    const budget = matchingBudget();
    const ceilings = (validRecord()['ceilings'] ?? {}) as Record<string, unknown>;
    const { composedColumnsUpperBound: _dropped, ...withoutCeiling } = ceilings;
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: { ...validRecord(), ceilings: withoutCeiling },
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: {
          ...validRecord(),
          ceilings: { ...ceilings, indexColumnCountUpperBound: 0 },
        },
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: 'not json',
        readReportBytes: readMatching,
      }),
    ).not.toEqual([]);
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: validRecord(),
        readReportBytes: () => {
          throw new Error('unreadable');
        },
      }),
    ).not.toEqual([]);
  });

  it('rejects an invalid table budget at the guard, never as a refusal', () => {
    const budget = matchingBudget();
    const bad = { ...budget, indexColumnCountUpperBound: 0 } as unknown as ResourceBudget;
    const violations = indexesEnableViolations({
      table: { indexes: { budget: bad } },
      defaults: { indexes: bad },
      record: validRecord(),
      readReportBytes: readMatching,
    });
    expect(violations).not.toEqual([]);
    expect(violations.join(' ')).not.toMatch(/\d{3,}/);
  });
});

describe('indexes enable guard — production configuration while dark', () => {
  it('passes over the real table and defaults with no record file', () => {
    let readCalls = 0;
    const violations = indexesEnableViolations({
      table: COMMAND_TABLE,
      defaults: DEFAULT_RESOURCE_BUDGETS,
      record: undefined,
      readReportBytes: (): Uint8Array => {
        readCalls += 1;
        throw new Error('must not read while dark');
      },
    });
    expect(violations).toEqual([]);
    expect(readCalls).toBe(0);
    expect((COMMAND_TABLE as unknown as Record<string, unknown>)['indexes']).toBeUndefined();
    expect(
      (DEFAULT_RESOURCE_BUDGETS as unknown as Record<string, unknown>)['indexes'],
    ).toBeUndefined();
    expect(resolveCommand('indexes' as unknown as ViewCommandName) as unknown).toBeUndefined();
  });
});
