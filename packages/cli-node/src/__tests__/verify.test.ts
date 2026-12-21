import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
    expect(lines[0]).toBe("Relic verify: failed (2 issues)");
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

    expect(output.diagnostics).toEqual([]);
    expect(output.valid).toBe(true);
  });
});

