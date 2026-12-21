import {
  loadFederatedKnowledgeProject,
  projectFileDiagnostics,
  type FederatedKnowledgeDiagnostic,
} from "@relic/core";

import { listProjectFiles } from "../project-files.ts";
import { resolveRelicProjectDir } from "../project.ts";

export interface VerifyOptions {
  json?: boolean;
  projectDir?: string;
}

export interface VerifyOutput {
  diagnostics: FederatedKnowledgeDiagnostic[];
  valid: boolean;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareDiagnostics(
  left: FederatedKnowledgeDiagnostic,
  right: FederatedKnowledgeDiagnostic,
): number {
  return compareText(left.project.join("/"), right.project.join("/")) ||
    compareText(left.diagnostic.path ?? "", right.diagnostic.path ?? "") ||
    compareText(left.diagnostic.code, right.diagnostic.code) ||
    compareText(left.diagnostic.message, right.diagnostic.message);
}

function humanDiagnostic(item: FederatedKnowledgeDiagnostic): string[] {
  return [
    `[${item.diagnostic.severity}] ${item.project.join("/")}: ${item.diagnostic.message}`,
    ...(item.diagnostic.path ? [`  path: ${item.diagnostic.path}`] : []),
    ...(item.diagnostic.href ? [`  href: ${item.diagnostic.href}`] : []),
  ];
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export async function runVerify(options: VerifyOptions): Promise<VerifyOutput> {
  const projectDir = resolveRelicProjectDir(options.projectDir);
  const aggregate = loadFederatedKnowledgeProject(projectDir);
  // Only verify reads project files. Git lists them; core reads and checks them.
  const fileDiagnostics = projectFileDiagnostics(
    aggregate.projects,
    aggregate.projects
      .filter((node) => node.knowledge.topology !== undefined)
      .map((node) => {
        const files = listProjectFiles(node.projectRoot);
        return { project: node.address, ...(files !== undefined && { files }) };
      }),
  );
  const diagnostics = [...aggregate.diagnostics, ...fileDiagnostics].sort(compareDiagnostics);
  const issues = diagnostics.filter((item) => item.diagnostic.severity !== "info").length;
  const output: VerifyOutput = {
    diagnostics,
    // Info diagnostics are reported but never fail the gate.
    valid: issues === 0,
  };

  if (options.json) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    const info = diagnostics.length - issues;
    console.log(
      `Relic verify: ${output.valid ? "passed" : "failed"} (${plural(issues, "issue")}${info > 0 ? `, ${info} info` : ""})`,
    );
    for (const diagnostic of diagnostics) {
      for (const line of humanDiagnostic(diagnostic)) console.log(line);
    }
  }
  return output;
}
