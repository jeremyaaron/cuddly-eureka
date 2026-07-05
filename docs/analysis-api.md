# Experimental Analysis API

`pkg-guard` exposes an experimental diagnostics API for editor, language-server, pre-commit, and wrapper-tool integrations.

The API is available from:

```ts
import {
  analyzePackageForDiagnostics,
  analyzeWorkspaceForDiagnostics
} from "pkg-guard/experimental/analysis";
```

This subpath is intentionally marked experimental. It is documented and tested, but it may change in minor releases before `pkg-guard` reaches `1.0.0`. Breaking changes under `experimental` will be called out in the changelog.

There is no root library export in v0.6.0. Use the experimental subpath rather than importing internal `dist/core/*` files.

If an integration cannot import TypeScript/JavaScript directly, use `pkg-guard check --format diagnostics-json` instead. See [diagnostics CLI output](diagnostics-cli.md).

## Single Package Analysis

```ts
import { analyzePackageForDiagnostics } from "pkg-guard/experimental/analysis";

const result = await analyzePackageForDiagnostics({
  cwd: process.cwd(),
  mode: "fast"
});

for (const diagnostic of result.diagnostics) {
  console.log(diagnostic.id, diagnostic.severity, diagnostic.location);
}
```

Options:

```ts
interface AnalyzeDiagnosticsOptions {
  cwd?: string;
  ignore?: string[];
  strict?: boolean;
  mode?: "fast" | "default" | "smoke";
}
```

Modes:

- `fast`: source-tree analysis only. Skips npm pack inspection and consumer smoke checks.
- `default`: matches the default `pkg-guard check` behavior, including npm pack inspection.
- `smoke`: runs default analysis plus consumer smoke checks.

`smoke` mode may create temporary directories and invoke npm to pack and install the package. It is intended for explicit validation actions, not editor-on-save loops.

## Workspace Analysis

```ts
import { analyzeWorkspaceForDiagnostics } from "pkg-guard/experimental/analysis";

const result = await analyzeWorkspaceForDiagnostics({
  cwd: process.cwd(),
  workspace: "@scope/pkg",
  mode: "fast"
});
```

When `workspace` is omitted, the API analyzes publishable workspace packages and skips private packages by default. Selection follows the existing CLI semantics: package names and repository-relative package paths are supported.

Workspace options:

```ts
interface AnalyzeWorkspaceDiagnosticsOptions extends AnalyzeDiagnosticsOptions {
  workspace?: string | string[];
  includePrivate?: boolean;
  includeRoot?: boolean;
}
```

The result includes workspace-level diagnostics for discovery and selector findings, package-scoped diagnostic results for analyzed packages, and metadata for skipped packages.

## Diagnostic Shape

Diagnostics include the original finding message plus integration metadata:

```ts
interface Diagnostic {
  id: string;
  severity: "error" | "warning" | "info";
  title: string;
  message: string;
  impact?: string;
  suggestion?: string;
  fixable?: boolean;
  source: "pkg-guard";
  layer: "config" | "source" | "artifact" | "consumer" | "workflow" | "workspace";
  cost: "fast" | "pack" | "smoke";
  location?: DiagnosticLocation;
}
```

Locations may include source ranges:

```ts
interface DiagnosticLocation {
  file: string;
  path?: string;
  range?: DiagnosticRange;
}
```

Ranges are zero-based:

- `line: 0` is the first line.
- `column: 0` is the first UTF-16 code unit in the line.
- `offset`, when present, is a zero-based UTF-16 code unit offset in the file.

Current range support covers common `package.json` JSON paths and high-confidence GitHub Actions workflow locations. When a range cannot be determined confidently, diagnostics keep file/path information without a range.
