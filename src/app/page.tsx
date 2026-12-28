import Link from "next/link"
import { ArrowUpRight, Braces, Github, PenLine, BookOpen, HelpCircle } from "lucide-react"
import Search from "@/components/Search"
import LegalLinks from "@/components/LegalLinks"
import ReadingSettings from "@/components/ui/ReadingSettings"
import { getAllApiReferences, getProjectTitle, listProjects } from "@/lib/apiref"
import { loadPage } from "@/lib/pages"

export const revalidate = 3600

interface Card {
  id: string
  title: string
  summary: string
  isdoc: boolean
  api?: string
}

async function projectCards(): Promise<Card[]> {
  const refs = new Map((await getAllApiReferences()).map((r) => [r.project, r.url]))
  const cards = await Promise.all(
    listProjects().map(async (id): Promise<Card | null> => {
      const page = await loadPage(id).catch(() => null)
      if (!page) return null
      return {
        id,
        title: page.title || (await getProjectTitle(id)),
        summary: page.summary,
        isdoc: Boolean(page.frontmatter.isdoc) || page.source === "github",
        api: refs.get(id),
      }
    })
  )
  return cards
    .filter((c): c is Card => c !== null)
    .sort((a, b) => Number(b.isdoc) - Number(a.isdoc) || Number(Boolean(b.api)) - Number(Boolean(a.api)) || a.title.localeCompare(b.title))
}

export default async function Home() {
  const cards = await projectCards()
  const docs = cards.filter((c) => c.isdoc)
  const articles = cards.filter((c) => !c.isdoc)

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-fg">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight text-fg-strong no-underline">
            <BookOpen size={18} className="text-accent" /> Tutla Wiki
          </Link>
          <nav className="flex items-center gap-1 text-sm text-muted">
            <Link href="/how-do-i" className="hidden items-center gap-1.5 rounded-md px-2.5 py-1.5 no-underline transition-colors hover:bg-surface hover:text-fg sm:flex">
              <HelpCircle size={15} /> How do I
            </Link>
            <Link href="/write" className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 no-underline transition-colors hover:bg-surface hover:text-fg">
              <PenLine size={15} /> Write
            </Link>
            <a href="https://tutla.net" className="hidden items-center gap-1 rounded-md px-2.5 py-1.5 no-underline transition-colors hover:bg-surface hover:text-fg sm:flex">
              tutla.net <ArrowUpRight size={12} />
            </a>
            <a href="https://github.com/Tutla-Studios" className="grid h-8 w-8 place-items-center rounded-md no-underline transition-colors hover:bg-surface hover:text-fg" aria-label="GitHub">
              <Github size={16} />
            </a>
            <ReadingSettings />
          </nav>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden">
        {/* Backdrop glow */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[34rem]">
          <div className="absolute left-1/2 top-24 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
          <div
            className="absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage: "linear-gradient(rgb(var(--c-fg)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--c-fg)) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
              maskImage: "radial-gradient(ellipse at center, black 30%, transparent 70%)",
            }}
          />
        </div>

        <section className="relative z-10 mx-auto flex max-w-3xl flex-col items-center px-6 pb-14 pt-20 text-center sm:pt-28">
          <h1 className="mb-4 animate-fade-up font-serif text-4xl font-semibold tracking-tight text-fg-strong sm:text-5xl md:text-6xl">Tutla Wiki</h1>
          <p className="mb-10 max-w-xl animate-fade-up text-base text-muted sm:text-lg">
            Docs, guides and API references for every Tutla plugin, mod, app, dev tool and library.
          </p>
          <div className="w-full animate-fade-up">
            <Search />
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-faint">
            <span>Try:</span>
            {["tums", "manhunt", "send message", "oauth"].map((q) => (
              <span key={q} className="rounded border border-line-strong bg-surface px-1.5 py-0.5 font-mono text-muted">
                {q}
              </span>
            ))}
            <span className="hidden sm:inline">· Ctrl+K to search from anywhere</span>
          </div>
        </section>

        <section className="relative z-10 mx-auto max-w-6xl px-6 pb-16">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-faint">Documentation</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {docs.map((c, i) => (
              <div
                key={c.id}
                className="group relative flex animate-fade-up flex-col rounded-xl border border-line bg-surface/40 p-4 transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface"
                style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
              >
                <Link href={`/${c.id}`} className="font-medium text-fg-strong no-underline after:absolute after:inset-0 group-hover:text-accent-soft">
                  {c.title}
                </Link>
                {c.summary && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{c.summary}</p>}
                {c.api && (
                  <Link href={c.api} className="relative z-10 mt-3 inline-flex w-fit items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-xs text-accent-soft no-underline hover:bg-accent/20">
                    <Braces size={12} /> API reference
                  </Link>
                )}
              </div>
            ))}
          </div>

          {articles.length > 0 && (
            <>
              <h2 className="mb-4 mt-10 text-sm font-semibold uppercase tracking-wider text-faint">Articles</h2>
              <div className="flex flex-wrap gap-2">
                {articles.map((c) => (
                  <Link key={c.id} href={`/${c.id}`} className="rounded-full border border-line px-3 py-1 text-sm text-muted no-underline transition-colors hover:border-line-strong hover:text-fg">
                    {c.title}
                  </Link>
                ))}
              </div>
            </>
          )}

          <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl border border-line bg-surface/40 p-6 sm:flex-row sm:items-center">
            <div>
              <p className="font-medium text-fg-strong">Something missing?</p>
              <p className="text-sm text-muted">Write a page in the browser, with a live preview. It goes to review as a pull request.</p>
            </div>
            <Link href="/write" className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white no-underline hover:bg-accent/90">
              <PenLine size={15} /> Write a page
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-6 py-6 text-xs text-faint sm:flex-row">
          <span>© {new Date().getFullYear()} Tutla</span>
          <div className="flex items-center gap-4">
            <a href="https://tutla.net" className="no-underline transition-colors hover:text-muted">tutla.net</a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a JSON endpoint, not a page */}
            <a href="/api/v1" className="no-underline transition-colors hover:text-muted">Public API</a>
            <a href="https://github.com/Tutla-Studios" className="no-underline transition-colors hover:text-muted">GitHub</a>
            <LegalLinks />
          </div>
        </div>
      </footer>
    </div>
  )
}
