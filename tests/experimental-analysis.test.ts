import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { analyzePackageForDiagnostics, analyzeWorkspaceForDiagnostics } from "../src/experimental/analysis.js";
import type { Diagnostic } from "../src/experimental/analysis.js";

describe("analyzePackageForDiagnostics", () => {
  it("returns diagnostics for a package without rendering or exiting", async () => {
    const root = await createFixture({
      name: "experimental-analysis-fixture",
      version: "1.0.0",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });

    const result = await analyzePackageForDiagnostics({ cwd: root });

    expect(result).toMatchObject({
      cwd: root,
      root,
      package: {
        name: "experimental-analysis-fixture",
        version: "1.0.0"
      }
    });
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "manifest.license-missing",
          severity: "warning",
          source: "pkg-guard",
          layer: "source",
          cost: "fast",
          location: expect.objectContaining({
            file: "package.json",
            path: "$.license"
          })
        })
      ])
    );
  });

  it("defaults cwd to process.cwd", async () => {
    const root = await createFixture({
      name: "experimental-analysis-cwd-fixture",
      version: "1.0.0",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });
    const previousCwd = process.cwd();

    try {
      process.chdir(root);
      const result = await analyzePackageForDiagnostics();

      expect(result.root).toBe(await realpath(root));
      expect(result.package).toEqual({
        name: "experimental-analysis-cwd-fixture",
        version: "1.0.0"
      });
    } finally {
      process.chdir(previousCwd);
    }
  });

  it("applies ignore and strict policy", async () => {
    const root = await createFixture({
      name: "experimental-analysis-policy-fixture",
      version: "1.0.0",
      files: ["dist"],
      pkgGuard: {
        strict: ["manifest.package-manager-missing"]
      }
    });

    const result = await analyzePackageForDiagnostics({
      cwd: root,
      ignore: ["manifest.license-missing"],
      strict: true
    });
    const diagnostics = byId(result.diagnostics);

    expect(diagnostics.get("manifest.license-missing")).toBeUndefined();
    expect(diagnostics.get("manifest.package-manager-missing")?.severity).toBe("error");
  });

  it("attaches package.json ranges to diagnostics", async () => {
    const root = await createFixture({
      name: "experimental-analysis-ranges-fixture",
      version: "1.0.0",
      license: "not-a-license",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });

    const result = await analyzePackageForDiagnostics({ cwd: root });
    const diagnostic = result.diagnostics.find((item) => item.id === "manifest.license-invalid");

    expect(diagnostic).toEqual(
      expect.objectContaining({
        location: expect.objectContaining({
          file: "package.json",
          path: "$.license",
          range: expect.objectContaining({
            start: expect.objectContaining({ line: 3 }),
            end: expect.objectContaining({ line: 3 })
          })
        })
      })
    );
  });

  it("runs consumer smoke checks in smoke mode", async () => {
    const root = await createFixture({
      name: "experimental-analysis-smoke-fixture",
      version: "1.0.0",
      main: "./dist/missing.js",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });

    const result = await analyzePackageForDiagnostics({ cwd: root, mode: "smoke" });

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "consumer.require-unresolved",
          layer: "consumer",
          cost: "smoke",
          location: expect.objectContaining({
            file: "package.json",
            path: "$.main"
          })
        })
      ])
    );
  });

  it("does not run consumer smoke checks in default mode", async () => {
    const root = await createFixture({
      name: "experimental-analysis-default-fixture",
      version: "1.0.0",
      main: "./dist/missing.js",
      packageManager: "npm@10.8.2",
      files: ["dist"]
    });

    const result = await analyzePackageForDiagnostics({ cwd: root, mode: "default" });

    expect(result.diagnostics.map((diagnostic) => diagnostic.id)).not.toContain("consumer.require-unresolved");
  });

  it("skips pack inspection and consumer smoke checks in fast mode", async () => {
    const root = await createFixture({
      version: "1.0.0",
      main: "./dist/missing.js",
      packageManager: "npm@10.8.2",
      files: "not-an-array"
    });

    const result = await analyzePackageForDiagnostics({ cwd: root, mode: "fast" });
    const ids = result.diagnostics.map((diagnostic) => diagnostic.id);

    expect(ids).not.toContain("pack.inspect-failed");
    expect(ids).not.toContain("consumer.require-unresolved");
  });

  it("keeps pack inspection enabled in default mode", async () => {
    const root = await createFixture({
      version: "1.0.0",
      packageManager: "npm@10.8.2",
      files: "not-an-array"
    });

    const result = await analyzePackageForDiagnostics({ cwd: root, mode: "default" });

    expect(result.diagnostics.map((diagnostic) => diagnostic.id)).toContain("pack.inspect-failed");
  });
});

describe("analyzeWorkspaceForDiagnostics", () => {
  it("returns diagnostics for selected workspace packages", async () => {
    const root = await createWorkspaceFixture({
      packages: {
        "packages/a": {
          name: "@scope/a",
          version: "1.0.0",
          packageManager: "npm@10.8.2",
          files: ["dist"]
        },
        "packages/b": {
          name: "pkg-b",
          version: "1.0.0",
          packageManager: "npm@10.8.2",
          files: ["dist"]
        }
      }
    });

    const result = await analyzeWorkspaceForDiagnostics({ cwd: root, mode: "fast" });

    expect(result).toMatchObject({
      cwd: root,
      root,
      diagnostics: [],
      skipped: []
    });
    expect(result.packages.map((item) => item.workspace.packageRelativePath)).toEqual(["packages/a", "packages/b"]);
    expect(result.packages[0]).toMatchObject({
      package: {
        name: "@scope/a",
        version: "1.0.0"
      },
      workspace: {
        root,
        packageRoot: join(root, "packages/a"),
        packageRelativePath: "packages/a",
        packageName: "@scope/a",
        private: false,
        source: "workspace"
      }
    });
    expect(result.packages[0]?.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "manifest.license-missing",
          location: expect.objectContaining({
            file: "package.json",
            path: "$.license"
          })
        })
      ])
    );
  });

  it("selects one workspace package by name", async () => {
    const root = await createWorkspaceFixture({
      packages: {
        "packages/a": { name: "@scope/a", version: "1.0.0", packageManager: "npm@10.8.2", files: ["dist"] },
        "packages/b": { name: "pkg-b", version: "1.0.0", packageManager: "npm@10.8.2", files: ["dist"] }
      }
    });

    const result = await analyzeWorkspaceForDiagnostics({
      cwd: root,
      workspace: "@scope/a",
      mode: "fast"
    });

    expect(result.packages.map((item) => item.workspace.packageRelativePath)).toEqual(["packages/a"]);
    expect(result.diagnostics).toEqual([]);
  });

  it("returns selector diagnostics when a workspace selector is missing", async () => {
    const root = await createWorkspaceFixture({
      packages: {
        "packages/a": { name: "a", version: "1.0.0", packageManager: "npm@10.8.2", files: ["dist"] }
      }
    });

    const result = await analyzeWorkspaceForDiagnostics({
      cwd: root,
      workspace: "missing",
      mode: "fast"
    });

    expect(result.packages).toEqual([]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        id: "workspace.selector-not-found",
        layer: "workspace",
        cost: "fast"
      })
    ]);
  });

  it("reports skipped private packages and can include them", async () => {
    const root = await createWorkspaceFixture({
      packages: {
        "packages/public": { name: "public", version: "1.0.0", packageManager: "npm@10.8.2", files: ["dist"] },
        "packages/private": {
          name: "private",
          version: "1.0.0",
          private: true,
          packageManager: "npm@10.8.2",
          files: ["dist"]
        }
      }
    });

    const defaultResult = await analyzeWorkspaceForDiagnostics({ cwd: root, mode: "fast" });
    const includePrivateResult = await analyzeWorkspaceForDiagnostics({ cwd: root, mode: "fast", includePrivate: true });

    expect(defaultResult.packages.map((item) => item.workspace.packageRelativePath)).toEqual(["packages/public"]);
    expect(defaultResult.skipped).toEqual([
      expect.objectContaining({
        packageRelativePath: "packages/private",
        packageName: "private",
        private: true
      })
    ]);
    expect(includePrivateResult.packages.map((item) => item.workspace.packageRelativePath)).toEqual([
      "packages/private",
      "packages/public"
    ]);
    expect(includePrivateResult.skipped).toEqual([]);
  });

  it("includes the root package when requested", async () => {
    const root = await createWorkspaceFixture({
      packageJson: {
        name: "workspace-root",
        version: "1.0.0",
        packageManager: "npm@10.8.2",
        files: ["dist"],
        workspaces: ["packages/*"]
      },
      packages: {
        "packages/a": { name: "a", version: "1.0.0", packageManager: "npm@10.8.2", files: ["dist"] }
      }
    });

    const result = await analyzeWorkspaceForDiagnostics({ cwd: root, mode: "fast", includeRoot: true });

    expect(result.packages.map((item) => `${item.workspace.source}:${item.workspace.packageRelativePath}`)).toEqual([
      "root:.",
      "workspace:packages/a"
    ]);
  });

  it("supports smoke mode for workspace packages", async () => {
    const root = await createWorkspaceFixture({
      packages: {
        "packages/a": {
          name: "workspace-smoke-fixture",
          version: "1.0.0",
          main: "./dist/missing.js",
          packageManager: "npm@10.8.2",
          files: ["dist"]
        }
      }
    });

    const result = await analyzeWorkspaceForDiagnostics({
      cwd: root,
      workspace: "workspace-smoke-fixture",
      mode: "smoke"
    });

    expect(result.packages[0]?.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "consumer.require-unresolved",
          layer: "consumer",
          cost: "smoke"
        })
      ])
    );
  });
});

function byId(diagnostics: Diagnostic[]): Map<string, Diagnostic> {
  return new Map(diagnostics.map((diagnostic) => [diagnostic.id, diagnostic]));
}

async function createFixture(packageJson: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pkg-guard-experimental-analysis-"));

  await writeFile(join(root, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`);
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "dist", "index.js"), "export {};\n");
  await writeFile(join(root, "README.md"), "# Fixture\n");

  return root;
}

async function createWorkspaceFixture(options: {
  packageJson?: Record<string, unknown>;
  packages: Record<string, Record<string, unknown>>;
}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pkg-guard-experimental-workspace-"));
  const rootPackageJson = options.packageJson ?? {
    name: "workspace-root",
    version: "1.0.0",
    private: true,
    packageManager: "npm@10.8.2",
    workspaces: ["packages/*"]
  };

  await writePackage(root, rootPackageJson);

  for (const [relativePath, packageJson] of Object.entries(options.packages)) {
    await writePackage(join(root, relativePath), packageJson);
  }

  return root;
}

async function writePackage(root: string, packageJson: Record<string, unknown>): Promise<void> {
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`);
  await writeFile(join(root, "dist", "index.js"), "export {};\n");
  await writeFile(join(root, "README.md"), "# Fixture\n");
}
