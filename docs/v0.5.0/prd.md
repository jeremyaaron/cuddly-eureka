# pkg-guard v0.5.0 PRD

## Summary

`pkg-guard` v0.5.0 should make package hygiene findings easier to surface before CI and easier to consume outside the CLI.

The v0.4.0 release added artifact-aware consumer smoke checks and introduced a reusable internal analysis boundary. That moved `pkg-guard` from source-tree hygiene toward package contract verification across source, tarball, and installed-consumer layers. The next minor should build on that foundation by improving diagnostic precision and defining an integration-ready analysis surface.

The v0.5.0 theme should be:

> Turn release-gate findings into editor-ready diagnostics.

## Recommendation

Start v0.5.0 directly from the v0.4.0 baseline.

No v0.4.x patch is currently justified. There are no open issues, the v0.4.0 known limitations are documented, and no release-blocking regression has been identified. A v0.4.x patch should be reserved for a concrete defect such as:

- a regression in default `pkg-guard check` behavior without `--consumer-smoke`;
- a broken CLI entrypoint or bad package contents;
- a high-noise consumer smoke false positive that blocks adoption;
- incorrect workspace consumer-smoke scoping;
- materially misleading documentation.

v0.5.0 should not ship a full VS Code extension or Language Server Protocol implementation as the primary deliverable. It should make that future work credible by creating a cleaner, documented diagnostic layer with stable enough shapes for downstream experimentation.

## Problems

### Findings Are Useful Earlier Than CI

`pkg-guard` currently shines as a release gate. That is valuable, but many findings are caused by files maintainers edit directly:

- `package.json` metadata and export maps;
- TypeScript declaration metadata;
- `bin` mappings;
- dependency sections;
- GitHub Actions workflow files;
- package-local `pkgGuard` config.

These issues are easiest to fix while the maintainer is editing the file, not after CI fails at the end of a release workflow. The product direction should make `pkg-guard` findings usable in editor Problems panels, pre-commit hooks, repository dashboards, and other tooling surfaces.

### Diagnostics Lack Precise Locations

Most findings include a `file` and sometimes a JSON `path`. That is enough for CLI output and SARIF locations at the file level, but editor integrations need more:

- line and column ranges for JSON paths;
- line and column ranges for YAML workflow findings where feasible;
- stable diagnostic codes and source labels;
- enough metadata to distinguish source-tree, artifact, consumer-smoke, workspace, and workflow findings.

Without location data, an IDE integration can show useful messages but cannot reliably place diagnostics on the exact field that needs attention.

### The Analysis Boundary Is Internal But Not Yet Integration-Ready

v0.4.0 added `src/core/analysis.ts` and moved single-package and workspace check orchestration out of CLI rendering. That was the right first step, but the boundary is still shaped by internal needs:

- it is not exported as a documented API;
- it does not declare compatibility expectations;
- it does not expose diagnostic ranges;
- it does not expose capability metadata for slow checks like consumer smoke;
- it does not provide a clear "editor-safe" mode.

If v0.5.0 jumps straight to an extension, the extension will hard-code unstable internals. If v0.5.0 instead formalizes the diagnostic layer first, future editor work can move faster and churn less.

### Consumer Smoke Is Powerful But Not Always Editor-Safe

Consumer smoke creates tarballs and runs npm install in temporary directories. That is appropriate for CI and explicit release validation, but too heavy for every file save in an editor.

Future IDE integrations need a way to request fast checks by default and slow checks only on demand. The product needs clearer check capability metadata and a mode boundary between:

- fast deterministic source-tree analysis;
- packlist inspection;
- slow package-manager-backed consumer smoke.

## Goals

- Make findings easier to map to editor diagnostics.
- Add precise JSON location ranges for `package.json`-backed findings where feasible.
- Add workflow file ranges for common GitHub Actions findings where feasible.
- Add a diagnostic metadata layer that classifies findings by source layer and execution cost.
- Define an experimental analysis API that can be used by future editor, language server, or external tool integrations.
- Preserve current CLI behavior and output compatibility unless a schema addition is clearly additive.
- Keep default `pkg-guard check` behavior stable for existing users.
- Keep consumer smoke opt-in and avoid enabling slow checks in editor-oriented flows by default.
- Add enough documentation for early integrators to understand what is stable, experimental, and intentionally internal.

## Non-Goals

- Publishing a VS Code extension in v0.5.0.
- Shipping a full Language Server Protocol server in v0.5.0.
- Creating a public plugin/rule API.
- Guaranteeing long-term semver stability for every internal analysis type.
- Replacing SARIF or changing the existing JSON report shape in a breaking way.
- Running consumer smoke automatically in watch/editor flows.
- Implementing full YAML semantic range mapping for every workflow structure.
- Implementing full JSON schema validation for `package.json`.
- Adding many new package hygiene checks unless they directly support diagnostic readiness.

## Target Users

Primary:

- Package maintainers who want `pkg-guard` findings closer to authoring time.
- Maintainers of TypeScript libraries, runtime libraries, CLIs, and workspace package families.
- Teams integrating `pkg-guard` into CI and wanting richer machine-readable diagnostics.

Secondary:

- Future maintainers of a `pkg-guard` VS Code extension or language server.
- Template authors and monorepo platform teams that want to wrap `pkg-guard`.
- Tool authors who want package publishing diagnostics without scraping CLI output.

## Product Behavior

### Diagnostic Shape

v0.5.0 should add a richer diagnostic shape internally. Existing `Finding` objects should remain valid, but the analysis layer should be able to return diagnostics with additional metadata.

Candidate diagnostic fields:

```ts
interface Diagnostic {
  id: string;
  severity: "error" | "warning" | "info";
  title: string;
  message: string;
  suggestion?: string;
  file?: string;
  path?: string;
  range?: DiagnosticRange;
  source: "pkg-guard";
  layer:
    | "source"
    | "artifact"
    | "consumer"
    | "workflow"
    | "workspace"
    | "config";
  cost: "fast" | "pack" | "smoke";
  fixable?: boolean;
}

interface DiagnosticRange {
  start: { line: number; column: number };
  end: { line: number; column: number };
}
```

The technical design should decide whether this replaces `Finding` internally, extends it, or is produced by a mapper from findings. Compatibility should favor preserving existing CLI and reporter behavior.

### JSON Path Range Mapping

For `package.json` findings with a JSON path, v0.5.0 should map as many paths as practical to source ranges.

Minimum expected support:

- top-level properties such as `$.name`, `$.version`, `$.main`, `$.types`, `$.files`;
- nested object properties such as `$.bin.cli`, `$.dependencies.react`, `$.publishConfig.access`;
- quoted JSON path keys such as `$.dependencies."@scope/pkg"`;
- export paths such as `$.exports.".".import` and `$.exports."./feature"`;
- package-local `pkgGuard.ignore`, `pkgGuard.strict`, and `pkgGuard.preset`.

The range should ideally cover the property value. If value mapping is hard for a case, covering the key/property pair is acceptable. If a range cannot be determined confidently, the diagnostic should still include file and path.

### Workflow Range Mapping

For GitHub Actions workflow findings, v0.5.0 should add best-effort ranges when the finding can be tied to a specific obvious YAML location.

Candidate range targets:

- workflow trigger declarations for risky publish triggers;
- permissions blocks for missing `id-token: write`;
- publish `run:` steps for access mismatches;
- `actions/setup-node` version fields for Node version warnings;
- npm install/version steps for npm version warnings;
- jobs using self-hosted runners for trusted publishing warnings.

The implementation should stay conservative. It is better to provide file-level diagnostics than wrong line-level diagnostics.

### Experimental Analysis API

v0.5.0 should expose an experimental API surface if the technical design can do so without overcommitting.

Possible package export:

```json
{
  "exports": {
    ".": "./dist/cli/index.js",
    "./analysis": {
      "types": "./dist/core/analysis.d.ts",
      "import": "./dist/core/analysis.js"
    }
  }
}
```

The exact export path is open. A conservative option is `pkg-guard/experimental/analysis` to make stability expectations explicit.

The API should support:

- analyzing a single package;
- analyzing selected workspace packages;
- choosing whether slow checks are enabled;
- returning diagnostics without rendering reports or exiting the process;
- returning enough project metadata for editor integrations to resolve file paths.

The API should not require consumers to instantiate CLI option objects.

### Check Capability Metadata

v0.5.0 should define metadata for checks or diagnostics that helps integrations decide when to run them.

Required concepts:

- `layer`: source, artifact, consumer, workflow, workspace, config;
- `cost`: fast, pack, smoke;
- `requiresPackageManager`: boolean or equivalent;
- `safeOnSave`: boolean or equivalent.

This can be implemented as check metadata, diagnostic metadata, or both. The important product behavior is that an editor can run fast checks by default and keep consumer smoke as an explicit action.

### CLI Compatibility

Existing commands should keep their behavior:

```sh
pkg-guard check
pkg-guard check --workspaces
pkg-guard check --consumer-smoke
pkg-guard fix --dry-run
pkg-guard init --dry-run
pkg-guard init-release
```

Human output should not become noisy with line/column details unless that improves clarity. JSON and SARIF may include ranges if the addition is backwards-compatible.

SARIF should benefit from ranges if available, since SARIF consumers can use region information. If range support is added to SARIF, it must preserve existing file-level locations when ranges are unavailable.

### Watch Mode and Editor Commands

v0.5.0 may include a lightweight CLI affordance for editor-like use only if it does not distract from diagnostic readiness.

Possible options:

- `pkg-guard check --format json --fast`
- `pkg-guard check --no-pack`
- `pkg-guard analyze --json`
- no new CLI command, only experimental API.

The default recommendation is to avoid a watch mode in v0.5.0 unless the technical design shows it is very small. File watching is easy to make unreliable across editors, monorepos, and package managers. A clean API is more important.

## Functional Requirements

- Produce precise ranges for common `package.json` JSON-path findings.
- Preserve file/path-only findings when precise ranges are not available.
- Add best-effort workflow ranges for high-confidence YAML locations.
- Add diagnostic layer/cost metadata.
- Keep current CLI output behavior compatible.
- Add SARIF region data when ranges are available, if technically straightforward.
- Add tests for JSON path to range mapping.
- Add tests for workflow range mapping where supported.
- Add tests proving range-less findings still render correctly.
- Document the experimental analysis surface and stability expectations.
- Add a `0.5.0` changelog entry during release prep.

## Open Product Questions

1. Should the experimental API be exported in v0.5.0, or kept internal while only improving diagnostic shapes?
2. If exported, should the path be `pkg-guard/analysis` or `pkg-guard/experimental/analysis`?
3. Should JSON report output include ranges in v0.5.0, or should ranges be limited to SARIF and the experimental API?
4. Should CLI add a fast/editor-safe option, or should editor-safe behavior be API-only for now?
5. How much YAML range mapping is enough for v0.5.0 without creating false precision?
6. Should consumer smoke diagnostics carry extra metadata explaining that they are not safe for automatic editor-on-save execution?

## Acceptance Criteria

- `pkg-guard check` behavior remains compatible for existing users.
- Common `package.json` findings include deterministic ranges in the experimental diagnostic layer.
- Workflow findings include ranges only when high confidence is available.
- Existing JSON and human reports remain compatible.
- SARIF output remains valid and includes region data if range support is wired into SARIF.
- Integrations can run package analysis without invoking CLI parsing, process exits, or stdout/stderr rendering.
- Slow checks remain opt-in and are clearly identified as not editor-on-save safe.
- Documentation explains the source/artifact/consumer layers and the experimental API stability boundary.
- Full verification passes:
  - `npm test`
  - `npm run typecheck`
  - `npm run lint`
  - `npm run build`
  - `node dist/cli/index.js check`
  - `npm pack --dry-run --json --ignore-scripts`
