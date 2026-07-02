# pkg-guard v0.5.0 Technical Design

## Overview

v0.5.0 should turn `pkg-guard`'s release-gate findings into diagnostics that are practical for editor, language server, and wrapper-tool integrations.

The implementation should build on the v0.4.0 analysis boundary instead of replacing it:

- `src/core/analysis.ts` already owns discovery, check execution, optional consumer smoke checks, and policy application.
- `Finding` is already a compact machine-readable shape for CLI reports.
- most checks already include `file` and, for manifest-backed findings, a JSON `path`.
- SARIF and JSON reporters already provide machine-readable output, but they do not have precise ranges.

The v0.5.0 design adds a diagnostic layer beside findings, exposes it through a deliberately experimental public API, and keeps default CLI behavior compatible.

## Design Goals

- Preserve existing `pkg-guard check` behavior and exit-code semantics.
- Keep `Finding` stable for current CLI reporters.
- Add a richer `Diagnostic` shape for integration surfaces.
- Add precise ranges for common `package.json` JSON-path findings.
- Add conservative workflow ranges only where the source location is high confidence.
- Add diagnostic metadata for source layer and execution cost.
- Provide an editor-safe analysis mode that does not run heavy package-manager checks by default.
- Export an API professionally without pretending it is fully stable before real integrations exercise it.
- Avoid exporting internal module paths such as `src/core/analysis.ts` as the public contract.

## Public API Decision

v0.5.0 should expose an experimental subpath export:

```ts
import { analyzePackageForDiagnostics } from "pkg-guard/experimental/analysis";
```

Recommended `package.json` export map:

```json
{
  "exports": {
    "./experimental/analysis": {
      "types": "./dist/experimental/analysis.d.ts",
      "import": "./dist/experimental/analysis.js"
    },
    "./package.json": "./package.json"
  }
}
```

Do not add a root library export in v0.5.0. `pkg-guard` is currently a CLI package with a `bin` entry and no documented `import "pkg-guard"` API. A root export would imply a stable library identity before the package has one. The experimental subpath is a cleaner professional boundary:

- it is explicit about stability;
- it avoids committing to internal file layout;
- it allows TypeScript consumers to import real declarations;
- it keeps the CLI entrypoint independent from library usage.

Adding an `exports` map will block undocumented deep imports. That is acceptable for v0.5.0 because no deep imports have been documented, the package is pre-1.0, and the exported experimental subpath gives legitimate integrators a supported path. Release notes should call this out plainly.

Stability policy:

- `pkg-guard/experimental/analysis` is supported enough to document and test.
- breaking changes under `experimental` may happen in minor releases before v1.0.
- any breaking experimental API change should be listed in the changelog.
- internal `src/core/*` module paths remain unsupported.

## Current Architecture

Current analysis flow:

```text
CLI options
  -> analyzePackage / analyzeWorkspacePackage
    -> discoverProject
    -> runChecks
    -> optional runConsumerSmokeChecks
    -> applyFindingPolicy
  -> createReport
  -> reporter
  -> exit code
```

`Finding` currently carries:

```ts
export interface Finding {
  id: string;
  severity: "error" | "warning" | "info";
  title: string;
  message: string;
  impact?: string;
  suggestion?: string;
  file?: string;
  path?: string;
  fixable?: boolean;
}
```

This shape should remain the CLI/reporting contract. Diagnostics should be produced from findings after policy has been applied so ignored findings and strict severity escalation are reflected consistently.

## Proposed Architecture

Add a diagnostic layer:

```text
src/core/diagnostics.ts
src/core/json-ranges.ts
src/core/workflow-ranges.ts
src/experimental/analysis.ts
```

Proposed flow:

```text
CLI options
  -> existing analyzePackage / analyzeWorkspacePackage
  -> existing reporters

Experimental API options
  -> internal analysis with selected execution mode
  -> map Findings to Diagnostics
  -> attach ranges and metadata
  -> return structured analysis result
```

The CLI should continue to call the existing `analyzePackage` and `analyzeWorkspacePackage` functions. The experimental API can reuse those functions for default and smoke modes, and can use a new internal option to support fast mode.

### Why Map Findings Instead of Replacing Them

Diagnostics should be produced by mapping `Finding` objects rather than replacing `Finding` everywhere in v0.5.0.

Reasons:

- reporters and tests already depend on `Finding`;
- existing checks do not need to know about editor details;
- policy application should remain centralized and should not need a parallel diagnostic policy path;
- future rule code can keep emitting the simplest useful shape;
- diagnostic metadata and ranges can evolve without forcing every check to change at once.

Checks may still add better `file` and `path` values where needed. They should not be required to compute line and column ranges directly.

## Diagnostic Model

Add the following public diagnostic types from `pkg-guard/experimental/analysis`:

```ts
export type DiagnosticSeverity = "error" | "warning" | "info";

export type DiagnosticLayer =
  | "config"
  | "source"
  | "artifact"
  | "consumer"
  | "workflow"
  | "workspace";

export type DiagnosticCost = "fast" | "pack" | "smoke";

export interface DiagnosticPosition {
  line: number;
  column: number;
  offset?: number;
}

export interface DiagnosticRange {
  start: DiagnosticPosition;
  end: DiagnosticPosition;
}

export interface DiagnosticLocation {
  file: string;
  path?: string;
  range?: DiagnosticRange;
}

export interface Diagnostic {
  id: string;
  severity: DiagnosticSeverity;
  title: string;
  message: string;
  impact?: string;
  suggestion?: string;
  fixable?: boolean;
  source: "pkg-guard";
  layer: DiagnosticLayer;
  cost: DiagnosticCost;
  location?: DiagnosticLocation;
}
```

Range coordinates should be zero-based:

- `line: 0` is the first line.
- `column: 0` is the first UTF-16 code unit in the line.
- `offset`, when present, is a zero-based UTF-16 code unit offset in the file.

This matches LSP and VS Code conventions. SARIF conversion can add one to line and column values when emitting regions.

`Diagnostic.location.file` should be package-root relative for package findings. Workspace API results should also include the package root so callers can resolve absolute paths without guessing.

## Analysis API

The public facade should live at:

```text
src/experimental/analysis.ts
```

It should not re-export `src/core/analysis.ts` directly. The facade should translate public options into internal options and return public result types.

Recommended API:

```ts
export type AnalysisMode = "fast" | "default" | "smoke";

export interface AnalyzeDiagnosticsOptions {
  cwd?: string;
  ignore?: string[];
  strict?: boolean;
  mode?: AnalysisMode;
}

export interface PackageDiagnosticAnalysis {
  cwd: string;
  root: string;
  diagnostics: Diagnostic[];
  package?: {
    name?: string;
    version?: string;
  };
}

export async function analyzePackageForDiagnostics(
  options?: AnalyzeDiagnosticsOptions
): Promise<PackageDiagnosticAnalysis>;
```

Workspace support should be included if it can reuse the existing workspace target resolution without large changes:

```ts
export interface AnalyzeWorkspaceDiagnosticsOptions extends AnalyzeDiagnosticsOptions {
  workspace?: string;
}

export interface WorkspacePackageDiagnosticAnalysis extends PackageDiagnosticAnalysis {
  workspace: {
    root: string;
    packageRoot: string;
    packageRelativePath: string;
    packageName?: string;
  };
}

export async function analyzeWorkspaceForDiagnostics(
  options?: AnalyzeWorkspaceDiagnosticsOptions
): Promise<WorkspacePackageDiagnosticAnalysis[]>;
```

If workspace support proves too large during implementation, v0.5.0 may ship only `analyzePackageForDiagnostics` and keep workspace API work for v0.5.x. The single-package API is the critical path for future editor integration.

### Analysis Modes

`AnalysisMode` should control check cost:

| Mode | Behavior |
| --- | --- |
| `fast` | Run source-tree checks that do not require `npm pack` or consumer installs. Intended for editor-on-save and quick wrappers. |
| `default` | Match current `pkg-guard check` behavior, including existing pack inspection. This is the default. |
| `smoke` | Run default analysis plus consumer smoke checks. Intended for explicit validation actions. |

Do not add a CLI `--fast` flag in v0.5.0 unless implementation shows it is essentially free after the API work. The product priority is a clean integration API, not a new CLI mode.

## Internal Analysis Changes

The current `AnalyzeOptions` shape is CLI-oriented:

```ts
export interface AnalyzeOptions {
  command: "check";
  cwd: string;
  ignore: string[];
  strict: boolean;
  consumerSmoke?: boolean;
}
```

Add an internal execution mode without exposing CLI objects publicly:

```ts
export type InternalAnalysisMode = "fast" | "default" | "smoke";

export interface AnalyzeOptions {
  command: "check";
  cwd: string;
  ignore: string[];
  strict: boolean;
  mode?: InternalAnalysisMode;
  consumerSmoke?: boolean;
}
```

During migration, `consumerSmoke` can remain for CLI compatibility. Internally:

- `mode: "smoke"` and `consumerSmoke: true` both enable consumer smoke;
- `mode: "default"` preserves current behavior;
- `mode: "fast"` requests discovery/check execution without pack inspection.

The implementation will likely need to pass discovery options through `discoverProject`, such as:

```ts
export interface DiscoveryOptions {
  packMode?: "skip" | "dry-run";
}
```

In fast mode:

- `ProjectContext.pack` should either be absent or represented as unavailable;
- pack-dependent checks should skip cleanly;
- no synthetic "pack unavailable" finding should be emitted merely because fast mode skipped pack inspection.

Default CLI behavior must remain unchanged.

## Diagnostic Classification

Add `classifyFinding(finding: Finding): { layer: DiagnosticLayer; cost: DiagnosticCost }`.

Initial ID-based mapping:

| Finding ID family | Layer | Cost |
| --- | --- | --- |
| `config.*` | `config` | `fast` |
| `manifest.*` | `source` | `fast` |
| `entrypoint.*` | `source` | `fast` |
| `typescript.*` | `source` | `fast` |
| `dependencies.*` | `source` | `fast` |
| `lifecycle.*` | `source` | `fast` |
| `workflow.*` | `workflow` | `fast` |
| `workspace.*` | `workspace` | `fast` |
| `pack.*` | `artifact` | `pack` |
| `consumer.*` | `consumer` | `smoke` |
| unknown | `source` | `fast` |

If an individual future finding does not fit its prefix, add an explicit override map before changing broad prefix rules.

This classification should be centralized and tested. Reporter code and public API code should not duplicate ID-prefix logic.

## Range Attachment

Add `attachDiagnosticLocation(context, finding)` in `src/core/diagnostics.ts`.

Location rules:

1. If `finding.file` is missing, return a diagnostic without `location`.
2. If `finding.file` is `package.json` and `finding.path` is present, try JSON path range mapping.
3. If `finding.file` is a workflow file, try workflow range mapping.
4. If no range can be resolved confidently, return `location` with `file` and optional `path`.

Never guess a wrong range. File-level diagnostics are acceptable fallback behavior.

## JSON Range Mapping

Add:

```text
src/core/json-ranges.ts
```

Proposed functions:

```ts
export interface JsonRangeLookupResult {
  path: string;
  range: DiagnosticRange;
  target: "key" | "value" | "property";
}

export function findJsonPathRange(source: string, path: string): JsonRangeLookupResult | null;
```

Supported paths:

- `$.name`
- `$.version`
- `$.main`
- `$.types`
- `$.files`
- `$.bin.cli`
- `$.dependencies.react`
- `$.dependencies."@scope/pkg"`
- `$.publishConfig.access`
- `$.exports.".".import`
- `$.exports."./feature"`
- `$.pkgGuard.ignore`

Implementation approach:

- use a small structured JSON scanner for strict JSON;
- preserve source offsets for object keys and values;
- parse the supported JSONPath subset into path segments;
- walk the parsed JSON node tree by object property names;
- return the value range when a value exists;
- return the whole property range when value-only targeting is ambiguous.

Avoid regex-only JSON parsing. `package.json` is strict JSON, so a focused scanner is small enough and keeps a new runtime dependency out of the package.

Invalid JSON handling:

- if `package.json` cannot be parsed, return `null`;
- do not emit additional findings from the range mapper;
- leave invalid manifest reporting to existing discovery/check logic.

Testing should cover:

- top-level values;
- nested objects;
- scoped package names;
- export keys containing dots and slashes;
- missing paths;
- multiline object and array values;
- CRLF line endings;
- repeated key names in different objects.

## Workflow Range Mapping

Add:

```text
src/core/workflow-ranges.ts
```

Proposed function:

```ts
export function findWorkflowFindingRange(source: string, finding: Finding): DiagnosticRange | null;
```

Workflow mapping should be deliberately conservative. It should only attach a range when the finding can be tied to an obvious location.

Initial high-confidence targets:

| Finding pattern | Range target |
| --- | --- |
| missing `id-token: write` | existing `permissions` block if present, otherwise publish job key if identifiable |
| risky publish trigger | matching `on` trigger key or event value |
| `actions/setup-node` version warning | `uses: actions/setup-node@...` line |
| npm version warning | matching `run:` line containing npm version setup |
| publish command access mismatch | matching `run:` line containing `npm publish` |
| self-hosted runner warning | matching `runs-on` line |

Implementation approach:

- use the existing `yaml` dependency where it gives reliable node ranges;
- fall back to exact-line searches for simple `run:`, `uses:`, `permissions:`, and `runs-on:` cases;
- return `null` when multiple candidates are equally plausible;
- do not attempt full semantic workflow analysis in the range mapper.

The checks themselves already decide whether a workflow finding exists. The range mapper should only locate the most defensible source span for that finding.

## Reporter Compatibility

### Human Reporter

No required changes. Human output should remain concise and should not start printing line and column details by default.

### JSON Reporter

Keep the existing report schema at `schemaVersion: 1`.

Do not add diagnostic ranges to the default JSON reporter in v0.5.0. The experimental API is the intended integration surface for range-rich diagnostics. This avoids quietly changing JSON output shape for existing scripts.

If a future release adds diagnostic output to CLI JSON, it should either:

- bump the report schema, or
- add an explicit flag or format such as `--format diagnostics-json`.

### SARIF Reporter

SARIF can be enhanced to include regions when the reporter is given diagnostics, but it should not force the core CLI report shape to change in v0.5.0.

Recommended v0.5.0 behavior:

- existing CLI SARIF remains file-level unless diagnostics are plumbed through without reporter churn;
- add a reusable helper that converts `DiagnosticRange` to a SARIF region;
- if CLI SARIF is later switched to diagnostics, preserve file-only fallback behavior.

SARIF uses one-based line and column values. Convert from zero-based diagnostic ranges at the reporter boundary.

## Fast Mode and Pack Inspection

The largest implementation risk is `fast` mode because `discoverProject` currently performs pack inspection as part of project discovery.

Recommended refactor:

```ts
export async function discoverProject(
  cwd: string,
  options?: DiscoveryOptions
): Promise<ProjectDiscovery>
```

`DiscoveryOptions.packMode`:

- `"dry-run"`: current behavior;
- `"skip"`: do not call `npm pack`.

`ProjectContext` should expose enough information for checks to tell whether pack data is available. Prefer an explicit status over overloading `null`:

```ts
export type PackInspection =
  | { status: "available"; info: PackInfo }
  | { status: "failed"; findings: Finding[] }
  | { status: "skipped" };
```

If that refactor is too broad for v0.5.0, use the smaller compatible step:

- keep the current context shape;
- allow `packInfo` to be undefined in fast mode;
- update pack checks to return no findings when pack info is absent because it was skipped.

The explicit status model is preferable because it distinguishes "skipped intentionally" from "failed unexpectedly".

## Testing Strategy

Add focused unit tests before broad integration tests:

- JSON path parser and range mapper.
- Diagnostic classification by finding ID.
- Finding-to-diagnostic mapping with and without ranges.
- Experimental API default options.
- Experimental API mode mapping:
  - `fast` skips pack and smoke work;
  - `default` preserves current pack-backed behavior;
  - `smoke` enables consumer smoke checks.
- Workflow range mapper high-confidence cases.
- Export map build output, including generated `.d.ts` for `pkg-guard/experimental/analysis`.

Existing CLI behavior should be protected with regression tests where available:

- `pkg-guard check` default behavior;
- `pkg-guard check --consumer-smoke`;
- JSON reporter schema remains unchanged;
- CLI bin still works after adding `exports`.

## Documentation Updates

Update:

- `README.md` with a short "Experimental analysis API" section.
- `docs/` with a focused API page or v0.5.0 release note.
- `CHANGELOG.md` for the experimental export and diagnostic range support.
- site copy after implementation, only once behavior is real.

Documentation should state:

- the API is experimental;
- ranges are zero-based;
- fast mode is intended for editor-like usage;
- smoke mode may create temp directories and invoke npm;
- CLI behavior remains the stable primary interface.

## Risks

### Export Map Breakage

Adding `exports` blocks undocumented deep imports. This is acceptable but should be explicit in the changelog. Keeping the public export under `./experimental/analysis` avoids implying stable root library support.

### Incorrect Ranges

Wrong ranges are worse than missing ranges for editor users. Range mappers must return `null` unless they can identify the source span confidently.

### Fast Mode Drift

Fast mode can accidentally become a different product if it suppresses too many useful findings. The API should document that fast mode skips artifact and smoke checks, not that it is equivalent to full release validation.

### API Overcommitment

Even pre-1.0 packages benefit from disciplined contracts. The experimental facade, documented stability policy, and central type definitions reduce risk while keeping room to adjust.

### Scope Creep Toward an Editor Extension

v0.5.0 should stop at diagnostic readiness. It should not ship a VS Code extension or LSP server. The output of this release should make that future work straightforward.

## Acceptance Criteria

- `pkg-guard/experimental/analysis` is importable from the built package with TypeScript declarations.
- The experimental API can analyze a single package and return diagnostics.
- Diagnostics include `source`, `layer`, `cost`, and optional `location.range`.
- Common `package.json` JSON paths resolve to zero-based ranges.
- Workflow findings get ranges only for high-confidence source locations.
- API `mode: "fast"` avoids pack and smoke work.
- API `mode: "default"` matches current check behavior.
- API `mode: "smoke"` includes consumer smoke checks.
- Existing CLI commands keep their current behavior.
- Existing JSON reporter schema remains unchanged.
- Tests cover diagnostic classification, range mapping, API exports, and mode behavior.
