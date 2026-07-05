import type { DiagnosticsReport } from "../core/diagnostic-reports.js";

export function renderDiagnosticsJsonReport(report: DiagnosticsReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
