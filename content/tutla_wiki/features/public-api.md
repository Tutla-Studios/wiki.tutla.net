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

# look up one function in an API reference
curl "https://wiki.tutla.net/api/v1/reference/ctml/find?name=buildUI"
```

The full list of endpoints, with their parameters and what they return, is in the [Tutla Wiki API reference](/tutla_wiki/api-reference). Opening `https://wiki.tutla.net/api/v1` also lists them.

## Using it from code

```js
const res = await fetch("https://wiki.tutla.net/api/v1/reference/tusk/search?q=role")
const { results } = await res.json()
for (const r of results) console.log(r.name, "-", r.summary)
```

Each search result has an `api` field with the address of the full entry, which carries its parameters, examples and Markdown.

## Limits

- 120 requests a minute per IP. Past that the API answers `429` with a `Retry-After` header.
- Answers are cached for about two minutes, and pages synced from GitHub refresh within an hour of a push.
- Only `GET` (and `OPTIONS` for browsers). The API never changes anything. To change a page, see [Writing from the wiki](/tutla_wiki/features/posting).
