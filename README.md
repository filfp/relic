# Relic

> Shared project knowledge for coding agents.

Relic keeps the current boundary of a project's knowledge in the repository so
different developers and coding agents can work from the same context. Its
specification-driven workflow is intentionally lightweight: one central skill
challenges ideas, explores code, and persists only the knowledge the developer
chooses to retain.

Relic does not impose a `specify → clarify → plan → tasks` pipeline, own
`AGENTS.md`, select an agent's search tools, or maintain hidden workflow state.
Code is the authority for implemented behavior; Relic records explain the
current requirements, decisions, boundaries, and intent around it.

## Install

Using npm with Node.js 18 or newer:

```bash
npm install -g relic-cli
```

Or install a native binary through Python tooling:

```bash
uv tool install relic-cli
# or
pip install relic-cli
```

## Start a project

```bash
cd my-project
relic init
relic install --engine codex
```

Supported engines are `claude`, `copilot`, `codex`, and `agents`. The engine name
identifies its project-local path: `codex` installs in `.codex/skills`, while the
portable `agents` target installs in `.agents/skills`. Every target receives the
same Relic reasoning contract; host-specific metadata is installed only where it
applies. Installation does not edit project instructions or application documentation.

Then work with the agent naturally:

```text
Use Relic to roast this feature before we implement it.
```

Explicitly naming Relic is the portable fallback when an agent does not invoke
the skill ambiently.

## Knowledge model

The root `relic.yaml` is the stable entry point and sole topology authority. The
`relic init` command creates only this file. Its default paths use `.relic/` as a
convention, but no
directory is structurally owned or required by Relic:

```text
relic.yaml
.relic/                  # created only when knowledge is written here
  specs/
  shared/
  records/
```

The topology may declare any lowercase record prefix and point each kind anywhere in
the repository. The conventional defaults are functional requirements, non-functional
requirements, architecture decisions, business rules, glossary entries, and epics;
projects may add or omit kinds without a Relic code change. Shared knowledge and typed
records are Markdown. Every canonical specification is one typed HTML document; other
files in its folder are searchable artifacts rather than canonical knowledge.

An optional `journal` map declares record kinds the same way as `records`, for the
work that produces knowledge, such as plans or tickets. Journal documents are searched,
linked, and served like any other record. Specs, shared documents, and `records` kinds
are durable: they describe the product as it is now, and `relic verify` reports a
durable document that links to a journal document or names an existing journal ID.
Code is durable too: verify applies the same rule to spec artifacts and to the files Git
lists outside the corpus, and lists, as information, IDs shaped like a declared kind
that match no document. Which kinds go in each zone is the project's choice.

Documents form a web through ordinary repository-relative links. They are
living records: update the current document when the project's present
knowledge changes and use Git when historical recovery is needed.

## CLI

| Command | Purpose |
|---|---|
| `relic init [--dir path]` | Create the root `relic.yaml` topology |
| `relic install [--engine claude\|copilot\|codex\|agents]` | Install or refresh the central skill |
| `relic search <query...> [--json]` | Search the complete current corpus |
| `relic serve [--port number]` | Serve the read-only interactive knowledge viewer |

In a federated project, `search --json` also lists each reached project's
`address` and its `root` directory, relative to the selected project, so a
result's project-relative `path` can be opened without reading member
configuration.

Without `--engine`, `install` refreshes supported project-local engine roots
that already exist.

## Development

Relic uses Bun with hoisted workspace dependencies.

```bash
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun run test
bun run test:distribution
bun audit
```

The repository self-hosts its current product knowledge. Start from
[relic.yaml](relic.yaml) and the
[Relic 2.0 specification](.relic/specs/001-relic-2/index.html). See
[CONTRIBUTING.md](CONTRIBUTING.md) for package boundaries, validation, and
release preparation.

## Distribution

| Channel | Package |
|---|---|
| npm | `relic-cli` |
| PyPI / uv | `relic-cli` |

[Repository](https://github.com/filfp/relic) ·
[Contributing](CONTRIBUTING.md) ·
[Report an issue](https://github.com/filfp/relic/issues)
