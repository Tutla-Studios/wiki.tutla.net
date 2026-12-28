"use client"
import { MDXRemote, MDXRemoteSerializeResult } from "next-mdx-remote"
import { useEffect, useRef } from "react"
import Notif from "./Notif"

interface MdxRendererProps {
  mdxSource: MDXRemoteSerializeResult
}

// Renders on the server too, so pages arrive with their text instead of a
// "Loading" placeholder. Once mounted it adds the small interactive pieces:
// a # link on every heading and a copy button on every code block.
export default function MdxRenderer({ mdxSource }: MdxRendererProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = ref.current
    if (!root) return

    for (const h of root.querySelectorAll<HTMLElement>("h2[id], h3[id], h4[id]")) {
      if (h.querySelector(".heading-anchor")) continue
      const a = document.createElement("a")
      a.href = `#${h.id}`
      a.className = "heading-anchor"
      a.setAttribute("aria-label", "Link to this section")
      a.textContent = "#"
      a.addEventListener("click", () => {
        navigator.clipboard?.writeText(`${location.origin}${location.pathname}#${h.id}`).catch(() => {})
      })
      h.prepend(a)
    }

    for (const pre of root.querySelectorAll<HTMLPreElement>("pre")) {
      const host = pre.parentElement?.matches("figure") ? pre.parentElement : pre
      if (host.querySelector(":scope > .copy-code")) continue
      if (host === pre) pre.style.position = "relative"
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = "copy-code"
      btn.textContent = "Copy"
      btn.setAttribute("aria-label", "Copy code")
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(pre.innerText.replace(/\n$/, ""))
          btn.textContent = "Copied"
        } catch {
          btn.textContent = "Press Ctrl+C"
        }
        setTimeout(() => (btn.textContent = "Copy"), 1600)
      })
      host.appendChild(btn)
    }
  }, [mdxSource])

  return (
    <div ref={ref}>
      <MDXRemote {...mdxSource} components={{ Notif }} />
    </div>
  )
}
