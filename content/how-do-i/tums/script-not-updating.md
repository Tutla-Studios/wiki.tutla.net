---
title: "Why does my changed Tums script do nothing?"
summary: "Tums only reads scripts when the game or server starts, so restart after every change."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Tums reads scripts once, when the game or the server starts. A change you save afterwards does nothing until the next start.

## Fix

Restart the game, or the server, after you change a script. There is no command to load scripts again.

## Still nothing?

- Check the console: your server's console, or the game's `logs/latest.log`. Every script and event starts with a line that says `OUTPUT`, and errors show arrows under the spot that went wrong. See [Errors](/tums/reference/errors).
- Make sure the file is directly in the scripts folder and not in a folder inside it. See [Where do I put my Tums scripts?](/how-do-i/tums/script-folder)
