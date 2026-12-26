---
title: "How do I turn a CraftyTML screen into a HUD?"
summary: "The same .ctml file can be a screen or a HUD. The Java class you build around it decides."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

A screen and a HUD are the same kind of file. Nothing in the markup says which one it is.

| Build this around the tree | You get |
| --- | --- |
| `CTMLScreen` | A screen the player can click |
| `CTMLHud` | The same tree drawn over the game |

A HUD gets no input from the player, so its callbacks never fire.

## Related

- [Huds](/ctml/tutorial/huds)
- [CTMLScreen](/ctml/reference/java/ctmlscreen) and [CTMLHud](/ctml/reference/java/ctmlhud)
