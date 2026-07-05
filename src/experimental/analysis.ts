import type {
  Diagnostic,
  DiagnosticCost,
  DiagnosticLayer,
  DiagnosticLocation,
  DiagnosticPosition,
  DiagnosticRange,
  DiagnosticSeverity
} from "../core/diagnostics.js";

export type {
  Diagnostic,
  DiagnosticCost,
  DiagnosticLayer,
  DiagnosticLocation,
  DiagnosticPosition,
  DiagnosticRange,
  DiagnosticSeverity
};

export type {
  AnalysisMode,
  AnalyzeDiagnosticsOptions,
  AnalyzeWorkspaceDiagnosticsOptions,
  PackageDiagnosticAnalysis,
  PackageDiagnosticMetadata,
  WorkspaceDiagnosticAnalysis,
  WorkspaceDiagnosticMetadata,
  WorkspacePackageDiagnosticAnalysis
} from "../core/diagnostic-analysis.js";

export {
  analyzePackageDiagnostics as analyzePackageForDiagnostics,
  analyzeWorkspaceDiagnostics as analyzeWorkspaceForDiagnostics
} from "../core/diagnostic-analysis.js";
