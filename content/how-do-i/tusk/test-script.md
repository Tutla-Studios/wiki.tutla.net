---
title: "How do I test a TuSK script without starting the bot?"
summary: "Run a TuSK script on its own with compile.py, so you don't get rate limited."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

Starting your bot again and again to test code can get it rate limited by Discord. TuSK can run a script without the bot instead.

## Run it

From your TuSK folder:

```bash
python src/compile.py "scripts/test.tusk"
```

Discord effects don't work this way. Everything else does.

## Useful flags

| Flag | Shows |
| --- | --- |
| `--debug` | Token parsing and each step as it runs |
| `--tokens` | The tokens made from your script |
| `--vars` | The variables it made |
| `--funcs` | The functions it made |
| `--events` | The events it made |
| `--return` | The value it returned |

## Related

- [Scripting](/tusk/scripting)
