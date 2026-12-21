# Security Policy

Relic reads repository knowledge, installs project-local skill files, and serves a
localhost-only viewer. Treat repository-authored canonical documents and artifacts as
untrusted input. Security issues include path or symbolic-link escapes, active content
execution, unsafe artifact delivery, writes outside the selected engine root,
unexpected network exposure, and compromised distribution artifacts.

## Read boundaries

Search, serve, and the viewer read only the canonical corpus and spec artifacts declared
by `relic.yaml`. `relic verify` also reads the project files Git lists, to check their
citations, and that is the only read beyond the corpus:

- the CLI runs `git -c core.fsmonitor=false ls-files -z --cached --others
  --exclude-standard` in each reached project directory, with an argument array and no
  shell, and passes the list to core; core never spawns a process;
- core reads a listed path only when it is relative, has no `..` segment, resolves inside
  the project root, and still resolves inside it after symbolic links are followed;
- directories, binary files, files over 1 MiB, corpus roots, and federation member roots
  are skipped; nothing is written, and file contents appear only in diagnostics that name
  a path and an identifier or relative path found in it.

Without a Git repository or a `git` binary, verify reads no project files and says so.

## Supported Versions

Only the latest published version of `relic-cli` receives security fixes.

| Version | Supported |
|---|---|
| latest | ✅ |
| older | ❌ |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Report privately via GitHub's built-in mechanism:
**[Report a vulnerability](https://github.com/filfp/relic/security/advisories/new)**

Include:

- the affected Relic version and installation channel;
- a description of the vulnerability and its potential impact;
- minimal steps or a repository fixture that reproduces it;
- any suggested fix or containment if you have one.

You will receive a response within 7 days. If the issue is confirmed, a fix will be
released as soon as possible and you will be credited in the changelog unless you
prefer to remain anonymous.

Do not include secrets, private repository content, or production credentials in a
report. Use synthetic knowledge files whenever possible.
