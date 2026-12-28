import type { Metadata } from "next"
import DocLayout from "@/components/doc/DocLayout"
import ApiTable from "./ApiTable"
import { jsonLdString } from "@/lib/security"
import { API_SEGMENT, getApiReference, getProjectSidebarWithApi } from "@/lib/apiref"

const SITE_URL = "https://wiki.tutla.net"
const SITE_NAME = "Tutla Wiki"

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
      {children}
    </span>
  )
}

/** /<project>/api-reference: the whole reference as one searchable table. */
export async function renderApiPage(slugParts: string[]) {
  if (slugParts.length !== 2 || slugParts[1] !== API_SEGMENT) return null
  const ref = await getApiReference(slugParts[0])
  if (!ref) return null
  const sidebar = await getProjectSidebarWithApi(ref.project)

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: ref.title,
    description: ref.description,
    url: `${SITE_URL}${ref.url}`,
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
      <DocLayout
        title={ref.title}
        summary={ref.description}
        docsTree={sidebar?.tree ?? null}
        links={sidebar?.links}
        currentSlug={ref.url}
        headings={[]}
        editUrl={ref.editUrl ?? `https://github.com/Tutla-Studios/wiki.tutla.net/tree/main/content/${ref.project}`}
        breadcrumbs={[ref.project, API_SEGMENT]}
        sidebarTitle={ref.projectTitle}
        sidebarHref={`/${ref.project}`}
        badges={
          <>
            <Badge>API reference</Badge>
            {ref.version && <Badge>v{ref.version.replace(/^v/i, "")}</Badge>}
            {ref.language && <Badge>{ref.language}</Badge>}
          </>
        }
        wide
      >
        <ApiTable project={ref.project} entries={ref.entries} kinds={ref.kinds} categories={ref.categories} />
      </DocLayout>
    </>
  )
}

export async function apiPageMetadata(slugParts: string[]): Promise<Metadata | null> {
  if (slugParts.length !== 2) return null
  const ref = await getApiReference(slugParts[0])
  if (!ref) return null
  const url = `${SITE_URL}${ref.url}`
  return {
    title: `${ref.title} — ${SITE_NAME}`,
    description: ref.description,
    alternates: { canonical: url },
    openGraph: { title: ref.title, description: ref.description, url, siteName: SITE_NAME, type: "website" },
    twitter: { card: "summary", title: ref.title, description: ref.description },
  }
}
