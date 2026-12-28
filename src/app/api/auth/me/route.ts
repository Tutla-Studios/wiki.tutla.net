import { NextRequest, NextResponse } from "next/server"
import { SESSION_COOKIE, isEditor, readSession, signInConfigured } from "@/lib/session"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const s = readSession(req.cookies.get(SESSION_COOKIE)?.value)
  return NextResponse.json(
    { configured: signInConfigured(), user: s?.user ?? null, editor: s ? isEditor(s.user.username) : false },
    { headers: { "Cache-Control": "no-store" } }
  )
}
