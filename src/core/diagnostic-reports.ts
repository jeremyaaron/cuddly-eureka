import type {
  AnalysisMode,
  PackageDiagnosticAnalysis,
  PackageDiagnosticMetadata,
  WorkspaceDiagnosticAnalysis,
  WorkspaceDiagnosticMetadata,
  WorkspacePackageDiagnosticAnalysis
} from "./diagnostic-analysis.js";
import type { Diagnostic } from "./diagnostics.js";

export type DiagnosticsReportKind = "pkg-guard.diagnostics" | "pkg-guard.workspace-diagnostics";

export interface DiagnosticsSummary {
  errors: number;
  warnings: number;
  info: number;
}

export interface PackageDiagnosticsReport {
  schemaVersion: 1;
  kind: "pkg-guard.diagnostics";
  command: "check";
  mode: AnalysisMode;
  cwd: string;
  root: string;
  summary: DiagnosticsSummary;
  package?: PackageDiagnosticMetadata;
  diagnostics: Diagnostic[];
}

export interface WorkspacePackageDiagnosticsReport {
  cwd: string;
  root: string;
  summary: DiagnosticsSummary;
  workspace: WorkspaceDiagnosticMetadata;
  package?: PackageDiagnosticMetadata;
  diagnostics: Diagnostic[];
}

export interface WorkspaceDiagnosticsSummary extends DiagnosticsSummary {
  packages: number;
  skipped: number;
}

export interface WorkspaceDiagnosticsReport {
  schemaVersion: 1;
  kind: "pkg-guard.workspace-diagnostics";
  command: "check";
  mode: AnalysisMode;
  cwd: string;
  root: string;
  summary: WorkspaceDiagnosticsSummary;
  diagnostics: Diagnostic[];
  packages: WorkspacePackageDiagnosticsReport[];
  skipped: WorkspaceDiagnosticMetadata[];
}

export type DiagnosticsReport = PackageDiagnosticsReport | WorkspaceDiagnosticsReport;

export function createPackageDiagnosticsReport(args: {
  command: "check";
  mode: AnalysisMode;
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  package?: PackageDiagnosticMetadata;
}): PackageDiagnosticsReport {
  const report: PackageDiagnosticsReport = {
    schemaVersion: 1,
    kind: "pkg-guard.diagnostics",
    command: args.command,
    mode: args.mode,
    cwd: args.cwd,
    root: args.root,
    summary: summarizeDiagnostics(args.diagnostics),
    diagnostics: args.diagnostics
  };

  if (args.package) {
    report.package = args.package;
  }

  return report;
}

export function createPackageDiagnosticsReportFromAnalysis(
  analysis: PackageDiagnosticAnalysis,
  args: {
    command: "check";
    mode: AnalysisMode;
  }
): PackageDiagnosticsReport {
  return createPackageDiagnosticsReport({
    command: args.command,
    mode: args.mode,
    cwd: analysis.cwd,
    root: analysis.root,
    diagnostics: analysis.diagnostics,
    ...(analysis.package ? { package: analysis.package } : {})
  });
}

export function createWorkspaceDiagnosticsReport(args: {
  command: "check";
  mode: AnalysisMode;
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  packages: WorkspacePackageDiagnosticsReport[];
  skipped: WorkspaceDiagnosticMetadata[];
}): WorkspaceDiagnosticsReport {
  const allDiagnostics = [...args.diagnostics, ...args.packages.flatMap((packageReport) => packageReport.diagnostics)];

  return {
    schemaVersion: 1,
    kind: "pkg-guard.workspace-diagnostics",
    command: args.command,
    mode: args.mode,
    cwd: args.cwd,
    root: args.root,
    summary: {
      packages: args.packages.length,
      skipped: args.skipped.length,
      ...summarizeDiagnostics(allDiagnostics)
    },
    diagnostics: args.diagnostics,
    packages: args.packages,
    skipped: args.skipped
  };
}

export function createWorkspaceDiagnosticsReportFromAnalysis(
  analysis: WorkspaceDiagnosticAnalysis,
  args: {
    command: "check";
    mode: AnalysisMode;
  }
): WorkspaceDiagnosticsReport {
  return createWorkspaceDiagnosticsReport({
    command: args.command,
    mode: args.mode,
    cwd: analysis.cwd,
    root: analysis.root,
    diagnostics: analysis.diagnostics,
    packages: analysis.packages.map(createWorkspacePackageDiagnosticsReport),
    skipped: analysis.skipped
  });
}

export function createWorkspacePackageDiagnosticsReport(
  analysis: WorkspacePackageDiagnosticAnalysis
): WorkspacePackageDiagnosticsReport {
  const report: WorkspacePackageDiagnosticsReport = {
    cwd: analysis.cwd,
    root: analysis.root,
    summary: summarizeDiagnostics(analysis.diagnostics),
    workspace: analysis.workspace,
    diagnostics: analysis.diagnostics
  };

  if (analysis.package) {
    report.package = analysis.package;
  }

  return report;
}

export function summarizeDiagnostics(diagnostics: readonly Diagnostic[]): DiagnosticsSummary {
  return diagnostics.reduce<DiagnosticsSummary>(
    (summary, diagnostic) => {
      if (diagnostic.severity === "error") {
        summary.errors += 1;
      } else if (diagnostic.severity === "warning") {
        summary.warnings += 1;
      } else {
        summary.info += 1;
      }

      return summary;
    },
    { errors: 0, warnings: 0, info: 0 }
  );
}

export function getDiagnosticsExitCode(diagnostics: readonly Diagnostic[]): number {
  return diagnostics.some((diagnostic) => diagnostic.severity === "error") ? 1 : 0;
}

export function getDiagnosticsReportExitCode(report: DiagnosticsReport): number {
  if (report.kind === "pkg-guard.workspace-diagnostics") {
    return getDiagnosticsExitCode([
      ...report.diagnostics,
      ...report.packages.flatMap((packageReport) => packageReport.diagnostics)
    ]);
  }

  return getDiagnosticsExitCode(report.diagnostics);
}
