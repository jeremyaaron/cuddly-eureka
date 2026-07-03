import { analyzePackage } from "../core/analysis.js";
import { analyzeWorkspacePackage } from "../core/analysis.js";
import { createWorkspaceCheckContext } from "../core/batch.js";
import { createDiagnostics } from "../core/diagnostics.js";
import { discoverWorkspaces, selectWorkspaceTargets } from "../core/workspaces.js";
import type {
  Diagnostic,
  DiagnosticCost,
  DiagnosticLayer,
  DiagnosticLocation,
  DiagnosticPosition,
  DiagnosticRange,
  DiagnosticSeverity
} from "../core/diagnostics.js";
import type { WorkspaceRunTarget } from "../core/workspaces.js";

export type {
  Diagnostic,
  DiagnosticCost,
  DiagnosticLayer,
  DiagnosticLocation,
  DiagnosticPosition,
  DiagnosticRange,
  DiagnosticSeverity
};

export type AnalysisMode = "fast" | "default" | "smoke";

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

export interface AnalyzeWorkspaceDiagnosticsOptions extends AnalyzeDiagnosticsOptions {
  workspace?: string | string[];
  includePrivate?: boolean;
  includeRoot?: boolean;
}

export interface WorkspaceDiagnosticMetadata {
  root: string;
  packageRoot: string;
  packageRelativePath: string;
  packageName?: string;
  private: boolean;
  source: "root" | "workspace";
}

export interface WorkspacePackageDiagnosticAnalysis extends PackageDiagnosticAnalysis {
  workspace: WorkspaceDiagnosticMetadata;
}

export interface WorkspaceDiagnosticAnalysis {
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  packages: WorkspacePackageDiagnosticAnalysis[];
  skipped: WorkspaceDiagnosticMetadata[];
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
    mode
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

export async function analyzeWorkspaceForDiagnostics(
  options: AnalyzeWorkspaceDiagnosticsOptions = {}
): Promise<WorkspaceDiagnosticAnalysis> {
  const cwd = options.cwd ?? process.cwd();
  const mode = options.mode ?? "default";
  const selectors = normalizeWorkspaceSelectors(options.workspace);
  const discovery = await discoverWorkspaces(cwd);
  const selection = selectWorkspaceTargets(discovery, {
    workspaces: selectors.length === 0,
    selectors,
    includePrivate: options.includePrivate ?? false,
    includeRoot: options.includeRoot ?? false
  });
  const workspaceContext = createWorkspaceCheckContext(discovery);
  const workspaceFindings = [...discovery.findings, ...selection.findings];
  const packages: WorkspacePackageDiagnosticAnalysis[] = [];

  for (const target of selection.targets) {
    const analysis = await analyzeWorkspacePackage({
      command: "check",
      cwd: target.root,
      ignore: options.ignore ?? [],
      strict: options.strict ?? false,
      mode,
      target,
      ...(workspaceContext ? { workspaceContext } : {})
    });
    const packageResult: WorkspacePackageDiagnosticAnalysis = {
      cwd: analysis.cwd,
      root: analysis.root,
      diagnostics: createDiagnostics(analysis.findings, analysis.context ?? undefined),
      workspace: createWorkspaceMetadata(discovery.root, target)
    };

    if (analysis.context) {
      packageResult.package = getPackageMetadata(analysis.context.manifest.data);
    }

    packages.push(packageResult);
  }

  return {
    cwd,
    root: discovery.root,
    diagnostics: createDiagnostics(workspaceFindings),
    packages,
    skipped: selection.skipped.map((target) => createWorkspaceMetadata(discovery.root, target))
  };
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

function normalizeWorkspaceSelectors(workspace: string | string[] | undefined): string[] {
  if (workspace === undefined) {
    return [];
  }

  return Array.isArray(workspace) ? workspace : [workspace];
}

function createWorkspaceMetadata(root: string, target: WorkspaceRunTarget): WorkspaceDiagnosticMetadata {
  const metadata: WorkspaceDiagnosticMetadata = {
    root,
    packageRoot: target.root,
    packageRelativePath: target.relativePath,
    private: target.private,
    source: target.source
  };

  if (target.name !== null) {
    metadata.packageName = target.name;
  }

  return metadata;
}
