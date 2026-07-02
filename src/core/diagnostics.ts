import type { Finding, Severity } from "./findings.js";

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

export function createDiagnostic(finding: Finding): Diagnostic {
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
    diagnostic.location = { file: finding.file };

    if (finding.path !== undefined) {
      diagnostic.location.path = finding.path;
    }
  }

  return diagnostic;
}

export function createDiagnostics(findings: readonly Finding[]): Diagnostic[] {
  return findings.map((finding) => createDiagnostic(finding));
}
