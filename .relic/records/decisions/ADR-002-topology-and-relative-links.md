---
id: ADR-002
---

# Project-owned topology, explicit federation, and relative links

Each selected project's root relic.yaml is its only machine-readable project authority.
Its required `topology` object declares the local corpus. Federation adds an optional
sibling `federation.members` map of explicit local project
edges. A reached member's own federation declarations are traversed transitively; Relic
does not add another configuration file, registry, or knowledge node.

The nearest regular, non-symlinked relic.yaml found from the working directory selects
the complete invocation boundary. Relic does not search above it for an ancestor
federation. A monorepo root can therefore expose global and transitively reachable
member knowledge, while work started inside a backend remains bounded to the backend's
own selected federation subtree.

Topology belongs to the project that consumes the corpus. Its roots may point into a
project-contained submodule used as durable shared storage without requiring that storage
repository to have Relic configuration. A federation member is different: it is an
independently usable Relic project with its own relic.yaml, topology, identities,
governance, graph, diagnostics, and filesystem boundary. It may be an ordinary package
or directory and does not need to be a Git repository or submodule.

Federation membership controls visibility, not semantic precedence or mutation
authority. The selected root composes independent read models through explicit member
edges and identifies them with hierarchical, view-local key paths beginning at `root`.
Document IDs remain owned by their projects and are never prefixed or rewritten. Equal
IDs, paths, or local member keys under different projects are not conflicts. Intentional
overlap between project corpus topologies is a developer ownership choice and is not
globally deduplicated or diagnosed.

Federation edges that reach the same project realpath are configuration ambiguity. Each
realpath is loaded once across the composed tree; the shortest valid address wins, with
lexical ordering as the equal-depth tie-breaker, and repeated edges receive localized
diagnostics without traversal. No project can declare itself as a member. Federation
parsing and local topology parsing remain isolated whenever a reached YAML is safe and
structurally readable.

## Durable knowledge and the journal

`topology` requires `specs` and `shared`. Its `records` and `journal` maps are each
optional, and both declare project-defined record kinds the same way: a lowercase key
that is not reserved, mapped to a contained Markdown root, with document identities whose
prefix is the uppercase key. A kind is declared in one map only; an absent map declares
no kinds. A project may declare only `journal`.

The topology divides the canonical corpus into two zones that differ only in how their
documents age:

- **Durable:** specs, shared documents, and `records` kinds. They describe the product as
  it is now.
- **Journal:** `journal` kinds. They document the work that produces knowledge: how
  something is being done, how it was split, where it started.

Both zones are canonical corpus, as opposed to spec artifacts. Search, links, backlinks,
identities, duplicate-ID detection, and federation composition treat journal documents
exactly like records, and search does not weigh the zone. The read model records each
document's zone and the HTTP API serializes it. Only `specs` and `shared` are always
durable.

A durable document cannot cite a journal document. A citation is an ordinary link that
resolves to a journal document, or an existing journal document's ID anywhere in the
durable document's source text, code blocks and quotations included, matched as a whole
word with its exact spelling. Only IDs of journal documents that exist are matched, so a
generic example matches nothing and a longer identity never matches a shorter one. A
document naming its own identity does not cite itself. Journal documents may cite durable and journal documents freely, and
durable documents may cite each other.

Each citation is a `durable-cites-journal` error. Its message states what happened
without prescribing where the content should go, because the topology belongs to the
project. The rule runs over the composed read model: every reached project's durable
documents are checked against every journal document and ID in the selected view,
whichever project owns them, so the diagnostics follow the selected root like the rest
of the read model.

Declaring `journal` is the opt-in. There is no severity setting, exception marker, date or
temporal-word check, or required kind. A durable document never needs a journal
citation: when the reason for a decision matters, the decision states the reason itself.
Whether prose describes the present is a judgment left to authors and the skill.
Projects without `journal` behave as if the zone did not exist.

## Citations outside the corpus

The corpus is not the only durable text. Code, tests, scripts, agent instruction files,
and spec artifacts are written to work for as long as a rule holds, so the journal rule
covers them too, and keeping the journal deletable never requires opening other files to
remove references.

`relic verify`, and only verify, scans two kinds of file besides documents:

- **Project files:** the files Git lists for each reached project, tracked or untracked
  but not ignored, minus that project's corpus roots (spec, shared, record, and journal)
  and minus the roots of federation members inside it, which are scanned as their own
  projects.
- **Spec artifacts:** the text artifacts inside spec folders, durable like the
  specification that holds them.

Binary files (a NUL byte in the first 8,000 bytes) and project files over 1 MiB are
skipped. The CLI obtains each project's list from Git and passes it to core; core reads
only listed paths that resolve inside the project root and never follows a link that
leaves it. A project that is not in a Git repository, or where Git cannot run, has no
project files; verify reports one `project-files-not-checked` info diagnostic for it and
still checks its documents and artifacts. Search, serve, and the viewer never read
project files; spec artifacts are already part of the read model, so their diagnostics
appear in serve like any other.

Three rules apply to project files and spec artifacts:

- **Journal citations:** `durable-cites-journal` with the matching used for documents,
  plus any relative path in the file that resolves to a journal document.
- **Broken links into the corpus:** `broken-link`, the documents' code and warning
  severity, for a literal relative path that points into a corpus root and does not
  exist. A path token counts when it starts with `./` or `../`, or when its last segment
  has a file extension; a path without `./` or `../` is read relative to the file only
  when its first segment exists next to it. Paths that land outside every corpus root,
  such as imports, are not Relic's concern.
- **Unresolved citations:** an `unresolved-citation` info diagnostic for a token with the
  ID shape of a declared `shared`, record, or journal kind that no document in the
  selected view has. The shape is the kind's prefix in uppercase exactly as Relic writes
  identities (`ADR-`, `SHARED-`), followed by the suffix Relic accepts for that kind;
  lowercase and mixed-case forms such as `epic-description` are not citations, and bare
  spec IDs are never matched because a spec folder name carries no citation prefix. An
  ID that differs from a document's only in letter case resolves, because identities are
  case-insensitive. Documents are audited the same way.
- **Spec alias:** a specification may also be cited as `SPEC-<digits>` (three or more
  digits, prefix in uppercase), an alias and not a second identity: the spec's ID stays
  its folder name, documents still declare the folder name, and the duplicate-ID rules
  are unchanged. The alias resolves to the spec whose folder name starts with exactly
  those digits and a hyphen (`SPEC-001` reaches `001-relic-2`; `SPEC-1` does not), and
  only when exactly one spec in the selected view, federation included, has that number.
  `SPEC-<digits>` is always an ID shape for the audit. With no such spec the diagnostic
  is the ordinary `unresolved-citation`; with several it is `unresolved-citation` as
  well, and its message says the alias is ambiguous and names the candidates. Spec
  numbers need not be unique. Search accepts the alias wherever it accepts a document
  ID; relative links stay paths.

A broken link is a path that does not exist on disk; an unresolved citation is an ID that
only Relic could resolve through the topology. They are different failures and may
appear in the same line. The audit names the file and the token and does not decide
whether it is a typo, a removed document, or a deliberate example; that is the
developer's call.

The rules run over the selected view: each reached project's files are checked against
every journal ID and every document ID in it, and the ID shapes come from every kind
declared in it. Info diagnostics never fail verify: it passes when every diagnostic is
`info` and lists them all in its human and JSON output. There is no extra command,
severity key, exception marker, or automatic fix.

## Links and maintenance

Canonical documents remain peer nodes. Ordinary project-relative links create graph
edges and derived backlinks; IDs are catalog identities, not a custom link protocol.
In a composed view, an ancestor document may link through an ordinary contained path to
a canonical document or artifact in any reachable descendant. The corresponding backlink
exists only in a view containing both projects. Descendant links do not federate upward
or across branches and cannot escape the selected subtree.

For automated maintenance, the composed read model derives a warning for
member-authored relative links that escape their own project boundary. Serve exposes
the project-address-qualified diagnostic; `relic verify` reports it with every other
diagnostic and exits unsuccessfully on any warning or error, giving agent gates a repair signal without
granting an exception to the link boundary. Search returns results without maintenance
diagnostics.

Topology or membership changes may orphan authored paths. The read model exposes broken
links and the skill may propose a grep-assisted repair, but Relic does not rewrite or
synchronize corpora automatically. The developer may explicitly authorize coordinated
writes in the root and members; each project remains authoritative for its destination.

See the [knowledge model](../../shared/SHARED-knowledge-model.md),
[read-only access requirement](../requirements/functional/FR-002-read-only-knowledge-access.md),
and [federation specification](../../specs/002-relic-federation/index.html).
