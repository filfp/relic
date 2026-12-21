import type { Diagnostic } from "./api";

export function diagnosticTone(
  severity: Diagnostic["severity"],
): "risk" | "warn" | "info" {
  if (severity === "error") return "risk";
  if (severity === "warning") return "warn";
  return "info";
}

/** Errors and warnings are issues; info diagnostics are evidence that never fails a gate. */
export function diagnosticCounts(
  diagnostics: readonly Pick<Diagnostic, "severity">[],
): { errors: number; warnings: number; info: number } {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  for (const item of diagnostics) {
    if (item.severity === "error") errors += 1;
    else if (item.severity === "warning") warnings += 1;
    else info += 1;
  }
  return { errors, warnings, info };
}
