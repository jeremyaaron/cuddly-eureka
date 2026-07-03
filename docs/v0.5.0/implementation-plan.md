# pkg-guard v0.5.0 Implementation Plan

## Purpose

v0.5.0 makes `pkg-guard` diagnostics integration-ready without changing the stable CLI contract. The release should expose an experimental analysis API, add editor-friendly diagnostic metadata, attach precise source ranges where practical, and define a fast analysis mode suitable for future IDE and language-server work.

The implementation should stay disciplined: build diagnostics beside existing findings, keep CLI output compatible, and avoid starting a VS Code extension or LSP server in this release.

## Design Decisions

Use these decisions while implementing the approved PRD and technical design:

- Export a documented experimental API at `pkg-guard/experimental/analysis`.
- Do not add a root `pkg-guard` library export in v0.5.0.
- Keep `Finding` as the CLI/reporting shape.
- Add `Diagnostic` as the integration shape returned by the experimental API.
- Produce diagnostics by mapping policy-filtered findings, not by rewriting every check.
- Use zero-based `line`, `column`, and `offset` coordinates because editor and LSP integrations expect them.
- Keep default CLI JSON at `schemaVersion: 1` with no range fields in v0.5.0.
- Do not add a CLI `--fast` flag unless it is clearly trivial after API fast mode exists.
- Add single-package diagnostic API support first.
- Include workspace diagnostic API support if it can reuse the existing workspace analysis path without destabilizing the release.
- Implement JSON range mapping with a structured scanner for strict JSON, not regex-only parsing.
- Implement workflow range mapping conservatively; no range is better than a wrong range.
- Treat fast mode as an API mode that skips pack and smoke checks, not as equivalent release validation.

## Phase 0: Baseline

Goal: confirm the v0.4.0 state before production changes.

Scope:

- Confirm `package.json` and `package-lock.json` are at `0.4.0`.
- Confirm the v0.5.0 PRD, technical design, and implementation plan exist.
- Run focused tests around analysis, reporters, CLI, workflows, and pack checks.
- Run typecheck.

Suggested commands:

```sh
npm test -- tests/analysis.test.ts tests/reporters.test.ts tests/cli-run.test.ts tests/workflows.test.ts tests/pack.test.ts
npm run typecheck
```

Acceptance criteria:

- Existing focused tests pass before production edits.
- Baseline status is recorded in this file.

Status:

- Completed on 2026-07-02.
- Confirmed `package.json` and `package-lock.json` are at `0.4.0`.
- Confirmed `docs/v0.5.0/prd.md`, `docs/v0.5.0/technical-design.md`, and `docs/v0.5.0/implementation-plan.md` exist.
- `npm test -- tests/analysis.test.ts tests/reporters.test.ts tests/cli-run.test.ts tests/workflows.test.ts tests/pack.test.ts` passed: 87 tests across 5 test files.
- `npm run typecheck` passed.

## Phase 1: Diagnostic Model and Classification

Goal: add the internal diagnostic shape and finding classification without changing CLI behavior.

Scope:

- Add `src/core/diagnostics.ts`.
- Define internal/public-compatible diagnostic types:
  - `Diagnostic`;
  - `DiagnosticLocation`;
  - `DiagnosticRange`;
  - `DiagnosticPosition`;
  - `DiagnosticLayer`;
  - `DiagnosticCost`.
- Add `classifyFinding`.
- Add `toDiagnostic` or `createDiagnostic` mapping from `Finding`.
- Preserve all original finding fields in diagnostics.
- Keep location limited to `file` and `path` in this phase.
- Add unit tests for classification and simple finding-to-diagnostic mapping.

Out of scope:

- Range mapping.
- Public package export.
- Fast mode.
- Reporter changes.

Acceptance criteria:

- Every existing finding can be converted to a diagnostic.
- Known ID families map to the expected layer and cost.
- Unknown IDs fall back to `source` and `fast`.
- Existing CLI tests still pass.

Suggested commands:

```sh
npm test -- tests/diagnostics.test.ts tests/analysis.test.ts tests/cli-run.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added `src/core/diagnostics.ts` with internal/public-compatible diagnostic types.
- Added finding classification for config, source, workflow, workspace, artifact, and consumer finding families.
- Explicitly classified existing `package.*` and `project.*` findings as source/fast diagnostics.
- Added `createDiagnostic` and `createDiagnostics` mapping helpers that preserve finding metadata and convert `file`/`path` into diagnostic locations.
- Added `tests/diagnostics.test.ts` coverage for known family classification, unknown-family fallback, single diagnostic mapping, no-location findings, and batch mapping.
- Existing CLI/reporting behavior was not changed.
- `npm test -- tests/diagnostics.test.ts tests/analysis.test.ts tests/cli-run.test.ts` passed: 45 tests across 3 test files.
- `npm run typecheck` passed.

## Phase 2: JSON Path Range Mapper

Goal: resolve supported `package.json` JSON paths to zero-based source ranges.

Scope:

- Add `src/core/json-ranges.ts`.
- Parse the supported JSONPath subset:
  - top-level keys;
  - nested object keys;
  - quoted keys such as `$.dependencies."@scope/pkg"`;
  - export keys such as `$.exports.".".import` and `$.exports."./feature"`.
- Implement a strict JSON scanner that records key, value, and property ranges.
- Return value ranges when confident.
- Return property ranges for cases where value-only targeting is ambiguous.
- Return `null` for invalid JSON, missing paths, unsupported path syntax, or uncertain mappings.
- Add focused tests for CRLF, multiline values, scoped package names, export paths, and missing paths.

Out of scope:

- YAML ranges.
- Diagnostic attachment.
- Emitting new findings for invalid JSON.

Acceptance criteria:

- Common `package.json` finding paths resolve to deterministic zero-based ranges.
- Invalid or unsupported cases fail closed with `null`.
- No regex-only JSON parsing is used for structural lookup.

Suggested commands:

```sh
npm test -- tests/json-ranges.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added `src/core/json-ranges.ts` with a strict JSON scanner that records source offsets for object keys, values, and properties.
- Added JSONPath parsing for the supported dot-path subset, including quoted keys such as `$.dependencies."@scope/pkg"` and export keys such as `$.exports.".".import`.
- `findJsonPathRange` now returns zero-based value ranges for supported paths and fails closed with `null` for invalid JSON, missing paths, malformed quoted segments, and unsupported path syntax.
- Added `tests/json-ranges.test.ts` coverage for top-level values, nested objects, scoped package keys, export keys containing dots/slashes, multiline arrays, CRLF line endings, repeated key names in different objects, invalid JSON, missing paths, unsupported paths, and malformed quoted path segments.
- `npm test -- tests/json-ranges.test.ts` passed: 9 tests in 1 test file.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 3: Package Diagnostic Location Wiring

Goal: attach JSON ranges to diagnostics produced from package findings.

Scope:

- Update `src/core/diagnostics.ts` to attach locations with optional ranges.
- Read `package.json` source from the analyzed package root when needed.
- Use `findJsonPathRange` for `package.json` findings with JSON paths.
- Preserve file/path-only locations when no range is available.
- Add tests that analyze fixtures and verify diagnostic locations.

Out of scope:

- Workflow ranges.
- Public API export.
- CLI JSON changes.

Acceptance criteria:

- Diagnostics for common `package.json` findings include ranges.
- Diagnostics without resolvable ranges still include file and path when available.
- CLI output remains unchanged.

Suggested commands:

```sh
npm test -- tests/diagnostics.test.ts tests/json-ranges.test.ts tests/analysis.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Updated `src/core/diagnostics.ts` so `createDiagnostic` and `createDiagnostics` accept an optional `ProjectContext`.
- Wired `package.json` findings with JSON paths through `findJsonPathRange` using `context.manifest.raw`.
- Preserved file/path-only diagnostic locations when a range cannot be resolved.
- Kept callers without a context on the existing Phase 1 behavior.
- Added `tests/diagnostics.test.ts` coverage for direct ranged package diagnostics, unresolved range fallback, and converting analyzed package findings into ranged diagnostics.
- CLI report and command behavior remained unchanged.
- `npm test -- tests/diagnostics.test.ts tests/json-ranges.test.ts tests/analysis.test.ts` passed: 21 tests across 3 test files.
- `npm run typecheck` passed.
- `npm test -- tests/cli-run.test.ts` passed: 36 tests in 1 test file.
- `npm run lint` passed.

## Phase 4: Workflow Range Mapper

Goal: add conservative source ranges for high-confidence GitHub Actions workflow findings.

Scope:

- Add `src/core/workflow-ranges.ts`.
- Map only obvious workflow locations:
  - `permissions`;
  - `on` triggers;
  - `uses: actions/setup-node@...`;
  - `run:` lines containing publish or npm setup commands;
  - `runs-on` lines.
- Use the existing `yaml` dependency where it provides reliable source ranges.
- Use exact-line fallback matching for simple cases.
- Return `null` for ambiguous or multi-candidate mappings.
- Wire workflow range lookup into diagnostic location attachment.
- Add focused tests for high-confidence mapping and ambiguity fallback.

Out of scope:

- Full workflow semantic parsing.
- New workflow checks.
- Reporter schema changes.

Acceptance criteria:

- High-confidence workflow findings receive ranges.
- Ambiguous workflow findings remain file-level.
- Existing workflow check behavior is unchanged.

Suggested commands:

```sh
npm test -- tests/workflow-ranges.test.ts tests/workflows.test.ts tests/diagnostics.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added `src/core/workflow-ranges.ts` with conservative line-level range mapping for high-confidence workflow findings.
- Mapped long-lived npm token, missing OIDC permission, branch push trigger, self-hosted runner, old setup-node, old npm CLI setup, publish access, and missing validation findings to obvious workflow lines.
- Returned `null` for unsupported or ambiguous workflow range candidates, preserving file-level diagnostics.
- Wired workflow range attachment into `src/core/diagnostics.ts` by matching finding workflow file paths against `context.workflows`.
- Added `tests/workflow-ranges.test.ts` coverage for supported mappings, missing-step publish anchors, ambiguity fallback, and unsupported findings.
- Added diagnostics integration coverage proving an analyzed workflow finding receives a range through `createDiagnostics`.
- Existing workflow checks and CLI behavior were unchanged.
- `npm test -- tests/workflow-ranges.test.ts tests/workflows.test.ts tests/diagnostics.test.ts` passed: 52 tests across 3 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm test -- tests/cli-run.test.ts` passed: 36 tests in 1 test file.

## Phase 5: Experimental Single-Package API

Goal: expose a single-package diagnostic analysis function internally, without the package export map yet.

Scope:

- Add `src/experimental/analysis.ts`.
- Implement `analyzePackageForDiagnostics`.
- Define public-facing API option and result types.
- Translate public options into internal analysis options.
- Support `mode: "default"` and `mode: "smoke"` first.
- Default `cwd` to `process.cwd()`.
- Default `ignore` to `[]`.
- Default `strict` to `false`.
- Return package metadata when a context exists.
- Add tests that import the source module directly.

Out of scope:

- `package.json` `exports`.
- Fast mode.
- Workspace diagnostic API.
- CLI command changes.

Acceptance criteria:

- Source-level experimental API returns diagnostics for a package.
- `mode: "default"` matches current check analysis.
- `mode: "smoke"` enables consumer smoke checks.
- No process exit, stdout, or stderr behavior leaks into the API.

Suggested commands:

```sh
npm test -- tests/experimental-analysis.test.ts tests/diagnostics.test.ts tests/consumer-smoke.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added `src/experimental/analysis.ts` as the source-level experimental facade.
- Implemented `analyzePackageForDiagnostics` with public options for `cwd`, `ignore`, `strict`, and `mode`.
- Supported `mode: "default"` and `mode: "smoke"`; fast mode remains intentionally deferred to Phase 7.
- Defaulted `cwd` to `process.cwd()`, `ignore` to `[]`, `strict` to `false`, and `mode` to `"default"`.
- Returned package metadata when analysis has a package context.
- Returned diagnostics through `createDiagnostics`, including package and workflow ranges when available.
- Re-exported public diagnostic types from the experimental source module.
- Added `tests/experimental-analysis.test.ts` coverage for default analysis, `process.cwd()` defaulting, ignore/strict policy, diagnostic ranges, smoke mode consumer diagnostics, and default-mode smoke exclusion.
- No package export map or CLI command behavior was changed in this phase.
- `npm test -- tests/experimental-analysis.test.ts tests/diagnostics.test.ts tests/consumer-smoke.test.ts` passed: 29 tests across 3 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.

## Phase 6: Package Export Map

Goal: make `pkg-guard/experimental/analysis` importable from the built npm package.

Scope:

- Add the `exports` map to `package.json`.
- Export:
  - `./experimental/analysis`;
  - `./package.json`.
- Do not export `"."`.
- Ensure TypeScript declarations are emitted for the experimental API.
- Add a built-package import test or fixture that imports `pkg-guard/experimental/analysis`.
- Verify the CLI bin still works after build.

Out of scope:

- Stable root library API.
- Deep internal module exports.
- New CLI commands.

Acceptance criteria:

- `npm run build` emits `dist/experimental/analysis.js` and `.d.ts`.
- A consumer-style import of `pkg-guard/experimental/analysis` works after build.
- `node dist/cli/index.js --help` still works.
- The changelog later notes that undocumented deep imports are not supported.

Suggested commands:

```sh
npm run build
node dist/cli/index.js --help
npm test -- tests/experimental-analysis.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added a package `exports` map for `./experimental/analysis` and `./package.json`.
- Deliberately did not add a root `"."` export, preserving the v0.5.0 decision to expose only the experimental integration subpath.
- Added `scripts/verify-experimental-export.mjs` to verify the built package self-reference import, emitted declaration file, `package.json` subpath export, and intentionally unavailable root import.
- Added `npm run verify:experimental-export`.
- Wired `verify:experimental-export` into `verify:publish` after build.
- Verified `npm run build` emits `dist/experimental/analysis.js` and `dist/experimental/analysis.d.ts`.
- `npm run verify:experimental-export` passed.
- `node dist/cli/index.js --help` passed.
- `npm test -- tests/experimental-analysis.test.ts` passed: 6 tests in 1 test file.
- `npm run typecheck` passed.
- `npm run lint` passed.
- `node dist/cli/index.js check` passed with no issues.
- `npm pack --dry-run --ignore-scripts` passed and included the experimental API build output.

## Phase 7: Fast Analysis Mode

Goal: add API fast mode that avoids pack inspection and consumer smoke checks.

Scope:

- Add internal analysis mode support:
  - `fast`;
  - `default`;
  - `smoke`.
- Add discovery options for pack behavior.
- Refactor project discovery so pack inspection can be skipped intentionally.
- Update pack-dependent checks to skip cleanly when pack inspection was intentionally skipped.
- Preserve current default CLI behavior.
- Update `analyzePackageForDiagnostics` to support `mode: "fast"`.
- Add tests proving fast mode does not invoke pack or smoke work.

Out of scope:

- CLI `--fast`.
- Watch mode.
- Treating fast mode as full release validation.

Acceptance criteria:

- API `mode: "fast"` avoids `npm pack`.
- API `mode: "fast"` avoids consumer smoke.
- API `mode: "default"` preserves current pack-backed behavior.
- CLI `pkg-guard check` behavior is unchanged.
- Pack failures are still reported in default mode.

Suggested commands:

```sh
npm test -- tests/experimental-analysis.test.ts tests/analysis.test.ts tests/pack.test.ts tests/cli-run.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added `DiscoveryOptions` to `discoverProject` with `packMode: "dry-run" | "skip"`.
- Preserved default discovery behavior by keeping `packMode: "dry-run"` as the default.
- Implemented intentional pack skipping by setting `context.pack` to `null` without emitting `pack.inspect-failed`.
- Added internal analysis `mode: "fast" | "default" | "smoke"` support.
- Routed `mode: "fast"` through analysis to skip pack inspection.
- Routed `mode: "smoke"` through analysis to run consumer smoke checks without requiring the legacy `consumerSmoke` boolean.
- Kept the existing `consumerSmoke` option working for CLI compatibility.
- Updated `analyzePackageForDiagnostics` to expose `mode: "fast"`.
- Added discovery tests proving default pack failures are still reported and explicit pack skipping suppresses `pack.inspect-failed`.
- Added experimental API tests proving fast mode skips pack and smoke diagnostics while default mode keeps pack inspection enabled.
- Existing CLI behavior remained unchanged.
- `npm test -- tests/experimental-analysis.test.ts tests/analysis.test.ts tests/pack.test.ts tests/cli-run.test.ts` passed: 55 tests across 4 test files.
- `npm test -- tests/discovery.test.ts` passed: 17 tests in 1 test file.
- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm run build` passed.
- `node dist/cli/index.js check` passed with no issues.
- `npm run verify:experimental-export` passed.

## Phase 8: Workspace Diagnostic API

Goal: add workspace diagnostic analysis if it can reuse existing workspace execution safely.

Scope:

- Implement `analyzeWorkspaceForDiagnostics`.
- Reuse existing workspace discovery and target selection behavior.
- Support optional `workspace` selection matching existing CLI semantics where practical.
- Return package-scoped diagnostic results with workspace metadata.
- Support `fast`, `default`, and `smoke` modes consistently with single-package analysis.
- Add tests for multi-package workspaces and selected workspace packages.

Out of scope:

- New workspace selection syntax.
- New workspace reporters.
- Workspace fix behavior.

Acceptance criteria:

- Workspace diagnostic API returns one result per analyzed package.
- Workspace results include enough metadata to resolve absolute files.
- Single-package API behavior remains unchanged.
- If this phase proves too broad, defer workspace API to v0.5.x and document the deferral.

Suggested commands:

```sh
npm test -- tests/experimental-analysis.test.ts tests/workspaces.test.ts tests/batch.test.ts tests/cli-run.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added `analyzeWorkspaceForDiagnostics` to `src/experimental/analysis.ts`.
- Reused existing `discoverWorkspaces`, `selectWorkspaceTargets`, `createWorkspaceCheckContext`, and `analyzeWorkspacePackage` behavior rather than adding new workspace selection semantics.
- Added `AnalyzeWorkspaceDiagnosticsOptions`, `WorkspaceDiagnosticAnalysis`, `WorkspacePackageDiagnosticAnalysis`, and workspace metadata result types.
- Supported default all-workspace analysis when no selector is provided.
- Supported `workspace` selection by name/path using existing selector matching.
- Supported `includePrivate` and `includeRoot`.
- Returned workspace-level diagnostics for discovery and selector findings.
- Returned package-scoped diagnostic analyses with package metadata and enough workspace metadata to resolve absolute files.
- Supported `fast`, `default`, and `smoke` modes consistently with single-package analysis.
- Added `tests/experimental-analysis.test.ts` coverage for all-workspace analysis, selector analysis, missing selector diagnostics, skipped private packages, including private packages, including the root package, and workspace smoke mode.
- `npm test -- tests/experimental-analysis.test.ts tests/workspaces.test.ts tests/batch.test.ts tests/cli-run.test.ts` passed: 81 tests across 4 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm run build` passed.
- `node dist/cli/index.js check` passed with no issues.
- `npm run verify:experimental-export` passed.

## Phase 9: Reporter Guardrails and SARIF Helpers

Goal: protect CLI compatibility and prepare SARIF range support without forcing reporter churn.

Scope:

- Add tests confirming JSON reporter output remains `schemaVersion: 1`.
- Add tests confirming default JSON output does not include diagnostic-only fields.
- Add a small SARIF range conversion helper if it can be isolated cleanly.
- If SARIF diagnostics are easy to plumb without changing the CLI report shape, add region support.
- Otherwise keep SARIF file-level and document the intended future hook.

Out of scope:

- New `--format diagnostics-json`.
- JSON schema bump.
- Human reporter line/column output.

Acceptance criteria:

- Existing reporter behavior remains compatible.
- Any SARIF range addition preserves file-level fallback.
- No default CLI output becomes noisier.

Suggested commands:

```sh
npm test -- tests/reporters.test.ts tests/cli-run.test.ts tests/diagnostics.test.ts
npm run typecheck
```

Status:

- Completed on 2026-07-02.
- Added reporter guardrail tests confirming single-package JSON output remains `schemaVersion: 1` and does not include diagnostic-only fields.
- Added batch JSON guardrail tests confirming nested package reports remain on the existing report schema and do not include diagnostic-only fields.
- Left current CLI SARIF output file-level because reporters still receive `Finding`, not `Diagnostic`.
- Added `diagnosticRangeToSarifRegion` in `src/reporters/sarif.ts` as an isolated helper for future diagnostic-backed SARIF plumbing.
- Added tests proving the SARIF helper converts zero-based diagnostic ranges to one-based SARIF regions.
- Added a SARIF guardrail assertion that current CLI SARIF locations do not unexpectedly include regions.
- No JSON schema bump, diagnostics JSON format, human output line/column detail, or CLI reporter shape change was added.
- `npm test -- tests/reporters.test.ts tests/cli-run.test.ts tests/diagnostics.test.ts` passed: 55 tests across 3 test files.
- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm run build` passed.
- `node dist/cli/index.js check` passed with no issues.
- `npm run verify:experimental-export` passed.

## Phase 10: Documentation and Release Prep

Goal: document the experimental API and prepare the v0.5.0 release surface.

Scope:

- Update `README.md` with an experimental analysis API section.
- Document:
  - import path;
  - stability policy;
  - analysis modes;
  - zero-based range coordinates;
  - fast mode limitations;
  - smoke mode package-manager behavior.
- Update `CHANGELOG.md`.
- Update site content if product-facing capability descriptions are now stale.
- Confirm version bump strategy for v0.5.0.
- Run full verification.

Out of scope:

- Publishing.
- VS Code extension docs.
- LSP docs beyond future-direction notes.

Acceptance criteria:

- Docs accurately describe shipped behavior.
- Experimental status is clear.
- Full tests, lint, typecheck, and build pass.
- `pkg-guard check` passes on the repo.

Suggested commands:

```sh
npm test
npm run lint
npm run typecheck
npm run build
node dist/cli/index.js check
npm pack --dry-run --ignore-scripts
```

Status:

- Completed on 2026-07-02.
- Bumped `package.json` and `package-lock.json` to `0.5.0`.
- Added `docs/analysis-api.md` documenting the experimental import path, stability boundary, package and workspace APIs, analysis modes, diagnostic shape, zero-based ranges, and smoke-mode package-manager behavior.
- Updated `README.md` with a concise experimental analysis API section and docs link.
- Updated `CHANGELOG.md` with v0.5.0 release notes covering diagnostics, ranges, API modes, workspace diagnostics, reporter compatibility, and the new package export map.
- Updated `site/index.html` to reflect the experimental diagnostics API and editor-ready diagnostic direction without claiming an IDE extension.
- Confirmed package metadata reports `0.5.0` in `package.json`, `package-lock.json`, and the root lockfile package.
- `npm test` passed: 287 tests across 22 test files.
- `npm run lint` passed.
- `npm run typecheck` passed.
- `npm run build` passed.
- `node dist/cli/index.js check` passed with no issues.
- `npm run verify:experimental-export` passed.
- `npm pack --dry-run --ignore-scripts` passed and produced a `pkg-guard-0.5.0.tgz` preview including the experimental API build output and `docs/analysis-api.md`.
