---
id: EPIC-004
---

# The journal: durable records apart from the work that produced them

Proposed, not accepted. Nothing here changes behavior until the developer approves it. While
it is a proposal, this EPIC holds the whole contract. On acceptance the contract moves to
[ADR-002](../decisions/ADR-002-topology-and-relative-links.md) and the topology specification,
and this EPIC keeps only the delivery scope; those durable documents describe the result and
do not cite this EPIC.

## Problem

Relic's corpus is meant to hold the current knowledge of a product: its rules, conventions,
and the reasons behind its decisions. In practice projects also keep the work that produced
that knowledge in the same topology: plans, tickets, delivery notes. Both are useful and both
deserve to be searchable, but they age differently. A rule stays true until it is changed; a
plan describes how something was built and is finished once it is done.

Because the topology does not distinguish them, durable documents start leaning on the work
records. A specification says what changed in which plan, a decision says it came from a
ticket, and over time the corpus reads as the project's history instead of its current shape.
Nothing in the read model makes that drift visible.

## Decision

`topology` gains an optional `journal` map, declared exactly like `records`:

```yaml
topology:
  specs: docs/specs
  shared: docs/shared
  records:
    adr: docs/records/decisions
    gl: docs/records/glossary
  journal:
    plan: docs/plans
    ticket: docs/tickets
```

Both zones are part of the canonical corpus in Relic's existing sense: journal documents are
canonical documents, as opposed to spec artifacts. The zones only say how a document ages.

- **Durable:** `specs`, `shared` and the `records` kinds. Durable documents describe the
  product as it is now.
- **Journal:** the `journal` kinds. They document the work: how something is being done, how
  it was split, where it started. Journal documents stay in the corpus for as long as they
  exist, because they carry useful, recoverable context.
- **`records` becomes optional too.** Today a topology must declare `specs`, `shared` and
  `records`, so a project with no record kinds has to write an empty map. With this change
  `specs` and `shared` stay required, and `records` and `journal` are each optional; an absent
  map means no kinds of that zone. A project may declare only `journal`.
- Only record kinds can be journal kinds; `specs` and `shared` are always durable. Journal kind
  keys follow the same rules as `records` keys: reserved keys, the lowercase format, and IDs
  whose prefix matches their kind. A kind is declared once, in `records` or in `journal`,
  never in both.

### Search and viewer

Search does not weigh the zone: once loaded, journal documents are indexed, ranked, and
returned like any other record, in the selected project and in every federation member. The
viewer does not hide or demote journal documents, and shows the new diagnostic the way it
shows every other verify diagnostic today.

### Verify

Verify gains one diagnostic, always an error:

- **A durable document cites a journal document.** A citation is a link to a journal document
  or a journal document's ID in the durable document's text. Relic knows every journal ID
  from the read model, so the check is exact and does not depend on the language the corpus
  is written in.
- **Matching.** Only IDs of journal documents that exist are matched, as whole words with
  their exact spelling, anywhere in the document's text, code blocks and quotations included.
  Spec artifacts are not documents and are not scanned. A generic example such as
  `TICKET-123` matches nothing unless that ticket exists, and `PLAN-0091` does not match
  `PLAN-009`.
- **Federation.** The rule is the same for every project the invocation reaches, applied to
  each in turn: a durable document is checked against every journal ID in the read model,
  whichever reached project owns it. Because a nested invocation reaches only its own
  federation subtree, the set of journal IDs, and so the diagnostics, follow the selected
  root like everything else in the read model.

Journal documents may cite durable documents and other journal documents freely. Durable
documents may cite each other freely.

The diagnostic states what happened and does not prescribe where the content should go,
because the topology belongs to the project. For example: "specs/021-headless-agents cites
PLAN-009, a journal document; durable documents describe the current product and cannot
depend on the journal."

### What is deliberately left out

- **No severity key.** Declaring `journal` is the opt-in: a project adopts the rule when it
  moves its work kinds into the zone, and can clean its durable documents before doing so.
  Projects without `journal` behave exactly as today.
- **No exception marker.** A durable document never needs a journal citation. If the reason
  for a decision matters, the decision document states that reason itself; knowing which
  plan or ticket it came from does not belong to the decision.
- **No date or temporal-word checks.** Dates can be legitimate content, and any fixed list of
  temporal words assumes a language Relic cannot know. Whether prose describes the present is
  a judgment, so it stays with authors and the skill's authoring guidance, not with verify.
- **No required kinds.** Relic does not require a journal, a decision kind, or any other kind,
  and does not say which kind should receive the history. The project decides.

## Consequences

- Every layer that reads the topology has to learn the new map, even though only verify
  gives the zone a meaning:
  - **Configuration:** `topology.journal` is parsed and validated like `records` (key rules,
    contained paths, no kind declared in both zones), diagnostics that name
    `topology.records` cover both maps, and `records` stops being required.
  - **Corpus loading and identities:** journal documents are discovered, parsed and given IDs
    like records; duplicate-ID detection spans both zones.
  - **Links and relationships:** links resolve to and from journal documents; the read model
    records each document's zone so verify can tell a durable-to-journal citation apart.
  - **Search:** journal documents are indexed and returned with the rest, and filters by kind
    cover journal kinds.
  - **Federation:** a member's journal is loaded with its corpus and composed like its
    records, and the verify rule runs over the composed read model as described above.
  - **HTTP and viewer:** serialized documents carry their zone, and the viewer lists journal
    kinds.
  - **Skill:** the authoring guidance explains the two zones, without prescribing which kinds
    a project puts in each.
- Existing corpora that cite their work records will fail verify on adoption. That is the
  intended signal; adoption is the project's choice.
- Relic's own corpus is the first candidate: its `epic` and `ticket` kinds move to `journal`,
  as would plans and spikes if it kept them. This document is itself a journal record.
