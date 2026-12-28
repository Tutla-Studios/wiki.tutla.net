// Reading any wiki page as data: used by the public API and the editor.
import fs from "fs"
import path from "path"
import matter from "gray-matter"
import { containedPath, isSafeSlug } from "./security"
import { findRemotePage, githubBlobUrl, loadRemoteContent, remoteTitle } from "./github"

const CONTENT_ROOT = path.join(process.cwd(), "content")
const WIKI_REPO = "Tutla-Studios/wiki.tutla.net"

export interface PageData {
  path: string
  url: string
  title: string
  summary: string
  source: "local" | "github"
  /** Path of the file inside this repository, for local pages. */
  file?: string
  editUrl: string
  frontmatter: Record<string, unknown>
  markdown: string
}

/** content/<parts>.md or content/<parts>/index.md, never outside /content. */
export function resolveLocalFile(parts: string[]): string | null {
  if (!isSafeSlug(parts)) return null
  const dir = containedPath(CONTENT_ROOT, ...parts)
  if (!dir) return null
  for (const candidate of [dir + ".md", path.join(dir, "index.md")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

export function splitPath(p: string): string[] {
  return p
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
}

export async function loadPage(pagePath: string): Promise<PageData | null> {
  const parts = splitPath(pagePath).map((s) => s.toLowerCase())
  if (parts.length === 0 || !isSafeSlug(parts)) return null
  const slug = "/" + parts.join("/")

  const file = resolveLocalFile(parts)
  if (file) {
    const { data, content } = matter(fs.readFileSync(file, "utf8"))
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/")
    return {
      path: slug,
      url: slug,
      title: String(data.title ?? parts[parts.length - 1]),
      summary: String(data.summary ?? ""),
      source: "local",
      file: rel,
      editUrl: `https://github.com/${WIKI_REPO}/edit/main/${rel}`,
      frontmatter: JSON.parse(JSON.stringify(data)),
      markdown: content,
    }
  }

  const remote = await findRemotePage(parts)
  const rc = remote ? await loadRemoteContent(remote) : null
  if (!remote || !rc) return null
  return {
    path: remote.slug,
    url: remote.slug,
    title: remoteTitle(remote, rc),
    summary: String(rc.data.summary ?? ""),
    source: "github",
    editUrl: githubBlobUrl(remote),
    frontmatter: JSON.parse(JSON.stringify(rc.data)),
    markdown: rc.content,
  }
}
