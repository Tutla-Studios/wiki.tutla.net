import { revalidatePath } from "next/cache"
import { clearGithubCache } from "@/lib/github"
import { clearApiCache } from "@/lib/apiref"
import { clientIp, rateLimit, safeEqual, tooManyRequests, verifyGithubSignature } from "@/lib/security"

// Refresh GitHub-synced content immediately instead of waiting for the
// 1-hour revalidation window. Requires REVALIDATE_SECRET (at least 32 chars).
//
// Accepted credentials, most to least preferred:
//   1. GitHub webhook signature: set the webhook's "Secret" to REVALIDATE_SECRET
//      and use https://wiki.tutla.net/api/revalidate as the URL (no secret in it).
//   2. Header:  curl -X POST -H "Authorization: Bearer $REVALIDATE_SECRET" https://wiki.tutla.net/api/revalidate
//   3. Legacy query string ?secret=... (still works, but ends up in proxy logs).

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const MIN_SECRET_LENGTH = 32
const MAX_BODY_BYTES = 1_000_000

function unauthorized() {
  return Response.json({ ok: false, error: "unauthorized" }, { status: 401 })
}

export async function POST(req: Request) {
  const rl = rateLimit(`revalidate:${clientIp(req.headers)}`, 10, 60_000)
  if (!rl.ok) return tooManyRequests(rl.retryAfter)

  const secret = process.env.REVALIDATE_SECRET ?? ""
  if (secret.length < MIN_SECRET_LENGTH) {
    console.error(`/api/revalidate disabled: REVALIDATE_SECRET must be at least ${MIN_SECRET_LENGTH} characters`)
    return unauthorized()
  }

  const signature = req.headers.get("x-hub-signature-256")
  let ok = false
  if (signature) {
    const len = Number(req.headers.get("content-length") ?? 0)
    if (len > MAX_BODY_BYTES) return Response.json({ ok: false, error: "too_large" }, { status: 413 })
    const body = await req.text()
    ok = body.length <= MAX_BODY_BYTES && verifyGithubSignature(secret, body, signature)
  } else {
    const auth = req.headers.get("authorization") ?? ""
    const given = auth.startsWith("Bearer ")
      ? auth.slice("Bearer ".length).trim()
      : new URL(req.url).searchParams.get("secret") ?? ""
    ok = given.length > 0 && safeEqual(given, secret)
  }
  if (!ok) return unauthorized()

  clearGithubCache()
  clearApiCache()
  revalidatePath("/", "layout") // every page, plus their cached GitHub fetches
  return Response.json({ ok: true, revalidated: Date.now() })
}
