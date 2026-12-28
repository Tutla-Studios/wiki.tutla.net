import { NextRequest, NextResponse } from "next/server"
import { getMdxSource } from "@/lib/mdx"
import { MAX_MARKDOWN } from "@/lib/posting"
import { clientIp, rateLimit } from "@/lib/security"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// Live preview for the editor: compiles the Markdown exactly like a published
// page (MDX, same plugins) and returns it for the browser to render.
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin")
  if (!origin || origin !== req.nextUrl.origin) return NextResponse.json({ error: "Wrong origin" }, { status: 403 })
  const rl = rateLimit(`preview:${clientIp(req.headers)}`, 90, 60_000)
  if (!rl.ok) return NextResponse.json({ error: "Slow down a little" }, { status: 429 })

  let markdown = ""
  try {
    const body = await req.json()
    markdown = typeof body.markdown === "string" ? body.markdown : ""
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }
  if (markdown.length > MAX_MARKDOWN) return NextResponse.json({ error: "Too long to preview" }, { status: 413 })

  try {
    const { mdxSource, headings } = await getMdxSource(markdown, "mdx")
    return NextResponse.json({ mdxSource, headings })
  } catch (e) {
    // Pages are compiled as MDX, so a stray { or < breaks them. Say where.
    const lines = e instanceof Error ? e.message.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("[next-mdx-remote]")) : []
    const message = lines.slice(0, 2).join(" ").slice(0, 300) || "This page can't be compiled."
    return NextResponse.json({ error: message }, { status: 422 })
  }
}
