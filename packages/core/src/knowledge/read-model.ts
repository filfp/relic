import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import {
  basename,
  dirname,
  extname,
  relative,
  resolve,
  sep,
} from "node:path";

import {
  readRelicProjectConfiguration,
  type RelicProjectConfigurationRead,
} from "./config.ts";
import { parseSpecHtml } from "./html.ts";
import { RECORD_ID_SUFFIX, SHARED_ID_SUFFIX } from "./identity.ts";
import { corpusCitationDiagnostics } from "./citations.ts";
import { journalCitationDiagnostics } from "./journal.ts";
import { parseMarkdown } from "./markdown.ts";
import type {
  CanonicalDocument,
  CorpusMembership,
  CorpusZone,
  DocumentFormat,
  KnowledgeArtifact,
  KnowledgeDiagnostic,
  KnowledgeLink,
  KnowledgeProject,
} from "./types.ts";

const TEXT_ARTIFACT_EXTENSIONS = new Set([
  ".css",
  ".csv",
  ".graphql",
  ".htm",
  ".html",
  ".ini",
  ".js",
  ".json",
  ".jsx",
  ".log",
  ".md",
  ".mjs",
  ".properties",
  ".sh",
  ".sql",
  ".toml",
  ".ts",
  ".tsx",
  ".txt",
  ".xml",
  ".yaml",
  ".yml",
]);

const MAX_TEXT_ARTIFACT_BYTES = 2 * 1024 * 1024;

interface Candidate {
  realPath: string;
  path: string;
  formats: Set<DocumentFormat>;
  memberships: Set<CorpusMembership>;
}

interface ArtifactCandidate {
  realPath: string;
  path: string;
  specificationPaths: Set<string>;
  diagnostics: KnowledgeDiagnostic[];
}

function repoPath(projectRoot: string, absolutePath: string): string {
  return relative(projectRoot, absolutePath).split(sep).join("/");
}

function isInside(root: string, target: string): boolean {
  return target === root || target.startsWith(`${root}${sep}`);
}

function resolveExistingInside(
  projectRoot: string,
  target: string,
  diagnostics: KnowledgeDiagnostic[],
  diagnosticPath: string,
): string | null {
  try {
    const real = realpathSync(target);
    if (!isInside(projectRoot, real)) {
      diagnostics.push({
        code: "path-escape",
        severity: "error",
        message: "Resolved path escapes the repository boundary",
        path: diagnosticPath,
      });
      return null;
    }
    return real;
  } catch {
    return null;
  }
}

function walkFiles(
  root: string,
  projectRoot: string,
  diagnostics: KnowledgeDiagnostic[],
): string[] {
  const files: string[] = [];
  const visitedDirectories = new Set<string>();

  const visit = (entryPath: string) => {
    const real = resolveExistingInside(
      projectRoot,
      entryPath,
      diagnostics,
      repoPath(projectRoot, entryPath),
    );
    if (!real) return;
    let stat;
    try {
      stat = statSync(real);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      if (visitedDirectories.has(real)) return;
      visitedDirectories.add(real);
      const entries = readdirSync(real).sort((a, b) => a.localeCompare(b));
      for (const entry of entries) visit(resolve(real, entry));
      return;
    }
    if (stat.isFile()) files.push(real);
  };

  visit(root);
  return [...new Set(files)].sort((a, b) => a.localeCompare(b));
}

function addCandidate(
  candidates: Map<string, Candidate>,
  realPath: string,
  projectRoot: string,
  format: DocumentFormat,
  membership: CorpusMembership,
): void {
  const existing = candidates.get(realPath);
  if (existing) {
    existing.formats.add(format);
    existing.memberships.add(membership);
    return;
  }
  candidates.set(realPath, {
    realPath,
    path: repoPath(projectRoot, realPath),
    formats: new Set([format]),
    memberships: new Set([membership]),
  });
}

function discoverMarkdownRoot(
  rootPath: string,
  membership: CorpusMembership,
  projectRoot: string,
  candidates: Map<string, Candidate>,
  diagnostics: KnowledgeDiagnostic[],
): void {
  const requested = resolve(projectRoot, rootPath);
  if (!existsSync(requested)) return;
  const realRoot = resolveExistingInside(projectRoot, requested, diagnostics, rootPath);
  if (!realRoot || !statSync(realRoot).isDirectory()) {
    diagnostics.push({
      code: "missing-corpus-root",
      severity: "warning",
      message: `Declared ${membership} root is missing or unreadable`,
      path: rootPath,
    });
    return;
  }
  for (const file of walkFiles(realRoot, projectRoot, diagnostics)) {
    if (extname(file).toLowerCase() === ".md") {
      addCandidate(candidates, file, projectRoot, "markdown", membership);
    }
  }
}

function discoverSpecs(
  rootPath: string,
  projectRoot: string,
  candidates: Map<string, Candidate>,
  artifactCandidates: Map<string, ArtifactCandidate>,
  diagnostics: KnowledgeDiagnostic[],
): void {
  const requested = resolve(projectRoot, rootPath);
  if (!existsSync(requested)) return;
  const realRoot = resolveExistingInside(projectRoot, requested, diagnostics, rootPath);
  if (!realRoot || !statSync(realRoot).isDirectory()) {
    diagnostics.push({
      code: "missing-corpus-root",
      severity: "warning",
      message: "Declared spec root is missing or unreadable",
      path: rootPath,
    });
    return;
  }

  const entries = readdirSync(realRoot).sort((a, b) => a.localeCompare(b));
  for (const entry of entries) {
    const requestedFolder = resolve(realRoot, entry);
    const folder = resolveExistingInside(
      projectRoot,
      requestedFolder,
      diagnostics,
      repoPath(projectRoot, requestedFolder),
    );
    if (!folder || !statSync(folder).isDirectory()) continue;

    const folderPath = repoPath(projectRoot, folder);
    const indexPath = resolve(folder, "index.html");
    const realIndex = existsSync(indexPath)
      ? resolveExistingInside(projectRoot, indexPath, diagnostics, repoPath(projectRoot, indexPath))
      : null;
    if (realIndex && statSync(realIndex).isFile()) {
      addCandidate(candidates, realIndex, projectRoot, "spec-html", "spec");
    } else {
      diagnostics.push({
        code: "missing-spec-index",
        severity: "warning",
        message: "Specification folder has no canonical index.html",
        path: folderPath,
      });
    }

    for (const file of walkFiles(folder, projectRoot, diagnostics)) {
      if (realIndex && file === realIndex) continue;
      const artifact = artifactCandidates.get(file);
      if (artifact) {
        artifact.specificationPaths.add(
          realIndex ? repoPath(projectRoot, realIndex) : folderPath,
        );
      } else {
        artifactCandidates.set(file, {
          realPath: file,
          path: repoPath(projectRoot, file),
          specificationPaths: new Set([
            realIndex ? repoPath(projectRoot, realIndex) : folderPath,
          ]),
          diagnostics: [],
        });
      }
    }
  }
}

function sortedMemberships(values: Set<CorpusMembership>): CorpusMembership[] {
  const rank = (membership: CorpusMembership) =>
    membership === "spec" ? 0 : membership === "shared" ? 1 : 2;
  return [...values].sort((left, right) =>
    rank(left) - rank(right) || left.localeCompare(right)
  );
}

/**
 * A document belongs to the journal when any of its memberships is a journal kind. Only
 * overlapping topology roots can give one file both a durable and a journal membership.
 */
function documentZone(
  memberships: CorpusMembership[],
  journalKinds: ReadonlySet<string>,
): CorpusZone {
  return memberships.some((membership) => journalKinds.has(membership))
    ? "journal"
    : "durable";
}

function expectedId(memberships: CorpusMembership[], id: string): boolean {
  return memberships.some((membership) => {
    if (membership === "spec") return /^\d{3,}-[a-z0-9][a-z0-9-]*$/i.test(id);
    if (membership === "shared") return new RegExp(`^SHARED-${SHARED_ID_SUFFIX}$`, "i").test(id);
    return new RegExp(`^${membership}-${RECORD_ID_SUFFIX}$`, "i").test(id);
  });
}

function displayLabel(
  metadata: Record<string, unknown>,
  title: string | undefined,
  id: string | undefined,
  path: string,
): string {
  if (typeof metadata.title === "string" && metadata.title.trim() !== "") {
    return metadata.title.trim();
  }
  return title?.trim() || id || basename(path);
}

function readArtifact(candidate: ArtifactCandidate): KnowledgeArtifact {
  const diagnostics = [...candidate.diagnostics];
  const stat = statSync(candidate.realPath);
  const extension = extname(candidate.realPath).toLowerCase();
  if (!TEXT_ARTIFACT_EXTENSIONS.has(extension)) {
    return {
      path: candidate.path,
      specificationPaths: [...candidate.specificationPaths].sort(),
      mediaType: "binary",
      diagnostics,
    };
  }
  if (stat.size > MAX_TEXT_ARTIFACT_BYTES) {
    diagnostics.push({
      code: "artifact-too-large",
      severity: "warning",
      message: "Text artifact exceeds the search extraction limit",
      path: candidate.path,
    });
    return {
      path: candidate.path,
      specificationPaths: [...candidate.specificationPaths].sort(),
      mediaType: "text",
      diagnostics,
    };
  }
  const content = readFileSync(candidate.realPath);
  if (content.includes(0)) {
    return {
      path: candidate.path,
      specificationPaths: [...candidate.specificationPaths].sort(),
      mediaType: "binary",
      diagnostics,
    };
  }
  return {
    path: candidate.path,
    specificationPaths: [...candidate.specificationPaths].sort(),
    mediaType: "text",
    searchableText: content.toString("utf8"),
    diagnostics,
  };
}

function splitHref(href: string): { path: string; fragment?: string } {
  const hash = href.indexOf("#");
  const beforeHash = hash >= 0 ? href.slice(0, hash) : href;
  const fragment = hash >= 0 ? href.slice(hash + 1) : undefined;
  const query = beforeHash.indexOf("?");
  return {
    path: query >= 0 ? beforeHash.slice(0, query) : beforeHash,
    ...(fragment !== undefined && { fragment }),
  };
}

function resolveLink(
  sourcePath: string,
  sourceRealPath: string,
  href: string,
  text: string,
  projectRoot: string,
  canonicalByRealPath: Map<string, string>,
  artifactByRealPath: Map<string, string>,
): KnowledgeLink {
  if (/^https?:\/\//i.test(href)) {
    return { sourcePath, href, text, status: "external" };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//") || href.startsWith("/")) {
    return { sourcePath, href, text, status: "unsafe" };
  }

  const parts = splitHref(href);
  if (parts.path === "") {
    return {
      sourcePath,
      href,
      text,
      status: "fragment",
      ...(parts.fragment !== undefined && { fragment: parts.fragment }),
    };
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parts.path);
  } catch {
    return { sourcePath, href, text, status: "unsafe" };
  }
  const requested = resolve(dirname(sourceRealPath), decodedPath);
  if (!isInside(projectRoot, requested)) {
    return { sourcePath, href, text, status: "unsafe" };
  }
  if (!existsSync(requested)) {
    return {
      sourcePath,
      href,
      text,
      status: "missing",
      resolvedPath: repoPath(projectRoot, requested),
      ...(parts.fragment !== undefined && { fragment: parts.fragment }),
    };
  }

  let real: string;
  try {
    real = realpathSync(requested);
  } catch {
    return { sourcePath, href, text, status: "missing" };
  }
  if (!isInside(projectRoot, real)) {
    return { sourcePath, href, text, status: "unsafe" };
  }

  const resolvedPath = repoPath(projectRoot, real);
  const canonical = canonicalByRealPath.get(real);
  if (canonical) {
    if (canonical === sourcePath) {
      return {
        sourcePath,
        href,
        text,
        status: "fragment",
        resolvedPath,
        ...(parts.fragment !== undefined && { fragment: parts.fragment }),
      };
    }
    return {
      sourcePath,
      href,
      text,
      status: "canonical",
      resolvedPath,
      targetPath: canonical,
      ...(parts.fragment !== undefined && { fragment: parts.fragment }),
    };
  }
  const artifact = artifactByRealPath.get(real);
  return {
    sourcePath,
    href,
    text,
    status: artifact ? "artifact" : "project-file",
    resolvedPath,
    ...(parts.fragment !== undefined && { fragment: parts.fragment }),
  };
}

export function loadKnowledgeProjectFromConfiguration(
  read: RelicProjectConfigurationRead,
): KnowledgeProject {
  const diagnostics = [...read.diagnostics];
  const projectRoot = read.projectRoot;
  const configuration = read.configuration;
  if (!projectRoot || !configuration) {
    return { documents: [], artifacts: [], diagnostics };
  }
  const topology = configuration?.topology;
  const federation = configuration?.federation;

  const candidates = new Map<string, Candidate>();
  const artifactCandidates = new Map<string, ArtifactCandidate>();

  if (topology) {
    discoverSpecs(topology.specs, projectRoot, candidates, artifactCandidates, diagnostics);
    discoverMarkdownRoot(topology.shared, "shared", projectRoot, candidates, diagnostics);
    for (const [kind, path] of Object.entries(topology.records)) {
      discoverMarkdownRoot(path, kind, projectRoot, candidates, diagnostics);
    }
    for (const [kind, path] of Object.entries(topology.journal ?? {})) {
      discoverMarkdownRoot(path, kind, projectRoot, candidates, diagnostics);
    }
  }
  const journalKinds = new Set(Object.keys(topology?.journal ?? {}));

  for (const realPath of candidates.keys()) artifactCandidates.delete(realPath);

  const parsedLinks = new Map<string, Array<{ href: string; text: string }>>();
  const documents: CanonicalDocument[] = [...candidates.values()]
    .sort((left, right) => left.path.localeCompare(right.path))
    .map((candidate) => {
      const memberships = sortedMemberships(candidate.memberships);
      const zone = documentZone(memberships, journalKinds);
      const source = readFileSync(candidate.realPath, "utf8");
      const documentDiagnostics: KnowledgeDiagnostic[] = [];
      if (candidate.formats.size > 1) {
        documentDiagnostics.push({
          code: "ambiguous-document-format",
          severity: "error",
          message: "Overlapping topology assigned multiple canonical grammars",
          path: candidate.path,
        });
      }
      const format = candidate.formats.has("spec-html") ? "spec-html" : "markdown";

      if (format === "spec-html") {
        const parsed = parseSpecHtml(source, candidate.path);
        documentDiagnostics.push(...parsed.diagnostics);
        const folderId = basename(dirname(candidate.path));
        if (parsed.id && folderId.toLowerCase() !== parsed.id.toLowerCase()) {
          documentDiagnostics.push({
            code: "spec-folder-id-mismatch",
            severity: "warning",
            message: `Spec folder "${folderId}" does not match relic-body id "${parsed.id}"`,
            path: candidate.path,
          });
        }
        if (parsed.id && !expectedId(memberships, parsed.id)) {
          documentDiagnostics.push({
            code: "invalid-document-id",
            severity: "warning",
            message: `ID "${parsed.id}" does not match its canonical corpus`,
            path: candidate.path,
          });
        }
        parsedLinks.set(candidate.path, parsed.links);
        return {
          path: candidate.path,
          format,
          memberships,
          zone,
          ...(parsed.id !== undefined && { id: parsed.id }),
          ...(parsed.title !== undefined && { title: parsed.title }),
          label: displayLabel(parsed.metadata, parsed.title, parsed.id, candidate.path),
          metadata: parsed.metadata,
          source,
          searchableText: parsed.searchableText,
          htmlAst: parsed.ast,
          links: [],
          backlinks: [],
          diagnostics: documentDiagnostics,
        };
      }

      const parsed = parseMarkdown(source, candidate.path);
      documentDiagnostics.push(...parsed.diagnostics);
      const rawId = parsed.metadata.id;
      const id = typeof rawId === "string" && rawId.trim() !== "" ? rawId.trim() : undefined;
      if (!id) {
        documentDiagnostics.push({
          code: "missing-document-id",
          severity: "error",
          message: "Canonical Relic Markdown requires a non-empty frontmatter id",
          path: candidate.path,
        });
      } else if (!expectedId(memberships, id)) {
        documentDiagnostics.push({
          code: "invalid-document-id",
          severity: "warning",
          message: `ID "${id}" does not match its canonical corpus`,
          path: candidate.path,
        });
      }
      parsedLinks.set(candidate.path, parsed.links);
      return {
        path: candidate.path,
        format,
        memberships,
        zone,
        ...(id !== undefined && { id }),
        ...(parsed.title !== undefined && { title: parsed.title }),
        label: displayLabel(parsed.metadata, parsed.title, id, candidate.path),
        metadata: parsed.metadata,
        source,
        searchableText: parsed.searchableText,
        markdownAst: parsed.ast,
        links: [],
        backlinks: [],
        diagnostics: documentDiagnostics,
      };
    });

  const artifacts = [...artifactCandidates.values()]
    .sort((left, right) => left.path.localeCompare(right.path))
    .map(readArtifact);
  const canonicalByRealPath = new Map(
    [...candidates.values()].map((candidate) => [candidate.realPath, candidate.path]),
  );
  const artifactByRealPath = new Map(
    [...artifactCandidates.values()].map((candidate) => [candidate.realPath, candidate.path]),
  );
  const realByDocumentPath = new Map(
    [...candidates.values()].map((candidate) => [candidate.path, candidate.realPath]),
  );

  const documentByPath = new Map(documents.map((document) => [document.path, document]));
  for (const document of documents) {
    const sourceRealPath = realByDocumentPath.get(document.path)!;
    document.links = (parsedLinks.get(document.path) ?? []).map((link) =>
      resolveLink(
        document.path,
        sourceRealPath,
        link.href,
        link.text,
        projectRoot,
        canonicalByRealPath,
        artifactByRealPath,
      )
    );
    for (const link of document.links) {
      if (link.status === "missing" || link.status === "unsafe") {
        document.diagnostics.push({
          code: link.status === "missing" ? "broken-link" : "unsafe-link",
          severity: "warning",
          message: link.status === "missing"
            ? `Linked path does not exist: ${link.href}`
            : `Link is not a safe repository-relative or HTTP(S) reference: ${link.href}`,
          path: document.path,
          href: link.href,
        });
      }
    }
  }

  const backlinkKeys = new Set<string>();
  for (const source of documents) {
    for (const link of source.links) {
      if (link.status !== "canonical" || !link.targetPath) continue;
      const key = `${source.path}\0${link.targetPath}`;
      if (backlinkKeys.has(key)) continue;
      backlinkKeys.add(key);
      documentByPath.get(link.targetPath)?.backlinks.push({
        sourcePath: source.path,
        targetPath: link.targetPath,
        href: link.href,
        text: link.text,
        ...(link.fragment !== undefined && { fragment: link.fragment }),
      });
    }
  }

  const documentsById = new Map<string, CanonicalDocument[]>();
  for (const document of documents) {
    if (!document.id) continue;
    const key = document.id.toLowerCase();
    const group = documentsById.get(key) ?? [];
    group.push(document);
    documentsById.set(key, group);
  }
  for (const group of documentsById.values()) {
    if (group.length < 2) continue;
    for (const document of group) {
      document.diagnostics.push({
        code: "duplicate-document-id",
        severity: "warning",
        message: `ID "${document.id}" is also used by ${group
          .filter((candidate) => candidate !== document)
          .map((candidate) => candidate.path)
          .join(", ")}`,
        path: document.path,
      });
    }
  }

  for (const document of documents) {
    const hasCanonicalLink = document.links.some((link) => link.status === "canonical");
    if (!hasCanonicalLink && document.backlinks.length === 0) {
      document.diagnostics.push({
        code: "orphan-document",
        severity: "info",
        message: "Canonical document has no incoming or outgoing knowledge links",
        path: document.path,
      });
    }
  }

  diagnostics.push(
    ...documents.flatMap((document) => document.diagnostics),
    ...artifacts.flatMap((artifact) => artifact.diagnostics),
  );
  return {
    ...(topology !== undefined && { topology }),
    ...(federation !== undefined && { federation }),
    documents,
    artifacts,
    diagnostics,
  };
}

/**
 * Appends rule diagnostics to their documents and to the project diagnostics that
 * aggregate them.
 */
export function appendDocumentDiagnostics(
  project: KnowledgeProject,
  additions: ReadonlyMap<CanonicalDocument, KnowledgeDiagnostic[]>,
): void {
  for (const document of project.documents) {
    const diagnostics = additions.get(document);
    if (!diagnostics) continue;
    document.diagnostics.push(...diagnostics);
    project.diagnostics.push(...diagnostics);
  }
}

/**
 * Appends rule diagnostics to their artifacts and to the project diagnostics that
 * aggregate them.
 */
export function appendArtifactDiagnostics(
  project: KnowledgeProject,
  additions: ReadonlyMap<KnowledgeArtifact, KnowledgeDiagnostic[]>,
): void {
  for (const artifact of project.artifacts) {
    const diagnostics = additions.get(artifact);
    if (!diagnostics) continue;
    artifact.diagnostics.push(...diagnostics);
    project.diagnostics.push(...diagnostics);
  }
}

/** Loads one project alone; journal citations are checked within that project. */
export function loadKnowledgeProject(projectPath: string): KnowledgeProject {
  const read = readRelicProjectConfiguration(projectPath);
  const project = loadKnowledgeProjectFromConfiguration(read);
  const byPath = new Map(project.documents.map((document) => [document.path, document]));
  appendDocumentDiagnostics(
    project,
    journalCitationDiagnostics(project.documents.map((document) => ({
      document,
      owner: "root",
      linkTargets: document.links.flatMap((link) => {
        const target = link.status === "canonical" && link.targetPath
          ? byPath.get(link.targetPath)
          : undefined;
        return target ? [{ document: target, owner: "root" }] : [];
      }),
    }))),
  );
  if (read.projectRoot) {
    const citations = corpusCitationDiagnostics([
      { owner: "root", projectRoot: read.projectRoot, knowledge: project },
    ]);
    appendDocumentDiagnostics(project, citations.documents);
    appendArtifactDiagnostics(project, citations.artifacts);
  }
  return project;
}
