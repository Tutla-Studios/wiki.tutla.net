import { serialize } from "next-mdx-remote/serialize"
import remarkGfm from "remark-gfm"
import remarkDeflist from "remark-deflist"
import rehypePrettyCode from "rehype-pretty-code"
import rehypeSlug from "rehype-slug"
import { visit } from "unist-util-visit"
import type { Root, Heading } from "mdast"
import type { PluggableList } from "unified"
import { createSlugger } from "./nav"

export interface PageHeading {
  text: string
  level: number
  /** The id rehype-slug gives the heading, so "On this page" links always land. */
  id?: string
}

// Plain text of a heading, inline code included (rehype-slug counts it too).
function headingPlainText(node: { type: string; value?: string; children?: unknown[] }): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value ?? ""
  return (node.children ?? []).map((c) => headingPlainText(c as typeof node)).join("")
}

export async function getMdxSource(
  content: string,
  format: "mdx" | "md" = "mdx",
  options: { rehypePlugins?: PluggableList } = {}
) {
  const headings: PageHeading[] = []

  const remarkCollectHeadings = () => (tree: Root) => {
    const slug = createSlugger()
    visit(tree, "heading", (node: Heading) => {
      try {
        const text = headingPlainText(node as never).trim()
        const id = slug(text)
        if (text) {
          headings.push({ text, level: node.depth, id })
        }
      } catch (error) {
        console.error("Error processing heading:", error)
      }
    })
  }
  
  const remarkNotifSyntax = () => (tree: Root) => {
    visit(tree, "paragraph", (node, index, parent) => {
      try {
        if (!node.children || node.children.length !== 1) return
        
        const child = node.children[0]
        if (child.type !== "text") return
        
        const match = /^!\(\((.*?)\)\[(.*?)\]\)$/.exec(child.value)
        if (!match) return
        
        const [, title, content] = match
        
        if (parent && typeof index === "number") {
          parent.children[index] = {
            type: "mdxJsxFlowElement",
            name: "Notif",
            attributes: [{ type: "mdxJsxAttribute", name: "title", value: title }],
            children: [
              {
                type: "paragraph",
                children: [{ type: "text", value: content }],
              },
            ],
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          } as any
        }
      } catch (error) {
        console.error("Error processing notif syntax:", error)
      }
    })
  }
  
  try {
    const mdxSource = await serialize(content, {
      mdxOptions: {
        format,
        remarkPlugins: [remarkGfm, remarkDeflist, remarkCollectHeadings, remarkNotifSyntax],
        rehypePlugins: [
          rehypeSlug,
          // Two themes; globals.css shows the one that matches the reading theme.
          [rehypePrettyCode, { theme: { dark: "github-dark-dimmed", light: "github-light" }, keepBackground: false }],
          ...(options.rehypePlugins ?? []),
        ],
      },
    })
    
    return { mdxSource, headings }
  } catch (error) {
    console.error("Error serializing MDX:", error)
    throw error
  }
}