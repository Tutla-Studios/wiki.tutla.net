// ─── API reference ───────────────────────────────────────────────────────────
// A project can publish an API reference: one searchable table of every
// function, method, command or endpoint it has, kept apart from its docs.
// The docs (tutorials, guides, their own reference pages) stay as they are;
// the API reference is a separate list of names, built from one file.
//
// The file is api.json or api.md at the project's docs root, or the file the
// project's sidebar.json names under the reserved "api" key:
//
//   "api": "reference/api.json"
//   "api": { "name": "TuSK", "source": "api.md", "description": "…", "version": "2.1" }
//
// JSON holds an "entries" list (or is the list itself). Markdown holds tables,
// one row per entry, under optional "## Category" headings. Both formats are
// described at /tutla_wiki/features/api-reference.
//
// The table lives at /<project>/api-reference, with its own search. The main
// search lists only one "<Name> API Reference" entry per project.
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
  findRemotePage,
  loadRemoteContent,
  remoteTitle,
  type GithubMount,
} from "./github"
import { createSlugger } from "./nav"
import type { ApiEntry, ApiParam } from "./apiSearch"

export type { ApiEntry, ApiParam } from "./apiSearch"
export { searchApi } from "./apiSearch"

const CONTENT_ROOT = path.join(process.cwd(), "content")
export const API_SEGMENT = "api-reference"
const DEFAULT_FILES = ["api.json", "api.md"]
const MAX_ENTRIES = 5000

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ApiReference {
  project: string
  projectTitle: string
  name: string
  title: string
  description: string
  version?: string
  language?: string
  entries: ApiEntry[]
  kinds: string[]
  categories: string[]
  url: string
  editUrl?: string
}

interface ApiConfig {
  source?: string
  name?: string
  description?: string
  version?: string
  language?: string
}

// ─── Finding the file ────────────────────────────────────────────────────────

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined

export function parseApiConfig(raw: unknown): ApiConfig | null {
  if (typeof raw === "string") return raw.trim() ? { source: raw.trim() } : null
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>
    return {
      source: str(o.source) ?? str(o.file),
      name: str(o.name),
      description: str(o.description),
      version: str(o.version),
      language: str(o.language),
    }
  }
  return null
}

const cleanSource = (s: string) => s.replace(/^\.?\/+/, "").replace(/\\/g, "/")
const isApiFile = (s: string) => /\.(json|md)$/i.test(s)

interface Source {
  config: ApiConfig
  rel: string
  text: string
  editUrl: string
  /** The wiki path of the docs root, for links written in the file. */
  base: string[]
}

function localSource(project: string): Source | null {
  const dir = containedPath(CONTENT_ROOT, project)
  if (!dir || !fs.existsSync(dir)) return null
  const config = parseApiConfig(loadSidebarConfig(project)?.api) ?? {}
  const candidates = config.source ? [cleanSource(config.source)] : DEFAULT_FILES
  for (const rel of candidates) {
    if (!isApiFile(rel)) continue
    const full = containedPath(dir, rel)
    if (!full || !fs.existsSync(full) || !fs.statSync(full).isFile()) continue
    return {
      config,
      rel,
      text: fs.readFileSync(full, "utf8"),
      editUrl: `https://github.com/Tutla-Studios/wiki.tutla.net/edit/main/content/${project}/${rel}`,
      base: [project],
    }
  }
  return null
}

async function remoteSource(mount: GithubMount): Promise<Source | null> {
  const config = parseApiConfig((await getMountSidebarRaw(mount))?.api) ?? {}
  const pages = await getMountPages(mount)
  const candidates = config.source ? [cleanSource(config.source)] : DEFAULT_FILES
  for (const rel of candidates) {
    if (!isApiFile(rel)) continue
    const page = pages.find((p) => p.relPath.toLowerCase() === rel.toLowerCase())
    if (!page) continue
    const text = await fetchMountFile(mount, page.repoPath)
    if (text === null) continue
    const { owner, repo, ref } = mount
    return {
      config,
      rel: page.relPath,
      text,
      editUrl: `https://github.com/${owner}/${repo}/${ref === "HEAD" ? "blob" : "edit"}/${ref}/${page.repoPath}`,
      base: mount.parts,
    }
  }
  return null
}

/** The file a project's API reference is built from: its own folder first, then synced repos. */
async function findSource(project: string): Promise<Source | null> {
  if (!isSafeSlug([project])) return null
  const local = localSource(project)
  if (local) return local
  const mounts = [...findMountsForProject(project)].sort((a, b) => a.parts.length - b.parts.length)
  for (const mount of mounts) {
    const s = await remoteSource(mount)
    if (s) return s
  }
  return null
}

// ─── Parsing ─────────────────────────────────────────────────────────────────

type RawEntry = Partial<Omit<ApiEntry, "url">> & { name: string }

interface Parsed {
  name?: string
  description?: string
  version?: string
  language?: string
  entries: RawEntry[]
}

function jsonParams(v: unknown): ApiParam[] {
  if (Array.isArray(v)) {
    return v.flatMap((p): ApiParam[] => {
      if (typeof p === "string") return p.trim() ? [{ name: p.trim() }] : []
      if (!p || typeof p !== "object") return []
      const o = p as Record<string, unknown>
      const name = str(o.name)
      if (!name) return []
      return [{
        name,
        type: str(o.type),
        required: typeof o.required === "boolean" ? o.required : undefined,
        default: str(o.default),
        description: str(o.description),
      }]
    })
  }
  // { "player": "Who to send it to" } or { "player": { "type": "Player" } }
  if (v && typeof v === "object") {
    return Object.entries(v as Record<string, unknown>).flatMap(([name, d]) =>
      typeof d === "string" ? [{ name, description: d }] : jsonParams([{ ...(d && typeof d === "object" ? d : {}), name }]),
    )
  }
  return []
}

const KNOWN_KEYS = new Set([
  "id", "name", "kind", "type", "category", "group", "signature", "syntax", "usage", "description", "summary",
  "params", "parameters", "args", "arguments", "returns", "return", "example", "examples", "since",
  "deprecated", "tags", "link", "docs", "url",
])

function jsonEntry(o: Record<string, unknown>, category?: string): RawEntry | null {
  const name = str(o.name)
  if (!name) return null
  const fields: Record<string, string> = {}
  for (const [k, v] of Object.entries(o)) {
    if (KNOWN_KEYS.has(k)) continue
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fields[k] = String(v)
  }
  const examples = Array.isArray(o.examples) ? o.examples.filter((e): e is string => typeof e === "string") : []
  return {
    id: str(o.id),
    name,
    kind: str(o.kind) ?? str(o.type),
    category: str(o.category) ?? str(o.group) ?? category,
    signature: str(o.signature) ?? str(o.syntax) ?? str(o.usage),
    description: str(o.description) ?? str(o.summary),
    params: jsonParams(o.params ?? o.parameters ?? o.args ?? o.arguments),
    returns: str(o.returns) ?? str(o.return),
    example: str(o.example) ?? (examples.length ? examples.join("\n\n") : undefined),
    since: str(o.since),
    deprecated: typeof o.deprecated === "boolean" ? o.deprecated : str(o.deprecated),
    tags: Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === "string") : [],
    fields,
    link: str(o.link) ?? str(o.docs) ?? str(o.url),
  }
}

function parseJson(text: string): Parsed | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  const top = (Array.isArray(raw) ? { entries: raw } : raw) as Record<string, unknown>
  if (!top || typeof top !== "object") return null
  const entries: RawEntry[] = []
  const take = (list: unknown, category?: string) => {
    if (!Array.isArray(list)) return
    for (const e of list) {
      if (!e || typeof e !== "object") continue
      const entry = jsonEntry(e as Record<string, unknown>, category)
      if (entry) entries.push(entry)
    }
  }
  take(top.entries ?? top.functions ?? top.items)
  // "categories": [{ "name": "Effects", "entries": [ … ] }]  or  { "Effects": [ … ] }
  const cats = top.categories
  if (Array.isArray(cats)) {
    for (const c of cats) {
      if (!c || typeof c !== "object") continue
      const o = c as Record<string, unknown>
      take(o.entries ?? o.items, str(o.name))
    }
  } else if (cats && typeof cats === "object") {
    for (const [name, list] of Object.entries(cats as Record<string, unknown>)) take(list, name)
  }
  return { name: str(top.name), description: str(top.description), version: str(top.version), language: str(top.language), entries }
}

// Markdown: tables under optional "## Category" headings. The header row names
// the columns; a "Name" column is required, every other column is optional.
const COLUMN: Record<string, keyof RawEntry> = {
  name: "name", function: "name", method: "name", command: "name", endpoint: "name", field: "name",
  kind: "kind", type: "kind",
  category: "category", group: "category",
  signature: "signature", syntax: "signature", usage: "signature",
  description: "description", summary: "description", desc: "description",
  returns: "returns", return: "returns", "return type": "returns",
  example: "example",
  since: "since", added: "since",
  deprecated: "deprecated",
  link: "link", docs: "link", page: "link",
  tags: "tags",
}

const ROW_RE = /^\s*\|(.*)\|\s*$/
const DIVIDER_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

function cells(row: string): string[] {
  const m = row.match(ROW_RE)
  if (!m) return []
  // Split on pipes that are not escaped and not inside `code`.
  const out: string[] = []
  let cur = ""
  let code = false
  const s = m[1]
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue }
    if (c === "`") code = !code
    if (c === "|" && !code) { out.push(cur.trim()); cur = ""; continue }
    cur += c
  }
  out.push(cur.trim())
  return out
}

const unwrapCode = (s: string) => {
  const t = s.trim()
  const m = t.match(/^`([^`]+)`$/)
  return m ? m[1] : t
}

/** A "[text](target)" cell gives its target. */
const linkTarget = (s: string) => {
  const m = s.trim().match(/^\[[^\]]*\]\(([^)\s]+)\)$/)
  return m ? m[1] : s.trim()
}

function parseMarkdown(text: string): Parsed {
  const { data, content } = matter(text)
  const lines = content.split(/\r?\n/)
  const entries: RawEntry[] = []
  let category: string | undefined
  let fence = false
  let header: (keyof RawEntry | string)[] | null = null
  let named: boolean[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; header = null; continue }
    if (fence) continue
    const h = line.match(/^##\s+(.+?)\s*#*\s*$/)
    if (h) { category = h[1].replace(/`/g, "").trim(); header = null; continue }
    if (!ROW_RE.test(line)) { header = null; continue }
    if (!header) {
      if (i + 1 < lines.length && DIVIDER_RE.test(lines[i + 1])) {
        const cols = cells(line).map((c) => c.replace(/[*_`]/g, "").trim().toLowerCase())
        if (cols.some((c) => COLUMN[c] === "name")) {
          header = cols.map((c) => COLUMN[c] ?? c)
          named = cols.map((c) => COLUMN[c] !== undefined)
        }
        i++
      }
      continue
    }
    const row = cells(line)
    const e: RawEntry & { fields: Record<string, string> } = { name: "", category, fields: {} }
    header.forEach((key, j) => {
      const v = (row[j] ?? "").trim()
      if (!v) return
      if (!named[j]) { e.fields[key] = v; return }
      switch (key as keyof RawEntry) {
        case "name": if (!e.name) e.name = unwrapCode(v); break
        case "signature": e.signature = unwrapCode(v); break
        case "link": e.link = linkTarget(v); break
        case "tags": e.tags = v.split(/[,\s]+/).filter(Boolean); break
        case "deprecated": e.deprecated = /^(yes|true|✓|x)$/i.test(v) ? true : v; break
        case "kind": e.kind = unwrapCode(v); break
        case "returns": e.returns = unwrapCode(v); break
        case "category": e.category = v; break
        case "description": e.description = v; break
        case "example": e.example = unwrapCode(v); break
        case "since": e.since = v; break
      }
    })
    if (e.name) entries.push(e)
  }
  return {
    name: str(data.name) ?? str(data.title),
    description: str(data.description) ?? str(data.summary),
    version: str(data.version),
    language: str(data.language),
    entries,
  }
}

/** Only web links and wiki paths. A relative path is relative to the docs root. */
function resolveLink(link: string | undefined, base: string[]): string | undefined {
  if (!link) return undefined
  const l = link.trim()
  if (/^https?:\/\//i.test(l)) return l
  if (/^[a-z][a-z0-9+.-]*:/i.test(l) || l.startsWith("//") || /[\s<>"'\\]/.test(l)) return undefined
  const hashAt = l.indexOf("#")
  const p = hashAt === -1 ? l : l.slice(0, hashAt)
  const hash = hashAt === -1 ? "" : l.slice(hashAt)
  const clean = p.replace(/^\.?\/+/, "").replace(/\.(md|mdx)$/i, "").replace(/(^|\/)(index|readme)$/i, "")
  const segs = clean.split("/").filter(Boolean)
  if (segs.some((s) => s === ".." || s === ".")) return undefined
  const url = "/" + (l.startsWith("/") ? segs : [...base, ...segs]).join("/")
  return url + hash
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

async function buildApiReference(project: string): Promise<ApiReference | null> {
  const src = await findSource(project)
  if (!src) return null
  const parsed = /\.json$/i.test(src.rel) ? parseJson(src.text) : parseMarkdown(src.text)
  if (!parsed || parsed.entries.length === 0) return null

  const projectTitle = await getProjectTitle(project)
  const name = src.config.name ?? parsed.name ?? projectTitle
  const url = `/${project}/${API_SEGMENT}`
  const slug = createSlugger()
  const count = new Map<string, number>()
  for (const e of parsed.entries) count.set(e.name, (count.get(e.name) ?? 0) + 1)
  const entries: ApiEntry[] = parsed.entries.slice(0, MAX_ENTRIES).map((e, i) => {
    const base = e.id ?? ((count.get(e.name) ?? 0) > 1 && e.category ? `${e.category} ${e.name}` : e.name)
    const id = slug(base) || slug(`entry ${i + 1}`)
    return {
      id,
      name: e.name,
      kind: e.kind,
      category: e.category,
      signature: e.signature,
      description: e.description ?? "",
      params: e.params ?? [],
      returns: e.returns,
      example: e.example,
      since: e.since,
      deprecated: e.deprecated,
      tags: e.tags ?? [],
      fields: e.fields ?? {},
      link: resolveLink(e.link, src.base),
      url: `${url}#${id}`,
    }
  })
  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => Boolean(x)))]
  return {
    project,
    projectTitle,
    name,
    title: /\bapi$/i.test(name) ? `${name} Reference` : `${name} API Reference`,
    description:
      src.config.description ?? parsed.description ?? `Every ${name} function, command and type in one searchable list.`,
    version: src.config.version ?? parsed.version,
    language: src.config.language ?? parsed.language,
    entries,
    kinds: uniq(entries.map((e) => e.kind)),
    categories: uniq(entries.map((e) => e.category)),
    url,
    editUrl: src.editUrl,
  }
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

export function findApiEntry(ref: ApiReference, id: string): ApiEntry | null {
  const key = id.toLowerCase()
  return ref.entries.find((e) => e.id === key) ?? null
}

/** A project's sidebar, with a link to its API reference at the end when it has one. */
export async function getProjectSidebarWithApi(project: string): Promise<SidebarConfig | null> {
  const [config, ref] = await Promise.all([getProjectSidebar(project), getApiReference(project)])
  if (!config || !ref) return config
  const has = (nodes: DocNode[]): boolean =>
    nodes.some((n) => n.path?.toLowerCase() === ref.url || (n.children ? has(n.children) : false))
  if (has(config.tree)) return config
  return { ...config, tree: [...config.tree, { name: "API reference", path: ref.url, isDir: false }] }
}
