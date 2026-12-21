# Knowledge Authoring

Read this reference only when the developer has authorized a knowledge write or when a
proposed write needs a concrete destination.

## Contents

- Follow the Project Topology — reading the owning project's destinations
- Respect the Two Zones — durable knowledge apart from the journal of the work
- Choose the Smallest Useful Identity — specs, shared knowledge, and record kinds
- Allocate a Number Without State — deriving the next identity from current topology
- Author the Web — ordinary relative links, and what never becomes a graph edge
- Keep Current Knowledge Current — correcting, splitting, merging, and removing

## Follow the Project Topology

Read the `relic.yaml` of the project that will own the knowledge write. Its topology is
the sole authority for that project's destinations:

```yaml
topology:
  specs: .relic/specs
  shared: .relic/shared
  records:
    fr: docs/requirements/functional
    nfr: docs/requirements/non-functional
    adr: docs/decisions
    br: docs/business-rules
    gl: docs/glossary
    epic: docs/epics
```

`specs` and `shared` are required. `records` and an optional `journal` map are each
optional, and both declare record kinds the same way:

```yaml
  journal:
    plan: docs/plans
    ticket: docs/tickets
```

The configuration is not a knowledge document. In addition to local topology it may
declare explicit `federation.members`; federation does not replace or merge any member's
topology. Every corpus root is project-owned. Do not assume the example paths, reject
overlapping roots, or copy topology into another file. Derive authored relative links
from the current locations.

When an authorized change spans federated projects, read each owning project's
`relic.yaml` and instructions before writing there. Do not redirect a member record into
the selected root merely because the root can consult it.

## Respect the Two Zones

Every canonical document belongs to one of two zones, decided by the topology:

- **Durable**: specifications, shared documents, and `topology.records` kinds. They
  describe the product as it is now: its rules, conventions, contracts, and the reasons
  behind its decisions.
- **Journal**: `topology.journal` kinds. They document the work: how something is being
  done, how it was split, where it started. They stay searchable and linkable for as long
  as they exist.

The project decides which kinds go in each zone, or whether it keeps a journal at all;
do not propose moving a kind between zones unless the developer raises it.

When a journal exists, a durable document never depends on it. `relic verify` reports a
durable document that links to a journal document or contains an existing journal
document's ID anywhere in its text, code blocks and quotations included. When durable
knowledge came out of journal work, state the rule, decision, or reason itself in the
durable document instead of pointing at the plan or ticket that produced it. Journal
documents may cite anything.

The same holds outside the corpus. Code, tests, scripts, spec artifacts, and agent
instruction files are durable: they exist for as long as the rule they implement holds.
When one of them cites knowledge, in a comment, a docstring, a test name, or a link, it
cites the specification, shared document, or record that states the rule, never the
plan or ticket that produced it. `relic verify` reports a project file or spec artifact
that contains an existing journal ID or links to a journal document, a link from one
into the corpus that does not exist, and, as information only, an ID shaped like a
declared kind that matches no document. Treat that information as a question for the
developer: a typo, a removed document, or a deliberate example.

When you cite knowledge, write the citation in a form Relic can resolve: the document's
ID exactly as written (`ADR-009`, `SHARED-auth`), a specification's folder name
(`027-browser`) or its alias (`SPEC-027`), or a relative path to it. Search finds those,
and `relic verify` can tell when the shaped forms break. A paraphrase such as "spec 027"
or "the browser decision" reads fine but is invisible to both.

Dates and words such as "now" or "previously" are not checked. Whether prose describes
the present is a judgment: write durable documents as the current state, and leave the
story of how it got there to the journal and to Git.

## Choose the Smallest Useful Identity

- A specification synthesizes a feature or system surface in canonical `index.html`.
- Shared knowledge stands independently and is reusable across specifications or
  records.
- An FR captures one user-visible goal as functional behavior with testable acceptance
  criteria.
- An NFR captures a quality attribute with a measurable target.
- An ADR captures a structural decision whose rationale matters to current work.
- A BR captures a domain invariant or policy such as an enum, cardinality, state
  transition, temporal rule, or system boundary.
- A GL entry fixes the project's operational meaning of a domain entity, state, enum,
  or overloaded term whose ordinary reading would be misleading.
- An EPIC captures coordinated delivery scope large enough to benefit from an independent
  implementation boundary.

These are common meanings, not a closed taxonomy. Every lowercase key under
`topology.records` or `topology.journal` declares another record kind whose identity
prefix is the uppercase key. A kind is declared in one zone only. Follow project-owned
definitions, authorship, and lifecycle rules when they exist; Relic does not infer
ownership or make a record append-only.

These are peer nodes in a knowledge web, not a hierarchy. Specifications and EPICs are
common entry points because they aggregate context. No kind owns another document.

Only `id` is required metadata. Preserve optional project fields without imposing their
vocabulary:

```yaml
---
id: FR-016
status: needs-review
owner: platform
---
```

Canonical identities are case-insensitive:

- specification: `001-auth`;
- functional requirement: `FR-001`;
- non-functional requirement: `NFR-001`;
- architecture decision: `ADR-001`;
- business rule: `BR-001`;
- glossary entry: `GL-001`;
- implementation epic: `EPIC-042`;
- project-declared `risk` record: `RISK-001`;
- shared knowledge: `SHARED-auth-api`.

A record's suffix is three or more letters or digits. Relic numbers its own kinds, as
below; a project whose own rules draw random suffixes, such as `TICKET-k3x9p`, keeps
them, and numbering ignores non-numeric suffixes.

Record filenames contain the ID and a readable slug. A specification folder is named by
its ID and contains canonical `index.html`. Other files inside a specification folder
are searchable artifacts, not canonical Relic documents.

## Allocate a Number Without State

For a requested numbered document:

1. Read the applicable root from current topology.
2. Inspect current canonical identities of that kind.
3. Find the greatest valid numeric identity and propose the next value.
4. Check the proposed identity and destination case-insensitively immediately before
   writing.
5. Write directly to the current topology.

There is no persisted counter, lock, reservation, tombstone, or generator. Removing the
greatest current identity permits reuse of that number. Concurrent branches may allocate
the same ID; merge resolution owns that conflict.

If duplicate IDs already exist, offer reconciliation only when relevant: keep one ID and
move another to the next current value, merge overlapping knowledge, or remove obsolete
knowledge. Renames and moves may require link repair. Never reconcile without developer
authorization.

## Author the Web

Use ordinary relative Markdown or HTML links. Links express navigable relationships, not
authority:

```markdown
[Idempotent command](../../requirements/functional/FR-016-idempotent-command.md)
```

Do not invent custom protocols, write backlink lists, maintain a reverse index, or rely
on plain ID mentions as graph edges. If a file moves, search for its previous relative
path and propose repairs. Broken links remain focused maintenance evidence and do not
invalidate unrelated knowledge.

Across federation boundaries, an ordinary ancestor-to-descendant relative link may join
the composed graph. Do not author upward or cross-branch links expecting federation to
make them canonical.

## Keep Current Knowledge Current

Living records may be corrected, rewritten, split, merged, moved, or removed. Explain
material effects and update related current documents when authorized. Do not retain
discarded paths or superseded copies by default; Git is the historical recovery
mechanism.
