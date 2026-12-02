/**
 * `view/selection.ts` — the neutral object-selection helper (`docs/proposals/indexes-command.md`
 * §10.1, WU-1).
 *
 * **Why it is separate from `view/columns.ts`.** `columns` selects one object by its decoded
 * `PName`; a later projection that is asked about one object needs the same walk with a different
 * answer about *which kinds* it can answer for. The walk, the exact decoded-case-sensitive
 * comparison and the zero/one/many arms are therefore here, and the per-command eligibility policy
 * is a parameter rather than a branch: `columns` answers for entities and views, and the only kind
 * it cannot answer for is a `[Subtype]`, which declares membership and never columns.
 *
 * **Extraction only, no behaviour change.** `selectColumnsObject()` keeps its own arms, order and
 * wording (`none` before `ambiguous` before the ineligible arm) and delegates the walk to
 * `selectObject()` with its policy; no `PName` is interpreted a second way, and nothing here reads
 * the file, the clock or the locale.
 */

import type { ObjectIdentity, ObjectKind } from '../semantic/index.js';

/**
 * What one operand selected from the identities a file declares, before any command has said what
 * it can answer for.
 *
 * `ineligible` is a single exact match whose kind the command cannot answer for; the caller decides
 * how to report it, because the wording and the exit code are the command's, not the walk's.
 */
export type ObjectSelection =
  | { readonly kind: 'selected'; readonly identity: ObjectIdentity }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous'; readonly sectionIndexes: readonly number[] }
  | { readonly kind: 'ineligible'; readonly identity: ObjectIdentity };

/** Which object kinds one command can answer for (the per-command eligibility policy). */
export interface SelectionPolicy {
  readonly eligibleKinds: readonly ObjectKind[];
}

/**
 * `columns` answers for entities and views; a `[Subtype]` is the one exact match it cannot answer
 * for, and reports as the `subtype` arm of `ColumnsSelection`.
 */
export const COLUMNS_SELECTION_POLICY: SelectionPolicy = Object.freeze({
  eligibleKinds: ['Entity', 'View'] as readonly ObjectKind[],
});

/** True when this policy can answer for that kind. */
export function isEligible(policy: SelectionPolicy, kind: ObjectKind): boolean {
  return policy.eligibleKinds.includes(kind);
}

/**
 * The one object whose decoded `PName` equals `name`, or why there is not exactly one.
 *
 * `identities` already holds every entity, view and subtype with a decoded name, in file order, so
 * this is one walk and no second interpretation of `PName`. Case is preserved on both sides: `A`
 * and `a` are different objects. Zero matches and more than one match are answered before the
 * eligibility question, so an ambiguous name stays ambiguous whatever the command can answer for.
 */
export function selectObject(
  identities: readonly ObjectIdentity[],
  name: string,
  policy: SelectionPolicy,
): ObjectSelection {
  const matches = identities.filter((identity) => identity.pname === name);

  if (matches.length === 0) return { kind: 'none' };
  if (matches.length > 1) {
    return { kind: 'ambiguous', sectionIndexes: matches.map((match) => match.sectionIndex) };
  }

  const match = matches[0];
  if (match === undefined) return { kind: 'none' };
  return isEligible(policy, match.kind)
    ? { kind: 'selected', identity: match }
    : { kind: 'ineligible', identity: match };
}
