import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  loadFederatedKnowledgeProject,
  loadKnowledgeProject,
  projectFileDiagnostics,
  type KnowledgeDiagnostic,
} from "../knowledge/index.ts";

const temporaryDirectories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "relic-citations-"));
  temporaryDirectories.push(directory);
  return directory;
}

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content, "utf8");
}

const TOPOLOGY =
  "topology:\n  specs: specs\n  shared: shared\n  records:\n    adr: decisions\n  journal:\n    ticket: tickets\n";

function project(): string {
  const root = temporaryDirectory();
  write(root, "relic.yaml", TOPOLOGY);
  write(root, "decisions/ADR-001-storage.md", "---\nid: ADR-001\n---\n\n# Storage\n");
  write(root, "shared/SHARED-auth.md", "---\nid: SHARED-auth\n---\n\n# Auth\n");
  write(root, "tickets/TICKET-k3x9p-fix.md", "---\nid: TICKET-k3x9p\n---\n\n# Fix\n");
  write(root, "specs/001-auth/index.html", '<relic-body id="001-auth"><h1>Auth</h1></relic-body>\n');
  return root;
}

function byCode(diagnostics: KnowledgeDiagnostic[], code: string): KnowledgeDiagnostic[] {
  return diagnostics.filter((item) => item.code === code);
}

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop()!, { recursive: true, force: true });
  }
});

describe("unresolved-citation", () => {
  test("reports uppercase IDs of declared kinds that match no document", () => {
    const root = project();
    write(
      root,
      "shared/SHARED-glossary.md",
      [
        "---",
        "id: SHARED-glossary",
        "---",
        "",
        "# Glossary",
        "",
        "ADR-001, adr-001, SHARED-auth and shared-auth exist. ADR-014 and SHARED-billing- do not.",
        "Adr-014, adr-014, epic-description, FR-001 (undeclared kind) and 002-billing are not citations.",
        "",
      ].join("\n"),
    );

    const loaded = loadKnowledgeProject(root);

    expect(byCode(loaded.diagnostics, "unresolved-citation")).toEqual([
      {
        code: "unresolved-citation",
        severity: "info",
        message:
          "shared/SHARED-glossary.md names ADR-014, which has the shape of an adr ID but matches no document.",
        path: "shared/SHARED-glossary.md",
      },
      {
        code: "unresolved-citation",
        severity: "info",
        message:
          "shared/SHARED-glossary.md names SHARED-billing, which has the shape of a shared ID but matches no document.",
        path: "shared/SHARED-glossary.md",
      },
    ]);
    const document = loaded.documents.find((item) => item.id === "SHARED-glossary")!;
    expect(document.diagnostics.map((item) => item.code)).toContain("unresolved-citation");
  });

  test("uses the suffix Relic accepts for each kind", () => {
    const root = project();
    write(
      root,
      "tickets/TICKET-a1b2c-notes.md",
      "---\nid: TICKET-a1b2c\n---\n\n# Notes\n\nADR-01 is too short; TICKET-zz9z9 and ADR-0021 are shaped.\n",
    );

    const loaded = loadKnowledgeProject(root);

    expect(byCode(loaded.diagnostics, "unresolved-citation").map((item) => item.message)).toEqual([
      "tickets/TICKET-a1b2c-notes.md names ADR-0021, which has the shape of an adr ID but matches no document.",
      "tickets/TICKET-a1b2c-notes.md names TICKET-zz9z9, which has the shape of a ticket ID but matches no document.",
    ]);
  });

  test("checks against every document ID in the federated view", () => {
    const root = project();
    write(
      root,
      "relic.yaml",
      `${TOPOLOGY}federation:\n  members:\n    api: services/api\n`,
    );
    write(
      root,
      "services/api/relic.yaml",
      "topology:\n  specs: specs\n  shared: shared\n  records:\n    br: rules\n",
    );
    write(
      root,
      "services/api/rules/BR-001-limit.md",
      "---\nid: BR-001\n---\n\n# Limit\n\nFollows ADR-001 and SHARED-auth; ADR-002 is missing.\n",
    );

    const aggregate = loadFederatedKnowledgeProject(root);

    expect(aggregate.diagnostics
      .filter((item) => item.diagnostic.code === "unresolved-citation")
      .map((item) => [item.project.join("/"), item.diagnostic.message])).toEqual([
      [
        "root/api",
        "rules/BR-001-limit.md names ADR-002, which has the shape of an adr ID but matches no document.",
      ],
    ]);
  });
});

describe("spec artifacts", () => {
  test("may not cite the journal and report broken links into a corpus root", () => {
    const root = project();
    write(
      root,
      "specs/001-auth/notes.md",
      [
        "Born in TICKET-k3x9p; see [the ticket](../../tickets/TICKET-k3x9p-fix.md).",
        "Missing: ../../decisions/ADR-002-gone.md and ./design/flow.md.",
        "Not paths here: and/or, .codex/skills/x/SKILL.md, https://example.com/specs/a.md.",
        "",
      ].join("\n"),
    );

    const loaded = loadKnowledgeProject(root);
    const artifact = loaded.artifacts.find((item) => item.path === "specs/001-auth/notes.md")!;

    expect(artifact.diagnostics.map((item) => [item.code, item.href ?? item.message])).toEqual([
      [
        "durable-cites-journal",
        "specs/001-auth/notes.md cites TICKET-k3x9p, a journal document; project files and spec artifacts are durable and cannot depend on the journal.",
      ],
      ["broken-link", "../../decisions/ADR-002-gone.md"],
      ["broken-link", "./design/flow.md"],
      [
        "unresolved-citation",
        "specs/001-auth/notes.md names ADR-002, which has the shape of an adr ID but matches no document.",
      ],
    ]);
    expect(loaded.diagnostics).toEqual(expect.arrayContaining(artifact.diagnostics));
  });
});

describe("project files", () => {
  test("are read only when verify passes their list", () => {
    const root = project();
    write(root, "src/close.ts", "// TICKET-k3x9p\n");

    const aggregate = loadFederatedKnowledgeProject(root);
    expect(aggregate.diagnostics.map((item) => item.diagnostic.path)).not.toContain("src/close.ts");

    expect(projectFileDiagnostics(aggregate.projects, [
      { project: ["root"], files: ["src/close.ts"] },
    ]).map((item) => item.diagnostic.code)).toEqual(["durable-cites-journal"]);
  });

  test("reads only listed paths inside the project, outside its corpus and members", () => {
    const root = project();
    const outside = temporaryDirectory();
    write(outside, "secret.ts", "// TICKET-k3x9p\n");
    write(root, "relic.yaml", `${TOPOLOGY}federation:\n  members:\n    api: services/api\n`);
    write(root, "services/api/relic.yaml", "topology:\n  specs: specs\n  shared: shared\n");
    write(root, "services/api/src/server.ts", "// TICKET-k3x9p\n");
    write(root, "shared/notes.txt", "TICKET-k3x9p\n");
    write(root, "unlisted.ts", "// TICKET-k3x9p\n");
    symlinkSync(join(outside, "secret.ts"), join(root, "escape.ts"));
    symlinkSync(outside, join(root, "linked"));

    const aggregate = loadFederatedKnowledgeProject(root);
    const diagnostics = projectFileDiagnostics(aggregate.projects, [
      {
        project: ["root"],
        files: [
          "escape.ts",
          "linked/secret.ts",
          "../outside.ts",
          join(outside, "secret.ts"),
          "services/api/src/server.ts",
          "shared/notes.txt",
          "tickets/TICKET-k3x9p-fix.md",
          "missing.ts",
        ],
      },
      { project: ["root", "api"], files: ["src/server.ts"] },
    ]);

    expect(diagnostics.map((item) => [item.project.join("/"), item.diagnostic.path])).toEqual([
      ["root/api", "src/server.ts"],
    ]);
  });

  test("a project without a file list is reported as not checked", () => {
    const root = project();

    const aggregate = loadFederatedKnowledgeProject(root);

    expect(projectFileDiagnostics(aggregate.projects, [])).toEqual([
      {
        project: ["root"],
        diagnostic: expect.objectContaining({
          code: "project-files-not-checked",
          severity: "info",
        }),
      },
    ]);
  });
});
