/**
 * Test-only loader for the future approval record and its report file.
 *
 * Everything resolves from the repository root derived from this file's own
 * location, never from the process working directory. Report bytes are read raw
 * with no newline conversion: the digest covers content bytes only. A missing
 * record file (`ENOENT`) is the healthy absent state; any other read failure is
 * reported as unreadable and must never be converted into absent.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root, derived from this helper's location. */
export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Repository-relative path of the future approval record (WU-7). */
export const INDEXES_RECORD_RELATIVE_PATH = 'docs/calibration/indexes-budget.json';

/** The record file load: absent only on `ENOENT`, never on other failures. */
export type IndexesRecordFileLoad =
  | { readonly status: 'absent' }
  | { readonly status: 'present'; readonly text: string }
  | { readonly status: 'unreadable'; readonly error: unknown };

/** Absolute path of the record file, for diagnostics only (never in a violation). */
export function indexesRecordAbsolutePath(): string {
  return join(REPO_ROOT, INDEXES_RECORD_RELATIVE_PATH);
}

/** Read the real record file: text when present, absent only on `ENOENT`. */
export function loadIndexesRecordFile(): IndexesRecordFileLoad {
  let raw: Buffer;
  try {
    raw = readFileSync(indexesRecordAbsolutePath());
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') {
      return { status: 'absent' };
    }
    return { status: 'unreadable', error };
  }
  return { status: 'present', text: raw.toString('utf8') };
}

/**
 * Read a repository report file as raw content bytes.
 *
 * The report path is resolved against the repository root and read without an
 * encoding, so no newline conversion applies. A throw means unreadable.
 */
export function readRepositoryReportBytes(reportPath: string): Uint8Array {
  return new Uint8Array(readFileSync(join(REPO_ROOT, reportPath)));
}
