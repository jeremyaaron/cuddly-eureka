import { analyzePackage } from "../core/analysis.js";
import { createDiagnostics } from "../core/diagnostics.js";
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

export type AnalysisMode = "default" | "smoke";

export interface AnalyzeDiagnosticsOptions {
  cwd?: string;
  ignore?: string[];
  strict?: boolean;
  mode?: AnalysisMode;
}

export interface PackageDiagnosticMetadata {
  name?: string;
  version?: string;
}

export interface PackageDiagnosticAnalysis {
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  package?: PackageDiagnosticMetadata;
}

export async function analyzePackageForDiagnostics(
  options: AnalyzeDiagnosticsOptions = {}
): Promise<PackageDiagnosticAnalysis> {
  const cwd = options.cwd ?? process.cwd();
  const mode = options.mode ?? "default";
  const analysis = await analyzePackage({
    command: "check",
    cwd,
    ignore: options.ignore ?? [],
    strict: options.strict ?? false,
    consumerSmoke: mode === "smoke"
  });
  const result: PackageDiagnosticAnalysis = {
    cwd: analysis.cwd,
    root: analysis.root,
    diagnostics: createDiagnostics(analysis.findings, analysis.context ?? undefined)
  };

  if (analysis.context) {
    result.package = getPackageMetadata(analysis.context.manifest.data);
  }

  return result;
}

function getPackageMetadata(manifest: { name?: unknown; version?: unknown }): PackageDiagnosticMetadata {
  const metadata: PackageDiagnosticMetadata = {};

  if (typeof manifest.name === "string") {
    metadata.name = manifest.name;
  }

  if (typeof manifest.version === "string") {
    metadata.version = manifest.version;
  }

  return metadata;
}
