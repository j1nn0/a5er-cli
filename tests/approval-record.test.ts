/**
 * Approval-record schema and validation (WU-6, T-39c schema half).
 *
 * Every expectation is hand-authored from the section 10.2 item 5 shape, never
 * read back from a shipped file: no real, placeholder, or fake record exists in
 * this change, and the WU-7 file stays out of scope.
 */

import { describe, expect, it } from 'vitest';
import {
  ApprovalRecordError,
  parseApprovalRecord,
  parseApprovalRecordText,
} from '../src/approval-record.js';

/** A valid record built from literals only; the digest is a 64-digit fixture. */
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
      sha256: '0'.repeat(64),
    },
    approval: {
      decision: 'approved',
      approver: 'Reviewer',
      date: '2026-01-01',
      url: 'https://example.invalid/review/1',
    },
  };
}

describe('approval record — valid values', () => {
  it('accepts a complete record and returns its members', () => {
    expect(parseApprovalRecord(validRecord())).toEqual(validRecord());
  });

  it('accepts the same record from JSON text', () => {
    expect(parseApprovalRecordText(JSON.stringify(validRecord()))).toEqual(validRecord());
  });

  it('accepts null-prototype data objects at every level', () => {
    const ceilings = Object.assign(Object.create(null) as Record<string, unknown>, {
      composedColumnsUpperBound: 100,
      relationColumnCountUpperBound: 200,
      entityFieldOccurrences: 300,
      contentLineOccurrences: 400,
      indexColumnCountUpperBound: 500,
    });
    const calibration = Object.assign(Object.create(null) as Record<string, unknown>, {
      report: 'docs/calibration/report.md',
      sha256: '0'.repeat(64),
    });
    const approval = Object.assign(Object.create(null) as Record<string, unknown>, {
      decision: 'approved',
      approver: 'Reviewer',
      date: '2026-01-01',
      url: 'https://example.invalid/review/1',
    });
    const record = Object.assign(Object.create(null) as Record<string, unknown>, {
      schema: 1,
      profile: 'indexes',
      ceilings,
      calibration,
      approval,
    });
    expect(parseApprovalRecord(record)).toEqual(validRecord());
  });
});

describe('approval record — malformed values fail closed', () => {
  it('rejects a non-object record', () => {
    for (const value of [null, undefined, 'record', 42, [], true]) {
      expect(() => parseApprovalRecord(value)).toThrow(ApprovalRecordError);
    }
    expect(() => parseApprovalRecordText('not json')).toThrow(ApprovalRecordError);
  });

  it('rejects a schema that is not exactly 1', () => {
    for (const schema of [0, 2, '1', null, undefined]) {
      expect(() => parseApprovalRecord({ ...validRecord(), schema })).toThrow(ApprovalRecordError);
    }
  });

  it('rejects a profile that is not indexes', () => {
    for (const profile of ['envelope', 'tables', 'Indexes', '', null, undefined]) {
      expect(() => parseApprovalRecord({ ...validRecord(), profile })).toThrow(ApprovalRecordError);
    }
  });

  it('rejects a missing or extra top-level member', () => {
    const { schema: _dropped, ...withoutSchema } = validRecord();
    expect(() => parseApprovalRecord(withoutSchema)).toThrow(ApprovalRecordError);
    expect(() => parseApprovalRecord({ ...validRecord(), extra: 1 })).toThrow(ApprovalRecordError);
  });
  it('rejects own keys a joined-string comparison cannot see at the top level', () => {
    const joined = ['approval', 'calibration', 'ceilings', 'profile', 'schema'].join(',');
    const nonEnumerable = { ...validRecord() };
    Object.defineProperty(nonEnumerable, 'hidden', { value: 1, enumerable: false });
    expect(() => parseApprovalRecord(nonEnumerable)).toThrow(ApprovalRecordError);

    const symbolic = { ...validRecord(), [Symbol('extra')]: 1 };
    expect(() => parseApprovalRecord(symbolic)).toThrow(ApprovalRecordError);

    const decoy: Record<string | symbol, unknown> = {};
    Object.defineProperty(decoy, joined, { value: 1, enumerable: true });
    for (const member of ['approval', 'calibration', 'ceilings', 'profile', 'schema'] as const) {
      Object.defineProperty(decoy, member, {
        value: (validRecord() as Record<string, unknown>)[member],
        enumerable: false,
      });
    }
    expect(() => parseApprovalRecord(decoy)).toThrow(ApprovalRecordError);
  });

  it('rejects a missing, extra, or invalid ceiling', () => {
    const ceilings = (validRecord()['ceilings'] ?? {}) as Record<string, unknown>;
    for (const member of [
      'composedColumnsUpperBound',
      'relationColumnCountUpperBound',
      'entityFieldOccurrences',
      'contentLineOccurrences',
      'indexColumnCountUpperBound',
    ] as const) {
      const { [member]: _dropped, ...rest } = ceilings;
      expect(() => parseApprovalRecord({ ...validRecord(), ceilings: rest }), member).toThrow(
        ApprovalRecordError,
      );
      expect(
        () => parseApprovalRecord({ ...validRecord(), ceilings: { ...ceilings, extra: 1 } }),
        member,
      ).toThrow(ApprovalRecordError);
    }
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '10', null]) {
      for (const member of [
        'composedColumnsUpperBound',
        'relationColumnCountUpperBound',
        'entityFieldOccurrences',
        'contentLineOccurrences',
        'indexColumnCountUpperBound',
      ] as const) {
        expect(
          () =>
            parseApprovalRecord({ ...validRecord(), ceilings: { ...ceilings, [member]: invalid } }),
          `${member}=${String(invalid)}`,
        ).toThrow(ApprovalRecordError);
      }
    }
  });
  it('rejects own keys a joined-string comparison cannot see in ceilings', () => {
    const ceilings = (validRecord()['ceilings'] ?? {}) as Record<string, unknown>;
    const joined = [
      'composedColumnsUpperBound',
      'contentLineOccurrences',
      'entityFieldOccurrences',
      'indexColumnCountUpperBound',
      'relationColumnCountUpperBound',
    ].join(',');
    const nonEnumerable = { ...ceilings };
    Object.defineProperty(nonEnumerable, 'hidden', { value: 1, enumerable: false });
    expect(() => parseApprovalRecord({ ...validRecord(), ceilings: nonEnumerable })).toThrow(
      ApprovalRecordError,
    );

    const symbolic = { ...ceilings, [Symbol('extra')]: 1 };
    expect(() => parseApprovalRecord({ ...validRecord(), ceilings: symbolic })).toThrow(
      ApprovalRecordError,
    );

    const decoy: Record<string | symbol, unknown> = {};
    Object.defineProperty(decoy, joined, { value: 1, enumerable: true });
    for (const member of Object.keys(ceilings)) {
      Object.defineProperty(decoy, member, { value: ceilings[member], enumerable: false });
    }
    expect(() => parseApprovalRecord({ ...validRecord(), ceilings: decoy })).toThrow(
      ApprovalRecordError,
    );
  });

  it('rejects a bad calibration report or digest', () => {
    for (const report of ['', '   ', '\t', '\n']) {
      expect(
        () =>
          parseApprovalRecord({
            ...validRecord(),
            calibration: { report, sha256: '0'.repeat(64) },
          }),
        `report=${JSON.stringify(report)}`,
      ).toThrow(ApprovalRecordError);
    }
    for (const sha256 of [
      '',
      '0'.repeat(63),
      '0'.repeat(65),
      'G'.repeat(64),
      `${'0'.repeat(64)}\n`,
      ` ${'0'.repeat(64)}`,
      null,
      undefined,
    ]) {
      expect(
        () =>
          parseApprovalRecord({
            ...validRecord(),
            calibration: { report: 'docs/calibration/report.md', sha256 },
          }),
        `sha256=${JSON.stringify(sha256)}`,
      ).toThrow(ApprovalRecordError);
    }
  });

  it('accepts uppercase and mixed-case hex digests without rewriting them', () => {
    const lower = '0123456789abcdef'.repeat(4);
    const upper = lower.toUpperCase();
    const mixed = [...lower].map((c, i) => (i % 2 === 0 ? c.toUpperCase() : c)).join('');
    for (const sha256 of [lower, upper, mixed]) {
      const record = parseApprovalRecord({
        ...validRecord(),
        calibration: { report: 'docs/calibration/report.md', sha256 },
      });
      expect(record.calibration.sha256).toBe(sha256);
    }
  });
  it('rejects nested calibration objects that are not exact plain data', () => {
    const good = { report: 'docs/calibration/report.md', sha256: '0'.repeat(64) };
    expect(() =>
      parseApprovalRecord({ ...validRecord(), calibration: { ...good, extra: 1 } }),
    ).toThrow(ApprovalRecordError);

    const inherited = Object.create(good);
    expect(() => parseApprovalRecord({ ...validRecord(), calibration: inherited })).toThrow(
      ApprovalRecordError,
    );

    class Calibration {
      report = 'docs/calibration/report.md';
      sha256 = '0'.repeat(64);
    }
    expect(() => parseApprovalRecord({ ...validRecord(), calibration: new Calibration() })).toThrow(
      ApprovalRecordError,
    );
    expect(() => parseApprovalRecord({ ...validRecord(), calibration: ['report', 'sha'] })).toThrow(
      ApprovalRecordError,
    );

    const hidden = { ...good };
    Object.defineProperty(hidden, 'hidden', { value: 1, enumerable: false });
    expect(() => parseApprovalRecord({ ...validRecord(), calibration: hidden })).toThrow(
      ApprovalRecordError,
    );
    expect(() =>
      parseApprovalRecord({ ...validRecord(), calibration: { ...good, [Symbol('extra')]: 1 } }),
    ).toThrow(ApprovalRecordError);
  });

  it('rejects a missing or unapproved approval', () => {
    expect(() =>
      parseApprovalRecord({
        ...validRecord(),
        approval: {
          decision: 'rejected',
          approver: 'Reviewer',
          date: '2026-01-01',
          url: 'https://example.invalid/review/1',
        },
      }),
    ).toThrow(ApprovalRecordError);
    for (const member of ['approver', 'date', 'url'] as const) {
      const approval = (validRecord()['approval'] ?? {}) as Record<string, unknown>;
      for (const blank of ['', '   ', '\t', '\n']) {
        expect(
          () =>
            parseApprovalRecord({ ...validRecord(), approval: { ...approval, [member]: blank } }),
          `${member}=${JSON.stringify(blank)}`,
        ).toThrow(ApprovalRecordError);
      }
      const { [member]: _dropped, ...rest } = approval;
      expect(() => parseApprovalRecord({ ...validRecord(), approval: rest })).toThrow(
        ApprovalRecordError,
      );
    }
  });

  it('keeps surrounding whitespace on an otherwise valid value instead of trimming it', () => {
    const record = parseApprovalRecord({
      ...validRecord(),
      approval: {
        decision: 'approved',
        approver: '  Reviewer  ',
        date: '2026-01-01',
        url: 'https://example.invalid/review/1',
      },
    });
    expect(record.approval.approver).toBe('  Reviewer  ');
  });

  it('rejects whitespace-only approval strings through JSON-text parse', () => {
    const approval = {
      decision: 'approved',
      approver: '   ',
      date: '2026-01-01',
      url: 'https://example.invalid/review/1',
    };
    expect(() => parseApprovalRecordText(JSON.stringify({ ...validRecord(), approval }))).toThrow(
      ApprovalRecordError,
    );
  });
  it('rejects nested approval objects that are not exact plain data', () => {
    const good = {
      decision: 'approved',
      approver: 'Reviewer',
      date: '2026-01-01',
      url: 'https://example.invalid/review/1',
    };
    expect(() =>
      parseApprovalRecord({ ...validRecord(), approval: { ...good, extra: 1 } }),
    ).toThrow(ApprovalRecordError);

    const inherited = Object.create(good);
    expect(() => parseApprovalRecord({ ...validRecord(), approval: inherited })).toThrow(
      ApprovalRecordError,
    );

    class Approval {
      decision = 'approved';
      approver = 'Reviewer';
      date = '2026-01-01';
      url = 'https://example.invalid/review/1';
    }
    expect(() => parseApprovalRecord({ ...validRecord(), approval: new Approval() })).toThrow(
      ApprovalRecordError,
    );

    const hidden = { ...good };
    Object.defineProperty(hidden, 'hidden', { value: 1, enumerable: false });
    expect(() => parseApprovalRecord({ ...validRecord(), approval: hidden })).toThrow(
      ApprovalRecordError,
    );
    expect(() =>
      parseApprovalRecord({ ...validRecord(), approval: { ...good, [Symbol('extra')]: 1 } }),
    ).toThrow(ApprovalRecordError);
  });

  it('reports fixed value-free text that repeats no record content', () => {
    const marker = 'Marker_9f3b';
    let message = '';
    try {
      parseApprovalRecord({
        ...validRecord(),
        approval: {
          decision: 'approved',
          approver: marker,
          date: '',
          url: 'https://example.invalid/review/1',
        },
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('approval record:');
    expect(message).not.toContain(marker);
    expect(
      (() => {
        try {
          parseApprovalRecordText('{oops');
        } catch (error) {
          return (error as Error).message;
        }
        return '';
      })(),
    ).toContain('approval record:');
  });
});
