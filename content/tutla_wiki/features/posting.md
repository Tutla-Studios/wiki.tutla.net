---
title: "Writing from the wiki"
summary: "Write a new page or edit one straight from the wiki, with a live preview. Changes go in as pull requests, signed with your Tutla account."
created: "2026-12-28"
updated: "2026-12-28"
isdoc: true
---

You don't need GitHub to add to the wiki. Press **Write** in the top bar, or **Edit** on any page kept in this repository, and you get an editor with a live preview.

## How it works

1. Open [/write](/write) for a new page, or press **Edit** on a page.
2. Sign in with your Tutla account. Your draft is kept in your browser while you do.
3. Pick the project, the page's address, a title and a one-line summary, then write in Markdown. The toolbar and **Ctrl+B**, **Ctrl+I** and **Ctrl+K** help with formatting, and the preview uses the same renderer as the published page, so a page that previews will build.
4. Press **Send for review**. The wiki opens a pull request on [the wiki's repository](https://github.com/Tutla-Studios/wiki.tutla.net/pulls) with your page, your Tutla username and your note.
5. When a maintainer merges it, the wiki deploys and the page goes live.

Editors listed in `WIKI_EDITORS` also get **Publish right away**, which merges their own pull request at once.

The frontmatter is written for you: `title`, `summary`, `tags`, `isdoc` for docs pages, `created` and `updated` dates, and `author` set to your username. Editing a page keeps its other frontmatter as it was.

## What can't be edited here

Pages synced from a project's GitHub repository, such as the TuSK or Tums docs, live in that repository. Their **Edit on GitHub** link opens the file there. API references are built from files in those repositories too.

## Setting it up

The editor needs these environment variables on the server:

| Variable | What it is |
| --- | --- |
| `TUTLA_CLIENT_ID` | The wiki's app on [account.tutla.net](https://account.tutla.net), with `https://wiki.tutla.net/api/auth/callback` as its redirect URI and the `identify` scope |
| `TUTLA_CLIENT_SECRET` | That app's secret. Optional, since sign-in uses PKCE |
| `WIKI_SESSION_SECRET` | At least 32 random characters, used to sign the sign-in cookie |
| `GITHUB_TOKEN` | The token the wiki already uses for GitHub sync. It also needs Contents and Pull requests set to Read and write on the wiki repository, so it can open pull requests |
| `WIKI_EDITORS` | Optional. Tutla usernames, separated by commas, who may publish without review |

Without them the editor and preview still work, and the send button offers to open the page on GitHub instead.
