// ─── Signing in to post from the wiki ────────────────────────────────────────
// People sign in with their Tutla Account (OAuth 2.0 with PKCE, see
// /tutla-api/authentication). The wiki keeps no database: who you are lives in
// a signed, HttpOnly cookie that expires after a week.
//
// Environment:
//   TUTLA_CLIENT_ID      the wiki's app on account.tutla.net (required to sign in)
//   TUTLA_CLIENT_SECRET  its secret (optional: PKCE alone works for public apps)
//   WIKI_SESSION_SECRET  32+ random characters that sign the cookies (required)
//   TUTLA_ACCOUNT_URL    defaults to https://account.tutla.net
//   WIKI_EDITORS         comma separated Tutla usernames that may publish at once
import { createHash, createHmac, randomBytes } from "crypto"
import { safeEqual } from "./security"

export const SESSION_COOKIE = "wiki_session"
export const OAUTH_COOKIE = "wiki_oauth"
const SESSION_DAYS = 7

export interface WikiUser {
  id: string
  username: string
  name?: string
  avatarUrl?: string
}

export interface Session {
  user: WikiUser
  exp: number
}

export function accountUrl(): string {
  return (process.env.TUTLA_ACCOUNT_URL || "https://account.tutla.net").replace(/\/+$/, "")
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_BASE_URL || "https://wiki.tutla.net").replace(/\/+$/, "")
}

function secret(): string | null {
  const s = process.env.WIKI_SESSION_SECRET ?? ""
  return s.length >= 32 ? s : null
}

/** True when everything needed to sign in is set. */
export function signInConfigured(): boolean {
  return Boolean(process.env.TUTLA_CLIENT_ID && secret())
}

export function sign(value: unknown): string | null {
  const key = secret()
  if (!key) return null
  const body = Buffer.from(JSON.stringify(value)).toString("base64url")
  const mac = createHmac("sha256", key).update(body).digest("base64url")
  return `${body}.${mac}`
}

export function unsign<T>(token: string | undefined | null): T | null {
  const key = secret()
  if (!key || !token) return null
  const dot = token.lastIndexOf(".")
  if (dot < 1) return null
  const body = token.slice(0, dot)
  const mac = createHmac("sha256", key).update(body).digest("base64url")
  if (!safeEqual(mac, token.slice(dot + 1))) return null
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T
  } catch {
    return null
  }
}

export function readSession(cookieValue: string | undefined): Session | null {
  const s = unsign<Session>(cookieValue)
  if (!s || typeof s.exp !== "number" || s.exp < Date.now() || !s.user?.username) return null
  return s
}

export function newSession(user: WikiUser): { value: string; maxAge: number } | null {
  const maxAge = SESSION_DAYS * 24 * 60 * 60
  const value = sign({ user, exp: Date.now() + maxAge * 1000 } satisfies Session)
  return value ? { value, maxAge } : null
}

export function isEditor(username: string): boolean {
  const list = (process.env.WIKI_EDITORS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(username.toLowerCase())
}

/** Only same-site paths, so the sign-in flow can't be used to bounce people elsewhere. */
export function safeReturnTo(v: string | null | undefined): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\") || /[\x00-\x1f]/.test(v)) return "/write"
  return v.slice(0, 500)
}

export function pkce() {
  const verifier = randomBytes(32).toString("base64url")
  const challenge = createHash("sha256").update(verifier).digest("base64url")
  const state = randomBytes(16).toString("base64url")
  return { verifier, challenge, state }
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge,
})
