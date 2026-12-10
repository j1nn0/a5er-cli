/**
 * Enable guard for the registered `indexes` command's approved budget
 * (`docs/proposals/indexes-command.md` section 10.2 items 6-7, facet T-39c).
 *
 * The guard is pure: it decides over injected inputs only, launches no CLI, touches
 * no network, and reads no files at import time. The only I/O is the injected
 * `readReportBytes`, which the guard calls at most once and only when a registered
 * table entry requires the digest check. A missing, malformed, unapproved, or
 * mismatching input fails closed with fixed value-free violation text.
 */

import { createHash } from 'node:crypto';
import { withResourceBudget } from './budget/index.js';
import type { ResourceBudget } from './budget/index.js';
import { parseApprovalRecord } from './approval-record.js';
import type { IndexesApprovalRecord } from './approval-record.js';
import { hasExactOwnKeys } from './strict-keys.js';

/** A command table as far as this guard reads it: an optional `indexes` budget. */
export interface IndexesGuardTable {
  readonly indexes?: { readonly budget: ResourceBudget };
  readonly [other: string]: unknown;
}

/** The shipped defaults as far as this guard reads them: an optional budget. */
export interface IndexesGuardDefaults {
  readonly indexes?: ResourceBudget;
  readonly [other: string]: unknown;
}

/** Injected guard inputs, verifiable in-process for every registered state. */
export interface IndexesEnableInput {
  readonly table: IndexesGuardTable;
  readonly defaults: IndexesGuardDefaults;
  readonly record: unknown;
  readonly readReportBytes: (reportPath: string) => Uint8Array;
}

/** The canonical comparison form: the record's profile plus its five ceilings. */
function canonicalBudget(record: IndexesApprovalRecord): ResourceBudget {
  return {
    profile: record.profile,
    ...record.ceilings,
  };
}

/** SHA-256 of raw content bytes as lowercase hex, with no newline conversion. */
function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Whether `candidate` carries exactly the canonical profile plus five ceilings.
 *
 * Full value equality over the strict own-key set: no missing, no extra, no
 * comma-joined decoy. The table budget already passed `withResourceBudget`, so
 * this is the deep-equal half of the comparison, not a second validation.
 */
function budgetsEqual(candidate: ResourceBudget, canonical: ResourceBudget): boolean {
  if (candidate.profile !== canonical.profile) return false;
  if (candidate.profile !== 'indexes' || canonical.profile !== 'indexes') return false;
  return (
    candidate.composedColumnsUpperBound === canonical.composedColumnsUpperBound &&
    candidate.relationColumnCountUpperBound === canonical.relationColumnCountUpperBound &&
    candidate.entityFieldOccurrences === canonical.entityFieldOccurrences &&
    candidate.contentLineOccurrences === canonical.contentLineOccurrences &&
    candidate.indexColumnCountUpperBound === canonical.indexColumnCountUpperBound &&
    hasExactOwnKeys(candidate, [
      'composedColumnsUpperBound',
      'contentLineOccurrences',
      'entityFieldOccurrences',
      'indexColumnCountUpperBound',
      'profile',
      'relationColumnCountUpperBound',
    ])
  );
}

/**
 * Violations that keep the `indexes` command disabled.
 *
 * Unregistered (`table.indexes` absent) is violation-free when `defaults.indexes`
 * is absent, whether a record is absent or present, and reports one violation when
 * `defaults.indexes` is present. Registered requires all of: a present, parsable,
 * and valid record; the approved calibration digest equal to the SHA-256 of the
 * actual report content bytes; a table budget that passes `withResourceBudget`;
 * a table budget deep-equal to the canonical record form; and `defaults.indexes`
 * the same object as the table budget. Every message is fixed text that names the
 * fault without repeating record content, paths, or digests.
 */
export function indexesEnableViolations(input: IndexesEnableInput): readonly string[] {
  const tableIndexes = input.table.indexes;
  if (tableIndexes === undefined) {
    if (input.defaults.indexes !== undefined) {
      return ['defaults.indexes is present without a registered indexes command'];
    }
    return [];
  }

  const violations: string[] = [];
  let record: IndexesApprovalRecord | null = null;
  if (input.record === undefined || input.record === null) {
    violations.push('indexes is registered without an approval record');
  } else {
    try {
      record =
        typeof input.record === 'string'
          ? parseApprovalRecord(JSON.parse(input.record) as unknown)
          : parseApprovalRecord(input.record);
    } catch {
      violations.push('indexes approval record is malformed');
    }
  }

  if (record !== null) {
    let digestMatches = false;
    try {
      // Case is normalized at comparison time only: the record content is never rewritten.
      digestMatches =
        sha256Hex(input.readReportBytes(record.calibration.report)) ===
        record.calibration.sha256.toLowerCase();
    } catch {
      digestMatches = false;
    }
    if (!digestMatches) {
      violations.push(
        'indexes calibration report is unreadable or does not match the record digest',
      );
    }
  }

  let budgetValid = false;
  try {
    withResourceBudget(tableIndexes.budget);
    budgetValid = true;
  } catch {
    violations.push('indexes table budget is not a valid indexes budget');
  }

  if (record !== null && budgetValid) {
    if (!budgetsEqual(tableIndexes.budget, canonicalBudget(record))) {
      violations.push('indexes table budget does not match the approved ceilings');
    }
  }

  if (input.defaults.indexes !== tableIndexes.budget) {
    violations.push('indexes default budget is not the registered table budget');
  }

  return violations;
}
