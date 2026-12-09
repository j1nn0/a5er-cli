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
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { indexesEnableViolations } from '../src/indexes-guard.js';
import { loadIndexesRecordFile, readRepositoryReportBytes } from './helpers/indexes-record-file.js';

/** Synthetic report bytes; the digest below is computed from these bytes only. */
const REPORT_BYTES = new TextEncoder().encode('synthetic calibration report bytes');

function digestOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The same hex digest with each letter's case flipped. */
function flipHexCase(digest: string): string {
  return [...digest]
    .map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()))
    .join('');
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
    const baseCeilings = (validRecord()['ceilings'] ?? {}) as Record<string, unknown>;
    const ceilingCases: Array<{
      readonly label: string;
      readonly ceilings: Record<string, unknown>;
    }> = [
      {
        label: 'composedColumnsUpperBound',
        ceilings: { ...baseCeilings, composedColumnsUpperBound: 101 },
      },
      {
        label: 'relationColumnCountUpperBound',
        ceilings: { ...baseCeilings, relationColumnCountUpperBound: 201 },
      },
      {
        label: 'entityFieldOccurrences',
        ceilings: { ...baseCeilings, entityFieldOccurrences: 301 },
      },
      {
        label: 'contentLineOccurrences',
        ceilings: { ...baseCeilings, contentLineOccurrences: 401 },
      },
      {
        label: 'indexColumnCountUpperBound',
        ceilings: { ...baseCeilings, indexColumnCountUpperBound: 501 },
      },
    ];
    for (const { label, ceilings } of ceilingCases) {
      // Identity holds (same object), so only the ceiling mismatch itself can fail the guard.
      const violations = indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: { ...validRecord(), ceilings },
        readReportBytes: readMatching,
      });
      expect(violations, label).toContain(
        'indexes table budget does not match the approved ceilings',
      );
    }
    const profileViolations = indexesEnableViolations({
      table: { indexes: { budget } },
      defaults: { indexes: budget },
      record: { ...validRecord(), profile: 'tables' },
      readReportBytes: readMatching,
    });
    expect(profileViolations).toContain('indexes approval record is malformed');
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
    expect(violations).toEqual(['indexes table budget is not a valid indexes budget']);
  });

  it('rejects a table-side profile mismatch even with a valid record and identical budget', () => {
    // Every other check passes here: the record is valid, the digest matches, the table
    // budget passes withResourceBudget, and defaults.indexes is the identical object.
    // Only the canonical comparison fails — on the profile itself — so this rejection
    // cannot pass on record-invalidity or identity mismatch alone.
    const tablesBudget = withResourceBudget({
      profile: 'tables',
      composedColumnsUpperBound: 100,
      relationColumnCountUpperBound: 200,
      entityFieldOccurrences: 300,
      contentLineOccurrences: 400,
    });
    expect(
      indexesEnableViolations({
        table: { indexes: { budget: tablesBudget } },
        defaults: { indexes: tablesBudget },
        record: validRecord(),
        readReportBytes: readMatching,
      }),
    ).toEqual(['indexes table budget does not match the approved ceilings']);
  });
  it('matches the same digest in any hex case but no other digest', () => {
    const budget = matchingBudget();
    const digest = digestOf(REPORT_BYTES);
    const withDigest = (sha256: string): Record<string, unknown> => ({
      ...validRecord(),
      calibration: { report: 'docs/calibration/report.md', sha256 },
    });
    for (const sha256 of [digest, digest.toUpperCase(), flipHexCase(digest)]) {
      expect(
        indexesEnableViolations({
          table: { indexes: { budget } },
          defaults: { indexes: budget },
          record: withDigest(sha256),
          readReportBytes: readMatching,
        }),
        sha256,
      ).toEqual([]);
    }
    const other = digestOf(new TextEncoder().encode('different bytes'));
    for (const sha256 of [other, other.toUpperCase()]) {
      expect(
        indexesEnableViolations({
          table: { indexes: { budget } },
          defaults: { indexes: budget },
          record: withDigest(sha256),
          readReportBytes: readMatching,
        }),
        sha256,
      ).toContain('indexes calibration report is unreadable or does not match the record digest');
    }
    for (const sha256 of ['0'.repeat(63), '0'.repeat(65), 'G'.repeat(64), `${'0'.repeat(64)}\n`]) {
      expect(
        indexesEnableViolations({
          table: { indexes: { budget } },
          defaults: { indexes: budget },
          record: withDigest(sha256),
          readReportBytes: readMatching,
        }),
        sha256,
      ).toContain('indexes approval record is malformed');
    }
  });

  it('rejects a whitespace-only approval even with a correct digest and budget', () => {
    const budget = matchingBudget();
    for (const blank of ['   ', '\t', '\n']) {
      const approval = {
        decision: 'approved',
        approver: blank,
        date: '2026-01-01',
        url: 'https://example.invalid/review/1',
      };
      expect(
        indexesEnableViolations({
          table: { indexes: { budget } },
          defaults: { indexes: budget },
          record: { ...validRecord(), approval },
          readReportBytes: readMatching,
        }),
        JSON.stringify(blank),
      ).toContain('indexes approval record is malformed');
    }
  });
  it('rejects hidden own keys on the registered budget and record', () => {
    const budget = matchingBudget();

    // Non-enumerable extra on the table budget: withResourceBudget fails closed.
    const hiddenBudget = { ...budget };
    Object.defineProperty(hiddenBudget, 'hidden', { value: 1, enumerable: false });
    expect(
      indexesEnableViolations({
        table: { indexes: { budget: hiddenBudget } },
        defaults: { indexes: hiddenBudget },
        record: validRecord(),
        readReportBytes: readMatching,
      }),
    ).toContain('indexes table budget is not a valid indexes budget');

    // Symbol extra on the registered record: the record is malformed.
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: { ...validRecord(), [Symbol('extra')]: 1 },
        readReportBytes: readMatching,
      }),
    ).toContain('indexes approval record is malformed');

    // Non-enumerable extra inside the record ceilings: malformed, never healthy.
    const ceilings = { ...((validRecord()['ceilings'] ?? {}) as Record<string, unknown>) };
    Object.defineProperty(ceilings, 'hidden', { value: 1, enumerable: false });
    expect(
      indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: { ...validRecord(), ceilings },
        readReportBytes: readMatching,
      }),
    ).toContain('indexes approval record is malformed');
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

  it('loads the real record file path: ENOENT is absent, nothing else is healthy', () => {
    const load = loadIndexesRecordFile();
    if (load.status === 'unreadable') {
      // Any non-ENOENT read failure is never the healthy absent state: fail loudly.
      throw load.error;
    }
    // The real table, real defaults, real record, and real report reader: absent
    // today, so the guard passes without reading any report; a registered real
    // setup reaches the report digest comparison through this same structure.
    let readCalls = 0;
    const violations = indexesEnableViolations({
      table: COMMAND_TABLE,
      defaults: DEFAULT_RESOURCE_BUDGETS,
      record: load.status === 'present' ? load.text : undefined,
      readReportBytes: (report): Uint8Array => {
        readCalls += 1;
        return readRepositoryReportBytes(report);
      },
    });
    expect(violations).toEqual([]);
    expect(readCalls).toBe(0);
  });

  it('reads the real repository report path with raw bytes and no newline conversion', () => {
    // The helper resolves against the repository root, not the working directory, and
    // reads without an encoding so the digest covers content bytes only. This file is
    // version-controlled, so its bytes are stable input for the assertion.
    const bytes = readRepositoryReportBytes('package.json');
    expect(bytes.length).toBeGreaterThan(0);
    const direct = new Uint8Array(readFileSync(new URL('../package.json', import.meta.url)));
    expect(bytes).toEqual(direct);
  });
});

describe('indexes enable guard — real file-reading route in a temp directory', () => {
  function withTempDir(use: (dir: string) => void): void {
    const dir = mkdtempSync(join(tmpdir(), 'a5er-guard-'));
    try {
      use(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  function registeredInput(
    dir: string,
    recordText: string,
    reportBytes: Uint8Array | null,
  ): { readonly violations: readonly string[]; readonly readCalls: number } {
    const parsed = JSON.parse(recordText) as { readonly ceilings: Record<string, number> };
    const budget = withResourceBudget({ profile: 'indexes', ...parsed.ceilings } as ResourceBudget);
    let readCalls = 0;
    const violations = indexesEnableViolations({
      table: { indexes: { budget } },
      defaults: { indexes: budget },
      record: recordText,
      readReportBytes: (): Uint8Array => {
        readCalls += 1;
        if (reportBytes === null) throw new Error('unreadable');
        return reportBytes;
      },
    });
    expect(dir.length).toBeGreaterThan(0);
    return { violations, readCalls };
  }

  it('healthy: record and report round-trip through the filesystem', () => {
    withTempDir((dir) => {
      const reportBytes = new TextEncoder().encode('temp healthy report bytes');
      writeFileSync(join(dir, 'report.md'), reportBytes);
      const digest = createHash('sha256').update(reportBytes).digest('hex');
      const record = {
        ...(validRecord() as Record<string, unknown>),
        calibration: { report: 'report.md', sha256: digest },
      };
      const recordPath = join(dir, 'record.json');
      writeFileSync(recordPath, JSON.stringify(record));
      const text = readFileSync(recordPath, 'utf8');
      const parsed = JSON.parse(text) as { readonly ceilings: Record<string, number> };
      const budget = withResourceBudget({
        profile: 'indexes',
        ...parsed.ceilings,
      } as ResourceBudget);
      let readCalls = 0;
      const violations = indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: text,
        readReportBytes: (name): Uint8Array => {
          readCalls += 1;
          return new Uint8Array(readFileSync(join(dir, name)));
        },
      });
      expect(violations).toEqual([]);
      expect(readCalls).toBe(1);
    });
  });

  it('absent: a missing record file is the healthy absent state', () => {
    withTempDir((dir) => {
      let threw: unknown = null;
      try {
        readFileSync(join(dir, 'missing.json'));
      } catch (error) {
        threw = error;
      }
      expect((threw as NodeJS.ErrnoException | null)?.code).toBe('ENOENT');
      expect(
        indexesEnableViolations({
          table: {},
          defaults: {},
          record: undefined,
          readReportBytes: (): Uint8Array => {
            throw new Error('must not read');
          },
        }),
      ).toEqual([]);
    });
  });

  it('invalid JSON record text fails closed instead of passing as absent', () => {
    withTempDir((dir) => {
      const recordPath = join(dir, 'record.json');
      writeFileSync(recordPath, 'not json');
      const text = readFileSync(recordPath, 'utf8');
      const budget = matchingBudget();
      const violations = indexesEnableViolations({
        table: { indexes: { budget } },
        defaults: { indexes: budget },
        record: text,
        readReportBytes: (): Uint8Array => new TextEncoder().encode('bytes'),
      });
      expect(violations).not.toEqual([]);
      expect(dir.length).toBeGreaterThan(0);
    });
  });

  it('digest mismatch fails closed', () => {
    withTempDir((dir) => {
      const recordPath = join(dir, 'record.json');
      writeFileSync(recordPath, JSON.stringify(validRecord()));
      const text = readFileSync(recordPath, 'utf8');
      const { violations } = registeredInput(dir, text, new TextEncoder().encode('other bytes'));
      expect(violations).toContain(
        'indexes calibration report is unreadable or does not match the record digest',
      );
    });
  });
});
