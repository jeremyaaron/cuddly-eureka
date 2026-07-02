import type { DiagnosticRange } from "./diagnostics.js";

export interface JsonRangeLookupResult {
  path: string;
  range: DiagnosticRange;
  target: "key" | "value" | "property";
}

type JsonNode =
  | JsonObjectNode
  | JsonArrayNode
  | JsonPrimitiveNode;

interface JsonObjectNode {
  kind: "object";
  start: number;
  end: number;
  properties: JsonProperty[];
}

interface JsonArrayNode {
  kind: "array";
  start: number;
  end: number;
}

interface JsonPrimitiveNode {
  kind: "string" | "number" | "boolean" | "null";
  start: number;
  end: number;
}

interface JsonProperty {
  key: string;
  keyStart: number;
  keyEnd: number;
  propertyStart: number;
  propertyEnd: number;
  value: JsonNode;
}

interface JsonStringToken {
  value: string;
  start: number;
  end: number;
}

export function findJsonPathRange(source: string, path: string): JsonRangeLookupResult | null {
  const segments = parseJsonPath(path);

  if (!segments) {
    return null;
  }

  const root = parseJson(source);

  if (!root) {
    return null;
  }

  const property = findProperty(root, segments);

  if (!property) {
    return null;
  }

  return {
    path,
    range: createRange(source, property.value.start, property.value.end),
    target: "value"
  };
}

function parseJsonPath(path: string): string[] | null {
  if (!path.startsWith("$")) {
    return null;
  }

  const segments: string[] = [];
  let index = 1;

  while (index < path.length) {
    if (path[index] !== ".") {
      return null;
    }

    index += 1;

    if (path[index] === "\"") {
      const segment = parseQuotedPathSegment(path, index);

      if (!segment) {
        return null;
      }

      segments.push(segment.value);
      index = segment.end;
      continue;
    }

    const start = index;

    while (index < path.length && path[index] !== ".") {
      index += 1;
    }

    if (index === start) {
      return null;
    }

    segments.push(path.slice(start, index));
  }

  return segments;
}

function parseQuotedPathSegment(path: string, start: number): JsonStringToken | null {
  const scanner = new JsonScanner(path, start);
  const token = scanner.parseStringToken();

  if (!token) {
    return null;
  }

  return token;
}

function parseJson(source: string): JsonNode | null {
  const scanner = new JsonScanner(source);
  const node = scanner.parseValue();

  if (!node) {
    return null;
  }

  scanner.skipWhitespace();

  return scanner.isAtEnd() ? node : null;
}

function findProperty(root: JsonNode, segments: readonly string[]): JsonProperty | null {
  let node = root;
  let lastProperty: JsonProperty | null = null;

  for (const segment of segments) {
    if (node.kind !== "object") {
      return null;
    }

    const property = node.properties.find((item) => item.key === segment);

    if (!property) {
      return null;
    }

    lastProperty = property;
    node = property.value;
  }

  return lastProperty;
}

function createRange(source: string, start: number, end: number): DiagnosticRange {
  return {
    start: createPosition(source, start),
    end: createPosition(source, end)
  };
}

function createPosition(source: string, offset: number): { line: number; column: number; offset: number } {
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

class JsonScanner {
  private index: number;

  constructor(
    private readonly source: string,
    start = 0
  ) {
    this.index = start;
  }

  isAtEnd(): boolean {
    return this.index >= this.source.length;
  }

  skipWhitespace(): void {
    while (!this.isAtEnd() && isJsonWhitespace(this.source[this.index])) {
      this.index += 1;
    }
  }

  parseValue(): JsonNode | null {
    this.skipWhitespace();

    const char = this.source[this.index];

    if (char === "{") {
      return this.parseObject();
    }

    if (char === "[") {
      return this.parseArray();
    }

    if (char === "\"") {
      const token = this.parseStringToken();
      return token ? { kind: "string", start: token.start, end: token.end } : null;
    }

    if (char === "-" || isDigit(char)) {
      return this.parseNumber();
    }

    if (this.consumeLiteral("true")) {
      return { kind: "boolean", start: this.index - 4, end: this.index };
    }

    if (this.consumeLiteral("false")) {
      return { kind: "boolean", start: this.index - 5, end: this.index };
    }

    if (this.consumeLiteral("null")) {
      return { kind: "null", start: this.index - 4, end: this.index };
    }

    return null;
  }

  parseStringToken(): JsonStringToken | null {
    const start = this.index;

    if (this.source[this.index] !== "\"") {
      return null;
    }

    this.index += 1;
    let value = "";

    while (!this.isAtEnd()) {
      const char = this.source[this.index];

      if (char === "\"") {
        this.index += 1;
        return { value, start, end: this.index };
      }

      if (char === "\\") {
        const escaped = this.parseEscape();

        if (escaped === null) {
          return null;
        }

        value += escaped;
        continue;
      }

      if (char === undefined || char < " ") {
        return null;
      }

      value += char;
      this.index += 1;
    }

    return null;
  }

  private parseObject(): JsonObjectNode | null {
    const start = this.index;
    const properties: JsonProperty[] = [];

    this.index += 1;
    this.skipWhitespace();

    if (this.source[this.index] === "}") {
      this.index += 1;
      return { kind: "object", start, end: this.index, properties };
    }

    while (!this.isAtEnd()) {
      this.skipWhitespace();
      const key = this.parseStringToken();

      if (!key) {
        return null;
      }

      this.skipWhitespace();

      if (this.source[this.index] !== ":") {
        return null;
      }

      this.index += 1;
      const value = this.parseValue();

      if (!value) {
        return null;
      }

      properties.push({
        key: key.value,
        keyStart: key.start,
        keyEnd: key.end,
        propertyStart: key.start,
        propertyEnd: value.end,
        value
      });

      this.skipWhitespace();

      if (this.source[this.index] === "}") {
        this.index += 1;
        return { kind: "object", start, end: this.index, properties };
      }

      if (this.source[this.index] !== ",") {
        return null;
      }

      this.index += 1;
    }

    return null;
  }

  private parseArray(): JsonArrayNode | null {
    const start = this.index;

    this.index += 1;
    this.skipWhitespace();

    if (this.source[this.index] === "]") {
      this.index += 1;
      return { kind: "array", start, end: this.index };
    }

    while (!this.isAtEnd()) {
      const value = this.parseValue();

      if (!value) {
        return null;
      }

      this.skipWhitespace();

      if (this.source[this.index] === "]") {
        this.index += 1;
        return { kind: "array", start, end: this.index };
      }

      if (this.source[this.index] !== ",") {
        return null;
      }

      this.index += 1;
    }

    return null;
  }

  private parseNumber(): JsonPrimitiveNode | null {
    const start = this.index;

    if (this.source[this.index] === "-") {
      this.index += 1;
    }

    if (this.source[this.index] === "0") {
      this.index += 1;
    } else if (isDigitOneToNine(this.source[this.index])) {
      while (isDigit(this.source[this.index])) {
        this.index += 1;
      }
    } else {
      return null;
    }

    if (this.source[this.index] === ".") {
      this.index += 1;

      if (!isDigit(this.source[this.index])) {
        return null;
      }

      while (isDigit(this.source[this.index])) {
        this.index += 1;
      }
    }

    if (this.source[this.index] === "e" || this.source[this.index] === "E") {
      this.index += 1;

      if (this.source[this.index] === "+" || this.source[this.index] === "-") {
        this.index += 1;
      }

      if (!isDigit(this.source[this.index])) {
        return null;
      }

      while (isDigit(this.source[this.index])) {
        this.index += 1;
      }
    }

    return { kind: "number", start, end: this.index };
  }

  private parseEscape(): string | null {
    this.index += 1;
    const char = this.source[this.index];

    if (char === undefined) {
      return null;
    }

    this.index += 1;

    switch (char) {
      case "\"":
      case "\\":
      case "/":
        return char;
      case "b":
        return "\b";
      case "f":
        return "\f";
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      case "u": {
        const hex = this.source.slice(this.index, this.index + 4);

        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          return null;
        }

        this.index += 4;
        return String.fromCharCode(Number.parseInt(hex, 16));
      }
      default:
        return null;
    }
  }

  private consumeLiteral(literal: string): boolean {
    if (!this.source.startsWith(literal, this.index)) {
      return false;
    }

    this.index += literal.length;
    return true;
  }
}

function isJsonWhitespace(char: string | undefined): boolean {
  return char === " " || char === "\n" || char === "\r" || char === "\t";
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= "0" && char <= "9";
}

function isDigitOneToNine(char: string | undefined): boolean {
  return char !== undefined && char >= "1" && char <= "9";
}
