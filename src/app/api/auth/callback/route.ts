import { NextRequest, NextResponse } from "next/server"
import {
  OAUTH_COOKIE,
  SESSION_COOKIE,
  accountUrl,
  cookieOptions,
  newSession,
  safeReturnTo,
  siteUrl,
  unsign,
  type WikiUser,
} from "@/lib/session"
import { clientIp, rateLimit, safeEqual, tooManyRequests } from "@/lib/security"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

interface Pending {
  state: string
  verifier: string
  returnTo: string
  exp: number
}

function fail(reason: string) {
  const res = NextResponse.redirect(new URL(`/write?error=${encodeURIComponent(reason)}`, siteUrl()))
  res.cookies.delete(OAUTH_COOKIE)
  return res
}

// account.tutla.net sends the browser back here with a code. Swap it for a
// token, read who signed in, and keep only that in the session cookie.
export async function GET(req: NextRequest) {
  const rl = rateLimit(`callback:${clientIp(req.headers)}`, 20, 60_000)
  if (!rl.ok) return tooManyRequests(rl.retryAfter)

  const q = req.nextUrl.searchParams
  if (q.get("error")) return fail("denied")
  const pending = unsign<Pending>(req.cookies.get(OAUTH_COOKIE)?.value)
  const code = q.get("code")
  const state = q.get("state") ?? ""
  if (!pending || pending.exp < Date.now() || !code || !safeEqual(state, pending.state)) return fail("expired")

  try {
    const tokenRes = await fetch(`${accountUrl()}/api/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: `${siteUrl()}/api/auth/callback`,
        client_id: process.env.TUTLA_CLIENT_ID,
        code_verifier: pending.verifier,
        ...(process.env.TUTLA_CLIENT_SECRET ? { client_secret: process.env.TUTLA_CLIENT_SECRET } : {}),
      }),
      cache: "no-store",
    })
    if (!tokenRes.ok) return fail("token")
    const { access_token } = (await tokenRes.json()) as { access_token?: string }
    if (!access_token) return fail("token")

    const infoRes = await fetch(`${accountUrl()}/api/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${access_token}`, Accept: "application/json" },
      cache: "no-store",
    })
    if (!infoRes.ok) return fail("userinfo")
    const info = (await infoRes.json()) as Record<string, unknown>
    const raw = (info.user && typeof info.user === "object" ? info.user : info) as Record<string, unknown>
    if (typeof raw.username !== "string" || !raw.username) return fail("userinfo")
    const user: WikiUser = {
      id: String(raw.id ?? raw.sub ?? raw.username),
      username: raw.username,
      ...(typeof raw.name === "string" ? { name: raw.name } : {}),
      ...(typeof raw.avatarUrl === "string" && raw.avatarUrl.startsWith("https://") ? { avatarUrl: raw.avatarUrl } : {}),
    }

    const session = newSession(user)
    if (!session) return fail("not_configured")
    const res = NextResponse.redirect(new URL(safeReturnTo(pending.returnTo), siteUrl()))
    res.cookies.set(SESSION_COOKIE, session.value, cookieOptions(session.maxAge))
    res.cookies.delete(OAUTH_COOKIE)
    return res
  } catch (e) {
    console.error("Sign-in callback failed:", e)
    return fail("network")
  }
}
