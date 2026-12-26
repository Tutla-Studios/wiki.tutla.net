---
title: "How do I pages"
summary: "How the wiki builds a How do I page for every FAQ question, and how to add one."
created: "2026-12-26"
updated: "2026-12-26"
isdoc: true
---

The [How do I](/how-do-i) section is built by the wiki itself. Every question in a project's FAQ gets its own page there, with nothing written by hand.

## Where the questions come from

The wiki reads the `faq` key of each project's [`sidebar.json`](/tutla_wiki/features/sidebar). That includes projects synced through [GitHub sync](/tutla_wiki/features/github-sync), whose `sidebar.json` lives in their own repository.

For each question it makes a page at `/how-do-i/<project>/<question>`. The page shows the answer, links to the project's docs and FAQ, and lists the project's other questions.

## Adding a question

Add it to the project's `faq`:

```json
{
    "faq": {
        "Where do scripts go?": "In tums/scripts/ in your Minecraft folder."
    }
}
```

The page appears on the next deploy, or within an hour for a synced project. Changing a question changes its URL, because the URL is made from the question.

## Also generated

- The [How do I](/how-do-i) index, grouped by project
- Sitemap entries, search results and `llms.txt` lines for each page
- `FAQPage` structured data on each page, for search engines
