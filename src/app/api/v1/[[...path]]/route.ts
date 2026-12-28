// ─── Public API ──────────────────────────────────────────────────────────────
// Read-only JSON for anything on the wiki: projects, pages, FAQs, search and
// every API reference entry. No key, CORS open to every origin, GET only.
// Documented at /tutla_wiki/features/public-api and, as an API reference of
// its own, at /tutla_wiki/api-reference.
import { NextRequest } from "next/server"
import { clientIp, rateLimit } from "@/lib/security"
import { searchWiki } from "@/lib/search"
import { loadPage } from "@/lib/pages"
import { getHowDoIProjects } from "@/lib/howdoi"
import {
  apiIndex,
  apiRedirectFor,
  findApiGroup,
  findApiItem,
  getAllApiReferences,
  getApiReference,
  getProjectSidebarWithApi,
  listProjects,
  searchApi,
  type ApiGroup,
  type ApiItem,
  type ApiReference,
} from "@/lib/apiref"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const SITE_URL = "https://wiki.tutla.net"
const RATE_LIMIT = 120 // requests per IP per minute
const MAX_QUERY = 100

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(body, {
    status,
    headers: {
      ...CORS,
      "Cache-Control": status === 200 ? "public, max-age=120, s-maxage=600, stale-while-revalidate=3600" : "no-store",
      ...extra,
    },
  })
}

function error(status: number, message: string, extra: Record<string, unknown> = {}) {
  return json({ error: message, ...extra }, status)
}

const abs = (u: string) => `${SITE_URL}${u}`

// ─── Shapes ──────────────────────────────────────────────────────────────────

function itemOut(it: ApiItem) {
  return {
    id: it.id,
    name: it.name,
    kind: it.kind ?? null,
    signature: it.signature ?? null,
    method: it.method ?? null,
    path: it.path ?? null,
    summary: it.summary,
    section: it.section ?? null,
    params: it.params,
    returns: it.returns ?? null,
    fields: it.fields,
    examples: it.examples,
    deprecated: it.deprecated ?? false,
    since: it.since ?? null,
    tags: it.tags,
    markdown: it.markdown ?? it.description,
    group: it.groupId,
    url: abs(it.url),
  }
}

function groupOut(g: ApiGroup, withItems: boolean) {
  return {
    id: g.id,
    name: g.name,
    summary: g.summary,
    section: g.section ?? null,
    url: abs(g.url),
    edit_url: g.editUrl ?? null,
    entries: g.items.length,
    ...(withItems ? { intro: g.intro, items: g.items.map(itemOut) } : {}),
  }
}

function refSummary(r: ApiReference) {
  return {
    project: r.project,
    title: r.title,
    name: r.name,
    description: r.description,
    version: r.version ?? null,
    base_url: r.baseUrl ?? null,
    language: r.language ?? null,
    url: abs(r.url),
    groups: r.groups.length,
    entries: r.groups.reduce((n, g) => n + g.items.length, 0),
    api: abs(`/api/v1/reference/${r.project}`),
  }
}

// ─── Handlers ────────────────────────────────────────────────────────────────

const ENDPOINTS = [
  ["GET /api/v1", "This list"],
  ["GET /api/v1/projects", "Every project on the wiki"],
  ["GET /api/v1/projects/{project}", "One project: links, sidebar, FAQ and its API reference, if any"],
  ["GET /api/v1/projects/{project}/faq", "A project's FAQ"],
  ["GET /api/v1/pages/{path}", "One page as Markdown with its frontmatter, e.g. /api/v1/pages/tusk/install"],
  ["GET /api/v1/search?q=", "The wiki's main search"],
  ["GET /api/v1/reference", "Every API reference"],
  ["GET /api/v1/reference/{project}", "A whole API reference with every entry"],
  ["GET /api/v1/reference/{project}/index", "A light list of a reference's entries"],
  ["GET /api/v1/reference/{project}/search?q=&kind=&limit=", "Search one API reference"],
  ["GET /api/v1/reference/{project}/find?name=", "Entries with exactly this name, such as every overload of a method"],
  ["GET /api/v1/reference/{project}/{group}", "One group with its entries"],
  ["GET /api/v1/reference/{project}/{group}/{entry}", "One entry"],
]

async function projects() {
  const faqs = new Map((await getHowDoIProjects()).map((p) => [p.project, p]))
  const refs = new Map((await getAllApiReferences()).map((r) => [r.project, r]))
  const out = []
  for (const id of listProjects()) {
    const sidebar = await getProjectSidebarWithApi(id)
    const page = await loadPage(id)
    if (!sidebar && !page) continue
    out.push({
      id,
      title: faqs.get(id)?.title ?? refs.get(id)?.projectTitle ?? page?.title ?? id,
      summary: page?.summary ?? "",
      url: abs(`/${id}`),
      links: sidebar?.links ?? {},
      faq: Boolean(sidebar?.faq),
      api_reference: refs.has(id) ? abs(refs.get(id)!.url) : null,
      api: abs(`/api/v1/projects/${id}`),
    })
  }
  return json({ projects: out })
}

async function project(id: string, rest: string[]) {
  if (!listProjects().includes(id)) return error(404, "No such project", { projects: abs("/api/v1/projects") })
  const sidebar = await getProjectSidebarWithApi(id)
  const ref = await getApiReference(id)
  const faq = Object.entries(sidebar?.faq ?? {}).map(([question, answer]) => ({ question, answer }))
  if (rest[0] === "faq" && rest.length === 1) return json({ project: id, faq, url: abs(`/${id}/faq`) })
  if (rest.length) return error(404, "Unknown endpoint", { endpoints: abs("/api/v1") })
  const page = await loadPage(id)
  return json({
    id,
    title: ref?.projectTitle ?? page?.title ?? id,
    summary: page?.summary ?? "",
    url: abs(`/${id}`),
    links: sidebar?.links ?? {},
    sidebar: sidebar?.tree ?? [],
    faq,
    api_reference: ref ? refSummary(ref) : null,
  })
}

async function page(parts: string[]) {
  const p = "/" + parts.join("/")
  const moved = await apiRedirectFor(p)
  if (moved) return json({ path: p, moved_to: abs(moved), api: abs(`/api/v1/reference${moved.replace(/\/api-reference/, "")}`) })
  const data = await loadPage(p)
  if (!data) return error(404, "No such page")
  const { editUrl, ...rest } = data
  return json({ ...rest, url: abs(data.url), edit_url: editUrl })
}

async function reference(parts: string[], q: URLSearchParams) {
  if (parts.length === 0) return json({ references: (await getAllApiReferences()).map(refSummary) })
  const [id, groupId, itemId, ...rest] = parts
  const ref = await getApiReference(id)
  if (!ref) return error(404, "This project has no API reference", { references: abs("/api/v1/reference") })
  if (rest.length) return error(404, "Unknown endpoint", { endpoints: abs("/api/v1") })

  if (!groupId) return json({ ...refSummary(ref), overview: ref.overview, groups: ref.groups.map((g) => groupOut(g, true)) })

  if (groupId === "index" && !itemId) return json({ project: ref.project, title: ref.title, entries: apiIndex(ref).map((e) => ({ ...e })) })

  if (groupId === "search" && !itemId) {
    const query = (q.get("q") ?? "").trim().slice(0, MAX_QUERY)
    const kind = q.get("kind")
    const limit = Math.min(100, Math.max(1, Number(q.get("limit")) || 25))
    if (!query && !kind) return error(400, "Add ?q= with what to look for")
    const hits = query ? searchApi(ref, query, 500) : apiIndex(ref)
    const results = hits.filter((e) => !kind || e.kind === kind).slice(0, limit)
    return json({ project: ref.project, query, kind, results: results.map((e) => ({ ...e, url: abs(e.url), api: abs(`/api/v1/reference/${ref.project}/${e.group}/${e.id}`) })) })
  }

  if (groupId === "find" && !itemId) {
    const name = (q.get("name") ?? "").trim().toLowerCase()
    if (!name) return error(400, "Add ?name= with the entry's name")
    const items = ref.groups.flatMap((g) => g.items).filter((i) => i.name.toLowerCase() === name || i.id === name)
    return json({ project: ref.project, name, results: items.map(itemOut) })
  }

  const group = findApiGroup(ref, groupId)
  if (!group) return error(404, "No such group", { groups: ref.groups.map((g) => g.id) })
  if (!itemId) return json({ project: ref.project, ...groupOut(group, true) })
  const hit = findApiItem(ref, groupId, itemId)
  if (!hit) return error(404, "No such entry", { entries: group.items.map((i) => i.id) })
  return json({ project: ref.project, ...itemOut(hit.item), group: groupOut(group, false) })
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const rl = rateLimit(`v1:${clientIp(req.headers)}`, RATE_LIMIT, 60_000)
  if (!rl.ok) return json({ error: "rate_limited" }, 429, { "Retry-After": String(rl.retryAfter) })

  try {
    const parts = ((await ctx.params).path ?? []).map((s) => decodeURIComponent(s).toLowerCase())
    if (parts.some((s) => !s || s.startsWith(".") || /[\\\x00-\x1f]/.test(s) || s.length > 200) || parts.length > 12) {
      return error(400, "Bad path")
    }
    const [head, ...rest] = parts
    const q = req.nextUrl.searchParams

    if (!head) {
      return json({
        name: "Tutla Wiki public API",
        version: 1,
        docs: abs("/tutla_wiki/features/public-api"),
        reference: abs("/tutla_wiki/api-reference"),
        rate_limit: `${RATE_LIMIT} requests a minute per IP`,
        endpoints: ENDPOINTS.map(([endpoint, description]) => ({ endpoint, description })),
      })
    }
    if (head === "projects") return rest.length ? project(rest[0], rest.slice(1)) : projects()
    if (head === "pages") return rest.length ? page(rest) : error(400, "Add the page's path, e.g. /api/v1/pages/tusk/install")
    if (head === "search") {
      const query = (q.get("q") ?? "").trim().slice(0, MAX_QUERY)
      if (!query) return error(400, "Add ?q= with what to look for")
      const limit = Math.min(50, Math.max(1, Number(q.get("limit")) || 10))
      const hits = await searchWiki(query, limit)
      return json({ query, results: hits.map(({ snippetHtml, ...h }) => ({ ...h, url: abs(h.path), snippet_html: snippetHtml })) })
    }
    if (head === "reference") return reference(rest, q)
    return error(404, "Unknown endpoint", { endpoints: abs("/api/v1") })
  } catch (e) {
    console.error("Error in /api/v1:", e)
    return error(500, "Something went wrong on the wiki's side")
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}
