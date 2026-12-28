import fs from "fs"
import Fuse, { type FuseResultMatch } from "fuse.js"
import { escapeHtml } from "./security"
import path from "path"
import matter from "gray-matter"
import { getAllRemotePages, loadRemoteContent, remoteTitle } from "./github"
import { getHowDoIEntries } from "./howdoi"
import { apiSourceSlugSet, getAllApiReferences } from "./apiref"

const CONTENT_ROOT = path.join(process.cwd(), "content")

function getAllMarkdownFiles(dir: string): string[] {
  let results: string[] = []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results = results.concat(getAllMarkdownFiles(fullPath))
    } else if (entry.name.endsWith(".md")) {
      results.push(fullPath)
    }
  }
  return results
}

export async function makeSearchIndex() {
  const files = getAllMarkdownFiles(CONTENT_ROOT)
  const local = files.map((file) => {
    const raw = fs.readFileSync(file, "utf8")
    const { data, content } = matter(raw)
    const slug = file
      .replace(CONTENT_ROOT, "")
      .replace(/index\.md$/, "")
      .replace(/\.md$/, "")
      .replace(/\\/g, "/")

    return {
      title: data.title || slug,
      summary: data.summary || "",
      path: slug || "/",
      content,
    }
  })

  // GitHub-backed pages (github.txt mounts). Markdown only, to keep the index lean.
  const remote: typeof local = []
  const pages = (await getAllRemotePages()).filter((p) => p.isMarkdown)
  for (let i = 0; i < pages.length; i += 8) {
    const batch = await Promise.all(
      pages.slice(i, i + 8).map(async (p) => {
        const c = await loadRemoteContent(p)
        if (!c) return null
        return { title: remoteTitle(p, c), summary: String(c.data.summary ?? ""), path: p.slug, content: c.content }
      })
    )
    for (const b of batch) if (b) remote.push(b)
  }
  // Generated "How do I" pages (one per FAQ question).
  const howDoI = (await getHowDoIEntries()).map((e) => ({
    title: e.question,
    summary: e.answer,
    path: e.url,
    content: `${e.question}\n\n${e.answer}`,
  }))
  // API references: one entry per project. The entries themselves have their
  // own search inside the reference, so they stay out of the main one.
  const refs = await getAllApiReferences()
  const api = refs.map((r) => ({
    title: r.title,
    summary: r.description,
    path: r.url,
    content: `${r.title} ${r.name} API reference ${r.groups.map((g) => g.name).join(", ")}`,
  }))
  const moved = await apiSourceSlugSet()
  const keep = (d: { path: string }) => !moved.has(d.path.replace(/\/+$/, "").toLowerCase())
  return [...api, ...local.filter(keep), ...remote.filter(keep), ...howDoI]
}

// ─── Querying ────────────────────────────────────────────────────────────────

export type SearchDoc = { title: string; summary: string; path: string; content: string }
export type SearchHit = { title: string; summary: string; path: string; snippetHtml: string }

let fuse: Fuse<SearchDoc> | null = null
let builtAt = 0
let building: Promise<void> | null = null
const INDEX_TTL_MS = 60 * 60 * 1000

function stripMd(s: string) {
  return s
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/[#>*_~\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

async function ensureFuse() {
  // Rebuilt hourly, like synced pages, so new pages show up without a restart.
  if (fuse && Date.now() - builtAt < INDEX_TTL_MS) return
  building ??= (async () => {
    const docs = (await makeSearchIndex()).map((d) => ({ ...d, content: stripMd(d.content) }))
    fuse = new Fuse(docs, {
      keys: [
        { name: "title", weight: 3 },
        { name: "summary", weight: 1.5 },
        { name: "content", weight: 1 },
      ],
      threshold: 0.3,
      includeMatches: true,
      ignoreLocation: true,
      findAllMatches: true,
      minMatchCharLength: 2,
    })
    builtAt = Date.now()
  })().finally(() => (building = null))
  await building
}

function snippetHtmlFromMatch(m: FuseResultMatch) {
  const val = m.value ?? ""
  const ranges = m.indices as [number, number][]
  if (!val || ranges.length === 0) return ""
  const [start, end] = ranges[0]
  const contextBefore = Math.max(0, start - 30)
  const contextAfter = Math.min(val.length, end + 30)
  // Doc text is untrusted (it includes pages synced from GitHub repos), and the
  // client renders this as HTML: escape everything except our own <mark>.
  let result = ""
  result += contextBefore > 0 ? "…" : ""
  result += escapeHtml(val.slice(contextBefore, start))
  result += `<mark>${escapeHtml(val.slice(start, end + 1))}</mark>`
  result += escapeHtml(val.slice(end + 1, contextAfter))
  result += contextAfter < val.length ? "…" : ""
  return result
}

export async function searchWiki(q: string, limit = 10): Promise<SearchHit[]> {
  await ensureFuse()
  return (fuse as Fuse<SearchDoc>).search(q, { limit }).map((r) => {
    const m =
      r.matches?.find((mm) => mm.key === "content") ||
      r.matches?.find((mm) => mm.key === "summary") ||
      r.matches?.find((mm) => mm.key === "title")
    return {
      title: r.item.title,
      summary: r.item.summary,
      path: r.item.path,
      snippetHtml: (m && snippetHtmlFromMatch(m)) || escapeHtml(String(r.item.summary ?? "")),
    }
  })
}
