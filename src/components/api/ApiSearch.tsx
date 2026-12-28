"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Search, CornerDownLeft } from "lucide-react"

interface Entry {
  id: string
  name: string
  kind?: string
  signature?: string
  summary: string
  group: string
  groupName: string
  section?: string
  url: string
}

// Search over one project's API reference only. The entry list is fetched
// from the public API the first time the box is focused, then filtered here
// as you type, so results appear instantly. Press / to jump to it.
export default function ApiSearch({ project, title, autoFocus = false }: { project: string; title: string; autoFocus?: boolean }) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState<string>("")
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const loading = useRef(false)

  async function load() {
    if (entries || loading.current) return
    loading.current = true
    try {
      const res = await fetch(`/api/v1/reference/${encodeURIComponent(project)}/index`)
      const data = await res.json()
      setEntries(Array.isArray(data.entries) ? data.entries : [])
    } catch {
      setEntries([])
    } finally {
      loading.current = false
    }
  }

  useEffect(() => {
    if (autoFocus) load()
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    function onDoc(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("mousedown", onDoc)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("mousedown", onDoc)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const kinds = useMemo(() => [...new Set((entries ?? []).map((e) => e.kind).filter(Boolean) as string[])].sort(), [entries])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!entries || (!q && !kind)) return []
    const words = q.split(/\s+/).filter(Boolean)
    return entries
      .filter((e) => !kind || e.kind === kind)
      .map((e) => {
        const name = e.name.toLowerCase()
        const hay = `${name} ${e.signature ?? ""} ${e.summary} ${e.groupName} ${e.section ?? ""}`.toLowerCase()
        if (!words.every((w) => hay.includes(w))) return null
        let s = 0
        if (q && name === q) s += 100
        else if (q && name.startsWith(q)) s += 50
        else if (q && name.includes(q)) s += 25
        if (q && e.groupName.toLowerCase().includes(q)) s += 5
        return { e, s }
      })
      .filter((x): x is { e: Entry; s: number } => x !== null)
      .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name))
      .slice(0, 30)
      .map((x) => x.e)
  }, [entries, query, kind])

  useEffect(() => setActive(0), [query, kind])

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false)
      input.current?.blur()
      return
    }
    if (!results.length) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => (a + 1) % results.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => (a - 1 + results.length) % results.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      window.location.href = results[active].url
    }
  }

  return (
    <div ref={box} className="relative not-prose">
      <div className="flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 transition-colors focus-within:border-accent/60">
        <Search size={16} className="shrink-0 text-faint" />
        <input
          ref={input}
          type="search"
          value={query}
          autoFocus={autoFocus}
          onFocus={() => {
            load()
            setOpen(true)
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onKeyDown={onKeyDown}
          placeholder={`Search the ${title}`}
          aria-label={`Search the ${title}`}
          className="w-full bg-transparent py-2.5 text-sm text-fg placeholder:text-faint focus:outline-none"
        />
        <kbd className="hidden rounded border border-line-strong px-1.5 text-[11px] text-faint sm:block">/</kbd>
      </div>

      {kinds.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {["", ...kinds].map((k) => (
            <button
              key={k || "all"}
              type="button"
              onClick={() => {
                setKind(k)
                setOpen(true)
                input.current?.focus()
              }}
              className={`rounded-full border px-2.5 py-0.5 text-xs capitalize transition-colors ${
                kind === k ? "border-accent/60 bg-accent/10 text-fg-strong" : "border-line text-muted hover:text-fg"
              }`}
            >
              {k || "all"}
            </button>
          ))}
        </div>
      )}

      {open && (query.trim() || kind) && (
        <div className="absolute left-0 right-0 z-30 mt-2 max-h-[26rem] overflow-y-auto rounded-xl border border-line bg-canvas p-1.5 shadow-2xl shadow-black/30 scroll-quiet">
          {entries === null ? (
            <p className="px-3 py-2 text-sm text-faint">Loading…</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2 text-sm text-faint">Nothing in the {title} matches.</p>
          ) : (
            results.map((r, i) => (
              <a
                key={r.url}
                href={r.url}
                onMouseEnter={() => setActive(i)}
                className={`flex items-start gap-3 rounded-lg px-3 py-2 no-underline transition-colors ${i === active ? "bg-surface" : ""}`}
              >
                {r.kind && <span className={`api-kind api-kind-${r.kind} mt-0.5 shrink-0`}>{r.kind}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[13px] text-fg-strong">{r.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {r.groupName}
                    {r.summary ? ` · ${r.summary}` : ""}
                  </span>
                </span>
                {i === active && <CornerDownLeft size={14} className="mt-1 shrink-0 text-faint" />}
              </a>
            ))
          )}
        </div>
      )}
    </div>
  )
}
