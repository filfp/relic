export type RecordKind = string;

export type CorpusMembership = "spec" | "shared" | RecordKind;

export type DocumentFormat = "markdown" | "spec-html";

/**
 * How a canonical document ages. Specs, shared documents, and `topology.records` kinds are
 * durable; `topology.journal` kinds are journal. Both zones are canonical corpus.
 */
export type CorpusZone = "durable" | "journal";

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface KnowledgeDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  path?: string;
  href?: string;
}

export interface KnowledgeTopology {
  specs: string;
  shared: string;
  /** Durable record kinds. Normalized to an empty map when the project declares none. */
  records: Record<RecordKind, string>;
  /** Journal record kinds; present only when the project declares `topology.journal`. */
  journal?: Record<RecordKind, string>;
}

export interface FederationConfiguration {
  members: FederationMemberDeclaration[];
}

export interface FederationMemberDeclaration {
  key: string;
  declaredPath?: string;
  normalizedPath?: string;
  diagnostics: KnowledgeDiagnostic[];
}

export interface RelicProjectConfiguration {
  topology?: KnowledgeTopology;
  federation?: FederationConfiguration;
}

export interface MarkdownAstNode {
  type: string;
  text?: string;
  href?: string;
  title?: string | null;
  lang?: string;
  depth?: number;
  ordered?: boolean;
  start?: number;
  checked?: boolean;
  align?: "left" | "center" | "right";
  /** Set on "html_element" nodes produced by the safe embedded HTML vocabulary. */
  tag?: string;
  attributes?: Record<string, string>;
  children?: MarkdownAstNode[];
}

export type HtmlAstNode =
  | { type: "text"; value: string }
  | {
      type: "element";
      tag: string;
      attributes: Record<string, string>;
      children: HtmlAstNode[];
    };

export type LinkStatus =
  | "canonical"
  | "artifact"
  | "project-file"
  | "missing"
  | "external"
  | "fragment"
  | "unsafe";

export interface KnowledgeLink {
  sourcePath: string;
  href: string;
  text: string;
  fragment?: string;
  resolvedPath?: string;
  targetPath?: string;
  status: LinkStatus;
}

export interface KnowledgeBacklink {
  sourcePath: string;
  targetPath: string;
  href: string;
  text: string;
  fragment?: string;
}

export interface CanonicalDocument {
  path: string;
  format: DocumentFormat;
  memberships: CorpusMembership[];
  zone: CorpusZone;
  id?: string;
  title?: string;
  label: string;
  metadata: Record<string, unknown>;
  source: string;
  searchableText: string;
  markdownAst?: MarkdownAstNode[];
  htmlAst?: HtmlAstNode[];
  links: KnowledgeLink[];
  backlinks: KnowledgeBacklink[];
  diagnostics: KnowledgeDiagnostic[];
}

export interface KnowledgeArtifact {
  path: string;
  specificationPaths: string[];
  mediaType: "text" | "binary";
  searchableText?: string;
  diagnostics: KnowledgeDiagnostic[];
}

export interface KnowledgeProject {
  topology?: KnowledgeTopology;
  federation?: FederationConfiguration;
  documents: CanonicalDocument[];
  artifacts: KnowledgeArtifact[];
  diagnostics: KnowledgeDiagnostic[];
}

export type ProjectAddress = readonly ["root", ...string[]];

export type FederationEdgeStatus =
  | "valid"
  | "invalid"
  | "unavailable"
  | "repeated"
  | "noncanonical-alias";

export interface FederationProjectNode {
  address: ProjectAddress;
  /** Absolute realpath of the project directory. Internal; never serialized as is. */
  projectRoot: string;
  knowledge: KnowledgeProject;
}

/** A reached project's directory, relative to the selected project root. */
export interface FederatedProjectRoot {
  address: ProjectAddress;
  /** POSIX-separated path relative to the selected root's realpath; "." for the root. */
  root: string;
}

export interface FederationEdge {
  parent: ProjectAddress;
  key: string;
  declaredPath?: string;
  child?: ProjectAddress;
  status: FederationEdgeStatus;
  diagnostics: KnowledgeDiagnostic[];
}

export interface FederatedKnowledgeDiagnostic {
  project: ProjectAddress;
  edge?: { parent: ProjectAddress; key: string };
  diagnostic: KnowledgeDiagnostic;
}

export interface FederatedKnowledgeReference {
  project: ProjectAddress;
  path: string;
}

export interface FederatedKnowledgeLink {
  source: FederatedKnowledgeReference;
  href: string;
  text: string;
  fragment?: string;
  resolved?: FederatedKnowledgeReference;
  target?: FederatedKnowledgeReference;
  status: LinkStatus;
}

export interface FederatedKnowledgeBacklink {
  source: FederatedKnowledgeReference;
  target: FederatedKnowledgeReference;
  href: string;
  text: string;
  fragment?: string;
}

export interface FederatedDocument {
  project: ProjectAddress;
  document: CanonicalDocument;
  links: FederatedKnowledgeLink[];
  backlinks: FederatedKnowledgeBacklink[];
}

export interface FederatedArtifact {
  project: ProjectAddress;
  artifact: KnowledgeArtifact;
  specifications: FederatedKnowledgeReference[];
}

export interface FederatedKnowledgeProject {
  projects: FederationProjectNode[];
  edges: FederationEdge[];
  documents: FederatedDocument[];
  artifacts: FederatedArtifact[];
  diagnostics: FederatedKnowledgeDiagnostic[];
}

export type KnowledgeSearchResult =
  | {
      type: "document";
      path: string;
      label: string;
      id?: string;
      memberships: CorpusMembership[];
      zone: CorpusZone;
      metadata: Record<string, unknown>;
      links: KnowledgeLink[];
      backlinks: KnowledgeBacklink[];
      snippet: string;
      score: number;
    }
  | {
      type: "artifact";
      path: string;
      specificationPaths: string[];
      snippet: string;
      score: number;
    };

export type FederatedKnowledgeSearchResult =
  | (Omit<Extract<KnowledgeSearchResult, { type: "document" }>, "links" | "backlinks"> & {
      project: ProjectAddress;
      links: FederatedKnowledgeLink[];
      backlinks: FederatedKnowledgeBacklink[];
    })
  | (Omit<Extract<KnowledgeSearchResult, { type: "artifact" }>, "specificationPaths"> & {
      project: ProjectAddress;
      specifications: FederatedKnowledgeReference[];
    });
