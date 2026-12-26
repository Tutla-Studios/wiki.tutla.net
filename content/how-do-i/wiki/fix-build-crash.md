---
title: "How do I fix a wiki page that crashes the build?"
summary: "Pages are compiled as MDX, so a bare curly brace or less-than sign can break them."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Local pages are compiled as MDX. A bare curly brace or less-than sign in normal text can break the build with an error that is hard to read.

## Fix

- Wrap code and symbols in backticks, like `` `a < b` ``.
- Or escape the character with a backslash.

Run `npm run build` before you open a pull request. A broken page fails there instead of after merge.

## Related

- [Markdown reference](/tutla_wiki/writing/markdown)
- [Frontmatter](/tutla_wiki/writing/frontmatter), for YAML errors such as an unquoted colon in `summary`
