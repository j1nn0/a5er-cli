/**
 * Strict own-key-set validation shared by the indexes-side admission sites.
 *
 * `hasExactOwnKeys` decides whether a value carries exactly an expected set of
 * own keys: no missing member, no extra member. It compares the full
 * `Reflect.ownKeys` list — string keys and symbols, enumerable or not — by exact
 * length plus per-key `Object.hasOwn` membership, so a comma-containing key, a
 * non-enumerable extra, or a symbol extra all fail where a joined-string
 * comparison would pass. No property value is read, so getters never run;
 * proxies are out of scope.
 */

/**
 * Whether `value` is an object whose own keys are exactly `expected`.
 *
 * Non-objects fail closed. Length equality plus per-key membership is set
 * equality: with equal lengths, every expected key present means no actual key
 * is unaccounted for.
 */
export function hasExactOwnKeys(value: unknown, expected: readonly (string | symbol)[]): boolean {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null) {
    return false;
  }
  const actual = Reflect.ownKeys(value);
  if (actual.length !== expected.length) {
    return false;
  }
  for (const key of expected) {
    if (!Object.hasOwn(value, key)) {
      return false;
    }
  }
  return true;
}
