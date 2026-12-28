"use client"

import { ReactNode, useState } from "react"
import Link from "next/link"
import { Menu, X } from "lucide-react"
import WikiSidebar from "./WikiSidebar"
import WikiToc from "./WikiToc"
import WikiSearch from "./WikiSearch"
import ReadingSettings from "@/components/ui/ReadingSettings"
import LegalLinks from "@/components/LegalLinks"

interface WikiLayoutProps {
  title: string
  summary?: string
  headings: { text: string; level: number; id?: string }[]
  editUrl: string
  /** Opens the page in the wiki's own editor. */
  writeUrl?: string
  created?: string
  updated?: string
  image?: string | null
  children: ReactNode
}

function fmt(date: string) {
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  })
}

export default function WikiLayout({
  title,
  summary,
  headings,
  editUrl,
  writeUrl,
  created,
  updated,
  image,
  children,
}: WikiLayoutProps) {
  const [navOpen, setNavOpen] = useState(false)

  return (
    <div className="min-h-screen bg-canvas text-fg">
      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/80 backdrop-blur">
        <div className="flex h-12 items-center gap-3 px-3 sm:px-4">
          <button
            type="button"
            className="p-1 text-fg md:hidden"
            onClick={() => setNavOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>
          <Link href="/" className="font-serif text-lg text-fg-strong no-underline">
            Tutla Wiki
          </Link>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden sm:block">
              <WikiSearch />
            </div>
            <Link href={writeUrl ?? "/write"} className="hidden text-sm text-accent-soft no-underline hover:underline sm:inline">
              {writeUrl ? "Edit" : "Write"}
            </Link>
            <ReadingSettings />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1400px]">
        {/* Left sidebar (desktop) */}
        <aside className="hidden w-44 shrink-0 border-r border-line px-4 py-5 md:block">
          <WikiSidebar />
        </aside>

        {/* Article */}
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-8">
          {/* Article tabs */}
          <div className="mb-1 flex items-center gap-4 border-b border-line text-sm">
            <span className="border-b-2 border-accent pb-1 font-medium text-fg-strong">
              Article
            </span>
            {writeUrl && (
              <Link href={writeUrl} className="pb-1 text-accent-soft no-underline hover:underline">
                Edit
              </Link>
            )}
            <a
              href={editUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pb-1 text-accent-soft no-underline hover:underline"
            >
              Edit on GitHub
            </a>
          </div>

          <h1 className="mb-1 border-b border-line pb-1 font-serif text-[28px] font-normal leading-tight text-fg-strong">
            {title}
          </h1>

          {/* small screens: search */}
          <div className="mb-4 sm:hidden">
            <WikiSearch />
          </div>

          <div className="lg:flex lg:gap-6">
            <div className="min-w-0 flex-1">
              <WikiToc headings={headings} />

              {/* Infobox */}
              {(image || summary) && (
                <figure className="float-none mb-4 w-full border border-line-strong bg-surface p-2 text-sm sm:float-right sm:ml-4 sm:w-64">
                  <figcaption className="mb-2 text-center font-bold text-fg-strong">
                    {title}
                  </figcaption>
                  {image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt={title}
                      className="mx-auto mb-2 max-w-full border border-line-strong"
                    />
                  )}
                  {summary && <p className="text-muted">{summary}</p>}
                  {(created || updated) && (
                    <table className="mt-2 w-full border-collapse text-xs text-fg">
                      <tbody>
                        {created && (
                          <tr className="border-t border-line-strong">
                            <th className="py-1 pr-2 text-left align-top font-semibold">Created</th>
                            <td className="py-1">{fmt(created)}</td>
                          </tr>
                        )}
                        {updated && updated !== created && (
                          <tr className="border-t border-line-strong">
                            <th className="py-1 pr-2 text-left align-top font-semibold">Updated</th>
                            <td className="py-1">{fmt(updated)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </figure>
              )}

              <article
                className="prose prose-wiki max-w-none prose-headings:font-serif prose-headings:font-normal"
              >
                {children}
              </article>
              <LegalLinks className="mt-10 text-xs" />
            </div>
          </div>
        </main>
      </div>

      {/* Mobile sidebar drawer */}
      {navOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setNavOpen(false)} />
          <div className="relative z-10 h-full w-64 overflow-y-auto border-r border-line bg-canvas p-4">
            <button
              type="button"
              className="mb-3 ml-auto flex p-1 text-fg"
              onClick={() => setNavOpen(false)}
              aria-label="Close menu"
            >
              <X size={20} />
            </button>
            <WikiSidebar />
          </div>
        </div>
      )}
    </div>
  )
}
