import { NextRequest, NextResponse } from "next/server"
import { API_SEGMENT, apiRedirectFor } from "@/lib/apiref"

// Pages whose files became part of an API reference answer with a real 308 to
// their new place. Done here rather than in the page, because a redirect made
// while rendering is cached by ISR without its Location header.
export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/|api/|write|how-do-i|favicon|icon|robots|sitemap|llms|content/).+)"],
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname
  const parts = path.split("/").filter(Boolean)
  if (parts.length < 2 || parts[1] === API_SEGMENT || /\.[a-z0-9]+$/i.test(path)) return NextResponse.next()
  try {
    const moved = await apiRedirectFor(decodeURIComponent(path).toLowerCase())
    if (moved) {
      const url = req.nextUrl.clone()
      url.pathname = moved
      return NextResponse.redirect(url, 308)
    }
  } catch {}
  return NextResponse.next()
}
