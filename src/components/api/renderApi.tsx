import Link from "next/link"
import type { Metadata } from "next"
import { ArrowRight, Boxes, Braces, FileJson } from "lucide-react"
import { getMdxSource } from "@/lib/mdx"
import { rehypeApiItems } from "@/lib/apiRehype"
import MdxRenderer from "@/components/MdxRenderer"
import DocLayout from "@/components/doc/DocLayout"
import ApiSearch from "./ApiSearch"
import { jsonLdString } from "@/lib/security"
import { slugifyHeading } from "@/lib/nav"
import {
  API_SEGMENT,
  apiTree,
  findApiGroup,
  findApiItem,
  getApiReference,
  getProjectSidebarWithApi,
  itemMarkdown,
  type ApiGroup,
  type ApiItem,
  type ApiReference,
} from "@/lib/apiref"

const SITE_URL = "https://wiki.tutla.net"
const SITE_NAME = "Tutla Wiki"

async function render(md: string, opts?: Parameters<typeof getMdxSource>[2]) {
  try {
    return await getMdxSource(md, "md", opts)
  } catch {
    const fence = "~~~~~~"
    return getMdxSource(`${fence}\n${md}\n${fence}`, "md")
  }
}

function sourceUrl(ref: ApiReference): string {
  return ref.groups.find((g) => g.editUrl)?.editUrl ?? `https://github.com/Tutla-Studios/wiki.tutla.net/tree/main/content/${ref.project}`
}

function Badge({ children, tone = "accent" }: { children: React.ReactNode; tone?: "accent" | "muted" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        tone === "accent" ? "border-accent/30 bg-accent/10 text-accent-soft" : "border-line bg-surface text-muted"
      }`}
    >
      {children}
    </span>
  )
}

function apiJsonUrl(...parts: string[]) {
  return `/api/v1/reference/${parts.map(encodeURIComponent).join("/")}`
}

// ─── Landing page: /<project>/api-reference ──────────────────────────────────

async function renderLanding(ref: ApiReference) {
  const sections = new Map<string, ApiGroup[]>()
  for (const g of ref.groups) {
    const key = g.section ?? ""
    if (!sections.has(key)) sections.set(key, [])
    sections.get(key)!.push(g)
  }
  const overview = ref.overview ? await render(ref.overview) : null
  const total = ref.groups.reduce((n, g) => n + g.items.length, 0)
  const sidebar = await getProjectSidebarWithApi(ref.project)
  const headings = [
    ...(overview?.headings ?? []),
    ...[...sections.keys()].map((s) => ({ text: s || "Contents", level: 2, id: slugifyHeading(s || "Contents") })),
  ]

  return (
    <DocLayout
      title={ref.title}
      summary={ref.description}
      docsTree={apiTree(ref)}
      sidebarTitle={ref.title}
      sidebarHref={ref.url}
      currentSlug={ref.url}
      headings={headings}
      editUrl={sourceUrl(ref)}
      breadcrumbs={[ref.project, API_SEGMENT]}
      links={sidebar?.links}
      badges={
        <>
          <Badge>
            <Braces size={12} /> API reference
          </Badge>
          <Badge tone="muted">
            {ref.groups.length} groups · {total} entries
          </Badge>
          {ref.version && <Badge tone="muted">v{ref.version}</Badge>}
        </>
      }
      toolbar={<ApiSearch project={ref.project} title={ref.title} />}
    >
      {ref.baseUrl && (
        <p>
          Base URL: <code>{ref.baseUrl}</code>
        </p>
      )}
      {overview && <MdxRenderer mdxSource={overview.mdxSource} />}
      {[...sections.entries()].map(([section, groups]) => (
        <section key={section || "contents"}>
          <h2 id={slugifyHeading(section || "Contents")}>{section || "Contents"}</h2>
          <div className="not-prose grid gap-3 sm:grid-cols-2">
            {groups.map((g) => (
              <Link
                key={g.id}
                href={g.url}
                className="group flex flex-col rounded-xl border border-line bg-surface/40 p-4 no-underline transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface"
              >
                <span className="flex items-center gap-2 font-medium text-fg-strong group-hover:text-accent-soft">
                  <Boxes size={15} className="text-faint group-hover:text-accent" />
                  <span className="truncate">{g.name}</span>
                  <span className="ml-auto text-xs font-normal text-faint">{g.items.length}</span>
                </span>
                {g.summary && <span className="mt-1.5 line-clamp-2 text-sm text-muted">{g.summary}</span>}
              </Link>
            ))}
          </div>
        </section>
      ))}
      <h2 id="use-it-from-code">Use it from code</h2>
      <p>
        Everything here is also served as JSON by the wiki&apos;s public API, so tools and bots can look entries up.
        See <Link href="/tutla_wiki/features/public-api">Public API</Link>.
      </p>
      <pre>
        <code>{`curl ${SITE_URL}${apiJsonUrl(ref.project)}\ncurl "${SITE_URL}${apiJsonUrl(ref.project, "search")}?q=${encodeURIComponent(ref.groups[0]?.items[0]?.name ?? "name")}"`}</code>
      </pre>
    </DocLayout>
  )
}

// ─── Group page: /<project>/api-reference/<group> ────────────────────────────

async function renderGroup(ref: ApiReference, group: ApiGroup) {
  const level = group.itemLevel ?? 3
  const rendered = await render(group.markdown ?? group.intro, {
    rehypePlugins: [rehypeApiItems({ level, items: group.items.filter((i) => !i.fromTable) })],
  })
  const sidebar = await getProjectSidebarWithApi(ref.project)
  // The outline lists sections and entries by their short names.
  const cards = group.items.filter((i) => !i.fromTable)
  const anchors = new Set(cards.map((i) => i.anchor))
  const headings = [
    ...rendered.headings.filter((h) => h.level >= 2 && h.level <= 4 && !anchors.has(h.id ?? "")),
    ...cards.map((i) => ({ text: i.name, level, id: i.anchor })),
  ]
  // Keep document order: sort by where each heading sits in the rendered list.
  const order = new Map(rendered.headings.map((h, i) => [h.id, i]))
  headings.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))

  return (
    <DocLayout
      title={group.name}
      summary={group.summary || undefined}
      docsTree={apiTree(ref)}
      sidebarTitle={ref.title}
      sidebarHref={ref.url}
      currentSlug={group.url}
      headings={headings}
      editUrl={group.editUrl ?? sourceUrl(ref)}
      breadcrumbs={[ref.project, API_SEGMENT, group.id]}
      linkAllCrumbs
      links={sidebar?.links}
      badges={
        <>
          <Badge>
            <Braces size={12} /> {ref.title}
          </Badge>
          {group.section && <Badge tone="muted">{group.section}</Badge>}
          <Badge tone="muted">{group.items.length} entries</Badge>
        </>
      }
      toolbar={<ApiSearch project={ref.project} title={ref.title} />}
    >
      <MdxRenderer mdxSource={rendered.mdxSource} />
    </DocLayout>
  )
}

// ─── Entry page: /<project>/api-reference/<group>/<entry> ────────────────────

async function renderItem(ref: ApiReference, group: ApiGroup, item: ApiItem) {
  const rendered = await render(itemMarkdown(group, item))
  const sidebar = await getProjectSidebarWithApi(ref.project)
  const index = group.items.indexOf(item)
  const siblings = [group.items[index - 1], group.items[index + 1]]
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: `${item.name} (${ref.title})`,
    ...(item.summary ? { description: item.summary } : {}),
    url: `${SITE_URL}${item.url}`,
    isPartOf: { "@type": "WebPage", name: ref.title, url: `${SITE_URL}${ref.url}` },
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
      <DocLayout
        title={item.name}
        docsTree={apiTree(ref)}
        sidebarTitle={ref.title}
        sidebarHref={ref.url}
        currentSlug={group.url}
        headings={rendered.headings}
        editUrl={group.editUrl ?? sourceUrl(ref)}
        breadcrumbs={[ref.project, API_SEGMENT, group.id, item.id]}
        linkAllCrumbs
        links={sidebar?.links}
        badges={
          <>
            {item.kind && <span className={`api-kind api-kind-${item.kind}`}>{item.kind}</span>}
            <Badge tone="muted">{group.name}</Badge>
            {item.section && <Badge tone="muted">{item.section}</Badge>}
            {item.deprecated && <Badge tone="muted">Deprecated</Badge>}
          </>
        }
        toolbar={<ApiSearch project={ref.project} title={ref.title} />}
      >
        {(item.signature || (item.method && item.path)) && (
          <pre>
            <code>{item.signature ?? `${item.method} ${item.path}`}</code>
          </pre>
        )}
        <MdxRenderer mdxSource={rendered.mdxSource} />
        <div className="not-prose mt-10 flex flex-wrap items-center gap-2 border-t border-line pt-5 text-sm">
          <Link href={`${group.url}#${item.anchor}`} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-muted no-underline hover:border-line-strong hover:text-fg">
            See it in {group.name}
          </Link>
          <a href={apiJsonUrl(ref.project, group.id, item.id)} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-muted no-underline hover:border-line-strong hover:text-fg">
            <FileJson size={14} /> JSON
          </a>
          {siblings.map(
            (s, i) =>
              s && (
                <Link
                  key={s.id}
                  href={s.url}
                  className={`${i === 1 ? "ml-auto" : ""} inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted no-underline hover:bg-surface hover:text-fg`}
                >
                  {i === 1 ? <>{s.name} <ArrowRight size={14} /></> : <>← {s.name}</>}
                </Link>
              )
          )}
        </div>
      </DocLayout>
    </>
  )
}

/** Renders /<project>/api-reference[/<group>[/<entry>]], or null when there is no such page. */
export async function renderApiPage(slugParts: string[]) {
  const [project, , groupId, itemId, ...rest] = slugParts
  if (rest.length) return null
  const ref = await getApiReference(project)
  if (!ref) return null
  if (!groupId) return renderLanding(ref)
  const group = findApiGroup(ref, groupId)
  if (!group) return null
  if (!itemId) return renderGroup(ref, group)
  const hit = findApiItem(ref, groupId, itemId)
  return hit ? renderItem(ref, hit.group, hit.item) : null
}

export async function apiPageMetadata(slugParts: string[]): Promise<Metadata | null> {
  const [project, , groupId, itemId] = slugParts
  const ref = await getApiReference(project)
  if (!ref) return null
  let title = ref.title
  let description = ref.description
  let url = ref.url
  if (groupId) {
    const group = findApiGroup(ref, groupId)
    if (!group) return null
    title = `${group.name} (${ref.title})`
    description = group.summary || `${group.name} in the ${ref.title}`
    url = group.url
    if (itemId) {
      const hit = findApiItem(ref, groupId, itemId)
      if (!hit) return null
      title = `${hit.item.name} (${ref.title})`
      description = hit.item.summary || `${hit.item.name} in ${group.name}, ${ref.title}`
      url = hit.item.url
    }
  }
  const full = `${SITE_URL}${url}`
  return {
    title,
    description,
    alternates: { canonical: full },
    openGraph: { title, description, url: full, siteName: SITE_NAME, type: "article" },
    twitter: { card: "summary", title, description },
  }
}
