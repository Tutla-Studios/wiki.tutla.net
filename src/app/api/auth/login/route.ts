import { NextRequest, NextResponse } from "next/server"
import { OAUTH_COOKIE, accountUrl, cookieOptions, pkce, safeReturnTo, sign, signInConfigured, siteUrl } from "@/lib/session"
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// Starts "Sign in with Tutla": remembers a PKCE verifier and state in a
// short-lived signed cookie, then sends the browser to account.tutla.net.
export async function GET(req: NextRequest) {
  const rl = rateLimit(`login:${clientIp(req.headers)}`, 20, 60_000)
  if (!rl.ok) return tooManyRequests(rl.retryAfter)
  const returnTo = safeReturnTo(req.nextUrl.searchParams.get("returnTo"))
  if (!signInConfigured()) return NextResponse.redirect(new URL(`/write?error=not_configured`, siteUrl()))

  const { verifier, challenge, state } = pkce()
  const cookie = sign({ state, verifier, returnTo, exp: Date.now() + 10 * 60 * 1000 })
  const url = new URL(`${accountUrl()}/api/oauth/authorize`)
  url.searchParams.set("client_id", process.env.TUTLA_CLIENT_ID!)
  url.searchParams.set("redirect_uri", `${siteUrl()}/api/auth/callback`)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", "identify")
  url.searchParams.set("state", state)
  url.searchParams.set("code_challenge", challenge)
  url.searchParams.set("code_challenge_method", "S256")

  const res = NextResponse.redirect(url)
  res.cookies.set(OAUTH_COOKIE, cookie!, cookieOptions(10 * 60))
  return res
}
