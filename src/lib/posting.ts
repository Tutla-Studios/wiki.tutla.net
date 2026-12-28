// ─── Posting from the wiki ───────────────────────────────────────────────────
// A page written in /write is sent to GitHub as a pull request on this
// repository, so every change is reviewed and kept in git history. People in
// WIKI_EDITORS can merge their own right away. Needs a token that can write
// to the repository: the same GITHUB_TOKEN the sync uses, so it needs
// Contents and Pull requests: Read and write on this repository.
//   WIKI_REPO     defaults to Tutla-Studios/wiki.tutla.net
//   WIKI_BRANCH   defaults to main
import fs from "fs"
import path from "path"
import matter from "gray-matter"
import { findGithubMounts } from "./github"
import { containedPath } from "./security"
import { listProjects } from "./apiref"
import type { WikiUser } from "./session"

const CONTENT_ROOT = path.join(process.cwd(), "content")

export const repo = () => process.env.WIKI_REPO || "Tutla-Studios/wiki.tutla.net"
export const baseBranch = () => process.env.WIKI_BRANCH || "main"
const token = () => process.env.GITHUB_TOKEN || ""

export function postingConfigured(): boolean {
  return Boolean(token())
}

const SEGMENT = /^[a-z0-9][a-z0-9_-]{0,79}$/
export const MAX_MARKDOWN = 200_000

/** Folders whose pages come from GitHub sync: those are edited in their own repository. */
function syncedPrefixes(): string[] {
  return findGithubMounts().map((m) => m.prefix.toLowerCase())
}

export interface PostTarget {
  parts: string[]
  /** e.g. content/tutla_wiki/guides/my-page.md */
  file: string
  exists: boolean
}

export type TargetError = "bad_path" | "synced" | "exists" | "missing"

/** Where a page path is stored. A path that is a folder with an index.md edits that index. */
export function resolveTarget(rawPath: string, mode: "new" | "edit"): PostTarget | TargetError {
  const parts = rawPath
    .toLowerCase()
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length < 1 || parts.length > 6 || !parts.every((p) => SEGMENT.test(p) && p !== "index")) return "bad_path"
  const slug = "/" + parts.join("/")
  if (syncedPrefixes().some((p) => slug === p || slug.startsWith(p + "/"))) return "synced"
  if (["write", "api", "how-do-i", "faq", "api-reference"].includes(parts[parts.length - 1]) && parts.length <= 2) return "bad_path"

  const dir = containedPath(CONTENT_ROOT, ...parts)
  if (!dir) return "bad_path"
  const asIndex = path.join(dir, "index.md")
  const asFile = dir + ".md"
  const existing = fs.existsSync(asFile) ? asFile : fs.existsSync(asIndex) ? asIndex : null
  if (mode === "new" && existing) return "exists"
  if (mode === "edit" && !existing) return "missing"
  // A brand new project folder gets an index.md, a page inside a project a <name>.md.
  const target = existing ?? (parts.length === 1 ? asIndex : asFile)
  return { parts, file: path.relative(process.cwd(), target).replace(/\\/g, "/"), exists: Boolean(existing) }
}

/** Local project folders a new page can go in (not the GitHub-synced ones). */
export function writableProjects(): { id: string; title: string; isdoc: boolean }[] {
  const synced = new Set(syncedPrefixes())
  return listProjects()
    .filter((p) => !synced.has("/" + p.toLowerCase()))
    .map((p) => {
      let title = p
      let isdoc = false
      const index = path.join(CONTENT_ROOT, p, "index.md")
      try {
        if (fs.existsSync(index)) {
          const { data } = matter(fs.readFileSync(index, "utf8"))
          if (data.title) title = String(data.title)
          isdoc = Boolean(data.isdoc)
        }
      } catch {}
      return { id: p, title, isdoc }
    })
}

export interface PostInput {
  path: string
  mode: "new" | "edit"
  title: string
  summary: string
  tags: string[]
  isdoc: boolean
  markdown: string
  message: string
}

/** The file as it will be committed: frontmatter kept from the old file where there was one. */
export function buildFile(input: PostInput, target: PostTarget, user: WikiUser): string {
  let old: Record<string, unknown> = {}
  if (target.exists) {
    try {
      old = matter(fs.readFileSync(path.join(process.cwd(), target.file), "utf8")).data
    } catch {}
  }
  const today = new Date().toISOString().slice(0, 10)
  const data: Record<string, unknown> = {
    ...old,
    title: input.title,
    summary: input.summary || undefined,
    created: old.created ?? today,
    updated: today,
    author: old.author ?? user.username,
    tags: input.tags.length ? input.tags : undefined,
    isdoc: input.isdoc || undefined,
  }
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k]
  return matter.stringify(input.markdown.replace(/\r\n/g, "\n").trimEnd() + "\n", data)
}

// ─── GitHub ──────────────────────────────────────────────────────────────────

class GithubError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function gh<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.github.com${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "wiki.tutla.net",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new GithubError(res.status, `${method} ${url.split("?")[0]} failed (${res.status}): ${text.slice(0, 200)}`)
  }
  return (res.status === 204 ? null : await res.json()) as T
}

export interface PostResult {
  pr: string
  number: number
  branch: string
  merged: boolean
}

export async function submitPost(input: PostInput, target: PostTarget, user: WikiUser, publish: boolean): Promise<PostResult> {
  const r = repo()
  const base = baseBranch()
  const content = buildFile(input, target, user)
  const stamp = Date.now().toString(36)
  const safeUser = user.username.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 30)
  const branch = `wiki-post/${safeUser}-${target.parts.join("-").slice(0, 60)}-${stamp}`

  const ref = await gh<{ object: { sha: string } }>("GET", `/repos/${r}/git/ref/heads/${encodeURIComponent(base)}`)
  await gh("POST", `/repos/${r}/git/refs`, { ref: `refs/heads/${branch}`, sha: ref.object.sha })

  let sha: string | undefined
  if (target.exists) {
    const cur = await gh<{ sha: string }>("GET", `/repos/${r}/contents/${target.file.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`)
    sha = cur.sha
  }
  const pagePath = "/" + target.parts.join("/")
  const verb = target.exists ? "Update" : "Add"
  const subject = `${verb} ${pagePath}${input.message ? `: ${input.message}` : ""}`.slice(0, 120)
  await gh("PUT", `/repos/${r}/contents/${target.file.split("/").map(encodeURIComponent).join("/")}`, {
    message: `${subject}\n\nPosted from the wiki by ${user.username} (Tutla account ${user.id}).`,
    content: Buffer.from(content, "utf8").toString("base64"),
    branch,
    ...(sha ? { sha } : {}),
  })

  const pr = await gh<{ html_url: string; number: number }>("POST", `/repos/${r}/pulls`, {
    title: subject,
    head: branch,
    base,
    body: [
      `${verb === "Add" ? "New page" : "Edit to"} \`${pagePath}\`, written in the wiki editor by **${user.username}**${user.name ? ` (${user.name})` : ""}.`,
      input.message ? `\n> ${input.message.replace(/\n/g, "\n> ")}` : "",
      `\nFile: \`${target.file}\``,
      `\nMerging this deploys the wiki, which publishes the page.`,
    ].join("\n"),
    maintainer_can_modify: true,
  })

  let merged = false
  if (publish) {
    try {
      await gh("PUT", `/repos/${r}/pulls/${pr.number}/merge`, { merge_method: "squash", commit_title: `${subject} (#${pr.number})` })
      merged = true
      await gh("DELETE", `/repos/${r}/git/refs/heads/${branch}`).catch(() => {})
    } catch (e) {
      console.error("Could not merge wiki post:", e)
    }
  }
  return { pr: pr.html_url, number: pr.number, branch, merged }
}

export function githubStatus(e: unknown): number {
  return e instanceof GithubError ? e.status : 0
}
