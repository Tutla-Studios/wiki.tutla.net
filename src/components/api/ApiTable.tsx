"use client"

// The API reference itself: every entry of a project in one table, with a
// search box and filters. A row opens to show its parameters, return value,
// example and a link to where the docs explain it. /<project>/api-reference#id
// opens straight to one entry.
import { Fragment, ReactNode, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { Check, ChevronRight, Link2, Search, X } from "lucide-react"
import { searchApi, type ApiEntry } from "@/lib/apiSearch"

const PAGE = 150

/** `code`, **bold** and [links](…) in a cell, without rendering any HTML. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1] !== undefined) out.push(<code key={k++}>{m[1]}</code>)
    else if (m[2] !== undefined) out.push(<strong key={k++}>{m[2]}</strong>)
    else {
      const href = m[4]
      const safe = /^https?:\/\//i.test(href) || (href.startsWith("/") && !href.startsWith("//")) || href.startsWith("#")
      out.push(safe ? <a key={k++} href={href}>{m[3]}</a> : m[3])
    }
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
        active ? "border-accent/50 bg-accent/15 text-accent-soft" : "border-line bg-surface text-muted hover:border-line-strong hover:text-fg"
      }`}
    >
      {children}
    </button>
  )
}

function Details({ e, project }: { e: ApiEntry; project: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard?.writeText(`${location.origin}${location.pathname}#${e.id}`).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  const fields = Object.entries(e.fields)
  return (
    <div className="space-y-4 px-4 pb-5 pt-1 text-sm">
      {e.signature && (
        <pre className="!my-0 overflow-x-auto rounded-lg border border-line bg-raised px-3 py-2 text-[0.82rem]">
          <code>{e.signature}</code>
        </pre>
      )}
      {e.description && <p className="!my-0 leading-relaxed text-fg">{inline(e.description)}</p>}
      {typeof e.deprecated === "string" && <p className="!my-0 text-warn">Deprecated: {inline(e.deprecated)}</p>}
      {e.params.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-faint">Parameters</div>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="!my-0 w-full text-[0.82rem]">
              <tbody>
                {e.params.map((p) => (
                  <tr key={p.name} className="border-b border-line last:border-0">
                    <td className="whitespace-nowrap px-3 py-1.5 align-top">
                      <code>{p.name}</code>
                      {p.required && <span className="ml-1 text-danger" title="Required">*</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 align-top text-muted">{p.type && <code>{p.type}</code>}</td>
                    <td className="px-3 py-1.5 align-top text-fg">
                      {p.description && inline(p.description)}
                      {p.default && <span className="text-muted"> Default: <code>{p.default}</code></span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {(e.returns || e.since || e.category || fields.length > 0) && (
        <dl className="!my-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
          {e.returns && (<><dt className="text-muted">Returns</dt><dd className="!m-0">{inline(e.returns)}</dd></>)}
          {e.category && (<><dt className="text-muted">Category</dt><dd className="!m-0">{e.category}</dd></>)}
          {e.since && (<><dt className="text-muted">Since</dt><dd className="!m-0">{e.since}</dd></>)}
          {fields.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="capitalize text-muted">{k}</dt>
              <dd className="!m-0">{inline(v)}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {e.example && (
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-faint">Example</div>
          <pre className="!my-0 overflow-x-auto rounded-lg border border-line bg-raised px-3 py-2 text-[0.82rem]">
            <code>{e.example}</code>
          </pre>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {e.link && (
          <a href={e.link} className="text-accent-soft no-underline hover:underline">
            Read about it in the docs →
          </a>
        )}
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 text-muted hover:text-fg">
          {copied ? <Check size={12} /> : <Link2 size={12} />} {copied ? "Copied" : "Copy link"}
        </button>
        <a
          href={`/api/v1/reference/${project}/${encodeURIComponent(e.id)}`}
          className="text-muted no-underline hover:text-fg"
          target="_blank"
          rel="noopener noreferrer"
        >
          JSON
        </a>
      </div>
    </div>
  )
}

export default function ApiTable({
  project,
  entries,
  kinds,
  categories,
}: {
  project: string
  entries: ApiEntry[]
  kinds: string[]
  categories: string[]
}) {
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState<string | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)
  const input = useRef<HTMLInputElement>(null)
  const q = useDeferredValue(query)

  const results = useMemo(() => searchApi(entries, q, { kind, category }), [entries, q, kind, category])
  useEffect(() => setShown(PAGE), [q, kind, category])

  // Open the entry named in the address, and follow later changes to it.
  const fromHash = useCallback(() => {
    const id = decodeURIComponent(location.hash.slice(1)).toLowerCase()
    if (!id || !entries.some((e) => e.id === id)) return
    setQuery("")
    setKind(null)
    setCategory(null)
    setOpen(id)
    const i = entries.findIndex((e) => e.id === id)
    setShown((n) => Math.max(n, i + 1))
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "center" }))
  }, [entries])
  useEffect(() => {
    fromHash()
    window.addEventListener("hashchange", fromHash)
    return () => window.removeEventListener("hashchange", fromHash)
  }, [fromHash])

  // "/" focuses the search, Escape clears it.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)
      if (ev.key === "/" && !typing && !ev.metaKey && !ev.ctrlKey) {
        ev.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const toggle = (id: string) => {
    setOpen((cur) => (cur === id ? null : id))
    history.replaceState(null, "", open === id ? location.pathname : `#${id}`)
  }

  const showKind = kinds.length > 0
  const showCategory = categories.length > 0

  return (
    <div className="not-prose">
      <div className="sticky top-14 z-10 -mx-1 mb-4 space-y-3 bg-canvas/95 px-1 pb-3 pt-1 backdrop-blur">
        <label className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 focus-within:border-accent/60">
          <Search size={16} className="text-faint" />
          <input
            ref={input}
            value={query}
            onChange={(ev) => setQuery(ev.target.value)}
            onKeyDown={(ev) => ev.key === "Escape" && setQuery("")}
            placeholder={`Search ${entries.length} entries`}
            aria-label="Search the API reference"
            className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-faint"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-faint hover:text-fg">
              <X size={15} />
            </button>
          ) : (
            <kbd className="rounded border border-line px-1.5 text-[0.7rem] text-faint">/</kbd>
          )}
        </label>
        {(showKind || showCategory) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {showKind && (
              <>
                <Chip active={kind === null} onClick={() => setKind(null)}>All</Chip>
                {kinds.map((k) => (
                  <Chip key={k} active={kind === k} onClick={() => setKind(kind === k ? null : k)}>{k}</Chip>
                ))}
              </>
            )}
            {showCategory && (
              <select
                value={category ?? ""}
                onChange={(ev) => setCategory(ev.target.value || null)}
                aria-label="Category"
                className="ml-auto rounded-lg border border-line bg-surface px-2 py-1 text-xs text-fg"
              >
                <option value="">Every category</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}
          </div>
        )}
        <div className="text-xs text-faint" aria-live="polite">
          {results.length === entries.length ? `${entries.length} entries` : `${results.length} of ${entries.length} entries`}
        </div>
      </div>

      {results.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Nothing matches “{q}”. Try part of the name, or clear the filters.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full table-fixed text-sm">
            <thead className="bg-surface text-left text-xs uppercase tracking-wide text-faint">
              <tr>
                <th className="w-[34%] px-4 py-2 font-medium">Name</th>
                {showKind && <th className="hidden w-[14%] px-2 py-2 font-medium sm:table-cell">Kind</th>}
                <th className="px-4 py-2 font-medium">Description</th>
              </tr>
            </thead>
            <tbody>
              {results.slice(0, shown).map((e) => {
                const isOpen = open === e.id
                return (
                  <Fragment key={e.id}>
                    <tr
                      id={e.id}
                      onClick={() => toggle(e.id)}
                      className={`scroll-mt-48 cursor-pointer border-t border-line align-top transition-colors hover:bg-surface ${isOpen ? "bg-surface" : ""}`}
                    >
                      <td className="px-4 py-2.5">
                        <span className="flex items-start gap-1.5">
                          <ChevronRight size={14} className={`mt-0.5 shrink-0 text-faint transition-transform ${isOpen ? "rotate-90" : ""}`} />
                          <span className="min-w-0">
                            <code className={`break-words text-[0.85rem] text-fg-strong ${e.deprecated ? "line-through opacity-70" : ""}`}>
                              {e.name}
                            </code>
                            {e.signature && !isOpen && (
                              <span className="mt-0.5 block truncate font-mono text-[0.72rem] text-faint">{e.signature}</span>
                            )}
                          </span>
                        </span>
                      </td>
                      {showKind && (
                        <td className="hidden px-2 py-2.5 sm:table-cell">
                          {e.kind && <span className="rounded-full border border-line px-2 py-0.5 text-[0.7rem] text-muted">{e.kind}</span>}
                        </td>
                      )}
                      <td className="px-4 py-2.5 text-muted">
                        <span className={isOpen ? "" : "line-clamp-2"}>{e.description ? inline(e.description) : "—"}</span>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-surface">
                        <td colSpan={showKind ? 3 : 2}>
                          <Details e={e} project={project} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {results.length > shown && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE * 4)}
            className="rounded-lg border border-line bg-surface px-4 py-1.5 text-sm text-fg hover:border-line-strong"
          >
            Show more ({results.length - shown} left)
          </button>
        </div>
      )}
    </div>
  )
}
