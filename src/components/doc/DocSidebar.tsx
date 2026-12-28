"use client"

import Link from "next/link"
import { useState, useEffect } from "react"
import { DocNode } from "@/lib/docs"
import { normalizeToSlug } from "@/lib/nav"
import { ChevronRight, FileText, Hash } from "lucide-react"

interface DocSidebarProps {
  title: string
  docsTree?: DocNode[] | null
  currentSlug: string
  /** Where the title links to. Defaults to the project's home page. */
  href?: string
  onNavigate?: () => void
}

function TreeNode({
  node,
  currentSlug,
  depth,
  forceOpen = false,
}: {
  node: DocNode
  currentSlug: string
  depth: number
  forceOpen?: boolean
}) {
  if (node.isDir && node.children) {
    const containsActive = node.children.some((c) =>
      subtreeHasSlug(c, currentSlug)
    )
    return (
      <GroupNode node={node} currentSlug={currentSlug} depth={depth} defaultOpen={containsActive || forceOpen} forceOpen={forceOpen} />
    )
  }

  const slug = normalizeToSlug(node.path)
  const isActive = slug === currentSlug
  return (
    <Link
      href={slug}
      className={`group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm no-underline transition-colors ${
        isActive
          ? "bg-accent/[0.12] text-accent-soft font-medium"
          : "text-muted hover:text-fg hover:bg-surface"
      }`}
      style={{ paddingLeft: `${0.5 + depth * 0.75}rem` }}
    >
      <FileText
        size={14}
        className={`flex-shrink-0 ${isActive ? "text-accent" : "text-faint group-hover:text-muted"}`}
      />
      <span className="truncate capitalize">{node.name.replace(/-/g, " ")}</span>
    </Link>
  )
}

function GroupNode({
  node,
  currentSlug,
  depth,
  defaultOpen,
  forceOpen,
}: {
  node: DocNode
  currentSlug: string
  depth: number
  defaultOpen: boolean
  forceOpen: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  useEffect(() => {
    if (defaultOpen) setOpen(true)
  }, [defaultOpen])

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12.5px] font-semibold tracking-wide text-fg transition-colors hover:bg-surface"
        style={{ paddingLeft: `${0.5 + depth * 0.75}rem` }}
      >
        <ChevronRight
          size={13}
          className={`flex-shrink-0 text-faint transition-transform duration-200 ${open ? "rotate-90" : ""}`}
        />
        <span className="truncate capitalize">{node.name.replace(/-/g, " ")}</span>
      </button>
      <div
        className={`overflow-hidden transition-all duration-200 ${
          open ? "opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <div className="ml-[13px] border-l border-line pl-1">
          {node.children!.map((child) => (
            <TreeNode
              key={child.path + child.name}
              node={child}
              currentSlug={currentSlug}
              depth={depth + 1}
              forceOpen={forceOpen}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function filterTree(nodes: DocNode[], q: string): DocNode[] {
  const out: DocNode[] = []
  for (const n of nodes) {
    if (n.isDir && n.children) {
      const kids = n.name.toLowerCase().includes(q) ? n.children : filterTree(n.children, q)
      if (kids.length) out.push({ ...n, children: kids })
    } else if (n.name.toLowerCase().includes(q)) out.push(n)
  }
  return out
}

function countLeaves(nodes: DocNode[]): number {
  return nodes.reduce((n, x) => n + (x.isDir && x.children ? countLeaves(x.children) : 1), 0)
}

function subtreeHasSlug(node: DocNode, slug: string): boolean {
  if (!node.isDir) return normalizeToSlug(node.path) === slug
  return (node.children ?? []).some((c) => subtreeHasSlug(c, slug))
}

export default function DocSidebar({ title, docsTree, currentSlug, href, onNavigate }: DocSidebarProps) {
  const [filter, setFilter] = useState("")
  const q = filter.trim().toLowerCase()
  const tree = q ? filterTree(docsTree ?? [], q) : docsTree
  const count = countLeaves(docsTree ?? [])

  return (
    <nav className="flex flex-col gap-0.5" aria-label="Documentation" onClick={(e) => (e.target as HTMLElement).closest("a") && onNavigate?.()}>
      <Link
        href={href ?? (docsTree ? normalizeToSlug(currentSlug.split("/").slice(0, 2).join("/")) : "/")}
        className="mb-3 flex items-center gap-2 rounded-md px-2 py-2 text-sm font-bold text-fg-strong no-underline transition-colors hover:bg-surface"
      >
        <span className="grid h-6 w-6 place-items-center rounded bg-accent/15 text-accent">
          <Hash size={14} />
        </span>
        <span className="truncate">{title}</span>
      </Link>

      {count > 12 && (
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter pages"
          aria-label="Filter pages in this sidebar"
          className="mb-3 w-full rounded-md border border-line bg-surface/60 px-2.5 py-1.5 text-[13px] text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none"
        />
      )}

      {tree?.map((node) => (
        <TreeNode key={node.path + node.name} node={node} currentSlug={currentSlug} depth={0} forceOpen={Boolean(q)} />
      ))}
      {q && tree?.length === 0 && <p className="px-2 py-1 text-[13px] text-faint">No page matches.</p>}
    </nav>
  )
}
