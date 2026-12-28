---
title: "Deployment and security"
summary: "How the wiki is built and run in production, which environment variables it needs, and the security rules that affect contributors and maintainers."
created: "2026-12-04"
updated: "2026-12-04"
isdoc: true
---

This page is for maintainers who deploy the wiki. Contributors only need the [last section](#what-this-means-for-page-authors).

## Building the image

The repository ships a `Dockerfile`. In Coolify, set the application's build pack to **Dockerfile** and the port to `3000`. The image:

- installs dependencies with `npm ci --ignore-scripts` and drops dev dependencies,
- runs as the unprivileged `node` user, with the app code read-only to that user (only `.next/` is writable, for the page cache),
- has no `npm`, `curl`, `wget` or `nc`, so an attacker who gets code running cannot easily download anything,
- has a health check that requests `/robots.txt`.

Build it locally with:

```bash
docker build -t wiki.tutla.net .
```

BuildKit is required (Coolify uses it by default).

## Environment variables

| Variable | When | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_BASE_URL` | build | Public URL used in the sitemap, `robots.txt`, `llms.txt` and metadata. Defaults to `https://wiki.tutla.net`. It is public, so never put a secret in a `NEXT_PUBLIC_` variable. |
| `GITHUB_TOKEN` | build and runtime | Optional. Raises the GitHub rate limit and reads private synced repositories. Use a fine-grained token with *Contents: Read-only* on the synced repos only. At build time pass it as a BuildKit secret (`--secret id=github_token,env=GITHUB_TOKEN`), never as a build argument. |
| `REVALIDATE_SECRET` | runtime | At least 32 characters. Protects [`/api/revalidate`](/tutla_wiki/features/github-sync#refreshing-immediately). |
| `TUTLA_CLIENT_ID` | runtime | Optional. The wiki's app on Tutla Account, which turns on signing in for [writing from the wiki](/tutla_wiki/features/posting). |
| `TUTLA_CLIENT_SECRET` | runtime | Optional. That app's secret. Sign-in uses PKCE, so it works without one. |
| `WIKI_SESSION_SECRET` | runtime | At least 32 random characters. Signs the sign-in cookie. Without it nobody can sign in. |
| `WIKI_GITHUB_TOKEN` | runtime | Optional. A token with *Contents* and *Pull requests: Read and write* on this repository only, used to open pull requests for pages written in the wiki. Keep `GITHUB_TOKEN` read-only. |
| `WIKI_EDITORS` | runtime | Optional. Tutla usernames, separated by commas, who may publish their own pages without review. |

Keep `.env` files out of Git and out of the image. Both `.gitignore` and `.dockerignore` already exclude them.

## Recommended container limits

Set these in Coolify for the application (Resource limits and custom Docker options):

```text
--cpus 1 --memory 512m --pids-limit 256
--cap-drop ALL --security-opt no-new-privileges:true
```

The app needs no Linux capabilities. Do not make the root filesystem read-only: Next.js writes regenerated pages into `.next/`.

## Built-in protections

- **Security headers** are set in `next.config.mjs`: a Content-Security-Policy, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and HSTS.
- **Unknown or unsafe URLs return a real 404.** Paths with `..`, dot-files such as `/.env` or encoded slashes are rejected before the filesystem is touched.
- **The Next.js image optimizer is off** (`images.unoptimized` in `next.config.mjs`) because the wiki does not use `next/image`, so `/_next/image` returns 404. Images in Markdown are served as-is. If you ever add `next/image`, turn it back on deliberately and never add broad `remotePatterns`.
- **Rate limits** apply per IP address: 60 searches a minute and 10 revalidate calls a minute. They are kept in memory, so they reset when the server restarts.
- **Dependencies** are kept on patched releases. Run `npm audit` before every release; it should report 0 vulnerabilities.

## What this means for page authors

- **No external iframes or scripts.** The Content-Security-Policy only allows frames from the wiki itself (`frame-src 'self'`). To embed a video, link to it instead. If an external embed is truly needed, a maintainer must add its host to `frame-src` in `next.config.mjs`.
- **Images can come from any `https://` address**, and local images still go in `public/content/`.
- **File and folder names must not start with a dot.** Those pages are never served.
