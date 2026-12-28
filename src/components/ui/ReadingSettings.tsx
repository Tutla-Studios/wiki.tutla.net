"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Moon, Sun, SunMoon, Type } from "lucide-react"

type Theme = "dark" | "dim" | "light"
type TextSize = "small" | "normal" | "large"

const THEMES: { id: Theme; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "dim", label: "Dim", icon: SunMoon },
  { id: "light", label: "Light", icon: Sun },
]
const SIZES: { id: TextSize; label: string }[] = [
  { id: "small", label: "A" },
  { id: "normal", label: "A" },
  { id: "large", label: "A" },
]

function apply(theme: Theme, size: TextSize) {
  const d = document.documentElement
  d.dataset.theme = theme
  if (size === "normal") delete d.dataset.text
  else d.dataset.text = size
}

// The reading menu in the top bar: theme (dark, dim, light) and text size,
// both remembered in localStorage and applied before paint by layout.tsx.
export default function ReadingSettings() {
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>("dark")
  const [size, setSize] = useState<TextSize>("normal")
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const d = document.documentElement
    setTheme((d.dataset.theme as Theme) || "dark")
    setSize((d.dataset.text as TextSize) || "normal")
  }, [])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", onDoc)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDoc)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  function choose(t: Theme, s: TextSize) {
    setTheme(t)
    setSize(s)
    apply(t, s)
    try {
      localStorage.setItem("wiki-theme", t)
      if (s === "normal") localStorage.removeItem("wiki-text")
      else localStorage.setItem("wiki-text", s)
    } catch {}
  }

  const Current = THEMES.find((t) => t.id === theme)?.icon ?? Moon

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-fg"
        aria-label="Reading settings"
        aria-expanded={open}
        title="Theme and text size"
      >
        <Current size={17} />
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-56 animate-fade-up rounded-xl border border-line bg-canvas p-3 shadow-2xl shadow-black/30">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">Theme</p>
          <div className="grid grid-cols-3 gap-1.5">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => choose(t.id, size)}
                className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs transition-colors ${
                  theme === t.id ? "border-accent/60 bg-accent/10 text-fg-strong" : "border-line text-muted hover:border-line-strong hover:text-fg"
                }`}
              >
                <t.icon size={16} />
                {t.label}
              </button>
            ))}
          </div>
          <p className="mb-2 mt-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">
            <Type size={12} /> Text size
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {SIZES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => choose(theme, s.id)}
                aria-label={`${s.id} text`}
                className={`relative rounded-lg border py-1.5 transition-colors ${
                  size === s.id ? "border-accent/60 bg-accent/10 text-fg-strong" : "border-line text-muted hover:border-line-strong hover:text-fg"
                }`}
                style={{ fontSize: `${0.75 + i * 0.15}rem` }}
              >
                {s.label}
                {size === s.id && <Check size={10} className="absolute right-1 top-1 text-accent" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
