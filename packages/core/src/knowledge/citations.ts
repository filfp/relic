import { closeSync, existsSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, resolve, sep } from "node:path";

import { compareText } from "./address.ts";
import {
  RECORD_ID_SUFFIX,
  resolveSpecAlias,
  SHARED_ID_SUFFIX_IN_TEXT,
  SPEC_ALIAS_PREFIX,
  SPEC_ALIAS_SUFFIX,
} from "./identity.ts";
import { escapeRegExp, literalIdPattern, wholeWordMatches } from "./journal.ts";
import type {
  CanonicalDocument,
  FederatedKnowledgeDiagnostic,
  FederationProjectNode,
  KnowledgeArtifact,
  KnowledgeDiagnostic,
  KnowledgeProject,
  KnowledgeTopology,
  ProjectAddress,
} from "./types.ts";

/** Project files larger than this are not read. */
export const MAX_PROJECT_FILE_BYTES = 1024 * 1024;

/** A NUL byte in this many leading bytes marks a file as binary, as Git decides. */
const BINARY_SNIFF_BYTES = 8000;

/** One project of the view the citation rules run over. */
export interface CitationProject {
  /** Stable owner label; equal values mean the same project. */
  owner: string;
  /** Absolute realpath of the project directory. */
  projectRoot: string;
  knowledge: KnowledgeProject;
}

interface JournalTarget {
  owner: string;
  document: CanonicalDocument;
}

/** What the view knows about identities, derived from its topology and documents. */
interface CitationIndex {
  journalPattern: RegExp | null;
  journalByRealPath: Map<string, JournalTarget>;
  /** Every document ID in the view, lowercased: canonical identities are case-insensitive. */
  documentIds: Set<string>;
  /** Every spec ID (folder name) in the view, for resolving `SPEC-<digits>` aliases. */
  specIds: Set<string>;
  shapePattern: RegExp | null;
  /** Uppercase prefixes, longest first, with the kind each one declares. */
  kinds: Array<{ prefix: string; kind: string }>;
  /** Absolute corpus roots of every project in the view, as declared and as resolved. */
  corpusRoots: string[];
}

/** A durable text that is not a canonical document: a spec artifact or a project file. */
interface DurableText {
  owner: string;
  projectRoot: string;
  /** Path reported in diagnostics, relative to its project. */
  path: string;
  /** Realpath of the file; relative paths in it resolve from its directory. */
  absolutePath: string;
  text: string;
}

function isInside(root: string, target: string): boolean {
  return target === root || target.startsWith(`${root}${sep}`);
}

function declaredRoots(topology: KnowledgeTopology): string[] {
  return [
    topology.specs,
    topology.shared,
    ...Object.values(topology.records),
    ...Object.values(topology.journal ?? {}),
  ];
}

function corpusRootPaths(projectRoot: string, topology: KnowledgeTopology | undefined): string[] {
  if (!topology) return [];
  const roots = new Set<string>();
  for (const path of declaredRoots(topology)) {
    const requested = resolve(projectRoot, path);
    roots.add(requested);
    try {
      roots.add(realpathSync(requested));
    } catch {
      // A missing root has no realpath; the declared form still bounds the corpus.
    }
  }
  return [...roots];
}

function suffixFor(kind: string): string {
  if (kind === "shared") return SHARED_ID_SUFFIX_IN_TEXT;
  if (kind === "spec") return SPEC_ALIAS_SUFFIX;
  return RECORD_ID_SUFFIX;
}

function buildCitationIndex(projects: readonly CitationProject[]): CitationIndex {
  const journalIds = new Set<string>();
  const journalByRealPath = new Map<string, JournalTarget>();
  const documentIds = new Set<string>();
  const specIds = new Set<string>();
  const kindByPrefix = new Map<string, string>();
  const corpusRoots: string[] = [];

  for (const project of projects) {
    const topology = project.knowledge.topology;
    if (topology) {
      kindByPrefix.set("SHARED", "shared");
      kindByPrefix.set(SPEC_ALIAS_PREFIX, "spec");
      for (const kind of [
        ...Object.keys(topology.records),
        ...Object.keys(topology.journal ?? {}),
      ]) {
        kindByPrefix.set(kind.toUpperCase(), kind);
      }
      corpusRoots.push(...corpusRootPaths(project.projectRoot, topology));
    }
    for (const document of project.knowledge.documents) {
      if (document.id) documentIds.add(document.id.toLowerCase());
      if (document.id && document.memberships.includes("spec")) specIds.add(document.id);
      if (document.zone !== "journal") continue;
      if (document.id) journalIds.add(document.id);
      journalByRealPath.set(resolve(project.projectRoot, document.path), {
        owner: project.owner,
        document,
      });
    }
  }

  const kinds = [...kindByPrefix.entries()]
    .map(([prefix, kind]) => ({ prefix, kind }))
    .sort((left, right) =>
      right.prefix.length - left.prefix.length || compareText(left.prefix, right.prefix)
    );
  // The prefix is matched exactly as Relic writes IDs, in uppercase; the suffix is the one
  // Relic accepts for the kind. Spec IDs have no prefix, so only the `SPEC-<digits>` alias
  // is matched; the bare folder name never is.
  const shapePattern = kinds.length === 0
    ? null
    : new RegExp(
      kinds.map(({ prefix, kind }) =>
        `${escapeRegExp(prefix)}-${suffixFor(kind)}`
      ).join("|"),
      "gu",
    );

  return {
    journalPattern: literalIdPattern(journalIds),
    journalByRealPath,
    documentIds,
    specIds,
    shapePattern,
    kinds,
    corpusRoots,
  };
}

function kindOf(index: CitationIndex, token: string): string {
  return index.kinds.find(({ prefix }) => token.startsWith(`${prefix}-`))?.kind ?? "record";
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

function unresolvedCitations(
  index: CitationIndex,
  path: string,
  text: string,
): KnowledgeDiagnostic[] {
  return [...wholeWordMatches(text, index.shapePattern)]
    .filter((token) => !index.documentIds.has(token.toLowerCase()))
    .filter((token) => resolveSpecAlias(token, index.specIds)?.status !== "resolved")
    .sort(compareText)
    .map((token) => {
      const alias = resolveSpecAlias(token, index.specIds);
      if (alias?.status === "ambiguous") {
        return {
          code: "unresolved-citation",
          severity: "info" as const,
          message: `${path} names ${token}, which is an ambiguous spec alias: ${alias.candidates.join(", ")} share that number.`,
          path,
        };
      }
      if (alias) {
        return {
          code: "unresolved-citation",
          severity: "info" as const,
          message: `${path} names ${token}, which has the shape of a spec alias but matches no spec.`,
          path,
        };
      }
      const kind = kindOf(index, token);
      return {
        code: "unresolved-citation",
        severity: "info" as const,
        message: `${path} names ${token}, which has the shape of ${article(kind)} ${kind} ID but matches no document.`,
        path,
      };
    });
}

/** Path-like tokens: two or more segments of characters that appear in relative paths. */
const PATH_TOKEN = /[A-Za-z0-9_.~%@+-]+(?:\/[A-Za-z0-9_.~%@+-]+)+\/?/g;
/** A token touching one of these is part of a URL, an absolute path, or an expression. */
const PATH_CONTEXT = /[A-Za-z0-9_.~%@+\-\/\\:$]/;

/**
 * Finds literal relative paths in arbitrary text. A token counts when it starts with
 * `./` or `../`, or when its last segment has a file extension; prose such as `and/or`
 * does not. Only paths that land in a corpus root matter to the callers, and a path
 * without `./` or `../` only when its first segment exists next to the file.
 */
function relativePathTokens(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.matchAll(PATH_TOKEN)) {
    const start = match.index ?? 0;
    const before = start > 0 ? text[start - 1] ?? "" : "";
    if (PATH_CONTEXT.test(before)) continue;
    // A sentence may end right after a path.
    const token = match[0].replace(/([^./])\.+$/, "$1");
    const last = token.endsWith("/") ? "" : token.slice(token.lastIndexOf("/") + 1);
    if (/^\.\.?\//.test(token) || /.\.[A-Za-z0-9]+$/.test(last)) found.add(token);
  }
  return found;
}

type PathTarget = { kind: "missing" } | { kind: "journal"; target: JournalTarget };

function resolvePathToken(
  index: CitationIndex,
  item: DurableText,
  href: string,
): PathTarget | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(href);
  } catch {
    return undefined;
  }
  const directory = dirname(item.absolutePath);
  const requested = resolve(directory, decoded);
  if (!isInside(item.projectRoot, requested)) return undefined;
  if (!index.corpusRoots.some((root) => isInside(root, requested))) return undefined;
  // A path without `./` or `../` is read as relative to the file only when its first
  // segment exists next to it; otherwise it is a path from somewhere else, such as the
  // repository root in prose, and is not this file's link.
  if (!/^\.\.?\//.test(decoded) && !existsSync(resolve(directory, decoded.split("/")[0]!))) {
    return undefined;
  }
  if (!existsSync(requested)) return { kind: "missing" };
  let real: string;
  try {
    real = realpathSync(requested);
  } catch {
    return undefined;
  }
  if (!isInside(item.projectRoot, real)) return undefined;
  const target = index.journalByRealPath.get(real);
  return target ? { kind: "journal", target } : undefined;
}

function journalTargetName(target: JournalTarget, owner: string): string {
  return target.document.id ??
    (target.owner === owner ? target.document.path : `${target.owner}/${target.document.path}`);
}

function durableTextDiagnostics(index: CitationIndex, item: DurableText): KnowledgeDiagnostic[] {
  const journal = new Map<string, KnowledgeDiagnostic>();
  const cite = (target: string) => {
    if (journal.has(target)) return;
    journal.set(target, {
      code: "durable-cites-journal",
      severity: "error",
      message: `${item.path} cites ${target}, a journal document; project files and spec artifacts are durable and cannot depend on the journal.`,
      path: item.path,
    });
  };
  for (const id of wholeWordMatches(item.text, index.journalPattern)) cite(id);

  const broken: KnowledgeDiagnostic[] = [];
  for (const href of relativePathTokens(item.text)) {
    const target = resolvePathToken(index, item, href);
    if (!target) continue;
    if (target.kind === "journal") {
      cite(journalTargetName(target.target, item.owner));
    } else {
      broken.push({
        code: "broken-link",
        severity: "warning",
        message: `Linked path does not exist: ${href}`,
        path: item.path,
        href,
      });
    }
  }

  return [
    ...[...journal.entries()].sort(([left], [right]) => compareText(left, right))
      .map(([, value]) => value),
    ...broken,
    ...unresolvedCitations(index, item.path, item.text),
  ];
}

export interface CorpusCitationDiagnostics {
  documents: Map<CanonicalDocument, KnowledgeDiagnostic[]>;
  artifacts: Map<KnowledgeArtifact, KnowledgeDiagnostic[]>;
}

/**
 * Runs the citation rules that need only the corpus over a view: every document and text
 * spec artifact is audited for unresolved citations, and text spec artifacts, which are
 * durable, may not cite the journal and report broken links into a corpus root. Journal
 * citations from documents are the journal rule's concern.
 */
export function corpusCitationDiagnostics(
  projects: readonly CitationProject[],
): CorpusCitationDiagnostics {
  const index = buildCitationIndex(projects);
  const documents = new Map<CanonicalDocument, KnowledgeDiagnostic[]>();
  const artifacts = new Map<KnowledgeArtifact, KnowledgeDiagnostic[]>();
  for (const project of projects) {
    for (const document of project.knowledge.documents) {
      const found = unresolvedCitations(index, document.path, document.source);
      if (found.length > 0) documents.set(document, found);
    }
    for (const artifact of project.knowledge.artifacts) {
      if (artifact.searchableText === undefined) continue;
      const found = durableTextDiagnostics(index, {
        owner: project.owner,
        projectRoot: project.projectRoot,
        path: artifact.path,
        absolutePath: resolve(project.projectRoot, artifact.path),
        text: artifact.searchableText,
      });
      if (found.length > 0) artifacts.set(artifact, found);
    }
  }
  return { documents, artifacts };
}

/** The files Git lists for one reached project, or none when Git could not list them. */
export interface ProjectFileList {
  project: ProjectAddress;
  /** Paths relative to the project root, as Git lists them; absent when unavailable. */
  files?: readonly string[];
}

function readProjectFile(
  projectRoot: string,
  path: string,
  excluded: readonly string[],
): { absolutePath: string; text: string } | undefined {
  if (path === "" || path.includes("\0") || isAbsolute(path)) return undefined;
  if (path.split(/[\\/]/).includes("..")) return undefined;
  const requested = resolve(projectRoot, path);
  if (!isInside(projectRoot, requested) || requested === projectRoot) return undefined;
  if (excluded.some((root) => isInside(root, requested))) return undefined;

  let real: string;
  try {
    real = realpathSync(requested);
  } catch {
    return undefined;
  }
  // Never follow a link that leaves the project or enters an excluded root.
  if (!isInside(projectRoot, real)) return undefined;
  if (excluded.some((root) => isInside(root, real))) return undefined;

  let descriptor: number | undefined;
  try {
    const stat = statSync(real);
    if (!stat.isFile() || stat.size > MAX_PROJECT_FILE_BYTES) return undefined;
    const buffer = Buffer.alloc(stat.size);
    descriptor = openSync(real, "r");
    let offset = 0;
    while (offset < buffer.length) {
      const read = readSync(descriptor, buffer, offset, buffer.length - offset, offset);
      if (read === 0) break;
      offset += read;
    }
    const content = buffer.subarray(0, offset);
    if (content.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return undefined;
    return { absolutePath: real, text: content.toString("utf8") };
  } catch {
    return undefined;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

function citationProjects(nodes: readonly FederationProjectNode[]): CitationProject[] {
  return nodes.map((node) => ({
    owner: node.address.join("/"),
    projectRoot: node.projectRoot,
    knowledge: node.knowledge,
  }));
}

/**
 * Checks the project files of every reached project against the whole view: journal
 * citations by ID or relative link, broken links into a corpus root, and unresolved
 * citations. A project's files exclude its corpus roots and the roots of the federation
 * members inside it, which are checked as their own projects. A project without a file
 * list gets one `info` diagnostic saying its files were not checked.
 *
 * Only the paths in `lists` are read; core never lists or discovers project files itself.
 */
export function projectFileDiagnostics(
  projects: readonly FederationProjectNode[],
  lists: readonly ProjectFileList[],
): FederatedKnowledgeDiagnostic[] {
  const index = buildCitationIndex(citationProjects(projects));
  const filesByProject = new Map(lists.map((list) => [list.project.join("/"), list.files]));
  const diagnostics: FederatedKnowledgeDiagnostic[] = [];

  for (const node of projects) {
    if (!node.knowledge.topology) continue;
    const owner = node.address.join("/");
    const files = filesByProject.get(owner);
    if (!files) {
      diagnostics.push({
        project: node.address,
        diagnostic: {
          code: "project-files-not-checked",
          severity: "info",
          message:
            "Project files were not checked: Git did not list them, because the project is not in a Git repository or Git is unavailable. Documents and spec artifacts were checked.",
        },
      });
      continue;
    }
    const excluded = [
      ...corpusRootPaths(node.projectRoot, node.knowledge.topology),
      ...projects
        .filter((other) => other !== node && isInside(node.projectRoot, other.projectRoot))
        .map((other) => other.projectRoot),
    ];
    for (const path of [...new Set(files)].sort(compareText)) {
      const file = readProjectFile(node.projectRoot, path, excluded);
      if (!file) continue;
      for (const diagnostic of durableTextDiagnostics(index, {
        owner,
        projectRoot: node.projectRoot,
        path,
        absolutePath: file.absolutePath,
        text: file.text,
      })) {
        diagnostics.push({ project: node.address, diagnostic });
      }
    }
  }
  return diagnostics;
}
