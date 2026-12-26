// "How do I" pages, generated from the `faq` of every project's sidebar.json
// (local or synced from GitHub). Nothing is written by hand: add or change a
// question in a project's FAQ and its page appears here on the next
// revalidation. See /tutla_wiki/features/how-do-i.
import fs from "fs"
import path from "path"
import matter from "gray-matter"
import type { DocNode } from "./docs"
import { findMountsForProject, findRemotePage, getProjectSidebar, loadRemoteContent, remoteTitle } from "./github"
import { loadSidebarConfig } from "./docs"
import { slugifyHeading } from "./nav"

const CONTENT_ROOT = path.join(process.cwd(), "content")
export const HOW_DO_I = "how-do-i"

export interface HowDoIEntry {
  project: string
  projectTitle: string
  question: string
  answer: string
  slug: string
  url: string
}

export interface HowDoIProject {
  project: string
  title: string
  /** Where the project's FAQ is edited: its sidebar.json, here or on GitHub. */
  editUrl: string
  entries: HowDoIEntry[]
}

function faqEditUrl(project: string): string {
  if (loadSidebarConfig(project)?.faq) {
    return `https://github.com/Tutla-Studios/wiki.tutla.net/edit/main/content/${project}/sidebar.json`
  }
  const mount = [...findMountsForProject(project)].sort((a, b) => a.parts.length - b.parts.length)[0]
  if (!mount) return `https://github.com/Tutla-Studios/wiki.tutla.net/tree/main/content/${project}`
  const file = (mount.subpath ? mount.subpath.replace(/\/+$/, "") + "/" : "") + "sidebar.json"
  return `https://github.com/${mount.owner}/${mount.repo}/${mount.ref === "HEAD" ? "blob" : "edit"}/${mount.ref}/${file}`
}

async function projectTitle(project: string): Promise<string> {
  const index = path.join(CONTENT_ROOT, project, "index.md")
  try {
    if (fs.existsSync(index)) {
      const { data } = matter(fs.readFileSync(index, "utf8"))
      if (data.title) return String(data.title)
    }
    const remote = await findRemotePage([project])
    const rc = remote ? await loadRemoteContent(remote) : null
    if (remote && rc) return remoteTitle(remote, rc)
  } catch {}
  return project
}

export async function getHowDoIProjects(): Promise<HowDoIProject[]> {
  if (!fs.existsSync(CONTENT_ROOT)) return []
  const result: HowDoIProject[] = []
  const dirs = fs
    .readdirSync(CONTENT_ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== HOW_DO_I)
    .map((e) => e.name)
    .sort()
  for (const project of dirs) {
    const config = await getProjectSidebar(project)
    if (!config?.faq) continue
    const title = await projectTitle(project)
    const used = new Set<string>()
    const entries: HowDoIEntry[] = []
    for (const [question, answer] of Object.entries(config.faq)) {
      let slug = slugifyHeading(question) || "question"
      for (let n = 2; used.has(slug); n++) slug = `${slugifyHeading(question)}-${n}`
      used.add(slug)
      entries.push({ project, projectTitle: title, question, answer, slug, url: `/${HOW_DO_I}/${project}/${slug}` })
    }
    result.push({ project, title, editUrl: faqEditUrl(project), entries })
  }
  return result
}

export async function getHowDoIEntries(): Promise<HowDoIEntry[]> {
  return (await getHowDoIProjects()).flatMap((p) => p.entries)
}

export async function findHowDoIEntry(project: string, slug: string): Promise<HowDoIEntry | null> {
  const p = (await getHowDoIProjects()).find((x) => x.project === project)
  return p?.entries.find((e) => e.slug === slug) ?? null
}

export function howDoITree(projects: HowDoIProject[]): DocNode[] {
  return [
    { name: "Introduction", path: `/${HOW_DO_I}`, isDir: false },
    ...projects.map((p) => ({
      name: p.title,
      path: p.title,
      isDir: true,
      children: p.entries.map((e) => ({ name: e.question, path: e.url, isDir: false })),
    })),
  ]
}
