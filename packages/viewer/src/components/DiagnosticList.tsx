import type { Diagnostic } from "../api";
import { diagnosticCounts as diagnosticCountsOf, diagnosticTone } from "../diagnostics";
import { Callout } from "./bits";

export function DiagnosticList({ diagnostics }: { diagnostics: Diagnostic[] }) {
  if (diagnostics.length === 0) return null;
  return (
    <section className="rl-section">
      <h2>Maintenance evidence</h2>
      <div className="rl-diagnostics">
        {diagnostics.map((diagnostic, index) => (
          <Callout key={`${diagnostic.code}:${index}`} type={diagnosticTone(diagnostic.severity)}>
            <strong>{diagnostic.code}</strong> — {diagnostic.message}
            {diagnostic.href && <code>{diagnostic.href}</code>}
          </Callout>
        ))}
      </div>
    </section>
  );
}

/** Issue and info counts as separate chips, so info never reads as a problem. */
export function DiagnosticChips({ diagnostics }: { diagnostics: Diagnostic[] }) {
  const { errors, warnings, info } = diagnosticCountsOf(diagnostics);
  const issues = errors + warnings;
  return (
    <>
      {issues > 0 && (
        <span className={`rl-chip tone-${errors > 0 ? "red" : "amber"}`}>
          {issues} issue{issues === 1 ? "" : "s"}
        </span>
      )}
      {info > 0 && <span className="rl-chip tone-slate">{info} info</span>}
    </>
  );
}
