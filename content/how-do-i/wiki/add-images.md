---
title: "How do I add images to a wiki page?"
summary: "Put images in public/content/<project>/ and link them as /content/<project>/<file>."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Images live in `public/content/`, in a folder named after your project.

## Steps

1. Put the image in `public/content/<project>/`, for example `public/content/tums/editor.png`.
2. Link it from your Markdown with the path that starts at `/content/`:

```markdown
![The Tums script editor](/content/tums/editor.png)
```

Give every image alt text.

## Related

- [Markdown reference](/tutla_wiki/writing/markdown)
