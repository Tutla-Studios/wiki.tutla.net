---
title: "Where do I put my Tums scripts?"
summary: "The folder Tums reads scripts from on Fabric, NeoForge and Spigot/Paper."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Tums reads scripts from one folder, which it makes the first time it runs.

| Loader | Scripts folder |
| --- | --- |
| Fabric and NeoForge | `tums/scripts/` in your Minecraft folder, or in the server's folder |
| Spigot/Paper | `plugins/Tums/scripts/` in the server's folder |

Give each script a name that ends in `.tsn`, like `hello.tsn`.

## Things to know

- Tums runs **every** file that sits directly in the folder, whatever its name. Keep notes and backups somewhere else.
- Files inside folders within the scripts folder are left alone.
- Each script has its own variables and functions, and scripts load in no fixed order.

## Related

- [Why does my changed Tums script do nothing?](/how-do-i/tums/script-not-updating)
- [Getting started with scripting](/tums/scripting)
