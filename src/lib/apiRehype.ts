// Rehype plugin for API reference group pages. Runs after rehype-slug: every
// entry heading becomes a card (<section class="api-item">) holding the
// heading and everything up to the next entry, with a kind badge and a link
// to the entry's own page.

interface HastNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

export interface ApiRehypeItem {
  anchor: string
  id: string
  kind?: string
  url: string
}

export function rehypeApiItems(opts: { level: number; items: ApiRehypeItem[] }) {
  return () => (tree: HastNode) => {
    const byAnchor = new Map(opts.items.map((i) => [i.anchor, i]))
    const out: HastNode[] = []
    let current: HastNode | null = null

    for (const node of tree.children ?? []) {
      const level = node.type === "element" && /^h[1-6]$/.test(node.tagName ?? "") ? Number(node.tagName![1]) : 0
      if (level && level <= opts.level) current = null
      if (level === opts.level) {
        const item = byAnchor.get(String(node.properties?.id ?? ""))
        if (item) {
          const kids: HastNode[] = []
          if (item.kind) {
            kids.push({
              type: "element",
              tagName: "span",
              properties: { className: ["api-kind", `api-kind-${item.kind}`] },
              children: [{ type: "text", value: item.kind }],
            })
          }
          kids.push(...(node.children ?? []))
          kids.push({
            type: "element",
            tagName: "a",
            properties: { href: item.url, className: ["api-open"], title: "Open this entry on its own page" },
            children: [{ type: "text", value: "Open ↗" }],
          })
          node.children = kids
          current = {
            type: "element",
            tagName: "section",
            properties: { className: ["api-item"], dataApiId: item.id },
            children: [node],
          }
          out.push(current)
          continue
        }
      }
      if (current) current.children!.push(node)
      else out.push(node)
    }
    tree.children = out
  }
}
