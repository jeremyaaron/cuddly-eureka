import { describe, expect, it } from "vitest";

import { classifyFinding, createDiagnostic, createDiagnostics } from "../src/core/diagnostics.js";
import type { Finding } from "../src/core/findings.js";

describe("diagnostics", () => {
  it("classifies known finding families by layer and cost", () => {
    expect(classifyFinding({ id: "config.invalid" })).toEqual({ layer: "config", cost: "fast" });
    expect(classifyFinding({ id: "manifest.name-missing" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "package.package-manager-missing" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "project.package-json-missing" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "entrypoint.target-missing" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "typescript.declaration-missing" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "dependencies.runtime-in-dev" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "lifecycle.install-script" })).toEqual({ layer: "source", cost: "fast" });
    expect(classifyFinding({ id: "workflow.id-token-permission-missing" })).toEqual({
      layer: "workflow",
      cost: "fast"
    });
    expect(classifyFinding({ id: "workspace.selector-not-found" })).toEqual({ layer: "workspace", cost: "fast" });
    expect(classifyFinding({ id: "pack.entrypoint-missing" })).toEqual({ layer: "artifact", cost: "pack" });
    expect(classifyFinding({ id: "consumer.import-unresolved" })).toEqual({ layer: "consumer", cost: "smoke" });
  });

  it("falls back to source and fast for unknown finding families", () => {
    expect(classifyFinding({ id: "future.rule" })).toEqual({ layer: "source", cost: "fast" });
  });

  it("maps a finding to a diagnostic with metadata and location", () => {
    const finding: Finding = {
      id: "manifest.name-missing",
      severity: "error",
      title: "Package name is missing",
      message: "package.json does not define a name.",
      impact: "Consumers cannot identify the package.",
      suggestion: "Add a package name.",
      file: "package.json",
      path: "$.name",
      fixable: true
    };

    expect(createDiagnostic(finding)).toEqual({
      id: "manifest.name-missing",
      severity: "error",
      title: "Package name is missing",
      message: "package.json does not define a name.",
      impact: "Consumers cannot identify the package.",
      suggestion: "Add a package name.",
      fixable: true,
      source: "pkg-guard",
      layer: "source",
      cost: "fast",
      location: {
        file: "package.json",
        path: "$.name"
      }
    });
  });

  it("omits location when a finding has no file", () => {
    const diagnostic = createDiagnostic({
      id: "project.package-json-missing",
      severity: "error",
      title: "package.json is missing",
      message: "No package.json was found."
    });

    expect(diagnostic).toEqual({
      id: "project.package-json-missing",
      severity: "error",
      title: "package.json is missing",
      message: "No package.json was found.",
      source: "pkg-guard",
      layer: "source",
      cost: "fast"
    });
  });

  it("maps multiple findings to diagnostics", () => {
    expect(
      createDiagnostics([
        {
          id: "pack.entrypoint-missing",
          severity: "error",
          title: "Packed entry point is missing",
          message: "main is missing from the packed artifact."
        },
        {
          id: "consumer.require-unresolved",
          severity: "error",
          title: "Consumer require failed",
          message: "A consumer could not require the package."
        }
      ])
    ).toEqual([
      expect.objectContaining({ id: "pack.entrypoint-missing", layer: "artifact", cost: "pack" }),
      expect.objectContaining({ id: "consumer.require-unresolved", layer: "consumer", cost: "smoke" })
    ]);
  });
});
