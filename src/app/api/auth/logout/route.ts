import { NextRequest, NextResponse } from "next/server"
import { SESSION_COOKIE } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
  // Same-origin only, so another site can't sign people out.
  const origin = req.headers.get("origin")
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ ok: false }, { status: 403 })
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
