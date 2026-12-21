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
