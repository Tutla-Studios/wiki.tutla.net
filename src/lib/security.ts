import { createHash, createHmac, timingSafeEqual } from "crypto"
import path from "path"

// ─── Request-path safety ─────────────────────────────────────────────────────
// URL segments are attacker-controlled. Anything that turns them into a
// filesystem path must go through these helpers.

const MAX_SLUG_DEPTH = 12
const MAX_SEGMENT_LENGTH = 120

/**
 * True if every route segment is a plain name: no traversal ("..", "."),
 * no dotfiles (/.env, /.git/config), no path separators, NUL bytes or
 * control characters, and a sane depth and length.
 */
export function isSafeSlug(parts: string[]): boolean {
  if (parts.length === 0 || parts.length > MAX_SLUG_DEPTH) return false
  return parts.every(
    (p) =>
      p.length > 0 &&
      p.length <= MAX_SEGMENT_LENGTH &&
      !p.startsWith(".") &&
      !/[/\\\x00-\x1f\x7f:]/.test(p)
  )
}

/**
 * Join `parts` onto `root` and return the result only if it stays inside
 * `root`. Defence in depth on top of isSafeSlug().
 */
export function containedPath(root: string, ...parts: string[]): string | null {
  const base = path.resolve(root)
  const full = path.resolve(base, ...parts)
  return full === base || full.startsWith(base + path.sep) ? full : null
}

// ─── Output encoding ─────────────────────────────────────────────────────────

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])
}

/**
 * JSON for an inline <script type="application/ld+json">. Plain
 * JSON.stringify lets a title like "</script><script>…" break out of the tag.
 */
export function jsonLdString(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")
}

// ─── Secrets ─────────────────────────────────────────────────────────────────

/** Constant-time string comparison (hashing first equalises lengths). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest()
  const hb = createHash("sha256").update(b).digest()
  return timingSafeEqual(ha, hb)
}

/** Verify a GitHub webhook `X-Hub-Signature-256: sha256=<hex>` header. */
export function verifyGithubSignature(secret: string, body: string, header: string): boolean {
  const expected = "sha256=" + createHmac("sha256", secret).update(body).digest("hex")
  return safeEqual(expected, header)
}

// ─── Rate limiting ───────────────────────────────────────────────────────────
// Fixed-window, in-memory, per process. Good enough for a single container
// behind Coolify's proxy; not shared across replicas.

type Bucket = { count: number; reset: number }
const buckets = new Map<string, Bucket>()
const MAX_BUCKETS = 50_000

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now()
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k)
    if (buckets.size > MAX_BUCKETS) buckets.clear()
  }
  let b = buckets.get(key)
  if (!b || b.reset <= now) {
    b = { count: 0, reset: now + windowMs }
    buckets.set(key, b)
  }
  b.count++
  return { ok: b.count <= limit, retryAfter: Math.ceil((b.reset - now) / 1000) }
}

/**
 * Best-effort client IP. Coolify's Traefik proxy sets X-Real-Ip to the
 * address it received the connection from; otherwise use the right-most
 * X-Forwarded-For hop (the one our proxy appended, not a client-supplied one).
 */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim()
  if (real) return real
  const xff = headers.get("x-forwarded-for")
  if (xff) {
    const hops = xff.split(",").map((s) => s.trim()).filter(Boolean)
    if (hops.length) return hops[hops.length - 1]
  }
  return "unknown"
}

export function tooManyRequests(retryAfter: number): Response {
  return Response.json(
    { ok: false, error: "rate_limited" },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  )
}
