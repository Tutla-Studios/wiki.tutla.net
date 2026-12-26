---
title: "How do I put a project's docs on the wiki without copying them?"
summary: "Add a github.txt file with a GitHub folder URL, and the wiki pulls in that folder."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

You can keep a project's docs in its own repository and show them on the wiki.

## Steps

1. Make a folder in `content/`, for example `content/tums/`.
2. Add a file called `github.txt`.
3. Put a GitHub folder URL on its first line:

```text
https://github.com/Tutla-Studios/tums/tree/main/docs
```

The wiki pulls in that whole folder and every folder inside it.

## Related

- [GitHub sync](/tutla_wiki/features/github-sync)
