import { describe, expect, it } from "vitest";

import { findWorkflowFindingRange } from "../src/core/workflow-ranges.js";

describe("findWorkflowFindingRange", () => {
  it("finds long-lived npm token lines", () => {
    const source = releaseWorkflow(`
permissions:
  contents: read
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm publish
        env:
          NODE_AUTH_TOKEN: \${{ secrets.NPM_TOKEN }}
`);

    expect(findWorkflowFindingRange(source, finding("workflow.long-lived-npm-token"))).toEqual(
      rangeForLineContaining(source, "NODE_AUTH_TOKEN")
    );
  });

  it("finds existing permissions blocks for missing id-token permission", () => {
    const source = releaseWorkflow(`
permissions:
  contents: read
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm publish
`);

    expect(findWorkflowFindingRange(source, finding("workflow.id-token-permission-missing"))).toEqual(
      rangeForLineContaining(source, "permissions:")
    );
  });

  it("finds ordinary push triggers", () => {
    const source = releaseWorkflow(`
on:
  push:
    branches:
      - main
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm publish
`);

    expect(findWorkflowFindingRange(source, finding("workflow.branch-push-publish"))).toEqual(
      rangeForLineContaining(source, "push:")
    );
  });

  it("finds self-hosted runner lines", () => {
    const source = releaseWorkflow(`
permissions:
  id-token: write
jobs:
  publish:
    runs-on: [self-hosted, linux]
    steps:
      - run: npm publish
`);

    expect(findWorkflowFindingRange(source, finding("workflow.self-hosted-trusted-publishing"))).toEqual(
      rangeForLineContaining(source, "self-hosted")
    );
  });

  it("finds setup-node lines for old Node version findings", () => {
    const source = releaseWorkflow(`
permissions:
  id-token: write
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - run: npm publish
`);

    expect(findWorkflowFindingRange(source, finding("workflow.node-version-too-old"))).toEqual(
      rangeForLineContaining(source, "actions/setup-node")
    );
  });

  it("finds npm version setup lines", () => {
    const source = releaseWorkflow(`
permissions:
  id-token: write
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm install -g npm@10.0.0
      - run: npm publish
`);

    expect(findWorkflowFindingRange(source, finding("workflow.npm-version-too-old"))).toEqual(
      rangeForLineContaining(source, "npm install -g npm@10.0.0")
    );
  });

  it("finds npm publish lines for publish access findings", () => {
    const source = releaseWorkflow(`
permissions:
  id-token: write
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm publish --access public
`);

    expect(findWorkflowFindingRange(source, finding("workflow.publish-access-mismatch"))).toEqual(
      rangeForLineContaining(source, "npm publish --access public")
    );
  });

  it("anchors missing validation findings to a single publish command", () => {
    const source = releaseWorkflow(`
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: npm publish
`);

    expect(findWorkflowFindingRange(source, finding("workflow.package-validation-missing"))).toEqual(
      rangeForLineContaining(source, "npm publish")
    );
  });

  it("returns null for ambiguous candidates", () => {
    const source = releaseWorkflow(`
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v4
      - uses: actions/setup-node@v4
      - run: npm publish
      - run: npm publish --tag next
`);

    expect(findWorkflowFindingRange(source, finding("workflow.node-version-too-old"))).toBeNull();
    expect(findWorkflowFindingRange(source, finding("workflow.publish-access-missing"))).toBeNull();
  });

  it("returns null for unsupported workflow findings", () => {
    expect(findWorkflowFindingRange("not: valid: yaml\n", finding("workflow.yaml-invalid"))).toBeNull();
  });
});

function finding(id: string): {
  id: string;
  severity: "warning";
  title: string;
  message: string;
  file: string;
} {
  return {
    id,
    severity: "warning",
    title: "Workflow finding",
    message: "Workflow finding.",
    file: ".github/workflows/release.yml"
  };
}

function releaseWorkflow(body: string): string {
  return `name: Release
${body.trimStart()}`;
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
          column: content.endsWith("\r") ? content.length - 1 : content.length,
          offset: offset + (content.endsWith("\r") ? content.length - 1 : content.length)
        }
      };
    }

    offset += content.length + 1;
  }

  throw new Error(`Line not found: ${text}`);
}
