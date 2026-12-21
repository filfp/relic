import type { CanonicalDocument, KnowledgeDiagnostic } from "./types.ts";

/** One canonical document in the view the rule runs over, with a stable owner label. */
export interface JournalRuleDocument {
  document: CanonicalDocument;
  /** Project owning the document; equal values mean the same project. */
  owner: string;
  /** Canonical documents this document links to, resolved in the same view. */
  linkTargets: Array<{ document: CanonicalDocument; owner: string }>;
}

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Finds every whole-word, exact-spelling occurrence of a known journal ID in `text`.
 * A match may not touch a letter, digit, or underscore on either side, so `PLAN-0091`
 * does not contain `PLAN-009`.
 */
function citedIds(text: string, ids: ReadonlySet<string>): Set<string> {
  const found = new Set<string>();
  if (ids.size === 0) return found;
  const pattern = new RegExp(
    [...ids].sort((left, right) => right.length - left.length).map(escapeRegExp).join("|"),
    "gu",
  );
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const before = start > 0 ? text[start - 1] ?? "" : "";
    const after = text[end] ?? "";
    if (WORD_CHARACTER.test(before) || WORD_CHARACTER.test(after)) continue;
    found.add(match[0]);
  }
  return found;
}

function displayName(document: CanonicalDocument): string {
  return document.id ?? document.path;
}

function diagnostic(
  source: JournalRuleDocument,
  target: string,
): KnowledgeDiagnostic {
  return {
    code: "durable-cites-journal",
    severity: "error",
    message: `${displayName(source.document)} cites ${target}, a journal document; durable documents describe the current product and cannot depend on the journal.`,
    path: source.document.path,
  };
}

/**
 * A durable document must not cite a journal document, by a link that resolves to it or
 * by an existing journal document's ID anywhere in its source text. Every journal ID in
 * the view counts, whichever project owns it. Journal documents may cite anything.
 *
 * Returns the new diagnostics keyed by the durable document that receives them.
 */
export function journalCitationDiagnostics(
  view: readonly JournalRuleDocument[],
): Map<CanonicalDocument, KnowledgeDiagnostic[]> {
  const result = new Map<CanonicalDocument, KnowledgeDiagnostic[]>();
  const journalIds = new Set(
    view.flatMap((item) =>
      item.document.zone === "journal" && item.document.id ? [item.document.id] : []
    ),
  );
  const hasJournal = view.some((item) => item.document.zone === "journal");
  if (!hasJournal) return result;

  for (const item of view) {
    if (item.document.zone !== "durable") continue;
    const cited = new Map<string, KnowledgeDiagnostic>();
    for (const target of item.linkTargets) {
      if (target.document.zone !== "journal") continue;
      const name = target.document.id ??
        (target.owner === item.owner
          ? target.document.path
          : `${target.owner}/${target.document.path}`);
      if (!cited.has(name)) cited.set(name, diagnostic(item, name));
    }
    for (const id of citedIds(item.document.source, journalIds)) {
      // A document naming its own identity is not a citation.
      if (id === item.document.id) continue;
      if (!cited.has(id)) cited.set(id, diagnostic(item, id));
    }
    if (cited.size > 0) {
      result.set(
        item.document,
        [...cited.entries()]
          .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
          .map(([, value]) => value),
      );
    }
  }
  return result;
}
