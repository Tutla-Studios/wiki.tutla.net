import fs from "fs"
import path from "path"
import matter from "gray-matter"
import type { Metadata } from "next"
import { cookies } from "next/headers"
import { SESSION_COOKIE, isEditor, readSession, signInConfigured } from "@/lib/session"
import { postingConfigured, repo, baseBranch, resolveTarget, writableProjects } from "@/lib/posting"
import WriteEditor, { type EditorPage } from "@/components/write/WriteEditor"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Write a page — Tutla Wiki",
  description: "Write or edit a Tutla Wiki page in the browser, with a live preview.",
  robots: { index: false, follow: false },
}

const ERRORS: Record<string, string> = {
  not_configured: "Signing in isn't switched on for the wiki yet.",
  denied: "You didn't allow the wiki to see your Tutla account, so you're not signed in.",
  expired: "That sign-in took too long or was started in another tab. Try again.",
  token: "Tutla Account didn't accept the sign-in. Try again.",
  userinfo: "The wiki couldn't read your Tutla account. Try again.",
  network: "The wiki couldn't reach Tutla Account. Try again in a minute.",
}

export default async function WritePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ""
  const session = readSession((await cookies()).get(SESSION_COOKIE)?.value)
  const editPath = one(q.path).replace(/^\/+|\/+$/g, "")

  let page: EditorPage | null = null
  let notice: string | null = null
  if (editPath) {
    const target = resolveTarget(editPath, "edit")
    if (target === "synced") notice = "This page comes from its project's GitHub repository. Its Edit on GitHub link opens it there."
    else if (typeof target === "string") notice = "There's no page at that address, so this starts a new one."
    else {
      const { data, content } = matter(fs.readFileSync(path.join(process.cwd(), target.file), "utf8"))
      page = {
        path: target.parts.join("/"),
        title: String(data.title ?? ""),
        summary: String(data.summary ?? ""),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        isdoc: Boolean(data.isdoc),
        markdown: content.replace(/^\n+/, ""),
        file: target.file,
      }
    }
  }

  return (
    <WriteEditor
      initial={page}
      newPath={page ? "" : editPath}
      projects={writableProjects()}
      user={session?.user ?? null}
      editor={session ? isEditor(session.user.username) : false}
      signIn={signInConfigured()}
      posting={postingConfigured()}
      repo={repo()}
      branch={baseBranch()}
      notice={notice ?? (ERRORS[one(q.error)] || null)}
    />
  )
}
