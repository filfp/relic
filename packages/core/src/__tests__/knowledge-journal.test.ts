import { afterEach, describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildSearchFilters,
  loadFederatedKnowledgeProject,
  loadKnowledgeProject,
  projectView,
  searchFederatedKnowledge,
  searchKnowledge,
  type KnowledgeDiagnostic,
  type KnowledgeProject,
} from "../knowledge/index.ts";

const fixture = fileURLToPath(
  new URL("../__fixtures__/journal-project", import.meta.url),
);
const temporaryDirectories: string[] = [];

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "relic-journal-"));
  temporaryDirectories.push(directory);
  return directory;
}

function copyFixture(): string {
  const directory = temporaryDirectory();
  cpSync(fixture, directory, { recursive: true });
  return directory;
}

function write(root: string, path: string, content: string): void {
  const absolute = join(root, path);
  mkdirSync(join(absolute, ".."), { recursive: true });
  writeFileSync(absolute, content, "utf8");
}

function journalDiagnostics(project: KnowledgeProject): KnowledgeDiagnostic[] {
  return project.diagnostics.filter((item) => item.code === "durable-cites-journal");
}

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop()!, { recursive: true, force: true });
  }
});

describe("journal topology", () => {
  test("parses topology.journal next to records", () => {
    const project = loadKnowledgeProject(fixture);

    expect(project.topology).toEqual({
      specs: "docs/specs",
      shared: "docs/shared",
      records: { adr: "docs/decisions" },
      journal: { plan: "docs/plans", ticket: "docs/tickets" },
    });
    expect(project.diagnostics.filter((item) => item.code.startsWith("invalid-"))).toEqual([]);
  });

  test("makes records optional and accepts a project with only journal kinds", () => {
    const root = temporaryDirectory();
    write(root, "relic.yaml", "topology:\n  specs: specs\n  shared: shared\n  journal:\n    plan: plans\n");
    write(root, "plans/PLAN-001.md", "---\nid: PLAN-001\n---\n\n# Plan\n");

    const project = loadKnowledgeProject(root);

    expect(project.topology).toEqual({
      specs: "specs",
      shared: "shared",
      records: {},
      journal: { plan: "plans" },
    });
    expect(project.documents.map((document) => [document.id, document.zone])).toEqual([
      ["PLAN-001", "journal"],
    ]);
    expect(project.diagnostics.filter((item) => item.severity === "error")).toEqual([]);
  });

  test("accepts a topology without records or journal", () => {
    const root = temporaryDirectory();
    write(root, "relic.yaml", "topology:\n  specs: specs\n  shared: shared\n");

    const project = loadKnowledgeProject(root);

    expect(project.topology).toEqual({ specs: "specs", shared: "shared", records: {} });
    expect(project.diagnostics).toEqual([]);
  });

  test("still requires specs and shared", () => {
    const root = temporaryDirectory();
    write(root, "relic.yaml", "topology:\n  journal:\n    plan: plans\n");

    const project = loadKnowledgeProject(root);

    expect(project.topology).toBeUndefined();
    expect(project.diagnostics.map((item) => item.message)).toEqual([
      "topology.specs must be a non-empty repository-relative path",
      "topology.shared must be a non-empty repository-relative path",
    ]);
  });

  test("applies the record key rules to journal keys and refuses a kind in both zones", () => {
    const root = temporaryDirectory();
    write(
      root,
      "relic.yaml",
      [
        "topology:",
        "  specs: specs",
        "  shared: shared",
        "  records:",
        "    adr: decisions",
        "  journal:",
        "    adr: journal-decisions",
        "    shared: notes",
        "    Plan_Item: plans",
        "    spike: ../outside",
        "    ticket: tickets",
        "",
      ].join("\n"),
    );

    const project = loadKnowledgeProject(root);

    expect(project.topology?.records).toEqual({ adr: "decisions" });
    expect(project.topology?.journal).toEqual({ ticket: "tickets" });
    expect(project.diagnostics.map((item) => [item.code, item.message])).toEqual([
      [
        "invalid-record-kind",
        'topology.journal key "adr" is also declared in topology.records; declare each record kind in one zone',
      ],
      [
        "invalid-record-kind",
        'topology.journal key "shared" is reserved; use a project-defined record prefix',
      ],
      [
        "invalid-record-kind",
        'topology.journal key "Plan_Item" must start with a lowercase letter and contain only lowercase letters, digits, and single hyphens between segments',
      ],
      ["invalid-topology-path", "topology.journal.spike escapes the repository boundary"],
    ]);
  });

  test("refuses a journal that is not a mapping", () => {
    const root = temporaryDirectory();
    write(root, "relic.yaml", "topology:\n  specs: specs\n  shared: shared\n  journal: plans\n");

    const project = loadKnowledgeProject(root);

    expect(project.topology?.journal).toEqual({});
    expect(project.diagnostics).toEqual([
      expect.objectContaining({
        code: "invalid-topology",
        message: "topology.journal must be a mapping of record kinds to repository-relative paths",
      }),
    ]);
  });
});

describe("journal corpus", () => {
  test("loads journal documents as canonical documents with their zone", () => {
    const project = loadKnowledgeProject(fixture);

    expect(project.documents.map((document) => [
      document.path,
      document.memberships,
      document.zone,
    ])).toEqual([
      ["docs/decisions/ADR-001-rounding.md", ["adr"], "durable"],
      ["docs/plans/PLAN-009-rollout.md", ["plan"], "journal"],
      ["docs/shared/SHARED-glossary.md", ["shared"], "durable"],
      ["docs/specs/001-checkout/index.html", ["spec"], "durable"],
      ["docs/tickets/rounding.md", ["ticket"], "journal"],
    ]);
    expect(project.artifacts.map((artifact) => artifact.path)).toEqual([
      "docs/specs/001-checkout/rollout-notes.md",
    ]);
    expect(project.diagnostics.filter((item) => item.code === "invalid-document-id"))
      .toEqual([]);
  });

  test("resolves links and backlinks across zones", () => {
    const project = loadKnowledgeProject(fixture);
    const plan = project.documents.find((document) => document.id === "PLAN-009")!;
    const spec = project.documents.find((document) => document.id === "001-checkout")!;

    expect(plan.links).toContainEqual(expect.objectContaining({
      status: "canonical",
      targetPath: "docs/specs/001-checkout/index.html",
    }));
    expect(spec.backlinks.map((backlink) => backlink.sourcePath)).toContain(
      "docs/plans/PLAN-009-rollout.md",
    );
  });

  test("detects duplicate IDs across durable and journal zones", () => {
    const root = copyFixture();
    write(root, "docs/decisions/ADR-002-copy.md", "---\nid: PLAN-009\n---\n\n# Copy\n");

    const project = loadKnowledgeProject(root);

    expect(project.diagnostics.filter((item) => item.code === "duplicate-document-id")
      .map((item) => item.path).sort()).toEqual([
      "docs/decisions/ADR-002-copy.md",
      "docs/plans/PLAN-009-rollout.md",
    ]);
  });

  test("search indexes journal documents and filters by journal kind", () => {
    const project = loadKnowledgeProject(fixture);

    const byText = searchKnowledge(project, "roll out checkout");
    expect(byText[0]).toEqual(expect.objectContaining({
      type: "document",
      id: "PLAN-009",
      zone: "journal",
    }));
    expect(
      searchKnowledge(project, undefined, buildSearchFilters(["ticket"]))
        .map((result) => result.path),
    ).toEqual(["docs/tickets/rounding.md"]);
  });

  test("project views carry each document's zone", () => {
    const view = projectView(fixture, loadKnowledgeProject(fixture));

    expect(view.topology?.journal).toEqual({ plan: "docs/plans", ticket: "docs/tickets" });
    expect(view.documents.map((document) => document.zone)).toEqual([
      "durable",
      "journal",
      "durable",
      "durable",
      "journal",
    ]);
  });
});

describe("durable-cites-journal", () => {
  test("reports durable documents that cite journal documents by ID or link", () => {
    const project = loadKnowledgeProject(fixture);

    expect(journalDiagnostics(project)).toEqual([
      {
        code: "durable-cites-journal",
        severity: "error",
        message:
          "ADR-001 cites TICKET-k3x9p, a journal document; durable documents describe the current product and cannot depend on the journal.",
        path: "docs/decisions/ADR-001-rounding.md",
      },
      {
        code: "durable-cites-journal",
        severity: "error",
        message:
          "SHARED-glossary cites TICKET-k3x9p, a journal document; durable documents describe the current product and cannot depend on the journal.",
        path: "docs/shared/SHARED-glossary.md",
      },
      {
        code: "durable-cites-journal",
        severity: "error",
        message:
          "001-checkout cites PLAN-009, a journal document; durable documents describe the current product and cannot depend on the journal.",
        path: "docs/specs/001-checkout/index.html",
      },
      {
        code: "durable-cites-journal",
        severity: "error",
        message:
          "docs/specs/001-checkout/rollout-notes.md cites PLAN-009, a journal document; project files and spec artifacts are durable and cannot depend on the journal.",
        path: "docs/specs/001-checkout/rollout-notes.md",
      },
    ]);
    const spec = project.documents.find((document) => document.id === "001-checkout")!;
    expect(spec.diagnostics.map((item) => item.code)).toContain("durable-cites-journal");
  });

  test("never reports journal documents citing durable or journal documents", () => {
    const project = loadKnowledgeProject(fixture);

    expect(journalDiagnostics(project).map((item) => item.path))
      .not.toContain("docs/plans/PLAN-009-rollout.md");
    expect(journalDiagnostics(project).map((item) => item.path))
      .not.toContain("docs/tickets/rounding.md");
  });

  test("matches whole words with exact spelling only", () => {
    const root = copyFixture();
    write(
      root,
      "docs/specs/001-checkout/index.html",
      '<relic-body id="001-checkout"><h1>Checkout</h1>' +
        "<p>PLAN-0091, XPLAN-009, plan-009, PLAN-009_draft, and TICKET-123 are not citations.</p>" +
        "</relic-body>\n",
    );

    const project = loadKnowledgeProject(root);

    expect(journalDiagnostics(project).map((item) => item.path))
      .not.toContain("docs/specs/001-checkout/index.html");
  });

  test("matches inside quotations and next to punctuation", () => {
    const root = copyFixture();
    write(
      root,
      "docs/decisions/ADR-001-rounding.md",
      "---\nid: ADR-001\n---\n\n# Round totals once\n\n> As (PLAN-009) said.\n",
    );

    const project = loadKnowledgeProject(root);

    expect(journalDiagnostics(project)).toContainEqual(expect.objectContaining({
      path: "docs/decisions/ADR-001-rounding.md",
      message: expect.stringContaining("ADR-001 cites PLAN-009"),
    }));
  });

  test("reports a link to a journal document without an ID by its path", () => {
    const root = copyFixture();
    write(root, "docs/tickets/untitled.md", "# No identity\n");
    write(
      root,
      "docs/decisions/ADR-001-rounding.md",
      "---\nid: ADR-001\n---\n\n# Round totals once\n\nSee [this](../tickets/untitled.md).\n",
    );

    const project = loadKnowledgeProject(root);

    expect(journalDiagnostics(project)).toContainEqual(expect.objectContaining({
      path: "docs/decisions/ADR-001-rounding.md",
      message: expect.stringContaining("ADR-001 cites docs/tickets/untitled.md, a journal document"),
    }));
  });

  test("a project without journal behaves exactly as before", () => {
    const root = copyFixture();
    const relicPath = join(root, "relic.yaml");
    writeFileSync(
      relicPath,
      readFileSync(relicPath, "utf8").replace("  journal:\n", "  # no journal\n")
        .replace("    plan: docs/plans\n", "").replace("    ticket: docs/tickets\n", ""),
      "utf8",
    );

    const project = loadKnowledgeProject(root);

    expect(project.topology?.journal).toBeUndefined();
    expect(project.documents.every((document) => document.zone === "durable")).toBe(true);
    expect(journalDiagnostics(project)).toEqual([]);
  });
});

describe("journal in federation", () => {
  function federation(): { root: string; member: string } {
    const root = temporaryDirectory();
    const member = join(root, "services/api");
    write(
      root,
      "relic.yaml",
      "topology:\n  specs: specs\n  shared: shared\n  journal:\n    plan: plans\nfederation:\n  members:\n    api: services/api\n",
    );
    write(root, "plans/PLAN-001-platform.md", "---\nid: PLAN-001\n---\n\n# Platform plan\n");
    write(root, "shared/SHARED-platform.md", "---\nid: SHARED-platform\n---\n\n# Platform\n\nThe API follows SPIKE-007.\n");
    write(
      member,
      "relic.yaml",
      "topology:\n  specs: specs\n  shared: shared\n  journal:\n    spike: spikes\n",
    );
    write(member, "spikes/SPIKE-007-cache.md", "---\nid: SPIKE-007\n---\n\n# Cache spike\n");
    write(member, "shared/SHARED-api.md", "---\nid: SHARED-api\n---\n\n# API\n\nBuilt during PLAN-001.\n");
    return { root, member };
  }

  test("checks each reached project against every journal ID in the selected view", () => {
    const { root } = federation();

    const aggregate = loadFederatedKnowledgeProject(root);

    expect(aggregate.diagnostics
      .filter((item) => item.diagnostic.code === "durable-cites-journal")
      .map((item) => [item.project.join("/"), item.diagnostic.message])).toEqual([
      [
        "root",
        "SHARED-platform cites SPIKE-007, a journal document; durable documents describe the current product and cannot depend on the journal.",
      ],
      [
        "root/api",
        "SHARED-api cites PLAN-001, a journal document; durable documents describe the current product and cannot depend on the journal.",
      ],
    ]);
  });

  test("follows the selected root: a member alone does not see its ancestor's journal", () => {
    const { member } = federation();

    const aggregate = loadFederatedKnowledgeProject(member);

    expect(aggregate.diagnostics
      .filter((item) => item.diagnostic.code === "durable-cites-journal")).toEqual([]);
  });

  test("reports a link from an ancestor to a descendant journal document", () => {
    const { root } = federation();
    write(
      root,
      "shared/SHARED-platform.md",
      "---\nid: SHARED-platform\n---\n\n# Platform\n\nSee [the cache work](../services/api/spikes/SPIKE-007-cache.md).\n",
    );

    const aggregate = loadFederatedKnowledgeProject(root);

    expect(aggregate.diagnostics
      .filter((item) =>
        item.diagnostic.code === "durable-cites-journal" && item.project.length === 1
      )
      .map((item) => item.diagnostic.message)).toEqual([
      "SHARED-platform cites SPIKE-007, a journal document; durable documents describe the current product and cannot depend on the journal.",
    ]);
  });

  test("search returns member journal documents with their zone", () => {
    const { root } = federation();

    const results = searchFederatedKnowledge(
      loadFederatedKnowledgeProject(root),
      undefined,
      buildSearchFilters(["spike"]),
    );

    expect(results.map((result) => ({
      project: result.project.join("/"),
      path: result.path,
      zone: result.type === "document" ? result.zone : undefined,
    }))).toEqual([
      { project: "root/api", path: "spikes/SPIKE-007-cache.md", zone: "journal" },
    ]);
  });
});
