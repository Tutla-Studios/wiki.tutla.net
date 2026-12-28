---
title: "Public API"
summary: "Fetch any page, FAQ or API reference entry on the wiki as JSON, with a plain GET request and no key."
created: "2026-12-28"
updated: "2026-12-28"
isdoc: true
---

Everything on the wiki can be read as JSON from `https://wiki.tutla.net/api/v1`. It needs no key or account, any website can call it from the browser, and it only reads.

```bash
# every project
curl https://wiki.tutla.net/api/v1/projects

# a page as Markdown
curl https://wiki.tutla.net/api/v1/pages/tusk/install

# look up one function in a project's API reference
curl "https://wiki.tutla.net/api/v1/reference/tusk/find?name=send"
```

Opening `https://wiki.tutla.net/api/v1` lists every endpoint.

## Endpoints

| Endpoint | What it returns |
|----------|-----------------|
| `/api/v1/projects` | Every project, with its links and whether it has an API reference |
| `/api/v1/projects/{project}` | One project: links, sidebar, FAQ and its API reference summary |
| `/api/v1/projects/{project}/faq` | A project's FAQ |
| `/api/v1/pages/{path}` | One page as Markdown with its frontmatter |
| `/api/v1/search?q=&limit=` | The wiki's main search |
| `/api/v1/reference` | Every [API reference](/tutla_wiki/features/api-reference) |
| `/api/v1/reference/{project}` | A whole API reference with every entry |
| `/api/v1/reference/{project}/search?q=&kind=&category=&limit=` | Search one API reference |
| `/api/v1/reference/{project}/find?name=` | Entries with exactly this name, such as every overload of a method |
| `/api/v1/reference/{project}/{entry}` | One entry, by its id |

## Using it from code

```js
const res = await fetch("https://wiki.tutla.net/api/v1/reference/tusk/search?q=role")
const { results } = await res.json()
for (const r of results) console.log(r.name, "-", r.description)
```

Every entry has its parameters, return value and example, a `url` to its row in the table, a `docs` link to where the docs explain it (when the reference gives one) and an `api` address of its own.

## Limits

- 120 requests a minute per IP. Past that the API answers `429` with a `Retry-After` header.
- Answers are cached for about two minutes, and pages synced from GitHub refresh within an hour of a push.
- Only `GET` (and `OPTIONS` for browsers). The API never changes anything. To change a page, see [Writing from the wiki](/tutla_wiki/features/posting).
