import { describe, expect, it } from "vitest";

import { findJsonPathRange } from "../src/core/json-ranges.js";

describe("findJsonPathRange", () => {
  it("finds top-level value ranges", () => {
    const source = `{
  "name": "json-range-fixture",
  "version": "1.0.0"
}
`;

    expect(findJsonPathRange(source, "$.name")).toEqual({
      path: "$.name",
      target: "value",
      range: rangeFor(source, "\"json-range-fixture\"")
    });
  });

  it("finds nested object value ranges", () => {
    const source = `{
  "bin": {
    "cli": "./dist/cli.js"
  },
  "publishConfig": {
    "access": "public"
  }
}
`;

    expect(findJsonPathRange(source, "$.bin.cli")).toEqual({
      path: "$.bin.cli",
      target: "value",
      range: rangeFor(source, "\"./dist/cli.js\"")
    });
    expect(findJsonPathRange(source, "$.publishConfig.access")).toEqual({
      path: "$.publishConfig.access",
      target: "value",
      range: rangeFor(source, "\"public\"")
    });
  });

  it("finds quoted scoped package keys", () => {
    const source = `{
  "dependencies": {
    "@scope/pkg": "^1.2.3",
    "react": "^19.0.0"
  }
}
`;

    expect(findJsonPathRange(source, "$.dependencies.\"@scope/pkg\"")).toEqual({
      path: "$.dependencies.\"@scope/pkg\"",
      target: "value",
      range: rangeFor(source, "\"^1.2.3\"")
    });
  });

  it("finds export keys containing dots and slashes", () => {
    const source = `{
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "types": "./dist/index.d.ts"
    },
    "./feature": "./dist/feature.js"
  }
}
`;

    expect(findJsonPathRange(source, "$.exports.\".\".import")).toEqual({
      path: "$.exports.\".\".import",
      target: "value",
      range: rangeFor(source, "\"./dist/index.js\"")
    });
    expect(findJsonPathRange(source, "$.exports.\"./feature\"")).toEqual({
      path: "$.exports.\"./feature\"",
      target: "value",
      range: rangeFor(source, "\"./dist/feature.js\"")
    });
  });

  it("finds multiline array values", () => {
    const source = `{
  "files": [
    "dist",
    "README.md"
  ]
}
`;

    expect(findJsonPathRange(source, "$.files")).toEqual({
      path: "$.files",
      target: "value",
      range: rangeFor(source, `[
    "dist",
    "README.md"
  ]`)
    });
  });

  it("reports zero-based ranges with CRLF line endings", () => {
    const source = "{\r\n  \"engines\": {\r\n    \"node\": \">=20.19.0\"\r\n  }\r\n}\r\n";

    expect(findJsonPathRange(source, "$.engines.node")).toEqual({
      path: "$.engines.node",
      target: "value",
      range: rangeFor(source, "\">=20.19.0\"")
    });
  });

  it("matches repeated key names in different objects by path", () => {
    const source = `{
  "dependencies": {
    "shared": "^1.0.0"
  },
  "devDependencies": {
    "shared": "^2.0.0"
  }
}
`;

    expect(findJsonPathRange(source, "$.devDependencies.shared")).toEqual({
      path: "$.devDependencies.shared",
      target: "value",
      range: rangeFor(source, "\"^2.0.0\"")
    });
  });

  it("returns null for missing paths, unsupported paths, and invalid JSON", () => {
    expect(findJsonPathRange("{ \"name\": \"fixture\" }\n", "$.version")).toBeNull();
    expect(findJsonPathRange("{ \"dependencies\": [] }\n", "$.dependencies[0]")).toBeNull();
    expect(findJsonPathRange("{ \"name\": \"fixture\", }\n", "$.name")).toBeNull();
  });

  it("returns null for malformed quoted path segments", () => {
    expect(findJsonPathRange("{ \"exports\": {} }\n", "$.exports.\"unterminated")).toBeNull();
    expect(findJsonPathRange("{ \"exports\": {} }\n", "$.exports.\"bad\\xescape\"")).toBeNull();
  });
});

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
