import { NextRequest, NextResponse } from "next/server"
import { searchWiki } from "@/lib/search"
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security"

const MAX_QUERY_LENGTH = 100
const RATE_LIMIT = 60 // requests per IP per minute

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const rl = rateLimit(`search:${clientIp(req.headers)}`, RATE_LIMIT, 60_000)
  if (!rl.ok) return tooManyRequests(rl.retryAfter)

  try {
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH)
    if (!q) return NextResponse.json([])
    return NextResponse.json(await searchWiki(q, 10))
  } catch (error) {
    console.error("Error in /api/search:", error)
    return NextResponse.json([], { status: 200 })
  }
}
