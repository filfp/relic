import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { runVerify } from "../commands/verify.ts";

const journalFixture = join(
  import.meta.dir,
  "../../../core/src/__fixtures__/journal-project",
);
const temporaryDirectories: string[] = [];
let lines: string[];
let originalLog: typeof console.log;

function createProject(): string {
  const directory = mkdtempSync(join(tmpdir(), "relic-verify-"));
  temporaryDirectories.push(directory);
  return directory;
}

function writeProject(
  directory: string,
  members: Record<string, string> = {},
  note = "",
): void {
  mkdirSync(join(directory, "knowledge/specs/001-same"), { recursive: true });
  mkdirSync(join(directory, "knowledge/shared"), { recursive: true });
  mkdirSync(join(directory, "knowledge/notes"), { recursive: true });
  writeFileSync(
    join(directory, "knowledge/specs/001-same/index.html"),
    '<relic-body id="001-same"><h1>Same specification</h1></relic-body>\n',
  );
  writeFileSync(
    join(directory, "knowledge/notes/NOTE-001-same.md"),
    `---\nid: NOTE-001\n---\n\n# Same note\n\n${note}\n`,
  );
  const federation = Object.keys(members).length === 0
    ? ""
    : `federation:\n  members:\n${Object.entries(members)
      .map(([key, path]) => `    ${key}: ${path}\n`)
      .join("")}`;
  writeFileSync(
    join(directory, "relic.yaml"),
    "topology:\n  specs: knowledge/specs\n  shared: knowledge/shared\n  records:\n    note: knowledge/notes\n" + federation,
  );
}

function write(root: string, path: string, content: string | Buffer): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function gitInit(directory: string): void {
  const result = spawnSync("git", ["init", "-q"], { cwd: directory });
  if (result.status !== 0) throw new Error("git init failed");
}

/** A Git project with durable records, a plan journal, and one plan. */
function journalProject(): string {
  const root = createProject();
  write(
    root,
    "relic.yaml",
    "topology:\n  specs: knowledge/specs\n  shared: knowledge/shared\n  records:\n    adr: knowledge/decisions\n  journal:\n    plan: knowledge/plans\n",
  );
  write(root, "knowledge/decisions/ADR-001-storage.md", "---\nid: ADR-001\n---\n\n# Storage\n");
  write(root, "knowledge/plans/PLAN-007-rollout.md", "---\nid: PLAN-007\n---\n\n# Rollout\n\nApplies ADR-001.\n");
  gitInit(root);
  return root;
}

function codes(output: { diagnostics: Array<{ diagnostic: { code: string; path?: string } }> }) {
  return output.diagnostics
    .filter((item) => item.diagnostic.code !== "orphan-document")
    .map((item) => [item.diagnostic.code, item.diagnostic.path ?? ""]);
}

beforeEach(() => {
  lines = [];
  originalLog = console.log;
  console.log = (value?: unknown) => lines.push(String(value));
});

afterEach(() => {
  console.log = originalLog;
  while (temporaryDirectories.length > 0) {
    rmSync(temporaryDirectories.pop()!, { recursive: true, force: true });
  }
});

describe("Relic verify command", () => {
  test("reports upward and cross-branch member links as gate warnings", async () => {
    const root = createProject();
    const backend = join(root, "backend");
    const frontend = join(root, "frontend");
    writeProject(backend, {}, [
      "[Root](../../../knowledge/notes/NOTE-001-same.md)",
      "[Frontend](../../../frontend/knowledge/notes/NOTE-001-same.md)",
    ].join("\n\n"));
    writeProject(frontend);
    writeProject(root, { backend: "backend", frontend: "frontend" });

    const output = await runVerify({
      json: true,
      projectDir: root,
    });

    expect(output.valid).toBe(false);
    expect(output.diagnostics.filter((item) =>
      item.diagnostic.code === "federated-outbound-link"
    )).toEqual([
      expect.objectContaining({
        project: ["root", "backend"],
        diagnostic: expect.objectContaining({
          code: "federated-outbound-link",
          href: "../../../frontend/knowledge/notes/NOTE-001-same.md",
        }),
      }),
      expect.objectContaining({
        project: ["root", "backend"],
        diagnostic: expect.objectContaining({
          code: "federated-outbound-link",
          href: "../../../knowledge/notes/NOTE-001-same.md",
        }),
      }),
    ]);
    expect(JSON.parse(lines.at(-1) ?? "")).toEqual(output);
  });

  test("does not flag root links, external URLs, or unsafe protocols", async () => {
    const root = createProject();
    const backend = join(root, "backend");
    writeProject(backend, {}, [
      "[External](https://example.com)",
      "[Protocol](file:///private/secret.txt)",
    ].join("\n\n"));
    writeProject(root, { backend: "backend" }, "[Missing](../outside.md)");

    const output = await runVerify({ projectDir: root });

    expect(output.valid).toBe(false);
    expect(output.diagnostics).not.toContainEqual(expect.objectContaining({
      diagnostic: expect.objectContaining({ code: "federated-outbound-link" }),
    }));
    expect(lines[0]).toMatch(/^Relic verify: failed \(2 issues, \d+ info\)$/);
  });

  test("fails the gate when a durable document cites a journal document", async () => {
    const output = await runVerify({ projectDir: journalFixture });

    expect(output.valid).toBe(false);
    expect(output.diagnostics
      .filter((item) => item.diagnostic.code === "durable-cites-journal")
      .map((item) => [item.diagnostic.path, item.diagnostic.message])).toEqual([
      [
        "docs/decisions/ADR-001-rounding.md",
        "ADR-001 cites TICKET-k3x9p, a journal document; durable documents describe the current product and cannot depend on the journal.",
      ],
      [
        "docs/shared/SHARED-glossary.md",
        "SHARED-glossary cites TICKET-k3x9p, a journal document; durable documents describe the current product and cannot depend on the journal.",
      ],
      [
        "docs/specs/001-checkout/index.html",
        "001-checkout cites PLAN-009, a journal document; durable documents describe the current product and cannot depend on the journal.",
      ],
      [
        "docs/specs/001-checkout/rollout-notes.md",
        "docs/specs/001-checkout/rollout-notes.md cites PLAN-009, a journal document; project files and spec artifacts are durable and cannot depend on the journal.",
      ],
    ]);
    expect(lines).toContain(
      "[error] root: 001-checkout cites PLAN-009, a journal document; durable documents describe the current product and cannot depend on the journal.",
    );
  });

  test("passes a journal whose durable documents cite nothing in it", async () => {
    const project = createProject();
    writeProject(project);
    mkdirSync(join(project, "knowledge/plans"), { recursive: true });
    writeFileSync(
      join(project, "knowledge/plans/PLAN-001-start.md"),
      "---\nid: PLAN-001\n---\n\n# Start\n\nBuilds [the spec](../specs/001-same/index.html) and NOTE-001.\n",
    );
    writeFileSync(
      join(project, "relic.yaml"),
      "topology:\n  specs: knowledge/specs\n  shared: knowledge/shared\n  records:\n    note: knowledge/notes\n  journal:\n    plan: knowledge/plans\n",
    );

    const output = await runVerify({ projectDir: project });

    expect(output.diagnostics.filter((item) => item.diagnostic.severity !== "info")).toEqual([]);
    expect(output.valid).toBe(true);
  });
});

describe("verify over project files", () => {
  test("reports journal citations, corpus broken links and unresolved citations in code", async () => {
    const root = journalProject();
    write(
      root,
      "apps/kernel/src/close.ts",
      [
        "// Implements ADR-001 as planned in PLAN-007.",
        "// See ../../../knowledge/plans/PLAN-007-rollout.md and ADR-014.",
        "// Missing record: ../../../knowledge/decisions/ADR-099-gone.md",
        'import { other } from "./other.ts";',
        "// plan-007 and epic-description are not citations; PLAN-0071 is not PLAN-007.",
        "",
      ].join("\n"),
    );

    const output = await runVerify({ projectDir: root });

    expect(output.valid).toBe(false);
    expect(codes(output)).toEqual([
      ["broken-link", "apps/kernel/src/close.ts"],
      ["durable-cites-journal", "apps/kernel/src/close.ts"],
      ["unresolved-citation", "apps/kernel/src/close.ts"],
      ["unresolved-citation", "apps/kernel/src/close.ts"],
      ["unresolved-citation", "apps/kernel/src/close.ts"],
    ]);
    const messages = output.diagnostics.map((item) => item.diagnostic.message);
    expect(messages).toContain(
      "apps/kernel/src/close.ts cites PLAN-007, a journal document; project files and spec artifacts are durable and cannot depend on the journal.",
    );
    expect(messages).toContain(
      "apps/kernel/src/close.ts names ADR-014, which has the shape of an adr ID but matches no document.",
    );
    expect(messages).toContain(
      "apps/kernel/src/close.ts names PLAN-0071, which has the shape of a plan ID but matches no document.",
    );
    expect(messages).toContain(
      "apps/kernel/src/close.ts names ADR-099, which has the shape of an adr ID but matches no document.",
    );
    expect(output.diagnostics).toContainEqual({
      project: ["root"],
      diagnostic: {
        code: "broken-link",
        severity: "warning",
        message: "Linked path does not exist: ../../../knowledge/decisions/ADR-099-gone.md",
        path: "apps/kernel/src/close.ts",
        href: "../../../knowledge/decisions/ADR-099-gone.md",
      },
    });
  });

  test("a relative link to a journal document is a citation without its ID", async () => {
    const root = journalProject();
    write(root, "knowledge/plans/untitled.md", "---\nid: PLAN-008\n---\n\n# Untitled\n");
    write(root, "README.md", "Read [the rollout](knowledge/plans/PLAN-007-rollout.md).\n");

    const output = await runVerify({ projectDir: root });

    expect(output.diagnostics.map((item) => item.diagnostic.message)).toContain(
      "README.md cites PLAN-007, a journal document; project files and spec artifacts are durable and cannot depend on the journal.",
    );
  });

  test("passes when every diagnostic is info, and lists them", async () => {
    const root = journalProject();
    write(root, "src/fixture.ts", "export const example = \"ADR-404\";\n");

    const output = await runVerify({ projectDir: root });

    expect(output.valid).toBe(true);
    expect(codes(output)).toEqual([["unresolved-citation", "src/fixture.ts"]]);
    expect(lines[0]).toMatch(/^Relic verify: passed \(0 issues, \d+ info\)$/);
    expect(lines).toContain(
      "[info] root: src/fixture.ts names ADR-404, which has the shape of an adr ID but matches no document.",
    );
  });

  test("skips ignored, corpus, binary, oversized and escaping files", async () => {
    const root = journalProject();
    const outside = createProject();
    write(outside, "secret.ts", "// PLAN-007\n");
    write(root, ".gitignore", "ignored/\n");
    write(root, "ignored/notes.ts", "// PLAN-007\n");
    write(root, "assets/image.bin", Buffer.concat([Buffer.from("PLAN-007"), Buffer.from([0, 1, 2])]));
    write(root, "big.txt", `PLAN-007\n${"x".repeat(1024 * 1024)}`);
    symlinkSync(join(outside, "secret.ts"), join(root, "escape.ts"));

    const output = await runVerify({ projectDir: root });

    expect(codes(output)).toEqual([]);
    expect(output.valid).toBe(true);
  });

  test("reports that project files were not checked outside a Git repository", async () => {
    const root = createProject();
    write(
      root,
      "relic.yaml",
      "topology:\n  specs: knowledge/specs\n  shared: knowledge/shared\n  journal:\n    plan: knowledge/plans\n",
    );
    write(root, "knowledge/plans/PLAN-007-rollout.md", "---\nid: PLAN-007\n---\n\n# Rollout\n");
    write(root, "src/index.ts", "// PLAN-007\n");

    const output = await runVerify({ projectDir: root });

    expect(output.valid).toBe(true);
    expect(codes(output)).toEqual([["project-files-not-checked", ""]]);
  });

  test("checks each member's files as its own project against the whole view", async () => {
    const root = journalProject();
    write(
      root,
      "relic.yaml",
      "topology:\n  specs: knowledge/specs\n  shared: knowledge/shared\n  records:\n    adr: knowledge/decisions\n  journal:\n    plan: knowledge/plans\nfederation:\n  members:\n    api: services/api\n",
    );
    write(root, "services/api/relic.yaml", "topology:\n  specs: specs\n  shared: shared\n");
    write(root, "services/api/src/server.ts", "// Built for PLAN-007.\n");

    const output = await runVerify({ projectDir: root });

    expect(output.diagnostics
      .filter((item) => item.diagnostic.code === "durable-cites-journal")
      .map((item) => [item.project.join("/"), item.diagnostic.path])).toEqual([
      ["root/api", "src/server.ts"],
    ]);
  });
});
