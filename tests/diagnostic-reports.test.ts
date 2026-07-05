import { describe, expect, it } from "vitest";

import {
  createPackageDiagnosticsReport,
  createPackageDiagnosticsReportFromAnalysis,
  createWorkspaceDiagnosticsReport,
  createWorkspaceDiagnosticsReportFromAnalysis,
  createWorkspacePackageDiagnosticsReport,
  getDiagnosticsExitCode,
  getDiagnosticsReportExitCode,
  summarizeDiagnostics
} from "../src/core/diagnostic-reports.js";
import type { PackageDiagnosticAnalysis, WorkspaceDiagnosticAnalysis } from "../src/core/diagnostic-analysis.js";
import type { Diagnostic } from "../src/core/diagnostics.js";

describe("diagnostic reports", () => {
  it("summarizes diagnostics by severity", () => {
    expect(summarizeDiagnostics(diagnostics)).toEqual({ errors: 1, warnings: 1, info: 1 });
  });

  it("builds a versioned package diagnostics report", () => {
    const report = createPackageDiagnosticsReport({
      command: "check",
      mode: "default",
      cwd: "/repo",
      root: "/repo",
      package: {
        name: "pkg",
        version: "1.0.0"
      },
      diagnostics
    });

    expect(report).toEqual({
      schemaVersion: 1,
      kind: "pkg-guard.diagnostics",
      command: "check",
      mode: "default",
      cwd: "/repo",
      root: "/repo",
      summary: { errors: 1, warnings: 1, info: 1 },
      package: {
        name: "pkg",
        version: "1.0.0"
      },
      diagnostics
    });
  });

  it("builds a package diagnostics report from analysis", () => {
    const analysis: PackageDiagnosticAnalysis = {
      cwd: "/repo",
      root: "/repo",
      package: {
        name: "pkg"
      },
      diagnostics: [diagnostics[1]!]
    };

    expect(createPackageDiagnosticsReportFromAnalysis(analysis, { command: "check", mode: "fast" })).toMatchObject({
      kind: "pkg-guard.diagnostics",
      mode: "fast",
      summary: { errors: 0, warnings: 1, info: 0 },
      package: {
        name: "pkg"
      }
    });
  });

  it("builds workspace package diagnostics reports", () => {
    const report = createWorkspacePackageDiagnosticsReport(workspacePackageAnalysis);

    expect(report).toEqual({
      cwd: "/repo/packages/a",
      root: "/repo/packages/a",
      summary: { errors: 1, warnings: 0, info: 0 },
      workspace: workspacePackageAnalysis.workspace,
      package: {
        name: "@scope/a",
        version: "1.0.0"
      },
      diagnostics: [diagnostics[0]!]
    });
  });

  it("builds a versioned workspace diagnostics report with combined summary counts", () => {
    const packageReport = createWorkspacePackageDiagnosticsReport(workspacePackageAnalysis);
    const report = createWorkspaceDiagnosticsReport({
      command: "check",
      mode: "smoke",
      cwd: "/repo",
      root: "/repo",
      diagnostics: [diagnostics[1]!],
      packages: [packageReport],
      skipped: [skippedWorkspace]
    });

    expect(report).toEqual({
      schemaVersion: 1,
      kind: "pkg-guard.workspace-diagnostics",
      command: "check",
      mode: "smoke",
      cwd: "/repo",
      root: "/repo",
      summary: {
        packages: 1,
        skipped: 1,
        errors: 1,
        warnings: 1,
        info: 0
      },
      diagnostics: [diagnostics[1]!],
      packages: [packageReport],
      skipped: [skippedWorkspace]
    });
  });

  it("builds a workspace diagnostics report from analysis", () => {
    const analysis: WorkspaceDiagnosticAnalysis = {
      cwd: "/repo",
      root: "/repo",
      diagnostics: [diagnostics[2]!],
      packages: [workspacePackageAnalysis],
      skipped: [skippedWorkspace]
    };

    expect(createWorkspaceDiagnosticsReportFromAnalysis(analysis, { command: "check", mode: "default" })).toMatchObject({
      kind: "pkg-guard.workspace-diagnostics",
      mode: "default",
      summary: {
        packages: 1,
        skipped: 1,
        errors: 1,
        warnings: 0,
        info: 1
      },
      packages: [
        expect.objectContaining({
          summary: { errors: 1, warnings: 0, info: 0 }
        })
      ]
    });
  });

  it("returns exit codes from diagnostic severity", () => {
    expect(getDiagnosticsExitCode([diagnostics[1]!, diagnostics[2]!])).toBe(0);
    expect(getDiagnosticsExitCode([diagnostics[0]!])).toBe(1);
  });

  it("returns workspace report exit codes from workspace-level and package-level diagnostics", () => {
    const workspaceWarningReport = createWorkspaceDiagnosticsReport({
      command: "check",
      mode: "default",
      cwd: "/repo",
      root: "/repo",
      diagnostics: [diagnostics[1]!],
      packages: [],
      skipped: []
    });
    const workspacePackageErrorReport = createWorkspaceDiagnosticsReport({
      command: "check",
      mode: "default",
      cwd: "/repo",
      root: "/repo",
      diagnostics: [],
      packages: [createWorkspacePackageDiagnosticsReport(workspacePackageAnalysis)],
      skipped: []
    });

    expect(getDiagnosticsReportExitCode(workspaceWarningReport)).toBe(0);
    expect(getDiagnosticsReportExitCode(workspacePackageErrorReport)).toBe(1);
  });
});

const diagnostics: Diagnostic[] = [
  {
    id: "manifest.name-missing",
    severity: "error",
    title: "Package name is missing",
    message: "package.json does not define a name.",
    source: "pkg-guard",
    layer: "source",
    cost: "fast",
    location: {
      file: "package.json",
      path: "$.name"
    }
  },
  {
    id: "workspace.selector-not-found",
    severity: "warning",
    title: "Workspace selector did not match any packages",
    message: "No workspace package matched missing.",
    source: "pkg-guard",
    layer: "workspace",
    cost: "fast"
  },
  {
    id: "project.package-manager-detected",
    severity: "info",
    title: "Detected npm",
    message: "npm was detected from package-lock.json.",
    source: "pkg-guard",
    layer: "source",
    cost: "fast"
  }
];

const workspacePackageAnalysis = {
  cwd: "/repo/packages/a",
  root: "/repo/packages/a",
  package: {
    name: "@scope/a",
    version: "1.0.0"
  },
  diagnostics: [diagnostics[0]!],
  workspace: {
    root: "/repo",
    packageRoot: "/repo/packages/a",
    packageRelativePath: "packages/a",
    packageName: "@scope/a",
    private: false,
    source: "workspace"
  }
} satisfies WorkspaceDiagnosticAnalysis["packages"][number];

const skippedWorkspace = {
  root: "/repo",
  packageRoot: "/repo/packages/private",
  packageRelativePath: "packages/private",
  packageName: "private",
  private: true,
  source: "workspace"
} satisfies WorkspaceDiagnosticAnalysis["skipped"][number];
