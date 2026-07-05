# pkg-guard v0.6.0 Implementation Plan

## Purpose

v0.6.0 makes diagnostics available as a first-class CLI automation contract. The release should expose the v0.5 diagnostic model through `pkg-guard check --format diagnostics-json`, add CLI analysis mode selection, and preserve all existing human, JSON, and SARIF output compatibility.

The work should avoid turning into an IDE extension, LSP server, watch mode, or reporter redesign. The immediate adoption win is a stable process boundary for tooling integrations that cannot or should not import the experimental TypeScript API.

## Design Decisions

Use these decisions while implementing the approved PRD and technical design:

- Add `--format diagnostics-json`.
- Add `--mode fast|default|smoke` for `check`.
- Allow `--mode` with all `check` output formats.
- Keep `--consumer-smoke` supported as a clear release-gate shortcut.
- Treat `--consumer-smoke` as `--mode smoke` when `--mode` is omitted.
- Allow `--consumer-smoke --mode smoke`.
- Reject `--consumer-smoke --mode fast`.
- Preserve existing `--format json` exactly.
- Keep existing CLI SARIF file-level in v0.6.0 unless region support is trivial and isolated.
- Move shared package/workspace diagnostics analysis into core before wiring CLI diagnostics output.
- Keep diagnostic file paths package-relative and include roots/metadata for external resolution.
- Document the diagnostics JSON schema in Markdown only; do not add a JSON Schema artifact in v0.6.0.

## Phase 0: Baseline

Goal: confirm the v0.5.0 state before production changes.

Scope:

- Confirm `package.json` and `package-lock.json` are at `0.5.0`.
- Confirm the v0.6.0 PRD, technical design, and implementation plan exist.
- Run focused tests around CLI options, CLI execution, reporters, diagnostics, and experimental analysis.
- Run typecheck.

Suggested commands:

```sh
npm test -- tests/cli-run.test.ts tests/reporters.test.ts tests/diagnostics.test.ts tests/experimental-analysis.test.ts
npm run typecheck
```

Acceptance criteria:

- Existing focused tests pass before production edits.
- Baseline status is recorded in this file.

Status:

- Completed on 2026-07-05.
- Confirmed `package.json` is at `0.5.0`.
- Confirmed `package-lock.json` and the root lockfile package are at `0.5.0`.
- Confirmed `docs/v0.6.0/prd.md`, `docs/v0.6.0/technical-design.md`, and `docs/v0.6.0/implementation-plan.md` exist.
- `npm test -- tests/cli-run.test.ts tests/reporters.test.ts tests/diagnostics.test.ts tests/experimental-analysis.test.ts` passed: 69 tests across 4 test files.
- `npm run typecheck` passed.

## Phase 1: CLI Mode and Format Parsing

Goal: parse and validate diagnostics JSON output and analysis mode without changing runtime behavior.

Scope:

- Extend `OutputFormat` with `diagnostics-json`.
- Add `CheckMode = "fast" | "default" | "smoke"`.
- Add `mode: CheckMode | null` to `ParsedOptions`.
- Parse `--mode <name>`.
- Validate:
  - `--format diagnostics-json` only for `check`;
  - `--mode` only for `check`;
  - invalid modes produce usage errors;
  - `--consumer-smoke --mode fast` produces a usage error;
  - `--consumer-smoke --mode smoke` is accepted.
- Add `getCheckMode(options)` helper in the CLI layer.
- Update help text.
- Add CLI option tests.

Out of scope:

- Passing mode into analysis.
- Rendering diagnostics JSON.
- Changing existing output behavior.

Acceptance criteria:

- Existing CLI commands parse as before.
- New options are accepted or rejected according to the design.
- Help text includes the new format and mode.

Suggested commands:

```sh
npm test -- tests/cli-run.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-05.
- Extended `OutputFormat` with `diagnostics-json`.
- Added `CheckMode = "fast" | "default" | "smoke"`.
- Added `mode: CheckMode | null` to parsed CLI options.
- Added `--mode <name>` parsing and validation.
- Added `getCheckMode` to derive `smoke` from `--consumer-smoke` when no explicit mode is set.
- Accepted `--format diagnostics-json` for `check`.
- Rejected `--format diagnostics-json` for non-`check` commands.
- Rejected `--mode` for non-`check` commands.
- Rejected unsupported and missing mode values.
- Rejected `--consumer-smoke --mode fast` and accepted `--consumer-smoke --mode smoke`.
- Updated global and `check` help text with `diagnostics-json` and `--mode`.
- Added `tests/cli-options.test.ts` parser coverage for the new mode/format behavior and `getCheckMode`.
- Updated CLI help assertions in `tests/cli-run.test.ts`.
- Runtime analysis and rendering behavior were intentionally unchanged in this phase.
- `npm test -- tests/cli-options.test.ts tests/cli-run.test.ts` passed: 46 tests across 2 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 2: Shared Core Diagnostics Analysis

Goal: move diagnostics analysis out of the experimental facade so CLI and API use the same core path.

Scope:

- Add `src/core/diagnostic-analysis.ts`.
- Move or recreate public-compatible package/workspace diagnostic analysis types in core:
  - `PackageDiagnosticMetadata`;
  - `WorkspaceDiagnosticMetadata`;
  - `PackageDiagnosticAnalysis`;
  - `WorkspacePackageDiagnosticAnalysis`;
  - `WorkspaceDiagnosticAnalysis`.
- Implement:
  - `analyzePackageDiagnostics`;
  - `analyzeWorkspaceDiagnostics`.
- Reuse:
  - `analyzePackage`;
  - `analyzeWorkspacePackage`;
  - `createDiagnostics`;
  - `discoverWorkspaces`;
  - `selectWorkspaceTargets`;
  - `createWorkspaceCheckContext`.
- Update `src/experimental/analysis.ts` to re-export types and delegate to core.
- Preserve experimental API behavior.

Out of scope:

- CLI diagnostics rendering.
- Diagnostics report schema.
- CLI option behavior beyond types needed for mode.

Acceptance criteria:

- Experimental API tests still pass.
- Core diagnostics analysis can be imported by CLI code without depending on `experimental`.
- No duplicate package/workspace diagnostics implementation remains in `src/experimental/analysis.ts`.

Suggested commands:

```sh
npm test -- tests/experimental-analysis.test.ts tests/diagnostics.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-05.
- Added `src/core/diagnostic-analysis.ts`.
- Added core diagnostics analysis types for single-package and workspace results.
- Added `analyzePackageDiagnostics` and `analyzeWorkspaceDiagnostics`.
- Reused existing package analysis, workspace package analysis, diagnostics conversion, workspace discovery, workspace selection, and workspace check context paths.
- Updated `src/experimental/analysis.ts` to re-export diagnostic types and alias the core functions as `analyzePackageForDiagnostics` and `analyzeWorkspaceForDiagnostics`.
- Removed the duplicate diagnostics analysis implementation from the experimental facade.
- Preserved experimental API behavior.
- `npm test -- tests/experimental-analysis.test.ts tests/diagnostics.test.ts` passed: 23 tests across 2 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 3: Diagnostics Report Model and Reporter

Goal: add a versioned diagnostics report schema and JSON renderer.

Scope:

- Add `src/core/diagnostic-reports.ts`.
- Define:
  - `PackageDiagnosticsReport`;
  - `WorkspaceDiagnosticsReport`;
  - `WorkspacePackageDiagnosticsReport`;
  - diagnostics summary types.
- Add report builders:
  - `createPackageDiagnosticsReport`;
  - `createWorkspaceDiagnosticsReport`.
- Add `getDiagnosticsExitCode`.
- Add `src/reporters/diagnostics-json.ts`.
- Add unit tests for summary calculation, workspace summary calculation, exit code behavior, and rendering.

Out of scope:

- CLI wiring.
- Existing JSON reporter changes.
- SARIF region support.

Acceptance criteria:

- Single-package diagnostics reports are versioned with `kind: "pkg-guard.diagnostics"`.
- Workspace diagnostics reports are versioned with `kind: "pkg-guard.workspace-diagnostics"`.
- Summaries count diagnostics by severity.
- Renderer emits formatted JSON with trailing newline.

Suggested commands:

```sh
npm test -- tests/diagnostic-reports.test.ts tests/reporters.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-05.
- Added `src/core/diagnostic-reports.ts`.
- Defined versioned package and workspace diagnostics report types.
- Added diagnostics summary types and summary calculation.
- Added `createPackageDiagnosticsReport` and `createWorkspaceDiagnosticsReport`.
- Added analysis convenience builders for package, workspace package, and workspace diagnostics analysis results.
- Added diagnostic exit-code helpers for raw diagnostics and full diagnostics reports.
- Added `src/reporters/diagnostics-json.ts`.
- Added unit coverage for package report shape, workspace report shape, combined workspace summaries, exit-code behavior, and formatted JSON rendering.
- Kept existing JSON reporter behavior unchanged.
- `npm test -- tests/diagnostic-reports.test.ts tests/reporters.test.ts` passed: 19 tests across 2 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 4: Single-Package CLI Diagnostics Output

Goal: make `pkg-guard check --format diagnostics-json` work for single packages.

Scope:

- Pass derived `mode` into `analyzePackage`.
- Render diagnostics JSON for single-package checks.
- Preserve existing human/json/sarif rendering paths.
- Ensure `--mode fast` skips pack inspection for all single-package check formats.
- Ensure `--mode smoke` runs consumer smoke for all single-package check formats.
- Add CLI tests for:
  - diagnostics JSON shape;
  - ranges where available;
  - `--mode fast` skipping pack findings;
  - `--mode smoke` emitting consumer diagnostics;
  - default `--format json` unchanged.

Out of scope:

- Workspace diagnostics output.
- Docs updates.
- SARIF region support.

Acceptance criteria:

- `pkg-guard check --format diagnostics-json` emits diagnostics report JSON.
- Existing `pkg-guard check --format json` stays on the old schema.
- Exit codes match diagnostic severity.
- Human/SARIF tests still pass.

Suggested commands:

```sh
npm test -- tests/cli-run.test.ts tests/reporters.test.ts tests/diagnostic-reports.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-05.
- Passed derived check mode into single-package `analyzePackage` for existing human, JSON, and SARIF output.
- Added the single-package `--format diagnostics-json` CLI path.
- Built diagnostics JSON from core package diagnostics analysis and the versioned diagnostics report model.
- Rendered diagnostics JSON with the dedicated diagnostics JSON reporter.
- Returned diagnostics exit codes from diagnostic severity.
- Preserved the existing `--format json` schema.
- Added CLI coverage for diagnostics JSON shape, package metadata, ranged diagnostics, fast-mode pack skipping, smoke-mode consumer diagnostics, and existing JSON compatibility.
- `npm test -- tests/cli-run.test.ts tests/reporters.test.ts tests/diagnostic-reports.test.ts` passed: 61 tests across 3 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 5: Workspace CLI Diagnostics Output

Goal: make diagnostics JSON work for workspace checks.

Scope:

- Add diagnostics path in `runWorkspaceCommand` for `--format diagnostics-json`.
- Use core `analyzeWorkspaceDiagnostics`.
- Pass derived mode into existing `runBatchChecks` so `--mode` also affects human/json/sarif workspace checks.
- Add `mode` to `BatchCheckOptions`.
- Add CLI tests for:
  - `pkg-guard check --workspaces --format diagnostics-json`;
  - selected workspace diagnostics;
  - missing selector diagnostics;
  - skipped private package metadata;
  - `--mode fast` workspace behavior;
  - `--mode smoke` workspace behavior where practical.

Out of scope:

- Workspace fix/init diagnostics formats.
- New workspace selection semantics.
- SARIF regions.

Acceptance criteria:

- Workspace diagnostics JSON contains workspace-level diagnostics, package reports, skipped metadata, and combined summary.
- Existing workspace human/json/sarif output remains compatible.
- Workspace mode selection reuses existing CLI semantics.

Suggested commands:

```sh
npm test -- tests/cli-run.test.ts tests/workspaces.test.ts tests/batch.test.ts tests/experimental-analysis.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-05.
- Added the workspace `--format diagnostics-json` CLI path.
- Used core workspace diagnostics analysis and the versioned workspace diagnostics report builder.
- Rendered workspace diagnostics JSON with workspace-level diagnostics, package reports, skipped workspace metadata, and combined summaries.
- Returned diagnostics exit codes from workspace-level and package-level diagnostic severity.
- Added `mode` to `BatchCheckOptions`.
- Passed derived check mode into existing workspace human, JSON, and SARIF batch checks.
- Preserved existing workspace blocking behavior for non-diagnostics formats.
- Allowed diagnostics JSON to report selector diagnostics as structured workspace diagnostics.
- Added CLI coverage for workspace diagnostics JSON shape, selected workspace diagnostics, missing selector diagnostics, skipped private metadata, fast-mode workspace behavior, smoke-mode workspace behavior, and legacy workspace JSON mode behavior.
- Added core batch coverage for mode propagation to workspace package checks.
- `npm test -- tests/cli-run.test.ts tests/workspaces.test.ts tests/batch.test.ts tests/experimental-analysis.test.ts` passed: 94 tests across 4 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 6: Compatibility Guardrails and Package Verification

Goal: prove existing automation contracts remain stable while diagnostics JSON is added.

Scope:

- Strengthen reporter/CLI guardrails:
  - single-package `--format json` has no diagnostic-only fields;
  - workspace `--format json` has no diagnostic-only fields;
  - SARIF remains file-level unless intentionally changed;
  - diagnostics JSON contains diagnostic-only fields.
- Verify package export behavior still works.
- Run focused build checks.

Out of scope:

- Docs.
- Version bump.
- Publishing.

Acceptance criteria:

- Existing JSON and SARIF compatibility tests pass.
- Experimental API export verification passes after build.
- Built CLI can run `check`.

Suggested commands:

```sh
npm test -- tests/reporters.test.ts tests/cli-run.test.ts tests/experimental-analysis.test.ts
npm run build
npm run verify:experimental-export
node dist/cli/index.js check
npm run typecheck
npm run lint
```

Status:

- Completed on 2026-07-05.
- Strengthened reporter guardrails for legacy single-package JSON output.
- Strengthened reporter guardrails for legacy workspace JSON output.
- Strengthened SARIF guardrails to confirm workspace SARIF remains file-level without regions.
- Strengthened diagnostics JSON reporter guardrails to require diagnostic-only fields.
- Strengthened CLI guardrails for legacy workspace JSON output so diagnostics-only fields do not leak through the process boundary.
- Verified existing CLI diagnostics JSON tests still prove diagnostic-only fields are present in the new format.
- `npm test -- tests/reporters.test.ts tests/cli-run.test.ts tests/experimental-analysis.test.ts` passed: 73 tests across 3 test files.
- `npm run build` passed.
- `npm run verify:experimental-export` passed.
- `node dist/cli/index.js check` passed and printed `pkg-guard found no issues`.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 7: Documentation and Release Prep

Goal: document v0.6.0 and prepare the release surface.

Scope:

- Update `README.md`.
- Update `docs/analysis-api.md` or add a diagnostics CLI doc page.
- Update `CHANGELOG.md`.
- Update site copy after implementation if product-facing capability descriptions are stale.
- Bump `package.json` and `package-lock.json` to `0.6.0`.
- Run full verification.

Out of scope:

- Publishing.
- IDE extension docs beyond future-direction notes.
- JSON Schema artifact.

Acceptance criteria:

- Docs distinguish `--format json` from `--format diagnostics-json`.
- Docs explain `fast`, `default`, and `smoke`.
- Docs state ranges are zero-based.
- Full tests, lint, typecheck, build, built CLI check, experimental export verification, and pack dry-run pass.

Suggested commands:

```sh
npm test
npm run lint
npm run typecheck
npm run build
npm run verify:experimental-export
node dist/cli/index.js check
npm pack --dry-run --ignore-scripts
```

Status:

- Completed on 2026-07-05.
- Updated `README.md` with diagnostics JSON usage, check modes, workspace diagnostics examples, zero-based range guidance, and docs links.
- Added `docs/diagnostics-cli.md` documenting the diagnostics JSON schema, workspace report shape, mode behavior, zero-based ranges, and exit codes.
- Updated `docs/analysis-api.md` to point non-importing integrations at diagnostics JSON and reflect the v0.6.0 export boundary.
- Updated `CHANGELOG.md` with v0.6.0 release notes.
- Updated `site/index.html` and `site/assets/pkg-guard-terminal.svg` to reflect diagnostics JSON and `--mode` usage.
- Bumped `package.json` to `0.6.0`.
- Bumped `package-lock.json` and the root lockfile package to `0.6.0`.
- Confirmed package metadata reports `0.6.0` in `package.json`, `package-lock.json`, and the root lockfile package.
- `npm test` passed: 319 tests across 24 test files.
- `npm run lint` passed.
- `npm run typecheck` passed.
- `npm run build` passed.
- `npm run verify:experimental-export` passed.
- `node dist/cli/index.js check` passed and printed `pkg-guard found no issues`.
- `npm pack --dry-run --ignore-scripts` passed and previewed `pkg-guard-0.6.0.tgz` with 186 files.
