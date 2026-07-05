# pkg-guard v0.6.0 Technical Design

## Overview

v0.6.0 should expose the v0.5 diagnostic model through the CLI while preserving existing report compatibility.

The current implementation already has the important pieces:

- `src/core/analysis.ts` supports `mode: "fast" | "default" | "smoke"`.
- `src/core/diagnostics.ts` maps policy-filtered findings to diagnostics with layer, cost, source, and source ranges.
- `src/experimental/analysis.ts` exposes package and workspace diagnostic analysis for TypeScript consumers.
- Existing CLI reporters continue to render `Finding`-based reports.

The v0.6.0 design should add a new diagnostics JSON output format for `check`, plus CLI mode selection. It should not mutate the existing JSON report schema.

## Design Decisions

The PRD left several choices open. Use these implementation decisions:

- Add `--format diagnostics-json`.
- Add `--mode fast|default|smoke` for `check`.
- Allow `--mode` with all `check` output formats, not only diagnostics JSON.
- Keep `--consumer-smoke` indefinitely for now as a clear release-gate shortcut.
- Treat `--consumer-smoke` as equivalent to `--mode smoke` when `--mode` is omitted.
- Reject `--consumer-smoke --mode fast` as a usage error.
- Allow `--consumer-smoke --mode smoke`.
- Keep diagnostic file paths package-relative, matching the v0.5 API.
- Include package/workspace roots in diagnostics reports so external tools can resolve paths.
- Keep the diagnostics schema documented in Markdown for v0.6.0. Do not export a JSON Schema file yet.
- Do not add SARIF region support in v0.6.0 unless it requires no report-shape churn. The default design defers it.

## CLI Surface

Extend output formats:

```ts
export type OutputFormat = "human" | "json" | "sarif" | "diagnostics-json";
```

Add analysis mode:

```ts
export type CheckMode = "fast" | "default" | "smoke";

export interface ParsedOptions {
  mode: CheckMode | null;
}
```

Parsing:

```sh
pkg-guard check --format diagnostics-json
pkg-guard check --mode fast
pkg-guard check --mode smoke
pkg-guard check --workspaces --format diagnostics-json --mode fast
```

Validation rules:

- `--format diagnostics-json` is only supported by `check`.
- `--mode` is only supported by `check`.
- `--mode` requires one of `fast`, `default`, or `smoke`.
- `--consumer-smoke` is only supported by `check`.
- `--consumer-smoke --mode fast` is a usage error.
- `--workspaces` and `--workspace` remain mutually exclusive.

Derived mode:

```ts
function getCheckMode(options: ParsedOptions): CheckMode {
  if (options.mode) {
    return options.mode;
  }

  return options.consumerSmoke ? "smoke" : "default";
}
```

`consumerSmoke` should still be passed to legacy call sites only where needed, but new check execution should prefer the derived mode.

## Help Text

Update global and `check` help:

```text
--format <name>         Print human, json, sarif, or diagnostics-json output.
--mode <name>           Run check analysis in fast, default, or smoke mode.
--consumer-smoke        Alias for --mode smoke in check.
```

Keep `--consumer-smoke` language user-friendly rather than labeling it deprecated.

## Diagnostics Report Model

Add a core report model, not a reporter-local anonymous shape.

Recommended module:

```text
src/core/diagnostic-reports.ts
```

Types:

```ts
export type DiagnosticsReportKind =
  | "pkg-guard.diagnostics"
  | "pkg-guard.workspace-diagnostics";

export interface DiagnosticsSummary {
  errors: number;
  warnings: number;
  info: number;
}

export interface PackageDiagnosticsReport {
  schemaVersion: 1;
  kind: "pkg-guard.diagnostics";
  command: "check";
  mode: CheckMode;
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

export interface WorkspaceDiagnosticsReport {
  schemaVersion: 1;
  kind: "pkg-guard.workspace-diagnostics";
  command: "check";
  mode: CheckMode;
  cwd: string;
  root: string;
  summary: DiagnosticsSummary & {
    packages: number;
    skipped: number;
  };
  diagnostics: Diagnostic[];
  packages: WorkspacePackageDiagnosticsReport[];
  skipped: WorkspaceDiagnosticMetadata[];
}
```

The technical implementation can reuse the package/workspace metadata types from `src/experimental/analysis.ts` initially, but core/reporting code should not depend on an `experimental` module. Prefer moving shared metadata types into a core module or defining compatible core types and re-exporting them from the experimental facade.

## Report Builders

Add builders in `src/core/diagnostic-reports.ts`:

```ts
export function createPackageDiagnosticsReport(args: {
  command: "check";
  mode: CheckMode;
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  package?: PackageDiagnosticMetadata;
}): PackageDiagnosticsReport;

export function createWorkspaceDiagnosticsReport(args: {
  command: "check";
  mode: CheckMode;
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  packages: WorkspacePackageDiagnosticsReport[];
  skipped: WorkspaceDiagnosticMetadata[];
}): WorkspaceDiagnosticsReport;
```

Summary calculation should use diagnostic severity, mirroring `summarizeFindings`.

Workspace summary:

- `packages`: number of package reports;
- `skipped`: number of skipped workspace targets;
- `errors`, `warnings`, `info`: combined workspace-level and package-level diagnostics.

## Diagnostics Reporter

Add:

```text
src/reporters/diagnostics-json.ts
```

API:

```ts
export function renderDiagnosticsJsonReport(
  report: PackageDiagnosticsReport | WorkspaceDiagnosticsReport
): string;
```

Rendering is straightforward:

```ts
return `${JSON.stringify(report, null, 2)}\n`;
```

The separate reporter is still useful because it keeps CLI dispatch explicit and gives future schema handling a stable location.

## CLI Execution

### Single-Package Check

Current flow:

```text
runCommand
  -> analyzePackage
  -> createReport
  -> render human/json/sarif
```

New flow:

```text
runCommand
  -> mode = getCheckMode(options)
  -> analyzePackage({ mode })
  -> if format diagnostics-json:
       create diagnostics from findings/context
       createPackageDiagnosticsReport
       renderDiagnosticsJsonReport
     else:
       existing createReport/render flow
```

Important:

- Existing human/json/sarif output still uses `Finding` reports.
- `--mode fast` affects analysis cost even for human/json/sarif output.
- Existing `--format json` remains the old report schema.

### Workspace Check

Current flow:

```text
runWorkspaceCommand
  -> discoverWorkspaces
  -> selectWorkspaceTargets
  -> runBatchChecks
  -> render batch human/json/sarif
```

New diagnostics flow should not go through `BatchCheckReport`, because batch reports contain `Finding` reports and no diagnostics.

Recommended options:

1. Call `analyzeWorkspaceForDiagnostics` from CLI.
2. Move its implementation to core and have both CLI and experimental API use it.

Use option 2 if the implementation is not too disruptive. Avoid importing from `src/experimental/analysis.ts` inside CLI code.

Recommended core module:

```text
src/core/diagnostic-analysis.ts
```

Functions:

```ts
export async function analyzePackageDiagnostics(options: CoreAnalyzeDiagnosticsOptions): Promise<PackageDiagnosticAnalysis>;
export async function analyzeWorkspaceDiagnostics(options: CoreAnalyzeWorkspaceDiagnosticsOptions): Promise<WorkspaceDiagnosticAnalysis>;
```

Then:

- `src/experimental/analysis.ts` becomes a public facade over this core module.
- CLI diagnostics-json uses the same core diagnostics analysis.
- Existing `analyzePackage` and `runBatchChecks` remain in place for `Finding` reports.

This consolidation prevents CLI and experimental API from drifting.

## Mode Integration

`src/core/analysis.ts` already supports `mode`.

Update CLI calls:

```ts
analyzePackage({
  command: "check",
  cwd: options.cwd,
  ignore: options.ignore,
  strict: options.strict,
  mode: getCheckMode(options),
  consumerSmoke: options.consumerSmoke
});
```

For workspace checks, add `mode` to `BatchCheckOptions` and pass it through `runPackageChecks` to `analyzeWorkspacePackage`.

This allows `--mode fast` and `--mode smoke` to work for existing human/json/sarif workspace output too.

## Exit Codes

Diagnostics JSON should use diagnostic severity:

```ts
export function getDiagnosticsExitCode(diagnostics: readonly Diagnostic[]): number {
  return diagnostics.some((diagnostic) => diagnostic.severity === "error") ? 1 : 0;
}
```

Workspace diagnostics should consider workspace-level and package-level diagnostics.

Existing non-diagnostics outputs continue to use `getExitCode` and `getBatchExitCode`.

Because diagnostics are mapped from policy-filtered findings, exit codes should match existing finding-based behavior.

## JSON Compatibility Guardrails

Keep existing reporter guardrails from v0.5.0 and add CLI coverage:

- `pkg-guard check --format json` does not include `kind`, `diagnostics`, `source`, `layer`, `cost`, `location`, or `range`.
- `pkg-guard check --format diagnostics-json` includes `kind` and `diagnostics`.
- workspace JSON remains unchanged.
- workspace diagnostics JSON uses the new workspace diagnostics schema.

## Documentation

Update:

- `README.md`
- `docs/analysis-api.md`
- new or existing diagnostics CLI docs page
- `CHANGELOG.md`
- `site/index.html` after implementation

Documentation must state:

- `--format json` is the stable legacy report format;
- `--format diagnostics-json` is the editor/tooling-oriented format;
- ranges are zero-based;
- `fast` mode skips pack and smoke checks;
- `default` mode matches normal `check`;
- `smoke` mode may invoke npm and create temporary directories.

## Testing Strategy

Unit tests:

- argument parsing for `--format diagnostics-json`;
- argument parsing for `--mode`;
- invalid `--mode`;
- `--mode` rejected for non-`check` commands;
- `--consumer-smoke --mode fast` rejected;
- diagnostics report summary builders;
- diagnostics JSON reporter rendering.

CLI tests:

- single-package diagnostics JSON shape;
- diagnostics JSON includes source/layer/cost/location/range where available;
- default JSON remains unchanged;
- `--mode fast` skips pack findings;
- `--mode smoke` emits consumer smoke diagnostics;
- workspace diagnostics JSON shape;
- workspace selector diagnostics;
- workspace skipped package metadata.

Regression tests:

- existing human output remains stable enough for current assertions;
- existing SARIF output remains file-level unless explicitly changed;
- existing workspace JSON output remains unchanged.

Verification:

```sh
npm test -- tests/cli-options.test.ts tests/diagnostic-reports.test.ts tests/reporters.test.ts tests/cli-run.test.ts
npm run typecheck
npm run lint
```

## Risks

### Format Confusion

Users may confuse `json` and `diagnostics-json`. The names and docs must be explicit:

- `json`: existing release-gate report;
- `diagnostics-json`: tooling/editor diagnostics.

### Duplicate Analysis Logic

If CLI diagnostics and experimental API build diagnostics through separate paths, they may drift. Shared core diagnostics analysis should be introduced or extracted early.

### Fast Mode Misuse

Users may treat `--mode fast` as full release validation. Documentation and output should avoid implying that fast mode validates package artifacts.

### Workspace Schema Size

Workspace diagnostics output can be verbose. That is acceptable for a machine-readable format, but the schema should avoid duplicating unnecessary data.

## Acceptance Criteria

- `pkg-guard check --format diagnostics-json` emits a single-package diagnostics report.
- `pkg-guard check --workspaces --format diagnostics-json` emits a workspace diagnostics report.
- `pkg-guard check --mode fast` skips npm pack inspection.
- `pkg-guard check --mode smoke` runs consumer smoke checks.
- `pkg-guard check --consumer-smoke --mode fast` returns a usage error.
- `pkg-guard check --format json` remains unchanged.
- Existing human, JSON, SARIF, workspace, and experimental API tests pass.
- Documentation explains diagnostics JSON and mode behavior.
