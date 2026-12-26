---
title: "How do I use Tums on a server that doesn't have it?"
summary: "Which Tums effects work on someone else's server, and which need Tums on the server."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Tums has client effects and server effects, and they work in different places.

| Effect type | Where it works |
| --- | --- |
| Client effects | Only in your own game, on Fabric and NeoForge. Use them on any server you join. |
| Server effects | On a server that runs Tums, or in your own singleplayer world. |

On someone else's server without Tums, a server effect fails with a `NoServer` error. On a server, a client effect fails with a `NoClient` error.

## What to do

- To change things for every player, install Tums on the server. See [How do I install Tums?](/how-do-i/tums/install-tums)
- To test server effects alone, open a singleplayer world.
- Put effects that act on the game inside an [event](/tums/scripting/events).

## Related

- [Effects](/tums/scripting/basic/effects)
