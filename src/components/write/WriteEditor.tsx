"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { MDXRemoteSerializeResult } from "next-mdx-remote"
import {
  ArrowLeft,
  Bold,
  BookOpen,
  Check,
  Code,
  Columns2,
  Eye,
  Github,
  Heading2,
  Heading3,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  LogIn,
  LogOut,
  PenLine,
  Quote,
  Send,
  SquareCode,
  Table,
} from "lucide-react"
import MdxRenderer from "@/components/MdxRenderer"
import ReadingSettings from "@/components/ui/ReadingSettings"

export interface EditorPage {
  path: string
  title: string
  summary: string
  tags: string[]
  isdoc: boolean
  markdown: string
  file: string
}

interface Props {
  initial: EditorPage | null
  newPath: string
  projects: { id: string; title: string; isdoc: boolean }[]
  user: { username: string; name?: string; avatarUrl?: string } | null
  editor: boolean
  signIn: boolean
  posting: boolean
  repo: string
  branch: string
  notice: string | null
}

type View = "write" | "split" | "preview"

const STARTER = `Start with a sentence or two on what this page is about.

## A section

Write in Markdown. Use the buttons above, or **Ctrl+B**, **Ctrl+I** and **Ctrl+K**.

!((Tip)[Callouts like this one use the !((title)[text]) syntax. Start the title with warning or important for other colours.])
`

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60)
}

export default function WriteEditor({ initial, newPath, projects, user, editor, signIn, posting, repo, branch, notice }: Props) {
  const editing = Boolean(initial)
  const startProject = (initial?.path ?? newPath).split("/")[0] || projects.find((p) => p.id === "tutla_wiki")?.id || projects[0]?.id || ""
  const [project, setProject] = useState(startProject)
  const [slug, setSlug] = useState(() => (initial?.path ?? newPath).split("/").slice(1).join("/"))
  const [slugTouched, setSlugTouched] = useState(Boolean(initial || newPath))
  const [title, setTitle] = useState(initial?.title ?? "")
  const [summary, setSummary] = useState(initial?.summary ?? "")
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "))
  const [isdoc, setIsdoc] = useState(initial?.isdoc ?? projects.find((p) => p.id === startProject)?.isdoc ?? true)
  const [markdown, setMarkdown] = useState(initial?.markdown ?? STARTER)
  const [message, setMessage] = useState("")
  const [publish, setPublish] = useState(false)
  const [view, setView] = useState<View>("split")
  const [preview, setPreview] = useState<MDXRemoteSerializeResult | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<{ pr: string; merged: boolean; path: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [restored, setRestored] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)

  const fullPath = editing ? initial!.path : [project, slug].filter(Boolean).join("/")
  const draftKey = `wiki-draft:${editing ? initial!.path : "new"}`

  // Drafts survive a reload and the trip through sign-in.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey)
      if (!raw) return
      const d = JSON.parse(raw)
      if (typeof d.markdown !== "string") return
      if (editing && d.markdown === initial!.markdown) return
      setMarkdown(d.markdown)
      if (typeof d.title === "string") setTitle(d.title)
      if (typeof d.summary === "string") setSummary(d.summary)
      if (typeof d.tags === "string") setTags(d.tags)
      if (!editing && typeof d.project === "string") setProject(d.project)
      if (!editing && typeof d.slug === "string") {
        setSlug(d.slug)
        setSlugTouched(true)
      }
      setRestored(true)
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ markdown, title, summary, tags, project, slug, at: Date.now() }))
      } catch {}
    }, 500)
    return () => clearTimeout(id)
  }, [draftKey, markdown, title, summary, tags, project, slug])

  useEffect(() => {
    if (!slugTouched && !editing) setSlug(slugify(title))
  }, [title, slugTouched, editing])

  // Live preview, compiled on the server exactly like a published page.
  useEffect(() => {
    if (view === "write") return
    const ctrl = new AbortController()
    const id = setTimeout(async () => {
      try {
        const res = await fetch("/api/posts/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdown }),
          signal: ctrl.signal,
        })
        const data = await res.json()
        if (res.ok) {
          setPreview(data.mdxSource)
          setPreviewError(null)
        } else setPreviewError(data.error ?? "This can't be previewed.")
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) setPreviewError("The preview couldn't load.")
      }
    }, 450)
    return () => {
      clearTimeout(id)
      ctrl.abort()
    }
  }, [markdown, view])

  const stats = useMemo(() => {
    const words = markdown.replace(/```[\s\S]*?```/g, " ").split(/\s+/).filter(Boolean).length
    return { words, minutes: Math.max(1, Math.round(words / 220)) }
  }, [markdown])

  // ─── Toolbar actions ───────────────────────────────────────────────────────

  const edit = useCallback((fn: (sel: string) => { text: string; select?: [number, number] }, block = false) => {
    const ta = area.current
    if (!ta) return
    const { selectionStart: s, selectionEnd: e, value } = ta
    let start = s
    if (block) start = value.lastIndexOf("\n", s - 1) + 1
    const sel = value.slice(start, e)
    const out = fn(sel)
    const next = value.slice(0, start) + out.text + value.slice(e)
    setMarkdown(next)
    requestAnimationFrame(() => {
      ta.focus()
      const [a, b] = out.select ?? [out.text.length, out.text.length]
      ta.setSelectionRange(start + a, start + b)
    })
  }, [])

  const wrap = (before: string, after = before, placeholder = "text") =>
    edit((sel) => {
      const inner = sel || placeholder
      return { text: before + inner + after, select: [before.length, before.length + inner.length] }
    })

  const prefix = (p: string | ((i: number) => string)) =>
    edit(
      (sel) => {
        const lines = (sel || "").split("\n")
        const text = lines.map((l, i) => (typeof p === "string" ? p : p(i)) + l).join("\n")
        return { text }
      },
      true
    )

  const actions: { icon: typeof Bold; label: string; run: () => void; key?: string }[] = [
    { icon: Heading2, label: "Section heading", run: () => prefix("## ") },
    { icon: Heading3, label: "Subheading", run: () => prefix("### ") },
    { icon: Bold, label: "Bold (Ctrl+B)", run: () => wrap("**"), key: "b" },
    { icon: Italic, label: "Italic (Ctrl+I)", run: () => wrap("*"), key: "i" },
    { icon: Code, label: "Inline code", run: () => wrap("`", "`", "code") },
    {
      icon: Link2,
      label: "Link (Ctrl+K)",
      key: "k",
      run: () =>
        edit((sel) => {
          const t = sel || "link text"
          return { text: `[${t}](/path)`, select: [t.length + 3, t.length + 8] }
        }),
    },
    { icon: List, label: "List", run: () => prefix("- ") },
    { icon: ListOrdered, label: "Numbered list", run: () => prefix((i) => `${i + 1}. `) },
    { icon: Quote, label: "Quote", run: () => prefix("> ") },
    { icon: SquareCode, label: "Code block", run: () => wrap("\n```text\n", "\n```\n", "code") },
    {
      icon: Table,
      label: "Table",
      run: () => edit(() => ({ text: "\n| Column | Column |\n| --- | --- |\n| Cell | Cell |\n" })),
    },
    { icon: Info, label: "Callout", run: () => edit((sel) => ({ text: `!((Note)[${sel || "Something worth knowing."}])` })) },
  ]

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
      const a = actions.find((x) => x.key === e.key.toLowerCase())
      if (a) {
        e.preventDefault()
        a.run()
        return
      }
      if (e.key === "Enter") {
        e.preventDefault()
        submit()
        return
      }
    }
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault()
      edit(() => ({ text: "  " }))
    }
  }

  // ─── Sending ───────────────────────────────────────────────────────────────

  const pathOk = /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*){0,5}$/.test(fullPath)
  const canSend = Boolean(user && posting && title.trim() && markdown.trim() && pathOk && !sending)

  async function submit() {
    if (!canSend) return
    setSending(true)
    setError(null)
    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: fullPath,
          mode: editing ? "edit" : "new",
          title,
          summary,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          isdoc,
          markdown,
          message,
          publish: editor && publish,
        }),
      })
      const data = await res.json()
      if (!res.ok) setError(data.error ?? "That didn't go through.")
      else {
        setResult({ pr: data.pr, merged: data.merged, path: data.path })
        try {
          localStorage.removeItem(draftKey)
        } catch {}
      }
    } catch {
      setError("The wiki couldn't be reached. Your draft is saved in this browser.")
    } finally {
      setSending(false)
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {})
    location.reload()
  }

  const returnTo = `/write${editing ? `?path=${encodeURIComponent(initial!.path)}` : ""}`
  const githubFallback = editing
    ? `https://github.com/${repo}/edit/${branch}/${initial!.file}`
    : `https://github.com/${repo}/new/${branch}?filename=${encodeURIComponent(`content/${fullPath || "my-page"}.md`)}`

  // ─── UI ────────────────────────────────────────────────────────────────────

  const input = "w-full rounded-lg border border-line bg-surface/60 px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none"

  return (
    <div className="min-h-screen bg-canvas text-fg">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[100rem] items-center gap-3 px-4">
          <Link href={editing ? `/${initial!.path}` : "/"} className="grid h-8 w-8 place-items-center rounded-md text-muted no-underline hover:bg-surface hover:text-fg" aria-label="Back">
            <ArrowLeft size={18} />
          </Link>
          <Link href="/" className="flex items-center gap-2 font-semibold text-fg-strong no-underline">
            <BookOpen size={18} className="text-accent" />
            <span className="hidden sm:inline">Tutla Wiki</span>
          </Link>
          <span className="text-faint">/</span>
          <span className="flex items-center gap-1.5 truncate text-sm text-muted">
            <PenLine size={14} /> {editing ? `Editing ${initial!.title || initial!.path}` : "New page"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-faint md:inline">
              {stats.words} words · {stats.minutes} min read
            </span>
            <div className="hidden items-center rounded-lg border border-line p-0.5 sm:flex">
              {([
                ["write", PenLine, "Write"],
                ["split", Columns2, "Side by side"],
                ["preview", Eye, "Preview"],
              ] as const).map(([v, Icon, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  title={label}
                  aria-label={label}
                  aria-pressed={view === v}
                  className={`grid h-7 w-8 place-items-center rounded-md transition-colors ${view === v ? "bg-surface text-fg-strong" : "text-muted hover:text-fg"}`}
                >
                  <Icon size={15} />
                </button>
              ))}
            </div>
            <ReadingSettings />
            {user ? (
              <div className="flex items-center gap-2">
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="h-7 w-7 rounded-full border border-line" />
                ) : (
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent-soft">
                    {user.username.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden text-sm text-fg lg:inline">{user.username}</span>
                <button type="button" onClick={signOut} className="grid h-8 w-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-fg" aria-label="Sign out" title="Sign out">
                  <LogOut size={16} />
                </button>
              </div>
            ) : signIn ? (
              <a href={`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white no-underline hover:bg-accent/90">
                <LogIn size={15} /> Sign in with Tutla
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[100rem] px-4 py-6">
        {(notice || restored) && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/[0.07] px-4 py-2.5 text-sm">
            <Info size={16} className="mt-0.5 shrink-0 text-accent" />
            <span>{notice ?? "Your unsent draft from this browser is back."}</span>
          </div>
        )}

        {result ? (
          <div className="mx-auto max-w-xl animate-fade-up rounded-2xl border border-ok/40 bg-ok/[0.07] p-6 text-center">
            <Check size={28} className="mx-auto mb-3 text-ok" />
            <h1 className="mb-2 text-xl font-semibold text-fg-strong">{result.merged ? "Published" : "Sent for review"}</h1>
            <p className="mb-4 text-sm text-muted">
              {result.merged
                ? `Your page is merged. It shows up at ${result.path} once the wiki finishes deploying, usually within a few minutes.`
                : `Your page is waiting as a pull request. It goes live at ${result.path} when a maintainer merges it.`}
            </p>
            <a href={result.pr} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm text-fg no-underline hover:bg-surface">
              <Github size={15} /> Open the pull request
            </a>
          </div>
        ) : (
          <>
            {/* Details */}
            <div className="mb-4 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Page title" aria-label="Page title" className={`${input} py-2.5 text-lg font-semibold`} maxLength={150} />
              <div className="flex items-center gap-1 rounded-lg border border-line bg-surface/60 pl-3 text-sm focus-within:border-accent/60">
                <span className="text-faint">wiki.tutla.net/</span>
                {editing ? (
                  <span className="truncate py-2.5 pr-3 font-mono text-fg">{initial!.path}</span>
                ) : (
                  <>
                    <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project" className="max-w-[10rem] bg-transparent py-2.5 font-mono text-fg focus:outline-none">
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id}
                        </option>
                      ))}
                    </select>
                    <span className="text-faint">/</span>
                    <input
                      value={slug}
                      onChange={(e) => {
                        setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9/_-]/g, "-"))
                        setSlugTouched(true)
                      }}
                      placeholder="page-name"
                      aria-label="Page address"
                      className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 font-mono text-fg placeholder:text-faint focus:outline-none"
                    />
                  </>
                )}
              </div>
              <input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="One-line summary, shown under the title and in search" aria-label="Summary" className={input} maxLength={300} />
              <div className="flex gap-3">
                <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags, separated by commas" aria-label="Tags" className={input} />
                <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted" title="Docs pages get the sidebar; articles get the encyclopedia layout">
                  <input type="checkbox" checked={isdoc} onChange={(e) => setIsdoc(e.target.checked)} className="accent-[rgb(var(--c-accent))]" />
                  Docs page
                </label>
              </div>
            </div>

            {/* Editor and preview */}
            <div className={`grid gap-4 ${view === "split" ? "lg:grid-cols-2" : ""}`}>
              {view !== "preview" && (
                <div className="flex min-h-[60vh] flex-col overflow-hidden rounded-xl border border-line bg-surface/40 focus-within:border-accent/50">
                  <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-2 py-1.5">
                    {actions.map((a) => (
                      <button key={a.label} type="button" onClick={a.run} title={a.label} aria-label={a.label} className="grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-fg">
                        <a.icon size={16} />
                      </button>
                    ))}
                  </div>
                  <textarea
                    ref={area}
                    value={markdown}
                    onChange={(e) => setMarkdown(e.target.value)}
                    onKeyDown={onKeyDown}
                    spellCheck
                    aria-label="Page content in Markdown"
                    className="min-h-[60vh] flex-1 resize-y bg-transparent p-4 font-mono text-[13.5px] leading-relaxed text-fg placeholder:text-faint focus:outline-none"
                  />
                </div>
              )}
              {view !== "write" && (
                <div className="min-h-[60vh] overflow-hidden rounded-xl border border-line">
                  <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-xs text-faint">
                    <Eye size={13} /> Preview
                    {previewError && <span className="ml-auto truncate text-danger">{previewError}</span>}
                  </div>
                  <div className="max-h-[75vh] overflow-y-auto px-6 py-5 scroll-quiet">
                    {title && <h1 className="mb-2 text-3xl font-semibold tracking-tight text-fg-strong">{title}</h1>}
                    {summary && <p className="mb-6 text-muted">{summary}</p>}
                    <article className="prose prose-wiki max-w-none">{preview ? <MdxRenderer mdxSource={preview} /> : <p className="text-faint">Preview appears here.</p>}</article>
                  </div>
                </div>
              )}
            </div>

            {/* Send */}
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-line bg-surface/40 p-4 lg:flex-row lg:items-center">
              <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder={editing ? "What did you change? (optional)" : "Anything reviewers should know? (optional)"} aria-label="Note for reviewers" className={`${input} lg:flex-1`} maxLength={200} />
              {editor && posting && user && (
                <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
                  <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="accent-[rgb(var(--c-accent))]" />
                  Publish right away
                </label>
              )}
              {!pathOk && !editing && <span className="text-xs text-warn">Use lowercase letters, numbers, - and _ in the address.</span>}
              {error && <span className="text-sm text-danger">{error}</span>}
              {user && posting ? (
                <button type="button" onClick={submit} disabled={!canSend} className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-opacity hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50">
                  <Send size={15} /> {sending ? "Sending…" : editor && publish ? "Publish" : "Send for review"}
                </button>
              ) : !user && signIn ? (
                <a href={`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`} className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white no-underline hover:bg-accent/90">
                  <LogIn size={15} /> Sign in with Tutla to send it
                </a>
              ) : (
                <a href={githubFallback} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-lg border border-line px-4 py-2 text-sm text-fg no-underline hover:bg-surface" title="Copy your text first: GitHub opens an empty editor for new files">
                  <Github size={15} /> {editing ? "Edit on GitHub instead" : "Make it on GitHub instead"}
                </a>
              )}
            </div>
            <p className="mt-3 text-xs text-faint">
              Pages are sent to the wiki&apos;s GitHub repository as a pull request, with your Tutla username on it. See{" "}
              <Link href="/tutla_wiki/features/posting" className="text-accent-soft no-underline hover:underline">
                Writing from the wiki
              </Link>{" "}
              and the{" "}
              <Link href="/tutla_wiki/writing/style-guide" className="text-accent-soft no-underline hover:underline">
                style guide
              </Link>
              . Ctrl+Enter sends.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
