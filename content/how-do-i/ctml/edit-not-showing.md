---
title: "Why doesn't my edit to a .ctml file show up?"
summary: "CraftyTML has no hot reload yet. Restart the game, or open the file with a Tums script or /ctml run."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

CraftyTML has no hot reload yet. A `.ctml` file is read when the game starts, so a change shows after a restart.

## Seeing changes without a restart

A Tums script or `/ctml run` reads the file each time it opens it. Use one of them while you work on a screen:

```text
/ctml run <script>
```

This runs a script from the ui folder again and opens it as a screen.

## Related

- [Commands](/ctml/reference/commands)
- [Getting started](/ctml/getting-started)
