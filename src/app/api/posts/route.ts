import { NextRequest, NextResponse } from "next/server"
import { SESSION_COOKIE, isEditor, readSession } from "@/lib/session"
import { MAX_MARKDOWN, githubStatus, postingConfigured, resolveTarget, submitPost, type PostInput } from "@/lib/posting"
import { rateLimit } from "@/lib/security"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const ERRORS: Record<string, [number, string]> = {
  bad_path: [400, "Use lowercase letters, numbers, - and _ for the page's address, like tutla_wiki/guides/my-page."],
  synced: [409, "That page comes from a project's GitHub repository, so edit it there."],
  exists: [409, "A page already lives at that address. Open it and press Edit to change it."],
  missing: [404, "There is no page at that address to edit."],
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : ""
}

// Sends a page written in /write to GitHub as a pull request.
export async function POST(req: NextRequest) {
  // Same-origin only: the form posts JSON from the wiki itself.
  const origin = req.headers.get("origin")
  if (!origin || origin !== req.nextUrl.origin) return NextResponse.json({ error: "Wrong origin" }, { status: 403 })

  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value)
  if (!session) return NextResponse.json({ error: "Sign in with your Tutla account first." }, { status: 401 })
  if (!postingConfigured()) return NextResponse.json({ error: "Posting from the wiki isn't switched on yet." }, { status: 503 })

  const rl = rateLimit(`post:${session.user.id}`, 10, 60 * 60_000)
  if (!rl.ok) return NextResponse.json({ error: "That's a lot of posts in an hour. Try again later." }, { status: 429 })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }

  const input: PostInput = {
    path: str(body.path, 300),
    mode: body.mode === "edit" ? "edit" : "new",
    title: str(body.title, 150).trim(),
    summary: str(body.summary, 300).trim(),
    tags: Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === "string").map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 12) : [],
    isdoc: body.isdoc === true,
    markdown: str(body.markdown, MAX_MARKDOWN + 1),
    message: str(body.message, 200).trim(),
  }
  if (!input.title) return NextResponse.json({ error: "Give the page a title." }, { status: 400 })
  if (!input.markdown.trim()) return NextResponse.json({ error: "The page is empty." }, { status: 400 })
  if (input.markdown.length > MAX_MARKDOWN) return NextResponse.json({ error: "The page is too long (200,000 characters at most)." }, { status: 413 })

  const target = resolveTarget(input.path, input.mode)
  if (typeof target === "string") {
    const [status, error] = ERRORS[target]
    return NextResponse.json({ error }, { status })
  }

  const publish = body.publish === true && isEditor(session.user.username)
  try {
    const result = await submitPost(input, target, session.user, publish)
    return NextResponse.json({ ok: true, ...result, path: "/" + target.parts.join("/") })
  } catch (e) {
    console.error("Wiki post failed:", e)
    const status = githubStatus(e)
    const error =
      status === 401 || status === 403 || status === 404
        ? "The wiki can't write to its GitHub repository yet. The token it uses needs permission to create branches and pull requests."
        : "GitHub didn't take the page just now. Your draft is saved in this browser, so try again in a minute."
    return NextResponse.json({ error }, { status: 502 })
  }
}
