import Link from "next/link"
import { ReactNode } from "react"
import { ChevronLeft, ChevronRight, Github, PenLine } from "lucide-react"
import { DocNode, SidebarLinks } from "@/lib/docs"
import { flattenLeaves, getPrevNext } from "@/lib/nav"
import DocSidebar from "./DocSidebar"
import DocToc from "./DocToc"
import DocNavbar from "./DocNavbar"
import LegalLinks from "@/components/LegalLinks"
import ReadingProgress from "@/components/ui/ReadingProgress"

interface DocLayoutProps {
  title: string
  /** Shown under the title, from the page's summary. */
  summary?: string
  docsTree?: DocNode[] | null
  currentSlug: string
  headings: { text: string; level: number; id?: string }[]
  editUrl: string
  /** Opens the page in the wiki's own editor, for pages kept in this repository. */
  writeUrl?: string
  created?: string
  updated?: string
  breadcrumbs: string[]
  /** Link every crumb, for pages whose parent paths are all pages (API reference). */
  linkAllCrumbs?: boolean
  links?: SidebarLinks
  /** Small labels next to the title, such as an API entry's kind. */
  badges?: ReactNode
  /** Extra controls under the title, such as the API reference search. */
  toolbar?: ReactNode
  /** Title shown at the top of the sidebar, when it differs from the page title. */
  sidebarTitle?: string
  sidebarHref?: string
  children: ReactNode
}

function fmt(date: string) {
  const d = new Date(date)
  if (isNaN(d.getTime())) return date
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
}

function crumbLabel(crumb: string) {
  return crumb.replace(/[-_]/g, " ")
}

export default function DocLayout({
  title,
  summary,
  docsTree,
  currentSlug,
  headings,
  editUrl,
  writeUrl,
  created,
  updated,
  breadcrumbs,
  linkAllCrumbs,
  links,
  badges,
  toolbar,
  sidebarTitle,
  sidebarHref,
  children,
}: DocLayoutProps) {
  const { prev, next } = getPrevNext(docsTree, currentSlug)
  const sideTitle = sidebarTitle ?? title
  // A folder without an index page has no URL, so its crumb is plain text rather than a link to a 404.
  const pages = new Set(flattenLeaves(docsTree).map((l) => l.slug.toLowerCase()))
  const crumbIsPage = (href: string, i: number) => linkAllCrumbs || i === 0 || pages.has(href.toLowerCase())

  return (
    <div className="min-h-screen bg-canvas text-fg">
      <ReadingProgress />
      <DocNavbar title={sideTitle} docsTree={docsTree} currentSlug={currentSlug} links={links} sidebarHref={sidebarHref} />

      <div className="mx-auto flex w-full max-w-[90rem]">
        {/* Left sidebar */}
        <aside className="scroll-quiet sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 overflow-y-auto border-r border-line/70 px-3 py-6 lg:block">
          <DocSidebar title={sideTitle} docsTree={docsTree} currentSlug={currentSlug} href={sidebarHref} />
        </aside>

        {/* Content */}
        <main className="min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-14">
          <div className="mx-auto max-w-[46rem] animate-fade-up">
            {breadcrumbs.length > 0 && (
              <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                {breadcrumbs.map((crumb, i) => {
                  const href = "/" + breadcrumbs.slice(0, i + 1).join("/")
                  const last = i === breadcrumbs.length - 1
                  return (
                    <span key={i} className="flex items-center gap-1.5">
                      {last ? (
                        <span className="capitalize text-fg">{crumbLabel(crumb)}</span>
                      ) : !crumbIsPage(href, i) ? (
                        <span className="capitalize text-muted">{crumbLabel(crumb)}</span>
                      ) : (
                        <Link href={href} className="capitalize text-muted no-underline transition-colors hover:text-fg">
                          {crumbLabel(crumb)}
                        </Link>
                      )}
                      {!last && <ChevronRight size={11} className="text-faint" />}
                    </span>
                  )
                })}
              </nav>
            )}

            <div className="mb-2 flex flex-wrap items-center gap-2">{badges}</div>
            <h1 className="mb-3 break-words text-[2.1rem] font-semibold leading-tight tracking-tight text-fg-strong sm:text-[2.5rem]">
              {title}
            </h1>
            {summary && <p className="mb-4 text-lg leading-relaxed text-muted">{summary}</p>}

            <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-5 text-sm text-muted">
              {updated ? (
                <time dateTime={updated}>Updated {fmt(updated)}</time>
              ) : created ? (
                <time dateTime={created}>Added {fmt(created)}</time>
              ) : null}
              <span className="ml-auto flex items-center gap-1">
                {writeUrl && (
                  <Link
                    href={writeUrl}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-muted no-underline transition-colors hover:bg-surface hover:text-fg"
                  >
                    <PenLine size={14} /> Edit
                  </Link>
                )}
                <a
                  href={editUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-muted no-underline transition-colors hover:bg-surface hover:text-fg"
                >
                  <Github size={14} /> GitHub
                </a>
              </span>
            </div>

            {toolbar && <div className="mb-8">{toolbar}</div>}

            <article className="prose prose-wiki max-w-none">{children}</article>

            {/* Prev / Next */}
            {(prev || next) && (
              <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {prev ? (
                  <Link
                    href={prev.slug}
                    className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-line px-4 py-3 no-underline transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface"
                  >
                    <span className="flex items-center gap-1 text-xs text-muted">
                      <ChevronLeft size={13} /> Previous
                    </span>
                    <span className="mt-1 line-clamp-2 max-w-full break-words font-medium capitalize text-fg [overflow-wrap:anywhere] group-hover:text-accent-soft">
                      {prev.name.replace(/-/g, " ")}
                    </span>
                  </Link>
                ) : (
                  <span />
                )}
                {next && (
                  <Link
                    href={next.slug}
                    className="group flex min-w-0 flex-col items-end overflow-hidden rounded-xl border border-line px-4 py-3 text-right no-underline transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface sm:col-start-2"
                  >
                    <span className="flex items-center gap-1 text-xs text-muted">
                      Next <ChevronRight size={13} />
                    </span>
                    <span className="mt-1 line-clamp-2 max-w-full break-words font-medium capitalize text-fg [overflow-wrap:anywhere] group-hover:text-accent-soft">
                      {next.name.replace(/-/g, " ")}
                    </span>
                  </Link>
                )}
              </div>
            )}

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-xs text-muted">
              <span>
                Something wrong or missing?{" "}
                {writeUrl ? (
                  <Link href={writeUrl} className="text-accent-soft no-underline hover:underline">
                    Suggest a change
                  </Link>
                ) : (
                  <a href={editUrl} target="_blank" rel="noopener noreferrer" className="text-accent-soft no-underline hover:underline">
                    Suggest a change
                  </a>
                )}
              </span>
              <LegalLinks className="text-xs" />
            </div>
          </div>
        </main>

        {/* Right TOC */}
        <aside className="scroll-quiet sticky top-14 hidden h-[calc(100vh-3.5rem)] w-60 shrink-0 overflow-y-auto px-4 py-8 xl:block">
          <DocToc headings={headings} />
        </aside>
      </div>
    </div>
  )
}
