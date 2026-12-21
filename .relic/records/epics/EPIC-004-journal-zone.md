---
id: EPIC-004
status: delivered
---

# The journal: durable records apart from the work that produced them

Delivered. The contract lives in the
[topology and link decision](../decisions/ADR-002-topology-and-relative-links.md), the
[knowledge model](../../shared/SHARED-knowledge-model.md), the
[product specification](../../specs/001-relic-2/index.html), and the
[federation specification](../../specs/002-relic-federation/index.html). This EPIC keeps
only the delivery scope and its evidence; it is itself a journal record.

## Why

Projects kept plans, tickets, and delivery notes in the same topology as their rules and
decisions. Because nothing told them apart, durable documents started citing the work
records, and the corpus drifted toward the project's history instead of its current shape.
`topology.journal` separates the two zones and `relic verify` makes a durable-to-journal
citation visible.

## Delivery scope

- **Core:** `topology.journal` is parsed with the `records` key rules, a kind declared in
  both maps is refused, and `records` is optional. Journal documents are discovered,
  identified, linked, searched, filtered by kind, and composed across federation like
  records. Each document carries its `zone`. The `durable-cites-journal` error runs over
  the composed read model in `packages/core/src/knowledge/journal.ts`.
- **CLI:** documents, summaries, and search results serialize `zone`; human search output
  marks journal results. No new command or flag.
- **Viewer:** catalog filters list journal kinds after durable kinds, and the document page
  marks journal documents. The new diagnostic appears with the others.
- **Skill:** the authoring reference explains the two zones without prescribing which kinds
  go in each; the embedded skill and the self-hosted installations were refreshed through
  `relic install`.
- **Relic's own corpus:** `epic` and `ticket` moved to `journal`. FR-001, SHARED-development,
  and the product specification no longer link to epics; their content already stated the
  knowledge itself.

## Evidence

- Focused core tests in `knowledge-journal.test.ts` cover configuration, zones, links,
  duplicate IDs across zones, search filters, whole-word exact matching, link-only
  citations, projects without a journal, and federation in both directions, including a
  member selected alone.
- CLI tests cover verify output, search zone and kind filtering, and `/api/project` and
  `/api/document` serialization; viewer tests cover journal kinds in the filters.
- Source suites: core 96, CLI 64, viewer 20, engines 25 passing. Lint, typecheck, and the
  distribution trial pass; `relic verify` passes on this repository with the built CLI.
