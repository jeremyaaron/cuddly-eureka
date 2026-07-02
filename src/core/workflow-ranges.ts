import type { DiagnosticRange } from "./diagnostics.js";
import type { Finding } from "./findings.js";

interface SourceLine {
  text: string;
  start: number;
  end: number;
  line: number;
}

type LineMatcher = (line: SourceLine) => boolean;

const missingStepIds = new Set([
  "workflow.install-step-missing",
  "workflow.test-step-missing",
  "workflow.build-step-missing",
  "workflow.package-validation-missing"
]);

export function findWorkflowFindingRange(source: string, finding: Finding): DiagnosticRange | null {
  const lines = getSourceLines(source);

  switch (finding.id) {
    case "workflow.long-lived-npm-token":
      return findUniqueLineRange(lines, (line) => /\b(?:NPM_TOKEN|NODE_AUTH_TOKEN)\b/.test(line.text));
    case "workflow.id-token-permission-missing":
      return findUniqueLineRange(lines, (line) => /^\s*permissions\s*:/.test(line.text)) ?? findPublishCommandRange(lines);
    case "workflow.branch-push-publish":
      return findPushTriggerRange(lines);
    case "workflow.self-hosted-trusted-publishing":
      return (
        findUniqueLineRange(lines, (line) => /\bself-hosted\b/.test(line.text)) ??
        findUniqueLineRange(lines, (line) => /^\s*runs-on\s*:/.test(line.text))
      );
    case "workflow.node-version-too-old":
      return findSetupNodeRange(lines);
    case "workflow.npm-version-too-old":
      return findNpmVersionRange(lines);
    case "workflow.publish-access-missing":
    case "workflow.publish-access-mismatch":
      return findNpmPublishRange(lines);
    default:
      return missingStepIds.has(finding.id) ? findPublishCommandRange(lines) : null;
  }
}

function findPushTriggerRange(lines: readonly SourceLine[]): DiagnosticRange | null {
  return (
    findUniqueLineRange(lines, (line) => /^\s*push\s*:/.test(line.text)) ??
    findUniqueLineRange(lines, (line) => /^\s*on\s*:\s*push\s*(?:#.*)?$/.test(line.text)) ??
    findUniqueLineRange(lines, (line) => /^\s*-\s*push\s*(?:#.*)?$/.test(line.text))
  );
}

function findSetupNodeRange(lines: readonly SourceLine[]): DiagnosticRange | null {
  const setupNodeLine = findUniqueLine(lines, (line) => /\buses\s*:\s*["']?actions\/setup-node@/i.test(line.text));

  if (!setupNodeLine) {
    return null;
  }

  const nextSetupNodeLine = lines.find(
    (line) => line.line > setupNodeLine.line && /\buses\s*:\s*["']?actions\/setup-node@/i.test(line.text)
  );

  if (nextSetupNodeLine) {
    return null;
  }

  return rangeForLine(setupNodeLine);
}

function findNpmVersionRange(lines: readonly SourceLine[]): DiagnosticRange | null {
  return findUniqueLineRange(lines, (line) =>
    /\b(?:npm\s+(?:install|i)\b.*(?:^|\s)(?:-g|--global)\s+npm@|npm\s+exec\s+npm@|npx\s+npm@)/.test(
      normalizeCommandLine(line.text)
    )
  );
}

function findNpmPublishRange(lines: readonly SourceLine[]): DiagnosticRange | null {
  return findUniqueLineRange(lines, (line) => /\bnpm\s+publish\b/.test(normalizeCommandLine(line.text)));
}

function findPublishCommandRange(lines: readonly SourceLine[]): DiagnosticRange | null {
  return findUniqueLineRange(lines, (line) =>
    /\bnpm\s+publish\b|\bnpx\s+semantic-release\b/.test(normalizeCommandLine(line.text))
  );
}

function findUniqueLineRange(lines: readonly SourceLine[], matcher: LineMatcher): DiagnosticRange | null {
  const line = findUniqueLine(lines, matcher);

  return line ? rangeForLine(line) : null;
}

function findUniqueLine(lines: readonly SourceLine[], matcher: LineMatcher): SourceLine | null {
  const matches = lines.filter(matcher);

  return matches.length === 1 ? (matches[0] ?? null) : null;
}

function getSourceLines(source: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  let line = 0;

  for (let index = 0; index <= source.length; index += 1) {
    if (index < source.length && source[index] !== "\n") {
      continue;
    }

    const end = index < source.length && source[index - 1] === "\r" ? index - 1 : index;
    lines.push({
      text: source.slice(start, end),
      start,
      end,
      line
    });
    start = index + 1;
    line += 1;
  }

  return lines;
}

function rangeForLine(line: SourceLine): DiagnosticRange {
  return {
    start: {
      line: line.line,
      column: 0,
      offset: line.start
    },
    end: {
      line: line.line,
      column: line.end - line.start,
      offset: line.end
    }
  };
}

function normalizeCommandLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}
