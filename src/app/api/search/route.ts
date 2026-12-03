import { NextRequest, NextResponse } from "next/server"
import Fuse, { FuseResultMatch } from "fuse.js"
import { makeSearchIndex } from "@/lib/search"
import { clientIp, escapeHtml, rateLimit, tooManyRequests } from "@/lib/security"

const MAX_QUERY_LENGTH = 100
const RATE_LIMIT = 60 // requests per IP per minute

type Doc = { title: string; summary: string; path: string; content: string }

let fuse: Fuse<Doc> | null = null
let building: Promise<void> | null = null
let docs: Doc[] = []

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
  if (fuse) return
  // Build the index once even if many requests arrive while it is building.
  building ??= buildFuse().finally(() => (building = null))
  await building
}

async function buildFuse() {
  docs = (await makeSearchIndex()).map(d => ({ ...d, content: stripMd(d.content) }))
  fuse = new Fuse(docs, {
    keys: ["title", "summary", "content"],
    threshold: 0.3,
    includeMatches: true,
    ignoreLocation: true,
    findAllMatches: true,
    minMatchCharLength: 2,
  })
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


export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const rl = rateLimit(`search:${clientIp(req.headers)}`, RATE_LIMIT, 60_000)
  if (!rl.ok) return tooManyRequests(rl.retryAfter)

  try {
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH)
    if (!q) return NextResponse.json([])
    await ensureFuse()

    const res = (fuse as Fuse<Doc>).search(q, { limit: 10 })
    const payload = res.map(r => {
      const m =
        r.matches?.find(mm => mm.key === "content") ||
        r.matches?.find(mm => mm.key === "summary") ||
        r.matches?.find(mm => mm.key === "title")
      return {
        title: r.item.title,
        summary: r.item.summary,
        path: r.item.path,
        // Always safe HTML; falls back to the escaped summary.
        snippetHtml: (m && snippetHtmlFromMatch(m)) || escapeHtml(String(r.item.summary ?? "")),
      }
    })
    return NextResponse.json(payload)
  } catch (error) {
    console.error("Error in /api/search:", error)
    return NextResponse.json([], { status: 200 })
  }
}
