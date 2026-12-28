"use client"

import { useEffect, useMemo, useState } from "react"
import { slugifyHeading } from "@/lib/nav"
import { AlignLeft, ArrowUp } from "lucide-react"

interface DocTocProps {
  headings: { text: string; level: number; id?: string }[]
}

export default function DocToc({ headings }: DocTocProps) {
  const items = useMemo(
    () => headings.filter((h) => h.level >= 2 && h.level <= 4).map((h) => ({ ...h, id: h.id ?? slugifyHeading(h.text) })),
    [headings]
  )
  const minLevel = items.length ? Math.min(...items.map((h) => h.level)) : 2
  const [activeId, setActiveId] = useState<string>("")

  useEffect(() => {
    if (items.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActiveId(visible[0].target.id)
      },
      { rootMargin: "0px 0px -70% 0px", threshold: 0 }
    )
    items.forEach((h) => {
      const el = document.getElementById(h.id)
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [items])

  if (items.length === 0) return null

  return (
    <div className="text-sm">
      <div className="mb-3 flex items-center gap-2 font-semibold text-fg">
        <AlignLeft size={15} className="text-faint" />
        On this page
      </div>
      <ul className="space-y-0.5 border-l border-line">
        {items.map((h, i) => {
          const isActive = h.id === activeId
          return (
            <li key={i}>
              <a
                href={`#${h.id}`}
                className={`-ml-px block border-l-2 py-1 text-[13px] leading-snug transition-colors ${
                  isActive
                    ? "border-accent text-accent-soft"
                    : "border-transparent text-muted hover:border-line-strong hover:text-fg"
                }`}
                style={{ paddingLeft: `${0.75 + (h.level - minLevel) * 0.75}rem` }}
              >
                <span className="line-clamp-2 break-words">{h.text}</span>
              </a>
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className="mt-4 inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-fg"
      >
        <ArrowUp size={13} /> Back to top
      </button>
    </div>
  )
}
