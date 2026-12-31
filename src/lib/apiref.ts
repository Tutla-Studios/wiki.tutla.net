// ─── API reference ───────────────────────────────────────────────────────────
// A project can publish an API reference next to its docs. It is declared in
// the project's sidebar.json (local or synced from GitHub) under the reserved
// "api" key, or found automatically as an api.json at the docs root:
//
//   "api": "reference/"                        a folder of Markdown or JSON files
//   "api": ["reference/java/", "api.json"]     several sources
//   "api": { "name": "Tums API", "source": "reference/", "description": "…" }
//
// Every Markdown file is one group (its title is the group's name) and every
// ### heading in it is one entry (## headings are sections inside the group,
// or the entries themselves when a file has no ###). A JSON file holds groups
// and entries directly. See /tutla_wiki/features/api-reference.
//
// The reference gets its own section at /<project>/api-reference with its own
// search. Its pages stay out of the main search, which lists only one
// "<Name> API Reference" entry per project, and the files it is built from
// stop being ordinary pages (their old URLs redirect into the section).
import fs from "fs"
import path from "path"
import matter from "gray-matter"
import { containedPath, isSafeSlug } from "./security"
import type { DocNode, SidebarConfig } from "./docs"
import { loadSidebarConfig } from "./docs"
import {
  getProjectSidebar,
  findMountsForProject,
  getMountPages,
  getMountSidebarRaw,
  fetchMountFile,
  rewriteLinks,
  findRemotePage,
  loadRemoteContent,
  remoteTitle,
  type GithubMount,
} from "./github"
import { createSlugger, slugifyHeading } from "./nav"

const CONTENT_ROOT = path.join(process.cwd(), "content")
export const API_SEGMENT = "api-reference"

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ApiParam {
  name: string
  type?: string
  required?: boolean
  description?: string
  default?: string
  options?: string[]
  /** "query", "body", "path", "header", "argument"… whatever the source calls it. */
  in?: string
}

export interface ApiExample {
  title?: string
  language?: string
  code: string
}

export interface ApiItem {
  id: string
  name: string
  kind?: string
  signature?: string
  method?: string
  path?: string
  summary: string
  /** Markdown body, without the heading. */
  description: string
  section?: string
  params: ApiParam[]
  returns?: string
  /** Bold "**Label:** value" lines from Markdown, or extra keys from JSON. */
  fields: Record<string, string>
  examples: ApiExample[]
  deprecated?: string | boolean
  since?: string
  tags: string[]
  /** The id the heading gets on the group page. */
  anchor: string
  /** The entry as Markdown, for its own page: the body for Markdown sources, a generated one for JSON. */
  markdown?: string
  /** A row of a table (like one command in a commands table), not a heading of its own. */
  fromTable?: boolean
  url: string
  groupId: string
}

export interface ApiGroup {
  id: string
  name: string
  summary: string
  /** Markdown shown above the entries. */
  intro: string
  /** The folder a Markdown file sat in, e.g. "java" for reference/java/*.md. */
  section?: string
  items: ApiItem[]
  url: string
  editUrl?: string
  /** The whole Markdown file for Markdown groups, rendered as the group page. */
  markdown?: string
  /** The heading level entries use in `markdown` (2 or 3). */
  itemLevel?: number
  /** The page this file used to be, which now redirects here. */
  oldSlug?: string
  /** A subfolder's index.md, shown first in its section. */
  sectionIndex?: boolean
}

export interface ApiReference {
  project: string
  projectTitle: string
  name: string
  title: string
  description: string
  /** Markdown of a source folder's index.md, shown on the landing page. */
  overview: string
  version?: string
  baseUrl?: string
  language?: string
  groups: ApiGroup[]
  url: string
  /** Old page slugs (lowercase) that are now part of the reference. */
  oldSlugs: string[]
  /** Old slug prefixes, for files that no longer exist under a source folder. */
  oldPrefixes: string[]
}

interface RawApiConfig {
  name?: string
  description?: string
  version?: string
  baseUrl?: string
  language?: string
  sources: string[]
}

// ─── Config ──────────────────────────────────────────────────────────────────

export function parseApiConfig(raw: unknown): RawApiConfig | null {
  if (typeof raw === "string") return raw.trim() ? { sources: [raw.trim()] } : null
  if (Array.isArray(raw)) {
    const sources = raw.filter((s): s is string => typeof s === "string" && s.trim() !== "").map((s) => s.trim())
    return sources.length ? { sources } : null
  }
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>
    const src = o.source ?? o.sources
    const sources = typeof src === "string" ? [src] : Array.isArray(src) ? src.filter((s): s is string => typeof s === "string") : []
    if (!sources.length) return null
    const str = (k: string) => (typeof o[k] === "string" ? String(o[k]) : undefined)
    return {
      sources: sources.map((s) => s.trim()).filter(Boolean),
      name: str("name"),
      description: str("description"),
      version: str("version"),
      baseUrl: str("baseUrl"),
      language: str("language"),
    }
  }
  return null
}

// A source file, local or synced, with its path relative to the docs root.
interface SourceFile {
  rel: string
  oldSlug: string
  editUrl: string
  read: () => Promise<string | null>
}

interface SourceRoot {
  config: RawApiConfig
  files: SourceFile[]
  /** For each source, the old URL prefix of a folder source or the slug of a file. */
  prefixes: string[]
}

function cleanSource(s: string): string {
  return s.replace(/^\.?\/+/, "").replace(/\\/g, "/")
}

function slugFor(base: string[], rel: string): string {
  const segs = rel.replace(/\.(md|mdx|json)$/i, "").split("/")
  if (/^(index|readme)$/i.test(segs[segs.length - 1])) segs.pop()
  return "/" + [...base, ...segs].join("/")
}

function localRoot(project: string, raw: unknown): SourceRoot | null {
  const dir = containedPath(CONTENT_ROOT, project)
  if (!dir || !fs.existsSync(dir)) return null
  let config = parseApiConfig(raw)
  if (!config && fs.existsSync(path.join(dir, "api.json"))) config = { sources: ["api.json"] }
  if (!config) return null

  const files: SourceFile[] = []
  const prefixes: string[] = []
  for (const source of config.sources.map(cleanSource)) {
    const full = containedPath(dir, source)
    if (!full || !fs.existsSync(full)) continue
    prefixes.push(slugFor([project], source.replace(/\/+$/, "")).toLowerCase())
    const add = (file: string) => {
      const rel = path.relative(dir, file).replace(/\\/g, "/")
      files.push({
        rel,
        oldSlug: slugFor([project], rel),
        editUrl: `https://github.com/Tutla-Studios/wiki.tutla.net/edit/main/content/${project}/${rel}`,
        read: async () => fs.readFileSync(file, "utf8"),
      })
    }
    const walk = (d: string, depth: number) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name.startsWith(".")) continue
        const p = path.join(d, e.name)
        if (e.isDirectory() && depth < 3) walk(p, depth + 1)
        else if (e.isFile() && /\.(md|json)$/i.test(e.name)) add(p)
      }
    }
    if (fs.statSync(full).isDirectory()) walk(full, 0)
    else if (/\.(md|json)$/i.test(full)) add(full)
  }
  return { config, files, prefixes }
}

async function remoteRoot(mount: GithubMount, raw: unknown): Promise<SourceRoot | null> {
  const pages = await getMountPages(mount)
  let config = parseApiConfig(raw)
  if (!config && pages.some((p) => p.relPath.toLowerCase() === "api.json")) config = { sources: ["api.json"] }
  if (!config) return null

  const files: SourceFile[] = []
  const prefixes: string[] = []
  const { owner, repo, ref } = mount
  for (const source of config.sources.map(cleanSource)) {
    const isFolder = source.endsWith("/") || !/\.(md|json)$/i.test(source)
    const folder = source.replace(/\/+$/, "")
    prefixes.push(slugFor(mount.parts, folder).toLowerCase())
    for (const p of pages) {
      const inside = isFolder ? p.relPath.toLowerCase().startsWith(folder.toLowerCase() + "/") : p.relPath.toLowerCase() === folder.toLowerCase()
      if (!inside || !/\.(md|json)$/i.test(p.relPath)) continue
      files.push({
        rel: p.relPath,
        oldSlug: p.slug,
        editUrl: `https://github.com/${owner}/${repo}/${ref === "HEAD" ? "blob" : "edit"}/${ref}/${p.repoPath}`,
        // Relative links such as ../guide/kits.md point at repository files: turn them into wiki URLs,
        // as synced pages do, or the reference links to paths like /pvp-plus/guide/kits.md that 404.
        read: async () => {
          const text = await fetchMountFile(mount, p.repoPath)
          return text === null || !/\.md$/i.test(p.relPath) ? text : rewriteLinks(text, p, pages)
        },
      })
    }
  }
  return { config, files, prefixes }
}

/** Where a project's API reference comes from: its local sidebar.json first, then synced ones. */
async function findSourceRoot(project: string): Promise<SourceRoot | null> {
  if (!isSafeSlug([project])) return null
  const local = loadSidebarConfig(project)
  if (local?.api !== undefined || fs.existsSync(path.join(CONTENT_ROOT, project, "api.json"))) {
    const r = localRoot(project, local?.api)
    if (r) return r
  }
  const mounts = [...findMountsForProject(project)].sort((a, b) => a.parts.length - b.parts.length)
  for (const mount of mounts) {
    const raw = await getMountSidebarRaw(mount)
    const r = await remoteRoot(mount, raw?.api)
    if (r) return r
  }
  return null
}

// ─── Markdown parsing ────────────────────────────────────────────────────────

const GENERATED_MARKER = /^\s*<!--[\s\S]*?-->\s*/

interface Heading {
  level: number
  text: string
  line: number
}

function scanHeadings(lines: string[]): Heading[] {
  const out: Heading[] = []
  let fence: string | null = null
  lines.forEach((line, i) => {
    const f = line.match(/^\s*(`{3,}|~{3,})/)
    if (f) {
      if (!fence) fence = f[1][0].repeat(f[1].length)
      else if (line.trim().startsWith(fence)) fence = null
      return
    }
    if (fence) return
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (m) out.push({ level: m[1].length, text: m[2], line: i })
  })
  return out
}

/** Plain text of a heading as rehype-slug sees it (inline code kept, marks dropped). */
function headingText(md: string): string {
  return md
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .trim()
}

const makeSlugger = createSlugger

const HTTP_RE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)/i
const JAVA_MODIFIERS = /\b(public|protected|private|static|final|abstract|default|synchronized|native|sealed)\b/

function describeHeading(raw: string, groupName: string): Pick<ApiItem, "name" | "kind" | "signature" | "method" | "path"> {
  const trimmed = raw.trim()
  const wholeCode = trimmed.match(/^`([^`]+)`$/)
  const text = headingText(trimmed)
  const signature = wholeCode ? wholeCode[1].trim() : undefined

  const http = text.match(HTTP_RE)
  if (http) return { name: `${http[1].toUpperCase()} ${http[2]}`, kind: "endpoint", signature, method: http[1].toUpperCase(), path: http[2] }

  if (signature) {
    if (signature.startsWith("/")) return { name: signature.split(/\s+/).filter((w) => !/^[<[]/.test(w)).join(" "), kind: "command", signature }
    const call = signature.match(/([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/)
    if (call) {
      const isCtor = call[1] === groupName.replace(/\s*\(.*\)$/, "")
      return { name: call[1], kind: isCtor ? "constructor" : "method", signature }
    }
    if (JAVA_MODIFIERS.test(signature) || /^\S+\s+\S+$/.test(signature)) {
      const words = signature.replace(/\s*=.*$/, "").split(/\s+/)
      const name = words[words.length - 1]
      if (/\b(class|interface|enum|record)\b/.test(signature)) return { name, kind: "type", signature }
      return { name, kind: "field", signature }
    }
    return { name: signature, signature }
  }
  return { name: text }
}

const LABEL_RE = /^\*\*([^*:]{1,40}):\*\*\s*(.*)$/
const PARAM_RE = /^\s*[-*]\s+`([^`]+)`\s*(?:\(([^)]*)\))?\s*(?:[-–—:]\s*(.*))?$/

function parseParams(body: string): ApiParam[] {
  const params: ApiParam[] = []
  let where: string | undefined
  for (const line of body.split("\n")) {
    const head = line.match(/^\*\*([^*]{1,40})\*\*\s*$/) || line.match(/^#{4,6}\s+(.+)$/)
    if (head) {
      const label = head[1].toLowerCase()
      where = /query/.test(label) ? "query" : /body/.test(label) ? "body" : /header/.test(label) ? "header" : /path/.test(label) ? "path" : /param|argument|option/.test(label) ? "argument" : undefined
      continue
    }
    if (!where) continue
    const m = line.match(PARAM_RE)
    if (!m) {
      if (line.trim() && !/^\s/.test(line)) where = undefined
      continue
    }
    const info = (m[2] ?? "").split(",").map((s) => s.trim()).filter(Boolean)
    const required = info.includes("required")
    let type = info.filter((s) => s !== "required" && s !== "optional").join(", ") || undefined
    let options: string[] | undefined
    const oneOf = type?.match(/^one of\s+(.*)$/)
    if (oneOf) {
      options = [...oneOf[1].matchAll(/`([^`]*)`/g)].map((x) => x[1])
      type = "enum"
    }
    params.push({ name: m[1], type, required, description: m[3]?.trim(), options, in: where })
  }
  return params
}

function firstParagraph(body: string): string {
  const blocks = body.split(/\n\s*\n/)
  for (const b of blocks) {
    const t = b.trim()
    if (!t || /^(```|~~~|\||#|<|>|- |\* |\d+\. )/.test(t) || LABEL_RE.test(t.split("\n")[0])) continue
    return stripMd(t)
  }
  return ""
}

export function stripMd(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function parseExamples(body: string): ApiExample[] {
  return [...body.matchAll(/(?:^|\n)(`{3,}|~{3,})([\w+-]*)[^\n]*\n([\s\S]*?)\n\1/g)].map((m) => ({
    language: m[2] || undefined,
    code: m[3],
  }))
}

function fieldsOf(body: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of body.split("\n")) {
    const m = line.match(LABEL_RE)
    if (m && m[2]) out[m[1].trim().toLowerCase()] = stripMd(m[2])
  }
  return out
}

function parseMarkdownGroup(text: string, file: SourceFile, project: string, sectionHint?: string): ApiGroup | null {
  const { data, content: raw } = matter(text)
  const content = raw.replace(GENERATED_MARKER, "")
  const lines = content.split("\n")
  const headings = scanHeadings(lines)
  const stem = file.rel.split("/").pop()!.replace(/\.md$/i, "")
  const name = String(data.title ?? (headingText(headings.find((h) => h.level === 1)?.text ?? "") || stem))
  const id = slugifyHeading(stem) || "group"
  const url = `/${project}/${API_SEGMENT}/${id}`

  const itemLevel = headings.some((h) => h.level === 3) ? 3 : 2
  const slug = makeSlugger()
  const used = new Map<string, number>()
  const items: ApiItem[] = []
  let section: string | undefined
  let introEnd = lines.length

  headings.forEach((h, i) => {
    const anchor = slug(headingText(h.text))
    if (h.level < itemLevel) {
      if (h.level >= 2) section = headingText(h.text)
      if (items.length === 0 && h.level >= 2) introEnd = Math.min(introEnd, h.line)
      return
    }
    if (h.level > itemLevel) return
    if (items.length === 0) introEnd = Math.min(introEnd, h.line)
    const next = headings.slice(i + 1).find((x) => x.level <= itemLevel)
    const body = lines.slice(h.line + 1, next ? next.line : lines.length).join("\n").trim()
    const d = describeHeading(h.text, name)
    const baseId = slugifyHeading(d.name.replace(/[/{}]+/g, " ")) || anchor || "entry"
    const n = used.get(baseId) ?? 0
    used.set(baseId, n + 1)
    const itemId = n === 0 ? baseId : `${baseId}-${n + 1}`
    const fields = fieldsOf(body)
    items.push({
      ...d,
      id: itemId,
      anchor,
      summary: firstParagraph(body),
      description: body,
      section,
      params: parseParams(body),
      returns: fields.returns,
      fields,
      examples: parseExamples(body),
      deprecated: fields.deprecated,
      since: fields.since,
      tags: [],
      url: `${url}/${itemId}`,
      groupId: id,
    })
  })

  items.push(...tableRows(lines, headings, items, name, url, id))
  const kind = kindFromGroup(name)
  if (kind) for (const it of items) it.kind ??= kind

  const intro = lines.slice(0, introEnd).join("\n").replace(/^#\s+.*$/m, "").trim()
  return {
    id,
    name,
    summary: String(data.summary ?? firstParagraph(intro)),
    intro,
    section: sectionHint,
    items,
    url,
    editUrl: file.editUrl,
    markdown: content,
    itemLevel,
    oldSlug: file.oldSlug,
  }
}


/** "Effects" -> "effect", "Properties" -> "property"; only for one-word group names. */
function kindFromGroup(name: string): string | undefined {
  const w = name.trim().toLowerCase()
  if (!/^[a-z]+$/.test(w) || w.length < 4) return undefined
  if (["overview", "reference", "basics", "members", "configuration", "settings"].includes(w)) return undefined
  if (w.endsWith("ies")) return w.slice(0, -3) + "y"
  if (w.endsWith("sses")) return w.slice(0, -2)
  if (w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1)
  return undefined
}

const ROW_RE = /^\s*\|(.*)\|\s*$/

function cells(row: string): string[] {
  const m = row.match(ROW_RE)
  if (!m) return []
  return m[1].split(/(?<!\\)\|/).map((c) => c.trim())
}

/**
 * Rows of tables whose first cell is code, such as one command or one
 * permission, become entries too, so the reference's search finds them.
 * They link to the heading above their table.
 */
function tableRows(lines: string[], headings: Heading[], items: ApiItem[], groupName: string, groupUrl: string, groupId: string): ApiItem[] {
  const slug = makeSlugger()
  const anchorAt = new Map<number, string>()
  for (const h of headings) anchorAt.set(h.line, slug(headingText(h.text)))
  const taken = new Set(items.map((i) => i.id))
  const out: ApiItem[] = []
  let anchor = ""
  let section: string | undefined
  let header: string[] | null = null
  let headerLine = ""
  let fence = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*(`{3,}|~{3,})/.test(line)) fence = !fence
    if (fence) continue
    if (anchorAt.has(i)) {
      anchor = anchorAt.get(i)!
      section = headingText(headings.find((h) => h.line === i)!.text)
      header = null
      continue
    }
    if (!ROW_RE.test(line)) {
      header = null
      continue
    }
    if (!header) {
      if (i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
        header = cells(line)
        headerLine = line + "\n" + lines[i + 1]
        i++
      }
      continue
    }
    const row = cells(line)
    const code = row[0]?.match(/^`([^`]+)`$/)
    if (!code) continue
    const name = code[1].trim()
    let id = slugifyHeading(name.replace(/[/{}<>%]+/g, " ")) || "entry"
    for (let n = 2; taken.has(id); n++) id = `${slugifyHeading(name.replace(/[/{}<>%]+/g, " ")) || "entry"}-${n}`
    taken.add(id)
    const summary = stripMd(row.slice(1).filter(Boolean).join(" · "))
    out.push({
      id,
      name,
      kind: name.startsWith("/") ? "command" : undefined,
      signature: name,
      summary,
      description: `${headerLine}\n${line}`,
      section,
      params: [],
      fields: Object.fromEntries((header ?? []).slice(1).map((h, k) => [stripMd(h).toLowerCase(), stripMd(row[k + 1] ?? "")]).filter(([k, v]) => k && v)),
      examples: [],
      tags: [],
      anchor,
      url: `${groupUrl}/${id}`,
      groupId,
      fromTable: true,
    })
  }
  void groupName
  return out
}

// ─── JSON parsing ────────────────────────────────────────────────────────────

function asStr(v: unknown): string | undefined {
  return typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : undefined
}

function jsonParams(v: unknown): ApiParam[] {
  if (!v) return []
  const list = Array.isArray(v)
    ? v
    : typeof v === "object"
      ? Object.entries(v as Record<string, unknown>).map(([name, p]) => (typeof p === "string" ? { name, description: p } : { name, ...(p as object) }))
      : []
  return list
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
    .map((p) => ({
      name: asStr(p.name) ?? "",
      type: asStr(p.type),
      required: p.required === true,
      description: asStr(p.description),
      default: asStr(p.default),
      options: Array.isArray(p.options) ? p.options.map(String) : undefined,
      in: asStr(p.in),
    }))
    .filter((p) => p.name)
}

const KNOWN_ITEM_KEYS = new Set([
  "id", "name", "kind", "signature", "method", "path", "summary", "description", "params", "parameters",
  "returns", "examples", "example", "deprecated", "since", "tags", "section",
])

function jsonGroup(g: Record<string, unknown>, file: SourceFile, project: string, fallbackId: string): ApiGroup {
  const name = asStr(g.name) ?? asStr(g.title) ?? fallbackId
  const id = slugifyHeading(asStr(g.id) ?? name) || fallbackId
  const url = `/${project}/${API_SEGMENT}/${id}`
  const used = new Map<string, number>()
  const rawItems = Array.isArray(g.items) ? g.items : Array.isArray(g.entries) ? g.entries : []
  const items: ApiItem[] = rawItems
    .filter((it): it is Record<string, unknown> => Boolean(it) && typeof it === "object")
    .map((it) => {
      const sig = asStr(it.signature)
      const method = asStr(it.method)?.toUpperCase()
      const p = asStr(it.path)
      const itemName = asStr(it.name) ?? (method && p ? `${method} ${p}` : sig) ?? "entry"
      const baseId = slugifyHeading(asStr(it.id) ?? itemName.replace(/[/{}]+/g, " ")) || "entry"
      const n = used.get(baseId) ?? 0
      used.set(baseId, n + 1)
      const itemId = n === 0 ? baseId : `${baseId}-${n + 1}`
      const description = asStr(it.description) ?? ""
      const ex = Array.isArray(it.examples) ? it.examples : it.example !== undefined ? [it.example] : []
      const fields: Record<string, string> = {}
      for (const [k, v] of Object.entries(it)) if (!KNOWN_ITEM_KEYS.has(k) && asStr(v)) fields[k.toLowerCase()] = asStr(v)!
      const returns = typeof it.returns === "object" && it.returns
        ? [asStr((it.returns as Record<string, unknown>).type), asStr((it.returns as Record<string, unknown>).description)].filter(Boolean).join(" - ")
        : asStr(it.returns)
      return {
        id: itemId,
        anchor: itemId,
        name: itemName,
        kind: asStr(it.kind) ?? (method ? "endpoint" : undefined),
        signature: sig,
        method,
        path: p,
        summary: asStr(it.summary) ?? firstParagraph(description),
        description,
        section: asStr(it.section),
        params: jsonParams(it.params ?? it.parameters),
        returns,
        fields,
        examples: ex.map((e) => (typeof e === "string" ? { code: e } : { title: asStr((e as Record<string, unknown>).title), language: asStr((e as Record<string, unknown>).language), code: asStr((e as Record<string, unknown>).code) ?? "" })).filter((e) => e.code),
        deprecated: typeof it.deprecated === "boolean" ? it.deprecated : asStr(it.deprecated),
        since: asStr(it.since),
        tags: Array.isArray(it.tags) ? it.tags.map(String) : [],
        url: `${url}/${itemId}`,
        groupId: id,
      }
    })
  const group: ApiGroup = {
    id,
    name,
    summary: asStr(g.summary) ?? firstParagraph(asStr(g.description) ?? ""),
    intro: asStr(g.description) ?? "",
    section: asStr(g.section),
    items,
    url,
    editUrl: file.editUrl,
    itemLevel: 3,
  }
  group.markdown = jsonGroupMarkdown(group)
  return group
}

function mdCell(s: string | undefined): string {
  return (s ?? "").replace(/\|/g, "\\|").replace(/\n+/g, " ")
}

/** Markdown for one JSON entry: description, parameters, what it returns and examples. */
function jsonItemBody(it: ApiItem): string {
  const out: string[] = []
  if (it.deprecated) out.push(`**Deprecated:** ${typeof it.deprecated === "string" ? it.deprecated : "yes"}`)
  if (it.description) out.push(it.description)
  if (it.params.length) {
    out.push("**Parameters**")
    out.push(
      [
        "| Name | Type | Required | Description |",
        "| --- | --- | --- | --- |",
        ...it.params.map(
          (p) =>
            `| \`${mdCell(p.name)}\` | ${p.type ? `\`${mdCell(p.type)}\`` : ""} | ${p.required ? "yes" : "no"} | ${mdCell(p.description)}${p.default ? ` Defaults to \`${mdCell(p.default)}\`.` : ""}${p.options?.length ? ` One of ${p.options.map((o) => `\`${mdCell(o)}\``).join(", ")}.` : ""} |`
        ),
      ].join("\n")
    )
  }
  if (it.returns) out.push(`**Returns:** ${it.returns}`)
  for (const [k, v] of Object.entries(it.fields)) out.push(`**${k.charAt(0).toUpperCase() + k.slice(1)}:** ${v}`)
  if (it.since) out.push(`**Since:** ${it.since}`)
  for (const ex of it.examples) {
    if (ex.title) out.push(`**${ex.title}**`)
    const fence = "`".repeat(Math.max(3, ...(ex.code.match(/`+/g) ?? []).map((m) => m.length + 1)))
    out.push(`${fence}${ex.language ?? ""}\n${ex.code}\n${fence}`)
  }
  return out.join("\n\n")
}

function jsonGroupMarkdown(g: ApiGroup): string {
  const slug = makeSlugger()
  const out: string[] = []
  if (g.intro) out.push(g.intro)
  let section: string | undefined
  for (const it of g.items) {
    if (it.section && it.section !== section) {
      section = it.section
      slug(section)
      out.push(`## ${section}`)
    }
    const heading = it.signature ? `\`${it.signature}\`` : it.method && it.path ? `\`${it.method} ${it.path}\`` : it.name
    it.anchor = slug(headingText(heading))
    it.markdown = jsonItemBody(it)
    out.push(`### ${heading}`, it.markdown)
  }
  return out.join("\n\n")
}

interface JsonTop {
  name?: string
  description?: string
  version?: string
  baseUrl?: string
  language?: string
  groups: ApiGroup[]
}

function parseJsonSource(text: string, file: SourceFile, project: string): JsonTop | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    console.error(`Invalid API reference JSON in ${file.rel}`)
    return null
  }
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  const stem = file.rel.split("/").pop()!.replace(/\.json$/i, "")
  const groups = Array.isArray(o.groups)
    ? o.groups.filter((g): g is Record<string, unknown> => Boolean(g) && typeof g === "object").map((g, i) => jsonGroup(g, file, project, `group-${i + 1}`))
    : Array.isArray(o.items) || Array.isArray(o.entries)
      ? [jsonGroup(o, file, project, slugifyHeading(stem))]
      : []
  return { name: asStr(o.name), description: asStr(o.description), version: asStr(o.version), baseUrl: asStr(o.baseUrl), language: asStr(o.language), groups }
}

// ─── Building and caching ────────────────────────────────────────────────────

export async function getProjectTitle(project: string): Promise<string> {
  const index = path.join(CONTENT_ROOT, project, "index.md")
  try {
    if (fs.existsSync(index)) {
      const { data } = matter(fs.readFileSync(index, "utf8"))
      if (data.title) return String(data.title)
    }
    const remote = await findRemotePage([project])
    const rc = remote ? await loadRemoteContent(remote) : null
    if (remote && rc) return remoteTitle(remote, rc)
  } catch {}
  return project
}

const CACHE_MS = 10 * 60 * 1000
const cache = new Map<string, { at: number; value: Promise<ApiReference | null> }>()

export function clearApiCache() {
  cache.clear()
}

export function getApiReference(project: string): Promise<ApiReference | null> {
  const key = project.toLowerCase()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value
  const value = buildApiReference(key).catch((e) => {
    console.error(`Error building API reference for ${project}:`, e)
    cache.delete(key)
    return null
  })
  cache.set(key, { at: Date.now(), value })
  return value
}

async function buildApiReference(project: string): Promise<ApiReference | null> {
  const root = await findSourceRoot(project)
  if (!root || root.files.length === 0) return null

  const title = await getProjectTitle(project)
  let overview = ""
  let top: Omit<JsonTop, "groups"> = {}
  const groups: ApiGroup[] = []
  const texts = await Promise.all(root.files.map((f) => f.read()))

  root.files.forEach((file, i) => {
    const text = texts[i]
    if (text === null) return
    if (/\.json$/i.test(file.rel)) {
      const parsed = parseJsonSource(text, file, project)
      if (!parsed) return
      const { groups: g, ...rest } = parsed
      top = { ...rest, ...top }
      groups.push(...g)
      return
    }
    const segs = file.rel.split("/")
    const stem = segs[segs.length - 1].replace(/\.md$/i, "")
    const sourceDepth = Math.min(...root.config.sources.map((s) => cleanSource(s).replace(/\/+$/, "").split("/").length))
    const nested = segs.length - 1 > sourceDepth
    const isIndex = /^(index|readme)$/i.test(stem)
    if (isIndex && !nested) {
      // The top folder's index is the landing page's text.
      if (!overview && text) overview = matter(text).content.replace(GENERATED_MARKER, "").trim()
      return
    }
    const sectionSeg = nested ? segs[segs.length - 2] : undefined
    const g = parseMarkdownGroup(text, file, project, sectionSeg ? sectionName(sectionSeg) : undefined)
    if (!g) return
    if (isIndex) {
      // A subfolder's index (such as reference/java/index.md) opens its section.
      retarget(g, project, slugifyHeading(sectionSeg ?? "overview") || "overview")
      g.sectionIndex = true
    }
    groups.push(g)
  })

  // Unique group ids: a later file with the same stem gets its folder in front.
  // Top-level groups keep the plain id; a clash in a section becomes "java-properties".
  const seen = new Set<string>()
  for (const g of [...groups].sort((a, b) => Number(Boolean(a.section)) - Number(Boolean(b.section)))) {
    let id = g.id
    if (seen.has(id) && g.section) id = `${slugifyHeading(g.section)}-${g.id}`
    for (let n = 2; seen.has(id); n++) id = `${g.id}-${n}`
    if (id !== g.id) retarget(g, project, id)
    seen.add(id)
  }

  // Order: the order the project's sidebar lists the old pages in, then by name.
  const order = await sidebarOrder(project)
  const sourceOrder = new Map(groups.map((g, i) => [g, i]))
  const rank = (g: ApiGroup) => {
    const i = g.oldSlug ? order.indexOf(g.oldSlug.toLowerCase()) : -1
    // Groups no sidebar lists (such as those in a JSON file) keep their file order.
    return i === -1 ? order.length + sourceOrder.get(g)! : i
  }
  // Groups without a section first, then each section in turn.
  groups.sort(
    (a, b) =>
      Number(Boolean(a.section)) - Number(Boolean(b.section)) ||
      (a.section ?? "").localeCompare(b.section ?? "") ||
      Number(Boolean(b.sectionIndex)) - Number(Boolean(a.sectionIndex)) ||
      rank(a) - rank(b) ||
      a.name.localeCompare(b.name)
  )

  const name = root.config.name ?? top.name ?? title
  return {
    project,
    projectTitle: title,
    name,
    title: /reference$/i.test(name) ? name : /\bapi$/i.test(name) ? `${name} Reference` : `${name} API Reference`,
    description:
      root.config.description ?? top.description ??
      (firstParagraph(overview) || `The ${title} reference: ${listWords(groups.filter((g) => !g.sectionIndex).map((g) => g.name))}.`),
    overview,
    version: root.config.version ?? top.version,
    baseUrl: root.config.baseUrl ?? top.baseUrl,
    language: root.config.language ?? top.language,
    groups,
    url: `/${project}/${API_SEGMENT}`,
    oldSlugs: root.files.map((f) => f.oldSlug.toLowerCase()),
    oldPrefixes: root.prefixes,
  }
}

function listWords(words: string[]): string {
  const w = words.slice(0, 8)
  if (w.length <= 1) return w.join("")
  return `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}${words.length > 8 ? ", and more" : ""}`
}

function sectionName(seg: string): string {
  const s = seg.replace(/[-_]+/g, " ")
  return s.length <= 4 ? s.toUpperCase() === "JAVA" ? "Java" : s.toUpperCase() : s.charAt(0).toUpperCase() + s.slice(1)
}

function retarget(g: ApiGroup, project: string, id: string) {
  g.id = id
  g.url = `/${project}/${API_SEGMENT}/${id}`
  for (const it of g.items) {
    it.groupId = id
    it.url = `${g.url}/${it.id}`
  }
}

async function sidebarOrder(project: string): Promise<string[]> {
  const out: string[] = []
  const walk = (nodes: unknown) => {
    if (!nodes || typeof nodes !== "object") return
    for (const v of Object.values(nodes as Record<string, unknown>)) {
      if (typeof v === "string" && v.startsWith("/")) out.push(v.replace(/\/+$/, "").toLowerCase())
      else if (v && typeof v === "object" && !Array.isArray(v)) walk(v)
    }
  }
  const local = path.join(CONTENT_ROOT, project, "sidebar.json")
  try {
    if (fs.existsSync(local)) walk(JSON.parse(fs.readFileSync(local, "utf8")))
  } catch {}
  for (const m of findMountsForProject(project)) walk(await getMountSidebarRaw(m))
  return out
}

// ─── Lookups used by the rest of the wiki ────────────────────────────────────

/** Every project folder under /content. */
export function listProjects(): string[] {
  if (!fs.existsSync(CONTENT_ROOT)) return []
  return fs
    .readdirSync(CONTENT_ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort()
}

export async function getAllApiReferences(): Promise<ApiReference[]> {
  const refs = await Promise.all(listProjects().map((p) => getApiReference(p)))
  return refs.filter((r): r is ApiReference => r !== null)
}

/** Where an old page that became part of a reference lives now, or null. */
export async function apiRedirectFor(slug: string): Promise<string | null> {
  const key = ("/" + slug.replace(/^\/+/, "")).replace(/\/+$/, "").toLowerCase()
  const project = key.split("/")[1]
  if (!project) return null
  const ref = await getApiReference(project)
  if (!ref) return null
  const g = ref.groups.find((x) => x.oldSlug?.toLowerCase() === key)
  if (g) return g.url
  if (ref.oldSlugs.includes(key) || ref.oldPrefixes.includes(key)) return ref.url
  return null
}

/** True for pages that are now shown inside a reference, so lists and search can skip them. */
export async function isApiSourceSlug(slug: string): Promise<boolean> {
  const key = slug.replace(/\/+$/, "").toLowerCase()
  const project = key.split("/")[1]
  if (!project) return false
  const ref = await getApiReference(project)
  return Boolean(ref && (ref.oldSlugs.includes(key) || ref.oldPrefixes.includes(key)))
}

export async function apiSourceSlugSet(): Promise<Set<string>> {
  const set = new Set<string>()
  for (const r of await getAllApiReferences()) for (const s of [...r.oldSlugs, ...r.oldPrefixes]) set.add(s)
  return set
}

/**
 * Point sidebar entries for pages that moved into the reference at their new
 * place, so a project's sidebar keeps working without editing its sidebar.json.
 * Adds an "API reference" link when nothing in the tree points there yet.
 */
export function rewriteTreeForApi(tree: DocNode[], ref: ApiReference): DocNode[] {
  const byOld = new Map<string, string>()
  for (const g of ref.groups) if (g.oldSlug) byOld.set(g.oldSlug.toLowerCase(), g.url)
  for (const p of [...ref.oldPrefixes, ...ref.oldSlugs]) if (!byOld.has(p)) byOld.set(p, ref.url)
  let linked = false
  const walk = (nodes: DocNode[]): DocNode[] =>
    nodes.map((n) => {
      if (n.isDir && n.children) return { ...n, children: walk(n.children) }
      const target = byOld.get(n.path.replace(/\/+$/, "").toLowerCase())
      if (target) linked = true
      return target ? { ...n, path: target } : n
    })
  const out = walk(tree)
  if (!linked) {
    const faq = out.findIndex((n) => !n.isDir && n.path.endsWith("/faq"))
    const node = { name: "API reference", path: ref.url, isDir: false }
    if (faq === -1) out.push(node)
    else out.splice(faq, 0, node)
  }
  return out
}

/** The reference's own sidebar: overview, then each group with its entries. */
export function apiTree(ref: ApiReference): DocNode[] {
  const nodes: DocNode[] = [{ name: "Overview", path: ref.url, isDir: false }]
  const sections = new Map<string, DocNode[]>()
  for (const g of ref.groups) {
    const node: DocNode = { name: g.name, path: g.url, isDir: false }
    if (g.section) {
      if (!sections.has(g.section)) sections.set(g.section, [])
      sections.get(g.section)!.push(node)
    } else nodes.push(node)
  }
  for (const [name, children] of sections) nodes.push({ name, path: `${ref.url}#${slugifyHeading(name)}`, isDir: true, children })
  return nodes
}

export interface ApiIndexEntry {
  id: string
  name: string
  kind?: string
  signature?: string
  summary: string
  group: string
  groupName: string
  section?: string
  url: string
}

/** A light list of every entry, for the reference's own search box and the public API. */
export function apiIndex(ref: ApiReference): ApiIndexEntry[] {
  return ref.groups.flatMap((g) =>
    g.items.map((it) => ({
      id: it.id,
      name: it.name,
      kind: it.kind,
      signature: it.signature,
      summary: it.summary,
      group: g.id,
      groupName: g.name,
      section: it.section,
      url: it.url,
    }))
  )
}

/** Case-insensitive scored match over names, signatures and summaries. */
export function searchApi(ref: ApiReference, q: string, limit = 25): ApiIndexEntry[] {
  const query = q.trim().toLowerCase()
  if (!query) return []
  const words = query.split(/\s+/)
  const scored: { e: ApiIndexEntry; s: number }[] = []
  for (const e of apiIndex(ref)) {
    const name = e.name.toLowerCase()
    const hay = `${name} ${e.signature ?? ""} ${e.summary} ${e.groupName} ${e.section ?? ""}`.toLowerCase()
    if (!words.every((w) => hay.includes(w))) continue
    let s = 0
    if (name === query) s += 100
    else if (name.startsWith(query)) s += 50
    else if (name.includes(query)) s += 25
    if ((e.signature ?? "").toLowerCase().includes(query)) s += 10
    if (e.groupName.toLowerCase().includes(query)) s += 5
    scored.push({ e, s })
  }
  return scored.sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name)).slice(0, limit).map((x) => x.e)
}

export function findApiGroup(ref: ApiReference, groupId: string): ApiGroup | null {
  return ref.groups.find((g) => g.id === groupId.toLowerCase()) ?? null
}

export function findApiItem(ref: ApiReference, groupId: string, itemId: string): { group: ApiGroup; item: ApiItem } | null {
  const group = findApiGroup(ref, groupId)
  const item = group?.items.find((i) => i.id === itemId.toLowerCase())
  return group && item ? { group, item } : null
}

/** Rewrite #anchor links in an entry's Markdown so they still work on its own page. */
export function itemMarkdown(group: ApiGroup, item: ApiItem): string {
  const anchors = new Map(group.items.map((i) => [i.anchor, i.url]))
  return (item.markdown ?? item.description).replace(/\]\(#([^)\s]+)\)/g, (full, a) => {
    const target = anchors.get(a)
    return target ? `](${target})` : `](${group.url}#${a})`
  })
}

/** A project's sidebar, with pages that moved into its API reference pointing there. */
export async function getProjectSidebarWithApi(project: string): Promise<SidebarConfig | null> {
  const [config, ref] = await Promise.all([getProjectSidebar(project), getApiReference(project)])
  if (!config || !ref) return config
  return { ...config, tree: rewriteTreeForApi(config.tree, ref) }
}
