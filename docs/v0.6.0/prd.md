# pkg-guard v0.6.0 PRD

## Summary

`pkg-guard` v0.6.0 should make diagnostics usable from the CLI, not only from the experimental TypeScript API.

v0.5.0 created the diagnostic model, source ranges, execution-cost metadata, fast/default/smoke analysis modes, and `pkg-guard/experimental/analysis`. Dogfooding that release in downstream projects did not surface patch pressure. The next feature release should turn that foundation into an adoption feature for users who do not want to write a Node integration before they see value.

The v0.6.0 theme should be:

> Make diagnostics a first-class automation contract.

The recommended primary feature is a new diagnostics-oriented CLI output surface for `check`, with explicit analysis mode selection. This is the most useful next step before a VS Code extension or Language Server Protocol server because it serves multiple integration paths at once:

- editor wrappers can shell out to `pkg-guard`;
- pre-commit hooks can run fast diagnostics;
- CI systems can archive diagnostic results;
- repository dashboards can ingest package hygiene findings;
- non-TypeScript tools can consume the same diagnostic model as the experimental API.

## Recommendation

Start v0.6.0 directly from the v0.5.0 baseline.

No v0.5.x patch is currently justified. The latest version has been exercised in `tool-call-contract` and `github-triage` without actionable feedback, and there are no known open release-blocking issues. A v0.5.x patch should be reserved for a concrete defect such as:

- broken `pkg-guard/experimental/analysis` import behavior;
- incorrect range coordinates that materially harm integrations;
- fast mode still invoking npm pack or consumer smoke work;
- a JSON/SARIF compatibility regression;
- a broken CLI entrypoint or package contents issue.

Absent that, v0.6.0 should focus on adoption through a CLI diagnostics contract.

## Problems

### The Diagnostic Model Is Hidden Behind a TypeScript API

v0.5.0 made diagnostics available through `pkg-guard/experimental/analysis`, which is the right integration boundary for Node and TypeScript tools. But many likely adopters do not want to start there:

- shell-based pre-commit hooks;
- GitHub Actions workflows;
- editor integrations that prefer process execution;
- monorepo dashboards written in another language;
- package templates that want a simple command contract.

Those users can run `pkg-guard check --format json`, but that output still returns the older `Finding` report shape. It does not expose diagnostic `layer`, `cost`, `source`, `location.range`, or the fast/default/smoke analysis mode boundary.

### Current JSON Output Is Stable But Not Editor-Ready

The existing JSON reporter is intentionally compatible:

- `schemaVersion: 1`;
- findings are plain `Finding` objects;
- workspace JSON nests package reports;
- no diagnostic-only fields are included.

That compatibility is good and should remain. But it means the default JSON format is not the right place to suddenly add editor-oriented fields. v0.6.0 needs a separate diagnostics contract instead of mutating the existing report schema.

### Fast Mode Exists In The API But Not The CLI

v0.5.0 added API modes:

- `fast`;
- `default`;
- `smoke`.

The CLI still exposes the older behavior:

- default `pkg-guard check`;
- `pkg-guard check --consumer-smoke`.

This is fine for existing users, but it makes process-based editor and pre-commit integrations awkward. A wrapper should be able to request fast diagnostics without importing the API.

### Future IDE Work Needs A Process Boundary

A future VS Code extension or LSP server could import the API directly, but process execution is still useful:

- simpler extension prototypes;
- language-server implementations in non-Node environments;
- safer isolation from package dependency conflicts;
- easier debugging with recorded CLI output.

Before building an IDE plugin, `pkg-guard` should prove that its diagnostics can be consumed cleanly from a stable command surface.

## Goals

- Add a CLI diagnostics JSON output that exposes the v0.5 diagnostic model.
- Preserve existing human, JSON, and SARIF output compatibility.
- Expose fast/default/smoke analysis mode selection for diagnostics-oriented CLI use.
- Support both single-package and workspace diagnostics.
- Include zero-based source ranges where available.
- Include diagnostic `source`, `layer`, and `cost` metadata.
- Include enough package/workspace metadata for external tools to resolve files.
- Keep default `pkg-guard check` behavior stable.
- Keep `--consumer-smoke` working for existing users.
- Document the diagnostics output contract clearly enough for early integrators.

## Non-Goals

- Publishing a VS Code extension in v0.6.0.
- Shipping a Language Server Protocol server in v0.6.0.
- Stabilizing the experimental TypeScript API as a long-term semver contract.
- Replacing existing `--format json`.
- Changing existing JSON reporter schema from `schemaVersion: 1`.
- Adding ranges to default JSON output.
- Changing SARIF output by default.
- Running consumer smoke automatically in fast/editor workflows.
- Adding a public custom rule/plugin API.
- Adding a watch mode unless it falls out as a trivial wrapper around the diagnostics command.

## Target Users

Primary:

- package maintainers who want diagnostics in pre-commit, local scripts, or CI artifacts;
- teams wrapping `pkg-guard` in repository tooling;
- maintainers of package templates and release pipelines;
- future editor integration authors.

Secondary:

- monorepo platform teams that want workspace package diagnostics;
- tool authors outside the Node/TypeScript ecosystem;
- CI systems and dashboards that want structured package hygiene data.

## Product Behavior

### Diagnostics CLI Surface

v0.6.0 should add a diagnostics-oriented CLI surface without breaking existing output.

Recommended command shape:

```sh
pkg-guard check --format diagnostics-json
```

Alternatives the technical design should consider:

- `pkg-guard check --diagnostics`
- `pkg-guard diagnostics`
- `pkg-guard analyze --format json`

The default recommendation is `--format diagnostics-json` because it:

- fits the existing `--format` model;
- avoids a new command with overlapping check semantics;
- keeps all release-gate behavior under `check`;
- lets existing workspace flags continue to apply naturally.

Expected forms:

```sh
pkg-guard check --format diagnostics-json
pkg-guard check --format diagnostics-json --mode fast
pkg-guard check --format diagnostics-json --mode smoke
pkg-guard check --workspaces --format diagnostics-json
pkg-guard check --workspace @scope/pkg --format diagnostics-json --mode fast
```

### Mode Selection

Add mode selection for `check`:

```sh
pkg-guard check --mode fast
pkg-guard check --mode default
pkg-guard check --mode smoke
```

Mode behavior:

| Mode | Behavior |
| --- | --- |
| `fast` | Source-tree checks only; skips npm pack inspection and consumer smoke. |
| `default` | Current `pkg-guard check` behavior; includes npm pack inspection. |
| `smoke` | Default analysis plus consumer smoke checks. |

Compatibility:

- Omitting `--mode` should preserve current default behavior.
- `--consumer-smoke` should remain supported and behave like `--mode smoke`.
- Using both `--consumer-smoke` and `--mode smoke` should be allowed.
- Using `--consumer-smoke` with `--mode fast` should be a usage error.

The technical design should decide whether `--mode` applies only to `check` or is accepted only when `--format diagnostics-json` is present. Product recommendation: allow `--mode` for all `check` output formats because it is conceptually analysis behavior, not rendering behavior. Human output for `--mode fast` can remain the same shape as normal human output.

### Diagnostics JSON Shape

Diagnostics output should be explicitly versioned separately from the existing JSON report.

Single-package candidate:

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
    "warnings": 2,
    "info": 0
  },
  "package": {
    "name": "pkg",
    "version": "1.0.0"
  },
  "diagnostics": []
}
```

Workspace candidate:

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
    "warnings": 4,
    "info": 0
  },
  "diagnostics": [],
  "packages": [
    {
      "workspace": {
        "root": "/repo",
        "packageRoot": "/repo/packages/a",
        "packageRelativePath": "packages/a",
        "packageName": "@scope/a",
        "private": false,
        "source": "workspace"
      },
      "package": {
        "name": "@scope/a",
        "version": "1.0.0"
      },
      "summary": {
        "errors": 0,
        "warnings": 2,
        "info": 0
      },
      "diagnostics": []
    }
  ],
  "skipped": []
}
```

Diagnostic objects should match the v0.5 diagnostic model:

```json
{
  "id": "manifest.license-missing",
  "severity": "warning",
  "title": "Package license is missing",
  "message": "package.json does not define a license.",
  "suggestion": "Add an SPDX license expression, or UNLICENSED for packages that should not be reused.",
  "source": "pkg-guard",
  "layer": "source",
  "cost": "fast",
  "location": {
    "file": "package.json",
    "path": "$.license",
    "range": {
      "start": { "line": 3, "column": 13, "offset": 72 },
      "end": { "line": 3, "column": 18, "offset": 77 }
    }
  }
}
```

Ranges remain zero-based, matching the experimental API.

### Exit Codes

Diagnostics output should preserve current check exit semantics:

- exit `1` if error diagnostics/findings exist;
- exit `0` when only warnings/info exist;
- exit `2` for usage errors.

This lets diagnostics output work as both a machine-readable report and a release gate.

### Human Output

No major human-output redesign is required.

If `--mode fast` is used with human output, existing human output is acceptable. The command does not need to display line/column ranges unless there is a clear readability gain.

### SARIF

No required SARIF behavior change in v0.6.0.

The v0.5 SARIF helper can be used later to emit regions from diagnostics, but this release should prioritize the diagnostics JSON contract. SARIF region support may be included only if it does not force report-shape churn.

## Functional Requirements

- Add a diagnostics JSON CLI output.
- Include diagnostic metadata and ranges already available through the experimental API.
- Support single-package diagnostics output.
- Support workspace diagnostics output.
- Add CLI mode selection for check analysis.
- Preserve existing `--format json` behavior exactly.
- Preserve existing `--consumer-smoke` behavior.
- Validate incompatible mode options with a usage error.
- Include summary counts for diagnostics output.
- Include package and workspace metadata sufficient to resolve files.
- Document the diagnostics JSON schema and mode behavior.

## Acceptance Criteria

- `pkg-guard check --format diagnostics-json` returns a versioned diagnostics report.
- `pkg-guard check --format json` remains unchanged.
- `pkg-guard check --format diagnostics-json --mode fast` skips npm pack and consumer smoke.
- `pkg-guard check --format diagnostics-json --mode default` matches current default analysis cost.
- `pkg-guard check --format diagnostics-json --mode smoke` includes consumer smoke diagnostics.
- `pkg-guard check --workspaces --format diagnostics-json` returns workspace package diagnostics.
- Existing human, JSON, and SARIF tests continue to pass.
- Diagnostics JSON includes zero-based source ranges where available.
- Diagnostics JSON never guesses ranges when unavailable.
- Mode documentation makes clear that `fast` is not full release validation.

## Open Questions

1. Should the CLI surface be `--format diagnostics-json`, `--diagnostics`, or a new command?
2. Should `--mode` be available for all `check` formats or only diagnostics JSON?
3. Should `--consumer-smoke` be deprecated eventually in favor of `--mode smoke`, or kept indefinitely as a clearer release-gate flag?
4. Should diagnostics JSON use absolute file paths, package-relative paths, or both?
5. Should the diagnostics schema live in docs only for v0.6.0, or should the package export a JSON Schema file?
6. Should SARIF region support be added in v0.6.0 if diagnostic plumbing makes it straightforward, or intentionally deferred?

## Rollout Notes

This release should be easy to dogfood:

- use `--mode fast --format diagnostics-json` in a local pre-commit script;
- archive diagnostics JSON from CI;
- try shelling out from a small editor/plugin prototype;
- compare diagnostics JSON with `pkg-guard/experimental/analysis` output for consistency.

The best success signal is not a perfect IDE story yet. It is that the diagnostic model can now be consumed from both a TypeScript API and a process boundary without scraping human output.
