import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { analyzePackage } from "../src/core/analysis.js";
import { classifyFinding, createDiagnostic, createDiagnostics } from "../src/core/diagnostics.js";
import type { ProjectContext } from "../src/core/context.js";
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

  it("attaches package.json ranges when package context is available", () => {
    const raw = `{
  "name": "range-fixture",
  "license": "not-a-license"
}
`;
    const diagnostic = createDiagnostic(
      {
        id: "manifest.license-invalid",
        severity: "warning",
        title: "Package license is invalid",
        message: "package.json license should be a valid SPDX expression.",
        file: "package.json",
        path: "$.license"
      },
      createProjectContext(raw)
    );

    expect(diagnostic.location).toEqual({
      file: "package.json",
      path: "$.license",
      range: rangeFor(raw, "\"not-a-license\"")
    });
  });

  it("keeps file and path when package.json ranges are unavailable", () => {
    const diagnostic = createDiagnostic(
      {
        id: "manifest.repository-missing",
        severity: "warning",
        title: "Package repository is missing",
        message: "package.json does not define repository.",
        file: "package.json",
        path: "$.repository"
      },
      createProjectContext("{ \"name\": \"range-fixture\" }\n")
    );

    expect(diagnostic.location).toEqual({
      file: "package.json",
      path: "$.repository"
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

  it("maps analyzed package findings to ranged diagnostics", async () => {
    const root = await createFixture({
      name: "diagnostic-analysis-fixture",
      version: "1.0.0",
      license: "not-a-license",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });
    const result = await analyzePackage({
      command: "check",
      cwd: root,
      ignore: [],
      strict: false
    });
    const diagnostics = createDiagnostics(result.findings, result.context ?? undefined);
    const diagnostic = diagnostics.find((item) => item.id === "manifest.license-invalid");
    const raw = result.context?.manifest.raw;

    expect(raw).toBeDefined();
    expect(diagnostic).toMatchObject({
      id: "manifest.license-invalid",
      location: {
        file: "package.json",
        path: "$.license",
        range: rangeFor(raw ?? "", "\"not-a-license\"")
      }
    });
  });

  it("maps analyzed workflow findings to ranged diagnostics", async () => {
    const workflow = `
name: Release
on:
  push:
    tags:
      - "v*"
permissions:
  contents: read
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm ci
      - run: npm test
      - run: npm run build
      - run: npx pkg-guard check
      - run: npm publish
`;
    const root = await createFixture({
      name: "diagnostic-workflow-fixture",
      version: "1.0.0",
      license: "MIT",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });
    await writeWorkflow(root, workflow);

    const result = await analyzePackage({
      command: "check",
      cwd: root,
      ignore: [],
      strict: false
    });
    const diagnostics = createDiagnostics(result.findings, result.context ?? undefined);
    const diagnostic = diagnostics.find((item) => item.id === "workflow.id-token-permission-missing");

    expect(diagnostic).toMatchObject({
      id: "workflow.id-token-permission-missing",
      location: {
        file: ".github/workflows/release.yml",
        path: "$.permissions.id-token",
        range: rangeForLineContaining(workflow.trimStart(), "permissions:")
      }
    });
  });
});

function createProjectContext(raw: string): ProjectContext {
  return {
    cwd: "/repo",
    root: "/repo",
    manifest: {
      path: "/repo/package.json",
      data: JSON.parse(raw) as Record<string, unknown>,
      raw
    },
    packageManager: {
      detected: "npm",
      packageManagerField: null,
      lockfiles: []
    },
    preset: {
      name: "generic",
      source: "default"
    },
    git: null,
    tsconfig: null,
    workflows: [],
    pack: null,
    config: {
      preset: null,
      ignore: [],
      strict: []
    }
  };
}

async function createFixture(packageJson: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pkg-guard-diagnostics-"));

  await writeFile(join(root, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`);
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "dist", "index.js"), "export {};\n");
  await writeFile(join(root, "README.md"), "# Fixture\n");

  return root;
}

async function writeWorkflow(root: string, workflow: string): Promise<void> {
  await mkdir(join(root, ".github", "workflows"), { recursive: true });
  await writeFile(join(root, ".github", "workflows", "release.yml"), workflow.trimStart());
}

function rangeFor(source: string, snippet: string): {
  start: { line: number; column: number; offset: number };
  end: { line: number; column: number; offset: number };
} {
  const start = source.indexOf(snippet);

  if (start < 0) {
    throw new Error(`Snippet not found: ${snippet}`);
  }

  return {
    start: positionFor(source, start),
    end: positionFor(source, start + snippet.length)
  };
}

function positionFor(source: string, offset: number): { line: number; column: number; offset: number } {
  let line = 0;
  let lineStart = 0;

  for (let index = 0; index < offset; index += 1) {
    if (source[index] === "\n") {
      line += 1;
      lineStart = index + 1;
    }
  }

  return {
    line,
    column: offset - lineStart,
    offset
  };
}

function rangeForLineContaining(source: string, text: string): {
  start: { line: number; column: number; offset: number };
  end: { line: number; column: number; offset: number };
} {
  const lines = source.split("\n");
  let offset = 0;

  for (let line = 0; line < lines.length; line += 1) {
    const content = lines[line] ?? "";

    if (content.includes(text)) {
      return {
        start: {
          line,
          column: 0,
          offset
        },
        end: {
          line,
          column: content.length,
          offset: offset + content.length
        }
      };
    }

    offset += content.length + 1;
  }

  throw new Error(`Line not found: ${text}`);
}
