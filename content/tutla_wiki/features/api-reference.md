---
title: "API reference"
summary: "Give a project its own API reference section, with its own search and a JSON API, from Markdown or JSON files next to its docs."
created: "2026-12-28"
updated: "2026-12-28"
isdoc: true
---

Any project can publish an API reference: the functions, classes, endpoints, effects or commands it exposes. The wiki turns it into a section of its own at `/<project>/api-reference`, with:

- a landing page listing every group, and a page per group with each entry as a card,
- a page for every single entry, so you can link straight to one function,
- a search box that only searches that reference (press `/` to jump to it), with filters by kind,
- the whole reference as JSON through the [public API](/tutla_wiki/features/public-api).

The main search bar lists only one result per project, such as **TuSK API Reference**. The entries themselves stay out of it, so a search for "install" isn't buried under fifty method names.

## Turning it on

Add an `api` key to the project's `sidebar.json`. It points at files relative to the folder the sidebar sits in, so for a project synced from GitHub it is relative to the synced `docs` folder.

```json
{
  "api": "reference/",
  "Introduction": "/tusk/"
}
```

| Value | Meaning |
| --- | --- |
| `"reference/"` | Every `.md` and `.json` file in that folder and its subfolders |
| `"api.json"` | One file |
| `["reference/java/", "endpoints.json"]` | Several sources |
| An object | `source` as above, plus optional `name`, `description`, `version`, `baseUrl` and `language` |

```json
{
  "api": {
    "name": "Tutla Account",
    "source": "api/",
    "baseUrl": "https://account.tutla.net",
    "description": "Every endpoint of Tutla Account, with its auth, parameters and errors."
  }
}
```

A project with no `api` key still gets a reference if its folder has an `api.json` at the top. That is how this wiki documents its own API.

The files you point at stop being ordinary pages. Their old addresses redirect to the matching place in the reference, and sidebar entries that pointed at them now point there too, so nothing needs to be renamed.

## Writing it in Markdown

Each Markdown file is one **group**, and its `title` is the group's name. A folder's `index.md` becomes the text at the top of the landing page. Files in a subfolder are grouped under the folder's name, so `reference/java/*.md` shows up under **Java**.

Inside a file, every `###` heading is one **entry**. `##` headings split the group into sections. A file with no `###` headings uses its `##` headings as entries instead.

````md
---
title: "Messages"
summary: "Sending, editing and deleting messages."
---

## Sending

### `send <text> to <channel>`

Sends a message to a channel.

**Returns:** the message that was sent

```tusk
send "Hello" to channel
```
````

The wiki reads a few things from each entry:

| From | It gets |
| --- | --- |
| A heading that is all code, like `` ### `public void open()` `` | the **signature**, and the **name** (`open`) |
| `` ### `GET /api/users/{id}` `` | an **endpoint**, with its method and path |
| `` ### `/manhunt start` `` | a **command** |
| `**Returns:** …` and other `**Label:** …` lines | named fields, such as `returns` or `auth` |
| A list after `**Parameters**`, `**Query parameters**` or `**Body**`, written as ``- `name` (type, required) - what it is`` | the **parameters** |
| Code blocks | **examples** |
| The first paragraph | the entry's **summary**, shown in search |

Kinds such as method, field, constructor, endpoint and command appear as coloured labels and as filters in the reference's search.

## Writing it in JSON

JSON gives you the same result with every field spelled out. A file can hold several groups, or be one group itself:

```json
{
  "name": "My Library",
  "description": "What the reference covers.",
  "version": "2.1",
  "groups": [
    {
      "name": "Players",
      "description": "Markdown shown above the entries.",
      "items": [
        {
          "name": "getPlayer",
          "kind": "method",
          "signature": "Player getPlayer(String name)",
          "summary": "Finds an online player by name.",
          "description": "Markdown. Returns null when nobody by that name is online.",
          "params": [{ "name": "name", "type": "String", "required": true, "description": "The player's name" }],
          "returns": "Player or null",
          "examples": [{ "language": "java", "code": "Player p = api.getPlayer(\"Steve\");" }],
          "since": "1.2"
        }
      ]
    }
  ]
}
```

An entry can also have `id`, `method` and `path` (for HTTP endpoints), `section`, `deprecated` and `tags`. Any other text field is kept and shown as a labelled line. See [this wiki's own reference](/tutla_wiki/api-reference), written in `content/tutla_wiki/api.json`, for a full example.

## Addresses

| Page | Address |
| --- | --- |
| Landing page | `/tusk/api-reference` |
| A group | `/tusk/api-reference/effects`, from the file name |
| An entry | `/tusk/api-reference/effects/set`, from the entry's name. Overloads get `-2`, `-3` |

Entry anchors on a group page match the heading ids the page had before, so links like `effects#set` keep working.
