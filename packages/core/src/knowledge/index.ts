export { parseFrontmatter } from "./frontmatter.ts";
export { parseMarkdown } from "./markdown.ts";
export { parseSpecHtml } from "./html.ts";
export {
  federatedProjectRoots,
  loadFederatedKnowledgeProject,
  resolveFederatedArtifactAuthority,
} from "./federation.ts";
export { loadKnowledgeProject } from "./read-model.ts";
export { resolveSpecAlias } from "./identity.ts";
export type { SpecAliasResolution } from "./identity.ts";
export { MAX_PROJECT_FILE_BYTES, projectFileDiagnostics } from "./citations.ts";
export type { ProjectFileList } from "./citations.ts";
export { searchFederatedKnowledge, searchKnowledge } from "./search.ts";
export {
  buildSearchFilters,
  hasStructuralFilters,
  SEARCH_FORMAT_VERSION,
  parseMetadataFilter,
  SearchFilterInputError,
} from "./filters.ts";
export type { KnowledgeSearchFilters, MetadataFilter } from "./filters.ts";
export {
  isMetadataPlainObject,
  isMetadataScalar,
  isMetadataScalarArray,
  metadataScalarString,
} from "./metadata.ts";
export type { MetadataScalar } from "./metadata.ts";
export {
  artifactView,
  documentView,
  federatedArtifactView,
  federatedDocumentView,
  federatedProjectView,
  federatedSearchView,
  projectView,
  searchView,
} from "./view.ts";

export type {
  CanonicalDocument,
  CorpusMembership,
  CorpusZone,
  DiagnosticSeverity,
  DocumentFormat,
  FederatedArtifact,
  FederatedDocument,
  FederatedKnowledgeBacklink,
  FederatedKnowledgeDiagnostic,
  FederatedKnowledgeLink,
  FederatedKnowledgeProject,
  FederatedProjectRoot,
  FederatedKnowledgeReference,
  FederatedKnowledgeSearchResult,
  FederationConfiguration,
  FederationEdge,
  FederationEdgeStatus,
  FederationMemberDeclaration,
  FederationProjectNode,
  HtmlAstNode,
  KnowledgeArtifact,
  KnowledgeBacklink,
  KnowledgeDiagnostic,
  KnowledgeLink,
  KnowledgeProject,
  KnowledgeSearchResult,
  KnowledgeTopology,
  LinkStatus,
  MarkdownAstNode,
  ProjectAddress,
  RecordKind,
  RelicProjectConfiguration,
} from "./types.ts";
export type {
  FederatedCanonicalDocument,
  FederatedKnowledgeArtifact,
  FederatedKnowledgeArtifactSummary,
  FederatedKnowledgeArtifactView,
  FederatedKnowledgeDocumentSummary,
  FederatedKnowledgeDocumentView,
  FederatedKnowledgeProjectView,
  FederationProjectSummary,
  KnowledgeArtifactSummary,
  KnowledgeArtifactView,
  KnowledgeDocumentSummary,
  KnowledgeDocumentView,
  KnowledgeProjectView,
} from "./view.ts";
export type { FederatedArtifactAuthority } from "./federation.ts";
