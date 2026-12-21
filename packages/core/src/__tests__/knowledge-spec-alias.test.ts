import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  loadFederatedKnowledgeProject,
  loadKnowledgeProject,
  projectFileDiagnostics,
  resolveSpecAlias,
  searchFederatedKnowledge,
  searchKnowledge,
} from "../knowledge/index.ts";

const roots: string[] = [];

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content, "utf8");
}

function spec(root: string, id: string, body = ""): void {
  write(root, `specs/${id}/index.html`, `<relic-body id="${id}"><h1>${id}</h1>${body}</relic-body>\n`);
}

function project(cite: string): string {
  const root = mkdtempSync(join(tmpdir(), "relic-spec-alias-"));
  roots.push(root);
  write(root, "relic.yaml", "topology:\n  specs: specs\n  shared: shared\n");
  spec(root, "027-browser");
  write(root, "shared/SHARED-note.md", `---\nid: SHARED-note\n---\n\n# Note\n\n${cite}\n`);
  return root;
}

function citations(root: string): string[] {
  return loadKnowledgeProject(root).diagnostics
    .filter((item) => item.code === "unresolved-citation")
    .map((item) => item.message);
}

afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("resolveSpecAlias", () => {
  test("matches the leading digits exactly", () => {
    expect(resolveSpecAlias("SPEC-027", ["027-browser", "028-x"])).toEqual({
      status: "resolved",
      id: "027-browser",
    });
    expect(resolveSpecAlias("SPEC-27", ["027-browser"])).toEqual({ status: "unresolved" });
    expect(resolveSpecAlias("SPEC-02", ["027-browser"])).toEqual({ status: "unresolved" });
    expect(resolveSpecAlias("spec-027", ["027-browser"])).toBeUndefined();
    expect(resolveSpecAlias("027-browser", ["027-browser"])).toBeUndefined();
  });

  test("two specs with the number are ambiguous", () => {
    expect(resolveSpecAlias("SPEC-027", ["027-b", "027-a"])).toEqual({
      status: "ambiguous",
      candidates: ["027-a", "027-b"],
    });
  });
});

describe("SPEC alias citations", () => {
  test("an alias that resolves is not reported", () => {
    expect(citations(project("See SPEC-027 for the browser."))).toEqual([]);
  });

  test("SPEC-27 does not resolve to 027-browser", () => {
    // Two digits is not an audited shape, and never reaches 027-browser; SPEC-0027 is.
    expect(citations(project("SPEC-27 is not an alias."))).toEqual([]);
    expect(citations(project("SPEC-027 and SPEC-0027."))).toEqual([
      "shared/SHARED-note.md names SPEC-0027, which has the shape of a spec alias but matches no spec.",
    ]);
  });

  test("zero matches is info", () => {
    const loaded = loadKnowledgeProject(project("Depends on SPEC-099."));
    expect(loaded.diagnostics.filter((item) => item.code === "unresolved-citation")).toEqual([
      {
        code: "unresolved-citation",
        severity: "info",
        message: "shared/SHARED-note.md names SPEC-099, which has the shape of a spec alias but matches no spec.",
        path: "shared/SHARED-note.md",
      },
    ]);
  });

  test("lowercase and bare folder names are never matched", () => {
    expect(citations(project("spec-099, 099-missing and Spec-099."))).toEqual([]);
  });

  test("two specs with one number make the alias ambiguous info", () => {
    const root = project("Read SPEC-027.");
    spec(root, "027-viewer");
    const loaded = loadKnowledgeProject(root);
    expect(loaded.diagnostics.filter((item) => item.code === "unresolved-citation")).toEqual([
      {
        code: "unresolved-citation",
        severity: "info",
        message:
          "shared/SHARED-note.md names SPEC-027, which is an ambiguous spec alias: 027-browser, 027-viewer share that number.",
        path: "shared/SHARED-note.md",
      },
    ]);
    expect(loaded.diagnostics.filter((item) => item.severity !== "info")).toEqual([]);
  });

  test("spec artifacts are audited", () => {
    const root = project("");
    write(root, "specs/027-browser/notes.md", "SPEC-027 ok, SPEC-098 missing.\n");
    expect(citations(root)).toEqual([
      "specs/027-browser/notes.md names SPEC-098, which has the shape of a spec alias but matches no spec.",
    ]);
  });

  test("project files are audited with the same alias rule", () => {
    const root = project("");
    write(root, "src/a.ts", "// SPEC-027 resolves; SPEC-050 does not\n");
    const aggregate = loadFederatedKnowledgeProject(root);
    expect(projectFileDiagnostics(aggregate.projects, [
      { project: ["root"], files: ["src/a.ts"] },
    ]).map((item) => item.diagnostic.message)).toEqual([
      "src/a.ts names SPEC-050, which has the shape of a spec alias but matches no spec.",
    ]);
  });

  test("resolves across the federated view", () => {
    const root = project("");
    write(root, "relic.yaml", "topology:\n  specs: specs\n  shared: shared\nfederation:\n  members:\n    api: services/api\n");
    write(root, "services/api/relic.yaml", "topology:\n  specs: specs\n  shared: shared\n");
    write(root, "services/api/shared/SHARED-api.md", "---\nid: SHARED-api\n---\n\n# Api\n\nSPEC-027 and SPEC-031.\n");
    write(root, "services/api/specs/031-api/index.html", '<relic-body id="031-api"><h1>Api</h1></relic-body>\n');
    const messages = loadFederatedKnowledgeProject(root).diagnostics
      .filter((item) => item.diagnostic.code === "unresolved-citation")
      .map((item) => item.diagnostic.message);
    expect(messages).toEqual([]);

    // A duplicate number in another project makes it ambiguous everywhere in the view.
    write(root, "services/api/specs/027-api/index.html", '<relic-body id="027-api"><h1>Api</h1></relic-body>\n');
    const ambiguous = loadFederatedKnowledgeProject(root).diagnostics
      .filter((item) => item.diagnostic.code === "unresolved-citation")
      .map((item) => item.diagnostic.message);
    expect(ambiguous.length).toBe(1);
    expect(ambiguous[0]).toContain("shared/SHARED-api.md names SPEC-027, which is an ambiguous");
    expect(ambiguous[0]).toContain("027-api, 027-browser");
  });
});

describe("search by SPEC alias", () => {
  test("finds the spec by its alias", () => {
    const root = project("");
    spec(root, "028-other");
    const found = searchKnowledge(loadKnowledgeProject(root), "SPEC-027");
    expect(found[0]).toMatchObject({ type: "document", id: "027-browser" });
    expect(found.some((item) => item.type === "document" && item.id === "028-other")).toBe(false);
  });

  test("SPEC-27 and an ambiguous alias stay literal text", () => {
    const root = project("");
    expect(searchKnowledge(loadKnowledgeProject(root), "SPEC-27")).toEqual([]);
    spec(root, "027-viewer");
    expect(searchKnowledge(loadKnowledgeProject(root), "SPEC-027")).toEqual([]);
  });

  test("resolves in the federated view", () => {
    const root = project("");
    write(root, "relic.yaml", "topology:\n  specs: specs\n  shared: shared\nfederation:\n  members:\n    api: services/api\n");
    write(root, "services/api/relic.yaml", "topology:\n  specs: specs\n  shared: shared\n");
    write(root, "services/api/specs/031-api/index.html", '<relic-body id="031-api"><h1>Api</h1></relic-body>\n');
    const found = searchFederatedKnowledge(loadFederatedKnowledgeProject(root), "SPEC-031");
    expect(found[0]).toMatchObject({ type: "document", id: "031-api", project: ["root", "api"] });
  });
});
