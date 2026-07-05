# Diagnostics CLI Output

`pkg-guard check --format diagnostics-json` emits a versioned diagnostics report for editor tooling, pre-commit hooks, wrapper tools, and integrations that need structured source metadata without importing the experimental TypeScript API.

This format is separate from `--format json`:

- `--format json` is the existing release-gate report format. It returns findings and remains compatible with earlier versions.
- `--format diagnostics-json` is the tooling-oriented report format. It returns diagnostics with `source`, `layer`, `cost`, and optional source locations and ranges.

## Commands

```sh
npx pkg-guard check --format diagnostics-json
npx pkg-guard check --format diagnostics-json --mode fast
npx pkg-guard check --format diagnostics-json --mode smoke
npx pkg-guard check --workspaces --format diagnostics-json
npx pkg-guard check --workspace @scope/pkg --format diagnostics-json --mode fast
```

`--mode` is available for every `check` output format, not only diagnostics JSON.

Modes:

- `fast`: source-tree analysis only. Skips npm pack inspection and consumer smoke checks.
- `default`: normal `pkg-guard check` behavior, including npm pack inspection.
- `smoke`: default analysis plus consumer smoke checks.

`--consumer-smoke` remains supported as a readable alias for `--mode smoke` when no explicit mode is provided. `--consumer-smoke --mode fast` is a usage error.

`smoke` mode may create temporary directories and invoke npm to pack and install packages. Use it for explicit validation, not editor-on-save loops.

## Single-Package Report

Single-package diagnostics reports use `kind: "pkg-guard.diagnostics"`:

```json
{
  "schemaVersion": 1,
  "kind": "pkg-guard.diagnostics",
  "command": "check",
  "mode": "fast",
  "cwd": "/repo/pkg",
  "root": "/repo/pkg",
  "summary": {
    "errors": 0,
    "warnings": 1,
    "info": 0
  },
  "package": {
    "name": "pkg",
    "version": "1.0.0"
  },
  "diagnostics": []
}
```

## Workspace Report

Workspace diagnostics reports use `kind: "pkg-guard.workspace-diagnostics"`:

```json
{
  "schemaVersion": 1,
  "kind": "pkg-guard.workspace-diagnostics",
  "command": "check",
  "mode": "fast",
  "cwd": "/repo",
  "root": "/repo",
  "summary": {
    "packages": 2,
    "skipped": 1,
    "errors": 0,
    "warnings": 1,
    "info": 0
  },
  "diagnostics": [],
  "packages": [],
  "skipped": []
}
```

Workspace-level diagnostics cover discovery and selector findings. Package diagnostics stay scoped to each package entry. Skipped workspace metadata is included so integrations can explain why private packages or roots were not analyzed.

## Diagnostic Shape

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
  location?: {
    file: string;
    path?: string;
    range?: {
      start: { line: number; column: number; offset?: number };
      end: { line: number; column: number; offset?: number };
    };
  };
}
```

Diagnostic file paths are package-relative for package diagnostics. Reports include package and workspace roots so external tools can resolve those paths.

Ranges are zero-based:

- `line: 0` is the first line.
- `column: 0` is the first UTF-16 code unit in the line.
- `offset`, when present, is a zero-based UTF-16 code unit offset in the file.

When a range cannot be determined confidently, diagnostics keep file/path information without a range.

## Exit Codes

Diagnostics JSON uses diagnostic severity for exit codes:

- exits `1` when any diagnostic has `severity: "error"`;
- exits `0` for warnings, info, or an empty diagnostics set;
- exits `2` for usage errors;
- exits `3` for unexpected internal failures.
