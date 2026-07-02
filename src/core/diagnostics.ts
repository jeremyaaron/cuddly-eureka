import type { Finding, Severity } from "./findings.js";
import type { ProjectContext } from "./context.js";
import { findJsonPathRange } from "./json-ranges.js";
import { findWorkflowFindingRange } from "./workflow-ranges.js";

export type DiagnosticSeverity = Severity;

export type DiagnosticLayer = "config" | "source" | "artifact" | "consumer" | "workflow" | "workspace";

export type DiagnosticCost = "fast" | "pack" | "smoke";

export interface DiagnosticPosition {
  line: number;
  column: number;
  offset?: number;
}

export interface DiagnosticRange {
  start: DiagnosticPosition;
  end: DiagnosticPosition;
}

export interface DiagnosticLocation {
  file: string;
  path?: string;
  range?: DiagnosticRange;
}

export interface Diagnostic {
  id: string;
  severity: DiagnosticSeverity;
  title: string;
  message: string;
  impact?: string;
  suggestion?: string;
  fixable?: boolean;
  source: "pkg-guard";
  layer: DiagnosticLayer;
  cost: DiagnosticCost;
  location?: DiagnosticLocation;
}

export interface FindingClassification {
  layer: DiagnosticLayer;
  cost: DiagnosticCost;
}

const FINDING_PREFIX_CLASSIFICATIONS: Array<[prefix: string, classification: FindingClassification]> = [
  ["config.", { layer: "config", cost: "fast" }],
  ["manifest.", { layer: "source", cost: "fast" }],
  ["package.", { layer: "source", cost: "fast" }],
  ["project.", { layer: "source", cost: "fast" }],
  ["entrypoint.", { layer: "source", cost: "fast" }],
  ["typescript.", { layer: "source", cost: "fast" }],
  ["dependencies.", { layer: "source", cost: "fast" }],
  ["lifecycle.", { layer: "source", cost: "fast" }],
  ["workflow.", { layer: "workflow", cost: "fast" }],
  ["workspace.", { layer: "workspace", cost: "fast" }],
  ["pack.", { layer: "artifact", cost: "pack" }],
  ["consumer.", { layer: "consumer", cost: "smoke" }]
];

const DEFAULT_CLASSIFICATION: FindingClassification = { layer: "source", cost: "fast" };

export function classifyFinding(finding: Pick<Finding, "id">): FindingClassification {
  return (
    FINDING_PREFIX_CLASSIFICATIONS.find(([prefix]) => finding.id.startsWith(prefix))?.[1] ?? DEFAULT_CLASSIFICATION
  );
}

export function createDiagnostic(finding: Finding, context?: ProjectContext): Diagnostic {
  const classification = classifyFinding(finding);
  const diagnostic: Diagnostic = {
    id: finding.id,
    severity: finding.severity,
    title: finding.title,
    message: finding.message,
    source: "pkg-guard",
    layer: classification.layer,
    cost: classification.cost
  };

  if (finding.impact !== undefined) {
    diagnostic.impact = finding.impact;
  }

  if (finding.suggestion !== undefined) {
    diagnostic.suggestion = finding.suggestion;
  }

  if (finding.fixable !== undefined) {
    diagnostic.fixable = finding.fixable;
  }

  if (finding.file !== undefined) {
    diagnostic.location = createDiagnosticLocation(finding, finding.file, context);
  }

  return diagnostic;
}

function createDiagnosticLocation(
  finding: Finding,
  file: string,
  context: ProjectContext | undefined
): DiagnosticLocation {
  const location: DiagnosticLocation = { file };

  if (finding.path !== undefined) {
    location.path = finding.path;
  }

  const range = findDiagnosticRange(finding, context);

  if (range) {
    location.range = range;
  }

  return location;
}

function findDiagnosticRange(finding: Finding, context: ProjectContext | undefined): DiagnosticRange | null {
  if (!context || !finding.file) {
    return null;
  }

  const findingFile = finding.file;

  if (findingFile === "package.json" && finding.path) {
    return findJsonPathRange(context.manifest.raw, finding.path)?.range ?? null;
  }

  const workflow = context.workflows.find((item) => workflowFileMatches(item.path, findingFile));

  return workflow ? findWorkflowFindingRange(workflow.raw, finding) : null;
}

export function createDiagnostics(findings: readonly Finding[], context?: ProjectContext): Diagnostic[] {
  return findings.map((finding) => createDiagnostic(finding, context));
}

function workflowFileMatches(workflowPath: string, findingFile: string): boolean {
  const normalizedWorkflowPath = workflowPath.replaceAll("\\", "/");
  const normalizedFindingFile = findingFile.replaceAll("\\", "/");

  return (
    normalizedWorkflowPath === normalizedFindingFile ||
    normalizedWorkflowPath.endsWith(`/${normalizedFindingFile}`) ||
    normalizedFindingFile.endsWith(`/${normalizedWorkflowPath}`)
  );
}
