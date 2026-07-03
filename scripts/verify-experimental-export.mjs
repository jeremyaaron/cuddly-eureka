import { createRequire } from "node:module";
import { access } from "node:fs/promises";

const require = createRequire(import.meta.url);

const api = await import("pkg-guard/experimental/analysis");

if (typeof api.analyzePackageForDiagnostics !== "function") {
  throw new Error("pkg-guard/experimental/analysis did not export analyzePackageForDiagnostics.");
}

await access(new URL("../dist/experimental/analysis.d.ts", import.meta.url));

const packageJson = require("pkg-guard/package.json");

if (packageJson.name !== "pkg-guard") {
  throw new Error("pkg-guard/package.json did not resolve to this package.");
}

try {
  await import("pkg-guard");
  throw new Error('The root "pkg-guard" import unexpectedly resolved.');
} catch (error) {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") {
    throw error;
  }
}
