---
id: EPIC-005
status: delivered
---

# Citations in the project's files: the journal rule for code, and an audit of dangling IDs

Delivered. The contract lives in the
[topology and link decision](../decisions/ADR-002-topology-and-relative-links.md), the
[knowledge model](../../shared/SHARED-knowledge-model.md), the
[product specification](../../specs/001-relic-2/index.html), the
[federation specification](../../specs/002-relic-federation/index.html), and the
[consultability requirement](../requirements/non-functional/NFR-002-safe-consultability.md).
This EPIC keeps only the delivery scope and its evidence; it is itself a journal record.

## Why

The journal exists so the work that produced knowledge can be deleted without opening
other files to remove references. Verify enforced that for durable documents only, while
agents also write IDs into code comments, docstrings, test names, scripts, agent
instruction files, and spec artifacts. The opposite failure, an ID-shaped token that names
nothing, was invisible too.

## Delivery scope

- **Core:** `packages/core/src/knowledge/citations.ts` builds the view's identity index
  (journal IDs and paths, every document ID, ID shapes from declared kinds, corpus roots)
  and reuses the journal rule's whole-word matcher from `journal.ts`. Spec artifacts get
  `durable-cites-journal`, corpus `broken-link`, and `unresolved-citation` in the read
  model; documents get `unresolved-citation`. `projectFileDiagnostics` checks the project
  files verify passes in and emits `project-files-not-checked` when a project has no list.
  ID suffixes moved to `identity.ts`, shared with ID validation in `read-model.ts`.
- **CLI:** `project-files.ts` runs `git ls-files` per reached project; `verify` merges the
  file diagnostics, lists info diagnostics, and passes when every diagnostic is info.
- **Viewer:** catalog items show issue and info counts as separate chips; the artifact
  page shows its diagnostics; the diagnostic list moved to a shared component.
- **Skill:** the authoring reference and `SKILL.md` say code, artifacts, and agent
  instruction files cite durable knowledge, never the journal; installed copies were
  refreshed through `relic install`.
- **Relic's own repository:** the skill's example epic ID and the `relic-2-project`
  fixture epic moved to IDs that do not exist here; the `journal-project` fixture artifact
  now demonstrates an artifact journal citation.
- **Security:** `SECURITY.md` and NFR-002 describe the new read boundary.

## Evidence

- Core `knowledge-citations.test.ts` covers ID shapes, case rules, undeclared kinds, bare
  spec IDs, federated ID resolution, artifact citations and broken links, prose that is
  not a path, the read boundary (escaping links, `..`, absolute paths, corpus and member
  roots, unlisted files), and the not-checked notice. CLI `verify.test.ts` runs Git in
  temporary repositories for code citations, link-only citations, info-only passes,
  ignored, binary, oversized, and escaping files, the non-Git notice, and federation.
- Mission Control, verified read-only on 2026-12-21: 2.5.0 reported no diagnostic there.
  Now 153 `durable-cites-journal` errors in 92 project files (one per file and ID, 261
  occurrences), 1 corpus `broken-link` (a template path in `CLAUDE.md`), and 68
  `unresolved-citation` infos, 67 of them ticket IDs and 56 in test files. Median wall
  time with the npm bundle: verify 138 ms on 2.5.0, 216 ms now; search 148 and 140 ms,
  filter-only search 129 ms on both.
- Source suites: core 103, CLI 70, viewer 21, engines 25 passing. Lint, typecheck, the
  supply-chain check, and the distribution trial pass; `relic verify` passes on this
  repository with the built CLI, with info diagnostics only.
