---
title: "How do I add my own syntax to Tums?"
summary: "Add new effects to Tums from your own mod or plugin with TumsAPI."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Tums is open source, and mods and plugins can add their own effects to it. The API is the same on Fabric, NeoForge and Spigot/Paper.

## Steps

1. Add the Tums jar to your project as a dependency. The [Tums homepage](/tums) shows the `build.gradle` lines for mods and plugins.
2. Make your mod or plugin depend on Tums.
3. Register your syntax through `TumsAPI` before Tums reads its scripts.

A new effect is three parts: a token type, a [lexer rule](/tums/developer/lexer/rules) and a [node](/tums/developer/node).

## Related

- [Developer getting started](/tums/developer), which builds a first effect step by step
- [Spigot / Paper](/tums/developer/paper) for plugins
- [Creating your own language](/tums/developer/creating-your-own)
