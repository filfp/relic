/**
 * The ID suffixes Relic accepts. Canonical identities are case-insensitive; the prefix is
 * `SHARED` for shared documents and the uppercase kind for records.
 */

/** A shared document's ID suffix after `SHARED-`. */
export const SHARED_ID_SUFFIX = "[A-Za-z0-9][A-Za-z0-9-]*";

/** A record suffix is three or more letters or digits: sequential numbers or random draws. */
export const RECORD_ID_SUFFIX = "[A-Za-z0-9]{3,}";

/**
 * The shared suffix as it is recognized inside running text: the accepted suffix without
 * a trailing hyphen, which reads as punctuation.
 */
export const SHARED_ID_SUFFIX_IN_TEXT = "[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?";

/**
 * A specification may also be cited as `SPEC-<digits>`: an alias for the spec whose folder
 * name starts with exactly those digits and a hyphen. The alias is not an identity; the
 * spec's ID stays its folder name. Three or more digits, as in spec folder names.
 */
export const SPEC_ALIAS_PREFIX = "SPEC";
export const SPEC_ALIAS_SUFFIX = "[0-9]{3,}";

const SPEC_ALIAS = /^SPEC-([0-9]+)$/;

export type SpecAliasResolution =
  | { status: "resolved"; id: string }
  | { status: "ambiguous"; candidates: string[] }
  | { status: "unresolved" };

/** The digits an alias must equal: the leading number of a spec folder name. */
function specNumber(specId: string): string | undefined {
  return /^([0-9]{3,})-/.exec(specId)?.[1];
}

/**
 * Resolves a `SPEC-<digits>` token against the spec IDs of a view (any digit count is
 * tried; only three or more are audited as a citation shape). The digits must equal
 * the spec's leading number exactly (`SPEC-27` does not reach `027-browser`) and exactly one
 * spec may carry that number. A token that is not an alias returns `undefined`.
 */
export function resolveSpecAlias(
  token: string,
  specIds: Iterable<string>,
): SpecAliasResolution | undefined {
  const digits = SPEC_ALIAS.exec(token)?.[1];
  if (digits === undefined) return undefined;
  const candidates = [...new Set(specIds)]
    .filter((id) => specNumber(id) === digits)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  if (candidates.length === 1) return { status: "resolved", id: candidates[0]! };
  if (candidates.length > 1) return { status: "ambiguous", candidates };
  return { status: "unresolved" };
}
