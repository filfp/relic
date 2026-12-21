---
id: EPIC-005
---

# Citations in the project's files: the journal rule for code, and an audit of dangling IDs

Proposed, not accepted. Nothing here changes behavior until the developer approves it. While
it is a proposal, this EPIC holds the whole contract. On acceptance the contract moves to
[ADR-002](../decisions/ADR-002-topology-and-relative-links.md), the knowledge model and the
product specification, and this EPIC keeps only the delivery scope.

## Problem

The journal exists so the work that produced knowledge can be deleted once it stops being
useful, without opening other files to remove references. Verify enforces that for durable
documents, but the corpus is not the only place that cites knowledge. Agents write IDs into
code comments, docstrings, test names, scripts, agent instruction files and spec artifacts.
Code is durable too: it is written to run for as long as a rule holds. When it cites a plan
or a ticket, the journal can no longer be deleted freely, and nothing reports it.

The opposite also happens. A file cites an ID that has the shape of a topology kind but
names nothing: a typo, a document that was removed, or a deliberate example. Relic cannot
tell which, but it can show where they are.

## Decision

### Scanned files

Two kinds of file are scanned besides documents:

- **Project files:** the files Git lists for the project, tracked or untracked but not
  ignored, minus the project's corpus (its spec, shared, record and journal roots) and minus
  the roots of federation members reached from it, which are read as their own projects.
- **Spec artifacts:** the text artifacts inside spec folders. They are durable like the
  specification that holds them.

Binary files and files over a size limit are skipped. A project that is not a Git
repository, or where Git is unavailable, has no project files; verify then reports an `info`
diagnostic saying project files were not checked, and still checks documents and artifacts.

The CLI obtains the file list from Git and passes it to core; core does not spawn processes.
Reading project files is a new read boundary and is covered in `SECURITY.md`: paths come only
from Git's list, are resolved inside the project root, and are never followed through links
that leave it.

### Durable files cannot cite the journal

The `durable-cites-journal` error extends from durable documents to project files and spec
artifacts, with the same matching: only IDs of journal documents that exist, as whole words
with exact spelling, anywhere in the file. A relative link from a scanned file to a journal
document is also a citation.

### Audit: citations that name nothing

Two different failures can appear in the same file, or in the same line, and are reported
separately:

- **A broken link** is a literal relative path that does not exist on disk. Documents already
  report it as `broken-link`. Project files and spec artifacts now report it too, with the
  same code and severity, but only for paths that point into a corpus root (spec, shared,
  record or journal); other relative paths in code, such as imports, are not Relic's concern.
- **An unresolved citation** is an ID that only Relic can resolve, because it indexes the
  corpus by topology. Verify gains one `info` diagnostic, `unresolved-citation`, raised for a
  document, artifact or project file that contains a token with the ID shape of a declared
  `shared`, record or journal kind that no document in the selected view has. The shape is the
  kind's prefix written in uppercase, exactly as Relic's IDs are written (`ADR-`, `SHARED-`),
  followed by the suffix Relic already accepts for that kind. Lowercase or mixed-case forms
  such as `epic-description` are not citations. Bare spec IDs are not matched, because a spec
  folder name has no prefix that marks it as a citation.

The audit message names the file and the token and does not call it an error, for example:
"apps/kernel/src/close.ts names ADR-014, which has the shape of an adr ID but matches no
document." Test fixtures and examples will appear; the developer decides whether each is
noise or a broken reference.

`info` diagnostics, this one and the not-checked notice, never fail verify. Today verify
fails on any diagnostic; with this change it passes when every diagnostic is `info`, and
reports them all in human and JSON output.

### Federation

The rules run over the selected view, as the journal rule does for documents: each reached
project's files are checked against every journal ID and every document ID in the view.

### What is deliberately left out

- **No new command.** The audit is part of `verify`; the public surface stays at five
  commands.
- **No severity key and no exception marker.** The journal citation is an error wherever it
  appears; the audit is information.
- **No search or viewer cost.** Project files are read only by `verify`. Search, serve and
  the viewer do not read them and answer exactly as fast as today.
- **No fixing.** Verify reports; it never edits a file.
- **No check of bare spec IDs**, for the reason above.

## Consequences

- **CLI:** lists project files through Git for each reached project and passes them to core
  with the read model; reports the new diagnostics like the others, and passes verify when
  every diagnostic is `info`.
- **Core:** scans project files and text artifacts with the existing matching, extends
  `broken-link` to corpus paths in them, adds `unresolved-citation` and the not-checked notice, and derives each kind's ID shape from the
  topology.
- **Viewer:** shows the new diagnostics with the others; info diagnostics stay visually
  distinct from errors.
- **Skill:** the authoring guidance says code, artifacts and agent instruction files cite
  durable knowledge, never the journal.
- **Security:** `SECURITY.md` and NFR-002 describe the new read boundary.
- **Relic's own repository:** the skill's authoring guide, its three installed copies and the
  core fixture `EPIC-001-authentication.md` use `EPIC-001` as an example, which is a real
  journal ID here; they move to example IDs that do not exist. Test IDs such as `TICKET-042`
  and `TICKET-k3x9p` appear only as audit information.
- Existing projects that adopted the journal will see new errors where code cites plans or
  tickets. Mission Control, measured on 2026-12-21, had 247 such citations in 90 files, all
  matched by existing plan IDs, and no fixture noise from that rule; the audit would list
  41 fixture ticket IDs that name no ticket.
