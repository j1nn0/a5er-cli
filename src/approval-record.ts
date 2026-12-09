/**
 * Approval record for the dark `indexes` command
 * (`docs/proposals/indexes-command.md` section 10.2 item 5, facet T-39c).
 *
 * The record is the only place the approved ceilings are written: test code carries
 * none, and this document sets no value. WU-7 writes the real file at
 * `docs/calibration/indexes-budget.json`; this module only models its shape and
 * validates an injected value. No file is read here and no record is created.
 *
 * Validation is explicit and closed: every member is checked at runtime, a missing
 * or extra member fails, and every message is fixed text that names the member at
 * fault without repeating any record content. Every validated object is a plain
 * data object — normal JSON objects including null-prototype ones are accepted,
 * while arrays, non-objects, and class instances are rejected — and every level
 * carries exactly its declared own keys, checked over the full own-key list so
 * non-enumerables, symbols, and comma-joined decoys all fail.
 */
import { hasExactOwnKeys } from './strict-keys.js';
/** The five ceilings the record carries, one per `indexes` budget member. */
export interface IndexesRecordCeilings {
  readonly composedColumnsUpperBound: number;
  readonly relationColumnCountUpperBound: number;
  readonly entityFieldOccurrences: number;
  readonly contentLineOccurrences: number;
  readonly indexColumnCountUpperBound: number;
}

/** The calibration the approval addresses, by report path and content digest. */
export interface IndexesRecordCalibration {
  /** Repository path of the calibration report, as stored. */
  readonly report: string;
  /** SHA-256 of the report file's content bytes, 64 hex digits of either case. */
  readonly sha256: string;
}

/** The independent approval of the recorded ceilings and digest. */
export interface IndexesRecordApproval {
  readonly decision: 'approved';
  readonly approver: string;
  readonly date: string;
  readonly url: string;
}

/** The future-use approval record for the `indexes` profile. */
export interface IndexesApprovalRecord {
  readonly schema: 1;
  readonly profile: 'indexes';
  readonly ceilings: IndexesRecordCeilings;
  readonly calibration: IndexesRecordCalibration;
  readonly approval: IndexesRecordApproval;
}

/** The record module's own contract violation: the value is not a usable record. */
export class ApprovalRecordError extends Error {
  /** Build the error from a fixed reason that names the member at fault, never from content. */
  constructor(reason: string) {
    super(`approval record: ${reason}`);
    this.name = 'ApprovalRecordError';
  }
}

/** The top-level members a record declares, in sorted order. */
const TOP_LEVEL_MEMBERS = ['approval', 'calibration', 'ceilings', 'profile', 'schema'] as const;

/** The ceiling members a record carries, in sorted order. */
const CEILING_MEMBERS = [
  'composedColumnsUpperBound',
  'contentLineOccurrences',
  'entityFieldOccurrences',
  'indexColumnCountUpperBound',
  'relationColumnCountUpperBound',
] as const;

/** The calibration members a record carries. */
const CALIBRATION_MEMBERS = ['report', 'sha256'] as const;

/** The approval members a record carries. */
const APPROVAL_MEMBERS = ['decision', 'approver', 'date', 'url'] as const;

type CeilingMember = (typeof CEILING_MEMBERS)[number];

/**
 * `value` when it is a plain data object, else an `ApprovalRecordError`.
 *
 * Plain means the prototype is `Object.prototype` or `null`, so normal JSON
 * objects — including null-prototype data objects — pass while arrays,
 * non-objects, and class instances fail. The check is the same at the top level
 * and for every nested object.
 */
function checkedObject(value: unknown, reason: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApprovalRecordError(reason);
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new ApprovalRecordError(reason);
  }
  return value as Record<string, unknown>;
}

/**
 * `value` when it is a non-blank string, else an `ApprovalRecordError` naming `field`.
 *
 * Blank means empty or whitespace-only (spaces, tabs, newlines); the accepted
 * value is returned unchanged, never trimmed.
 */
function checkedNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ApprovalRecordError(`${field} must be a non-empty string`);
  }
  return value;
}

/** `value` when it is a positive safe integer, else an `ApprovalRecordError` naming `member`. */
function checkedCeiling(value: unknown, member: CeilingMember): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new ApprovalRecordError(`the ${member} ceiling is not a positive safe integer`);
  }
  return value;
}

/** The validated ceilings of `value`, with exactly the five declared members. */
function checkedCeilings(value: unknown): IndexesRecordCeilings {
  const ceilings = checkedObject(value, 'ceilings must be an object with exactly five members');
  if (!hasExactOwnKeys(ceilings, CEILING_MEMBERS)) {
    throw new ApprovalRecordError('ceilings must be an object with exactly five members');
  }
  return {
    composedColumnsUpperBound: checkedCeiling(
      ceilings['composedColumnsUpperBound'],
      'composedColumnsUpperBound',
    ),
    relationColumnCountUpperBound: checkedCeiling(
      ceilings['relationColumnCountUpperBound'],
      'relationColumnCountUpperBound',
    ),
    entityFieldOccurrences: checkedCeiling(
      ceilings['entityFieldOccurrences'],
      'entityFieldOccurrences',
    ),
    contentLineOccurrences: checkedCeiling(
      ceilings['contentLineOccurrences'],
      'contentLineOccurrences',
    ),
    indexColumnCountUpperBound: checkedCeiling(
      ceilings['indexColumnCountUpperBound'],
      'indexColumnCountUpperBound',
    ),
  };
}

/** The validated calibration of `value`, with exactly the two declared members. */
function checkedCalibration(value: unknown): IndexesRecordCalibration {
  const calibration = checkedObject(value, 'calibration must be an object');
  if (!hasExactOwnKeys(calibration, CALIBRATION_MEMBERS)) {
    throw new ApprovalRecordError('calibration must be an object with exactly report, sha256');
  }
  const report = checkedNonEmptyString(calibration['report'], 'calibration.report');
  const sha256 = calibration['sha256'];
  if (typeof sha256 !== 'string' || !/^[0-9a-fA-F]{64}$/.test(sha256)) {
    throw new ApprovalRecordError('calibration.sha256 must be 64 hex digits');
  }
  return { report, sha256 };
}

/** The validated approval of `value`, with exactly the four declared members. */
function checkedApproval(value: unknown): IndexesRecordApproval {
  const approval = checkedObject(value, 'approval must be an object');
  if (!hasExactOwnKeys(approval, APPROVAL_MEMBERS)) {
    throw new ApprovalRecordError(
      'approval must be an object with exactly decision, approver, date, url',
    );
  }
  if (approval['decision'] !== 'approved') {
    throw new ApprovalRecordError('approval decision must be approved');
  }
  return {
    decision: 'approved',
    approver: checkedNonEmptyString(approval['approver'], 'approval.approver'),
    date: checkedNonEmptyString(approval['date'], 'approval.date'),
    url: checkedNonEmptyString(approval['url'], 'approval.url'),
  };
}

/**
 * Validate an injected value as an approval record.
 *
 * Every member is checked explicitly: the schema must equal `1`, the profile must
 * equal `indexes`, the ceilings must carry exactly the five members each as a
 * positive safe integer, the calibration report must be a non-blank string with a
 * 64-digit hex digest of either case, and the approval must carry decision `approved`
 * plus non-empty approver, date, and url. A missing member, an extra member, or a
 * value of the wrong type or range throws `ApprovalRecordError` with fixed
 * value-free text. TypeScript types alone are never the validation.
 */
export function parseApprovalRecord(value: unknown): IndexesApprovalRecord {
  const record = checkedObject(value, 'record is not an object');
  if (!hasExactOwnKeys(record, TOP_LEVEL_MEMBERS)) {
    throw new ApprovalRecordError(
      'record must carry exactly schema, profile, ceilings, calibration, approval',
    );
  }
  if (record['schema'] !== 1) {
    throw new ApprovalRecordError('schema must be 1');
  }
  if (record['profile'] !== 'indexes') {
    throw new ApprovalRecordError('profile must be indexes');
  }
  return {
    schema: 1,
    profile: 'indexes',
    ceilings: checkedCeilings(record['ceilings']),
    calibration: checkedCalibration(record['calibration']),
    approval: checkedApproval(record['approval']),
  };
}

/**
 * Parse JSON text as an approval record.
 *
 * A syntax error is the same closed failure as a shape error: `ApprovalRecordError`
 * with fixed text that repeats neither the text nor any record content.
 */
export function parseApprovalRecordText(text: string): IndexesApprovalRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new ApprovalRecordError('record text is not valid JSON');
  }
  return parseApprovalRecord(parsed);
}
