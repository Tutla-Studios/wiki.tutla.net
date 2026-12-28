// The API reference's entry shape and its search, with no server code, so the
// table in the browser and the public API rank results the same way.

export interface ApiParam {
  name: string
  type?: string
  required?: boolean
  default?: string
  description?: string
}

export interface ApiEntry {
  /** Unique within the reference; the row's anchor and its API path. */
  id: string
  name: string
  kind?: string
  category?: string
  signature?: string
  description: string
  params: ApiParam[]
  returns?: string
  example?: string
  since?: string
  deprecated?: string | boolean
  tags: string[]
  /** Any other columns or keys, shown in the entry's details. */
  fields: Record<string, string>
  /** Where the entry is explained in the docs, as a wiki path or a web URL. */
  link?: string
  /** The entry's place in the table: /<project>/api-reference#<id>. */
  url: string
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "")

/** Ranked: exact name, name prefix, name contains, then signature and description. */
export function searchApi(
  entries: ApiEntry[],
  q: string,
  opts: { kind?: string | null; category?: string | null; limit?: number } = {},
): ApiEntry[] {
  const query = q.trim().toLowerCase()
  const nq = norm(query)
  const words = query.split(/\s+/).filter(Boolean)
  const scored: { e: ApiEntry; s: number; i: number }[] = []
  entries.forEach((e, i) => {
    if (opts.kind && e.kind?.toLowerCase() !== opts.kind.toLowerCase()) return
    if (opts.category && e.category?.toLowerCase() !== opts.category.toLowerCase()) return
    if (!query) return void scored.push({ e, s: 1, i })
    const name = e.name.toLowerCase()
    const nn = norm(e.name)
    let s = 0
    if (name === query || (nq && nn === nq)) s = 100
    else if (name.startsWith(query) || (nq && nn.startsWith(nq))) s = 80
    else if (name.includes(query) || (nq && nn.includes(nq))) s = 60
    else {
      const sig = (e.signature ?? "").toLowerCase()
      const hay = `${name} ${sig} ${e.kind ?? ""} ${e.category ?? ""} ${e.description} ${e.tags.join(" ")}`.toLowerCase()
      if (words.every((w) => hay.includes(w))) s = sig.includes(query) ? 40 : 20
    }
    if (s) scored.push({ e, s, i })
  })
  scored.sort((a, b) => b.s - a.s || a.i - b.i)
  return scored.slice(0, opts.limit ?? scored.length).map((x) => x.e)
}

