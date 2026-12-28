---
title: "API reference"
summary: "Give a project one searchable table of every function, command and type it has, from a single JSON or Markdown file."
created: "2026-12-28"
updated: "2026-12-28"
isdoc: true
---

An API reference is a list of names: every function, method, command, event, field or endpoint a project has, in one table with its own search. It sits next to the project's docs and doesn't replace any of them. Tutorials, guides and the project's own reference pages stay ordinary pages.

The table lives at `/<project>/api-reference`. It has:

- a search box that only searches that project's names (press `/` to jump to it),
- filters by kind and by category,
- a row per entry that opens to show its parameters, return value, example and a link to where the docs explain it,
- a link to every entry, such as `/tusk/api-reference#send`,
- the same data as JSON through the [public API](/tutla_wiki/features/public-api).

The main search bar lists only one result per project, such as **TuSK API Reference**, so the names don't crowd out ordinary pages.

## Turning it on

Put a file called `api.json` or `api.md` at the root of the project's docs: `content/<project>/` for a local project, or the synced folder for a [GitHub-synced](/tutla_wiki/features/github-sync) one. The wiki finds it on its own.

To use another file, or to set the reference's name, name it in the project's `sidebar.json` under the `api` key:

```json
{
  "api": "reference/api.json"
}
```

```json
{
  "api": {
    "source": "api.md",
    "name": "TuSK",
    "description": "Every TuSK effect, event and expression.",
    "version": "2.1",
    "language": "TuSK"
  }
}
```

The page is titled with the name, so `"name": "TuSK"` gives **TuSK API Reference**. A name that already ends in "API", like "Tutla Account API", gives **Tutla Account API Reference**. With no name, the project's own title is used.

## JSON format

```json
{
  "name": "TuSK",
  "description": "Every TuSK effect, event and expression.",
  "version": "2.1",
  "entries": [
    {
      "name": "send",
      "kind": "effect",
      "category": "Messages",
      "signature": "send %text% to %channel%",
      "description": "Sends a message to a channel.",
      "params": [
        { "name": "text", "type": "text", "required": true, "description": "What to send" },
        { "name": "channel", "type": "channel", "required": true }
      ],
      "returns": "the sent message",
      "example": "send \"Hello\" to channel with id \"123\"",
      "since": "1.0",
      "link": "reference/effects#send"
    }
  ]
}
```

Only `name` is required. Every other key is optional:

| Key | What it is |
|-----|------------|
| `name` | The name people search for. |
| `kind` | Function, method, command, event, effect, field, endpoint… Shown as a filter. |
| `category` | A group, such as a class or a module. Shown as a filter. |
| `signature` | The full signature or syntax, shown in code. |
| `description` | One or two sentences. `` `code` ``, `**bold**` and `[links](…)` work. |
| `params` | A list of `{ name, type, required, default, description }`, or an object of name to description. |
| `returns` | What it gives back. |
| `example` | A short example, shown in code. |
| `since`, `deprecated`, `tags` | Shown in the details. `deprecated` can be `true` or a note. |
| `link` | Where the docs explain it. A path relative to the docs root, such as `reference/effects#send`, or a full web address. |
| `id` | The entry's link id. Made from the name when left out. |

Any other text key, such as `"permission": "tusk.admin"`, is shown in the entry's details too.

Instead of one `entries` list, entries can be grouped by category:

```json
{
  "categories": {
    "Messages": [{ "name": "send" }, { "name": "reply" }],
    "Roles": [{ "name": "add role" }]
  }
}
```

## Markdown format

An `api.md` file is one or more tables, one row per entry. A `## heading` above a table sets the category of its rows. The header row names the columns, and a `Name` column is required:

```md
---
name: TuSK
description: Every TuSK effect, event and expression.
---

## Messages

| Name | Kind | Signature | Description | Link |
|------|------|-----------|-------------|------|
| `send` | effect | `send %text% to %channel%` | Sends a message to a channel. | reference/effects#send |
| `reply` | effect | `reply with %text%` | Replies to the message that started the event. | reference/effects#reply |

## Roles

| Name | Kind | Description |
|------|------|-------------|
| `add role` | effect | Gives a member a role. |
```

The columns it knows are Name, Kind (or Type), Category, Signature (or Syntax, Usage), Description, Returns, Example, Since, Deprecated, Link and Tags. Any other column is shown in the entry's details. Write `\|` for a pipe inside a cell.

## Limits

- One file per project, of up to 5,000 entries.
- Changes to a synced file show up within an hour, like every synced page.
