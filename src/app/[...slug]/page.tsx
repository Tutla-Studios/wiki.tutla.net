import fs from "fs"
import path from "path"
import matter from "gray-matter"
import { getMdxSource } from "@/lib/mdx"
import { readDocsDir } from "@/lib/docs"
import { normalizeToSlug, slugifyHeading } from "@/lib/nav"
import MdxRenderer from "@/components/MdxRenderer"
import DocLayout from "@/components/doc/DocLayout"
import WikiLayout from "@/components/wiki/WikiLayout"
import type { Metadata } from "next"
import { notFound, permanentRedirect, redirect, unstable_rethrow } from "next/navigation"
import { containedPath, isSafeSlug, jsonLdString } from "@/lib/security"
import {
  getAllRemotePages,
  findRemotePage,
  loadRemoteContent,
  remoteTitle,
  githubBlobUrl,
  getProjectSidebar,
  appendRemoteTrees,
  type RemotePage,
  type RemoteContent,
} from "@/lib/github"
import { HOW_DO_I, findHowDoIEntry, getHowDoIProjects, howDoITree } from "@/lib/howdoi"
import { API_SEGMENT, apiRedirectFor, apiSourceSlugSet, getAllApiReferences, getProjectSidebarWithApi } from "@/lib/apiref"
import { renderApiPage, apiPageMetadata } from "@/components/api/renderApi"

const CONTENT_ROOT = path.join(process.cwd(), "content")
const SITE_URL = "https://wiki.tutla.net"
const SITE_NAME = "Tutla Wiki"

// ─── Revalidation (ISR) ───────────────────────────────────────────────────────
// Pages are pre-rendered at build time, then regenerated in the background at
// most every hour so GitHub-synced pages pick up repository changes
// without a rebuild. Must be a literal; matches REVALIDATE in lib/github.ts.
export const revalidate = 3600

// ─── Static params (SSG) ──────────────────────────────────────────────────────
// This tells Next.js to pre-render every .md file at build time.
// Result: static HTML files served instantly, no server needed, perfect for SEO.

export async function generateStaticParams(): Promise<{ slug: string[] }[]> {
  const params: { slug: string[] }[] = []

  function walk(dir: string, parts: string[] = []) {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath, [...parts, entry.name])
      } else if (entry.name.endsWith(".md")) {
        const name = entry.name.replace(/\.md$/, "")
        // index.md → serves as the directory route (e.g. /tutlamc)
        if (name === "index") {
          if (parts.length > 0) params.push({ slug: parts })
        } else {
          params.push({ slug: [...parts, name] })
        }
      }
    }
  }

  walk(CONTENT_ROOT)

  // Generated FAQ pages for any project whose sidebar.json defines an "faq".
  if (fs.existsSync(CONTENT_ROOT)) {
    for (const entry of fs.readdirSync(CONTENT_ROOT, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue
      const config = await getProjectSidebar(entry.name)
      if (config?.faq) params.push({ slug: [entry.name, "faq"] })
    }
  }

  // Generated "How do I" pages, one per FAQ question across all projects.
  params.push({ slug: [HOW_DO_I] })
  for (const p of await getHowDoIProjects()) {
    for (const e of p.entries) params.push({ slug: [HOW_DO_I, e.project, e.slug] })
  }

  // GitHub-backed pages (github.txt mounts)
  for (const page of await getAllRemotePages()) {
    const parts = page.slug.split("/").filter(Boolean)
    if (!params.some((p) => p.slug.join("/").toLowerCase() === parts.join("/").toLowerCase())) {
      params.push({ slug: parts })
    }
  }

  // API reference sections: the landing page and one page per group. Entry
  // pages are rendered on first visit and then cached like the rest.
  for (const ref of await getAllApiReferences()) {
    params.push({ slug: [ref.project, API_SEGMENT] })
    for (const g of ref.groups) params.push({ slug: [ref.project, API_SEGMENT, g.id] })
  }

  // Also include root index
  params.push({ slug: ["index"] })

  // Pages that moved into an API reference only redirect now.
  const moved = await apiSourceSlugSet()
  return params.filter((p) => !moved.has("/" + p.slug.join("/").toLowerCase()))
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resolveFilePath(slugParts: string[]): string | null {
  // Slug segments come straight from the URL: refuse anything that could
  // escape /content (../, encoded separators, dotfiles such as /.env).
  if (!isSafeSlug(slugParts)) return null

  // Try exact match: /content/a/b/c.md
  const dir = containedPath(CONTENT_ROOT, ...slugParts)
  if (!dir) return null
  const direct = dir + ".md"
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct

  // Try index: /content/a/b/c/index.md
  const index = path.join(dir, "index.md")
  if (fs.existsSync(index) && fs.statSync(index).isFile()) return index

  return null
}

function getFirstImage(markdown: string): string | null {
  const match = markdown.match(/!\[.*?\]\((.*?)\)/)
  if (!match) return null
  const url = match[1]
  if (url.startsWith("http")) return url
  return `${SITE_URL}${url.startsWith("/") ? "" : "/"}${url}`
}

function getDocName(filePath: string): string {
  const parts = filePath.split(path.sep)
  const idx = parts.indexOf("content")
  return idx !== -1 && parts.length > idx + 1 ? parts[idx + 1] : ""
}

function findDocRoot(filePath: string): string | null {
  const clean = filePath.endsWith(".md") ? filePath.slice(0, -3) : filePath
  const dir = path.join(CONTENT_ROOT, getDocName(clean))
  const indexPath = path.join(dir, "index.md")
  if (fs.existsSync(indexPath)) {
    const { data } = matter(fs.readFileSync(indexPath, "utf8"))
    if (data.isdoc) return dir
  }
  return null
}

function getEditPath(filePath: string, slugParts: string[]): string {
  // If the file lives at /content/foo.md but is really content/foo/index.md, fix it
  if (
    filePath.startsWith(CONTENT_ROOT) &&
    path.dirname(filePath) === CONTENT_ROOT
  ) {
    const name = path.basename(filePath, ".md")
    return `content/${name}/index.md`
  }
  return filePath.replace(process.cwd() + path.sep, "").replace(/\\/g, "/")
}

// ─── Metadata ─────────────────────────────────────────────────────────────────

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>
}): Promise<Metadata> {
  try {
  const resolvedParams = await params
  const slugParts = (resolvedParams.slug ?? ["index"]).map((s) => s.toLowerCase())
  if (!isSafeSlug(slugParts)) return { title: { absolute: SITE_NAME }, robots: { index: false } }

  if (slugParts[1] === API_SEGMENT) return (await apiPageMetadata(slugParts)) ?? { title: { absolute: SITE_NAME } }

  const filePath = resolveFilePath(slugParts)
  if (!filePath && slugParts[0] === HOW_DO_I) {
    if (slugParts.length === 1) {
      const t = "How do I"
      const d = "Short answers to common questions about Tutla projects, collected from every project's FAQ."
      return {
        title: t,
        description: d,
        alternates: { canonical: `${SITE_URL}/${HOW_DO_I}` },
        openGraph: { title: t, description: d, url: `${SITE_URL}/${HOW_DO_I}`, siteName: SITE_NAME, type: "website" },
      }
    }
    const entry = slugParts.length === 3 ? await findHowDoIEntry(slugParts[1], slugParts[2]) : null
    if (entry) {
      const d = entry.answer.length > 160 ? entry.answer.slice(0, 157).trimEnd() + "…" : entry.answer
      const url = `${SITE_URL}${entry.url}`
      return {
        title: `${entry.question} (${entry.projectTitle})`,
        description: d,
        alternates: { canonical: url },
        openGraph: { title: entry.question, description: d, url, siteName: SITE_NAME, type: "article" },
        twitter: { card: "summary", title: entry.question, description: d },
        robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
      }
    }
    return { title: { absolute: SITE_NAME } }
  }
  if (!filePath) {
    const remote = await findRemotePage(slugParts)
    const remoteContent = remote ? await loadRemoteContent(remote) : null
    if (remote && remoteContent) {
      const rTitle = remoteTitle(remote, remoteContent)
      const rDesc = String(remoteContent.data.summary ?? `${rTitle} on ${SITE_NAME}`)
      const rUrl = `${SITE_URL}${remote.slug}`
      return {
        title: rTitle,
        description: rDesc,
        alternates: { canonical: rUrl },
        openGraph: { title: rTitle, description: rDesc, url: rUrl, siteName: SITE_NAME, type: "article" },
        twitter: { card: "summary", title: rTitle, description: rDesc },
        robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
      }
    }
    if (slugParts.length === 2 && slugParts[1] === "faq" && (await getProjectSidebar(slugParts[0]))?.faq) {
      return {
        title: "FAQ",
        description: `Frequently asked questions about ${slugParts[0]}`,
        alternates: { canonical: `${SITE_URL}/${slugParts.join("/")}` },
      }
    }
    return { title: { absolute: SITE_NAME } }
  }

  const fileContent = fs.readFileSync(filePath, "utf8")
  const { content, data } = matter(fileContent)

  const canonicalUrl = `${SITE_URL}/${slugParts.filter((s) => s !== "index").join("/")}`
  const firstImage = getFirstImage(content)
  const title = data.title ? String(data.title) : { absolute: SITE_NAME }
  const description = data.summary || `${data.title} on ${SITE_NAME}`
  const redir = data.redirect
  if (redir){
    redirect(redir);
  }
  return {
    title,
    description,
    keywords: data.tags ?? [],
    authors: data.author ? [{ name: data.author }] : undefined,

    alternates: {
      canonical: canonicalUrl,
    },

    openGraph: {
      title: data.title ?? SITE_NAME,
      description,
      url: canonicalUrl,
      siteName: SITE_NAME,
      type: "article",
      publishedTime: data.created,
      modifiedTime: data.updated,
      images: firstImage
        ? [{ url: firstImage, width: 1200, height: 630, alt: data.title }]
        : undefined,
    },

    twitter: {
      card: firstImage ? "summary_large_image" : "summary",
      title: data.title ?? SITE_NAME,
      description,
      images: firstImage ? [firstImage] : undefined,
    },

    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true },
    },
  }
  } catch (error) {
    unstable_rethrow(error) // let redirect()/notFound() through
    console.error("Error in generateMetadata:", error)
    return { title: { absolute: SITE_NAME } }
  }
}

// ─── Remote (GitHub) page ─────────────────────────────────────────────────────

async function renderRemote(remote: RemotePage, rc: RemoteContent, slugParts: string[]) {
  const project = slugParts[0]
  const title = remoteTitle(remote, rc)

  let rendered
  try {
    rendered = await getMdxSource(rc.content, "md")
  } catch {
    // Fall back to a plain code block if the markdown can't be compiled.
    const fence = "~~~~~~"
    rendered = await getMdxSource(fence + "\n" + rc.content + "\n" + fence, "md")
  }

  const sidebarConfig = await getProjectSidebarWithApi(project)
  const docsTree = sidebarConfig
    ? sidebarConfig.tree
    : await appendRemoteTrees(readDocsDir(path.join(CONTENT_ROOT, project)), project)
  const canonicalUrl = `${SITE_URL}${remote.slug}`

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: title,
    ...(rc.data.summary ? { description: String(rc.data.summary) } : {}),
    url: canonicalUrl,
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
      <DocLayout
        title={title}
        summary={rc.data.summary ? String(rc.data.summary) : undefined}
        docsTree={docsTree}
        currentSlug={remote.slug}
        headings={rendered.headings}
        editUrl={githubBlobUrl(remote)}
        breadcrumbs={remote.slug.split("/").filter(Boolean)}
        links={sidebarConfig?.links}
      >
        <MdxRenderer mdxSource={rendered.mdxSource} />
      </DocLayout>
    </>
  )
}

// ─── "How do I" pages (generated from FAQs) ───────────────────────────────────

async function renderHowDoI(slugParts: string[]) {
  const projects = await getHowDoIProjects()
  const tree = howDoITree(projects)

  if (slugParts.length === 1) {
    return (
      <DocLayout
        title="How do I"
        docsTree={tree}
        currentSlug={`/${HOW_DO_I}`}
        headings={projects.map((p) => ({ text: p.title, level: 2 }))}
        editUrl="https://github.com/Tutla-Studios/wiki.tutla.net/blob/main/src/lib/howdoi.ts"
        breadcrumbs={[HOW_DO_I]}
      >
        <p>
          Short answers to common questions about Tutla projects. These pages are made from the FAQ of each
          project, so a question added to a project&apos;s FAQ shows up here on its own.
        </p>
        {projects.map((p) => (
          <section key={p.project}>
            <h2 id={slugifyHeading(p.title)}>{p.title}</h2>
            <ul>
              {p.entries.map((e) => (
                <li key={e.slug}>
                  <a href={e.url}>{e.question}</a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p>
          Can&apos;t find your question? Open a ticket in the <a href="https://discord.tutla.net">Tutla Discord</a>.
        </p>
      </DocLayout>
    )
  }

  if (slugParts.length !== 3) return null
  const project = projects.find((p) => p.project === slugParts[1])
  const entry = project?.entries.find((e) => e.slug === slugParts[2])
  if (!project || !entry) return null
  const others = project.entries.filter((e) => e.slug !== entry.slug)

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: entry.question,
        acceptedAnswer: { "@type": "Answer", text: entry.answer },
      },
    ],
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
      <DocLayout
        title={entry.question}
        docsTree={tree}
        currentSlug={entry.url}
        headings={[
          { text: "Read more", level: 2 },
          ...(others.length ? [{ text: `More about ${project.title}`, level: 2 }] : []),
        ]}
        editUrl={project.editUrl}
        breadcrumbs={[HOW_DO_I, project.project]}
      >
        <p>{entry.answer}</p>
        <h2 id="read-more">Read more</h2>
        <ul>
          <li>
            <a href={`/${project.project}`}>{project.title} docs</a>
          </li>
          <li>
            <a href={`/${project.project}/faq`}>{project.title} FAQ</a>
          </li>
        </ul>
        {others.length > 0 && (
          <>
            <h2 id={slugifyHeading(`More about ${project.title}`)}>More about {project.title}</h2>
            <ul>
              {others.map((e) => (
                <li key={e.slug}>
                  <a href={e.url}>{e.question}</a>
                </li>
              ))}
            </ul>
          </>
        )}
      </DocLayout>
    </>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function WikiPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>
}) {
  try {
    const resolvedParams = await params
    const slugParts = (resolvedParams.slug ?? ["index"]).map((s) => s.toLowerCase())
    // Scanner noise (/.env, /../../etc/passwd, …): real 404, nothing rendered or cached.
    if (!isSafeSlug(slugParts)) notFound()

    // API reference section of a project.
    if (slugParts[1] === API_SEGMENT) {
      const page = await renderApiPage(slugParts)
      if (page) return page
      notFound()
    }

    // A page whose file is now part of an API reference lives there instead.
    const moved = await apiRedirectFor("/" + slugParts.filter((s) => s !== "index").join("/"))
    if (moved) permanentRedirect(moved)

    const filePath = resolveFilePath(slugParts)

    // Generated FAQ page — no markdown file backs this route.
    if (!filePath && slugParts.length === 2 && slugParts[1] === "faq") {
      const config = await getProjectSidebarWithApi(slugParts[0])
      if (config?.faq) {
        const project = slugParts[0]
        const faqHeadings = Object.keys(config.faq).map((q) => ({ text: q, level: 2 }))
        return (
          <DocLayout
            title="FAQ"
            docsTree={config.tree}
            currentSlug={`/${project}/faq`}
            headings={faqHeadings}
            editUrl={`https://github.com/Tutla-Studios/wiki.tutla.net/edit/main/content/${project}/sidebar.json`}
            breadcrumbs={[project, "faq"]}
            links={config.links}
          >
            {Object.entries(config.faq).map(([question, answer]) => (
              <section key={question}>
                <h2 id={slugifyHeading(question)}>{question}</h2>
                <p>{answer}</p>
              </section>
            ))}
          </DocLayout>
        )
      }
    }

    // Generated "How do I" pages, built from every project's FAQ.
    if (!filePath && slugParts[0] === HOW_DO_I) {
      const page = await renderHowDoI(slugParts)
      if (page) return page
      notFound()
    }

    // GitHub-backed page (github.txt mount)
    if (!filePath) {
      const remote = await findRemotePage(slugParts)
      const remoteContent = remote ? await loadRemoteContent(remote) : null
      if (remote && remoteContent) return renderRemote(remote, remoteContent, slugParts)
    }

    if (!filePath) notFound()

    const fileContent = fs.readFileSync(filePath, "utf8")
    const { content, data } = matter(fileContent)
    const isDoc = Boolean(data.isdoc)

    const { mdxSource, headings } = await getMdxSource(content)
    const editPath = getEditPath(filePath, slugParts)
    const docRoot = isDoc ? findDocRoot(filePath) : null

    // Sidebar
    let docsTree = null
    let links = undefined
    if (slugParts[0]) {
      const sidebarConfig = await getProjectSidebarWithApi(slugParts[0])
      if (sidebarConfig) {
        docsTree = sidebarConfig.tree
        links = sidebarConfig.links
      } else if (docRoot) {
        docsTree = await appendRemoteTrees(readDocsDir(docRoot), slugParts[0])
      }
    }

    const firstImage = getFirstImage(content)
    const canonicalUrl = `${SITE_URL}/${slugParts.filter((s) => s !== "index").join("/")}`
    const currentSlug = normalizeToSlug(filePath)
    const breadcrumbs = slugParts.filter((s) => s !== "index")
    const editUrl = `https://github.com/Tutla-Studios/wiki.tutla.net/edit/main/${editPath}`
    // Pages kept in this repository can also be edited in the wiki's own editor.
    const writeUrl = `/write?path=${encodeURIComponent(editPath.replace(/^content\//, "").replace(/\.md$/, ""))}`
    const created = data.created ? String(data.created) : undefined
    const updated = data.updated ? String(data.updated) : undefined

    // JSON-LD structured data
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: data.title,
      description: data.summary,
      url: canonicalUrl,
      ...(data.created && { datePublished: data.created }),
      ...(data.updated && { dateModified: data.updated }),
      ...(data.author && { author: { "@type": "Person", name: data.author } }),
      publisher: {
        "@type": "Organization",
        name: SITE_NAME,
        url: SITE_URL,
      },
      ...(firstImage && { image: firstImage }),
    }

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
        />

        {isDoc ? (
          <DocLayout
            title={String(data.title)}
            summary={data.summary ? String(data.summary) : undefined}
            docsTree={docsTree}
            currentSlug={currentSlug}
            headings={headings}
            editUrl={editUrl}
            writeUrl={writeUrl}
            created={created}
            updated={updated}
            breadcrumbs={breadcrumbs}
            links={links}
          >
            <MdxRenderer mdxSource={mdxSource} />
          </DocLayout>
        ) : (
          <WikiLayout
            title={String(data.title)}
            summary={data.summary ? String(data.summary) : undefined}
            headings={headings}
            editUrl={editUrl}
            writeUrl={writeUrl}
            created={created}
            updated={updated}
            image={firstImage}
          >
            <MdxRenderer mdxSource={mdxSource} />
          </WikiLayout>
        )}
      </>
    )
  } catch (error) {
    unstable_rethrow(error) // let redirect()/notFound() through
    console.error("Error in WikiPage:", error)
    return (
      <div className="p-6 bg-red-900/20 text-red-300">
        <h1 className="text-2xl font-bold mb-4">Error Loading Page</h1>
        <p>There was an error loading this page.</p>
      </div>
    )
  }
}