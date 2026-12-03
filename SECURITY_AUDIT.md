# Security audit: wiki.tutla.net

Date: 2026-12-04 · Branch: `security/hardening` (not pushed, not deployed)

**Stack:** Next.js App Router (`next start`), React 19, MDX via `next-mdx-remote`, content from `content/` plus folders synced from GitHub (`github.txt` mounts). No database, no auth, no server actions. Two API routes: `/api/search` and `/api/revalidate`.
**Deployment:** Coolify. The repo had no Dockerfile or compose file, so Coolify was almost certainly building it with **Nixpacks**. That image runs as root and ships the full build toolchain.

---

## a) What was vulnerable, by severity

| # | Severity | Issue | Where |
|---|---|---|---|
| 1 | **Critical (exploitable)** | **React2Shell**: unauthenticated RCE in the React Server Components "flight" protocol (CVE-2025-55182 / CVE-2025-66478, GHSA-9qr9-h5gf-34mp). Every App Router app on `next >=15.4.0 <15.4.8` is affected. It takes one HTTP request and needs no server actions. | `package.json`: `next 15.4.6`, `react 19.1.0` |
| 2 | Critical advisories, low practical risk here | Unauthenticated RCE in the Next.js **Image Optimization API** through sharp/libvips (AVIF: GHSA-2xp9-vwfh-vxw4; SVG on glibc: GHSA-2464-fhr4-w9xw). `/_next/image` was enabled even though the wiki never uses `next/image`. With no `remotePatterns` set, an attacker can only make it process the site's own `public/` images, which limits the exposure. | `next 15.4.6`, default image config |
| 3 | High | About 15 further Next.js advisories: RSC/Server Actions DoS, SSRF through rewrites/WebSocket, middleware bypass. Most need features this app doesn't use. | `next 15.4.6` |
| 4 | High (advisory) | `next-mdx-remote 5.0.0`: arbitrary code execution when rendering untrusted MDX. Here, MDX only comes from this repo's `content/` (GitHub-synced pages compile as plain `md`) and is evaluated in the browser, so the risk is low but real if a malicious PR is merged. | `package.json` |
| 5 | Medium | **Stored XSS in search.** `/api/search` wrapped raw document text in `<mark>`. Both search boxes rendered it, and the raw `summary` as a fallback, with `dangerouslySetInnerHTML`. Anyone who can push to a synced repo (`Tutla-Studios/tums`, `ctml`, `account.tutla.net`) could inject script into wiki.tutla.net. | `src/app/api/search/route.ts`, `src/components/Search.tsx`, `src/components/wiki/WikiSearch.tsx` |
| 6 | Medium | **JSON-LD `<script>` breakout.** `JSON.stringify` output went into an inline `<script>`. A synced page with a title or summary containing `</script>` would execute HTML. | `src/app/[...slug]/page.tsx` |
| 7 | Medium | **Scanner paths returned 200 and were cached.** `/.env`, `/phpinfo.php` and similar went through the catch-all route, which rendered a "404" page with status **200**. ISR then wrote that page to disk for every distinct path, so a scan could fill the disk. | `src/app/[...slug]/page.tsx` |
| 8 | Low–Medium | **Path traversal in the catch-all route.** URL segments were passed to `path.join(content, ...slug) + ".md"` without validation. Encoded `..`/`%2f` segments could reach `.md` files outside `content/`, for example in `node_modules`, and compile them. It can only read and render files, not execute them. The same applied to the `sidebar.json` lookup. | `resolveFilePath`, `src/lib/docs.ts#loadSidebarConfig` |
| 9 | Low | `/api/revalidate`: also accepted **GET**, took the secret only from the query string (so it ended up in proxy logs), compared it in non-constant time, required no minimum length and had no rate limit. | `src/app/api/revalidate/route.ts` |
| 10 | Low | No security headers (CSP, nosniff, frame-ancestors, Referrer-Policy). `X-Powered-By: Next.js` was sent. | `next.config.ts` |
| 11 | Low | `/api/search`: no query length cap, no rate limit, and concurrent first requests each rebuilt the index (a CPU amplifier). | `src/app/api/search/route.ts` |
| 12 | Info | 3 critical and 12 high `npm audit` findings in build-time and dev tooling (`tar`, `cross-spawn`, `glob`, `minimatch`, `js-yaml`, `postcss` bundled in next, and others). | lockfile |
| 13 | Info | Seven unused dependencies, including `ts-node` and `pagefind`, plus a dead Tailwind v4 PostCSS config. | `package.json`, `postcss.config.mjs` |

Checked and found clean: `child_process`, `eval` and `new Function` in app code, dynamic `require`/`import` of input, SQL/NoSQL (none), SSRF (outbound fetches only go to `api.github.com` and `raw.githubusercontent.com`, with owner and repo taken from repo-controlled `github.txt`), file uploads (none), server actions (none), and `NEXT_PUBLIC_*` (only the base URL). `.env*` is gitignored, and **git history contains no secrets**: only `.env_example`, with empty values, was ever committed.

## b) What I changed (8 commits on `security/hardening`)

1. **Dependencies.** `next 15.5.29` (latest 15.x backport release; major 15 still gets security fixes), `react`/`react-dom 19.1.10` (the patched 19.1 backport line), `next-mdx-remote 6.0.0`, `eslint-config-next 15.5.29`. Removed unused packages and the dead `postcss.config.mjs`. Added npm `overrides` for `postcss` (inside next) and `postcss-selector-parser`. **`npm audit`: 22 findings (3 critical, 12 high) → 0.** `sharp` resolves to 0.35.6, which is patched.
2. **Catch-all route.** Every URL segment is validated (no `..`, dotfiles, separators or control characters; depth and length capped) and resolved paths must stay inside `content/`. Unknown pages call `notFound()` and return a real **404** that isn't cached. `unstable_rethrow` lets `notFound()` and `redirect()` escape the `try/catch`. This also fixes the documented `redirect:` frontmatter, which used to be silently swallowed. JSON-LD is escaped. New `src/app/not-found.tsx` and `src/lib/security.ts`.
3. **Search.** Snippets and the summary fallback are HTML-escaped on the server. Queries are capped at 100 characters and limited to 60 requests per minute per IP. The index is built only once at a time.
4. **Revalidate.** POST only. Accepts a GitHub webhook HMAC (`X-Hub-Signature-256`), `Authorization: Bearer`, or the legacy `?secret=`. Comparison is constant-time, the secret must be at least 32 characters, and calls are limited to 10 per minute per IP.
5. **HTTP headers.** CSP (`frame-ancestors 'self'`, `object-src 'none'`, `base-uri`, `form-action`), nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP, HSTS. `X-Powered-By` is removed.
6. **Dockerfile + `.dockerignore`.** Multi-stage `node:24-alpine` build with `npm ci --ignore-scripts` and dev dependencies pruned. The app runs as the non-root `node` user. App code is root-owned and read-only to that user; only `.next/` is writable. **npm, npx, corepack, wget and nc are removed** from the runtime image. `GITHUB_TOKEN` is passed only as a BuildKit secret. A `HEALTHCHECK` is included. `next.config.ts` became `next.config.mjs`, because `next start` otherwise tries to npm-install TypeScript at runtime.
7. **Image optimizer disabled** (`images.unoptimized`): `/_next/image` now returns 404.
8. **Docs.** Updated `content/tutla_wiki` (GitHub sync webhook setup, search limits, getting started) and added a new "Deployment and security" page.

**Verified locally:** `tsc`, lint (only pre-existing warnings), and `next build` pass. Under `next start` and in the Docker image, run with `--cap-drop ALL --security-opt no-new-privileges --memory 512m --cpus 1 --pids-limit 256`: `/.env`, `/tmp/.env`, `/phpinfo.php`, `/.git/config` and encoded-traversal paths return 404. Real pages, local and GitHub-synced, return 200. Revalidate returns 405/401/200 as intended. Search returns 429 after 60 requests. Headless Chromium confirms MDX still renders under the CSP. The container is healthy, runs as uid 1000, has no curl, wget or npm, and has no `.env` or secrets in its layers.

## c) Most likely entry point

**React2Shell (#1).** This app ran `next 15.4.6`/`react 19.1.0` with the App Router, which is exactly the vulnerable range. It is pre-auth, needs a single request and no server actions, and has been mass-exploited since December 2025, very commonly to drop XMRig-style miners. The other issues here can't run code on the server: XSS runs in browsers, and the traversal only reads `.md` files. The image-optimizer RCEs need attacker-supplied images, which this config doesn't accept.

But this app was **not the only candidate.** A read-only check of the sibling projects shows several other App Router apps pinned to React2Shell-vulnerable versions: `tutla.net` (15.4.1), `tools.tutla.net` (15.5.2), `roast.tutla.net` (15.5.4), and others. The code alone can't tell which app was hit. Look in the Coolify/Traefik access logs around the infection time for `POST` requests carrying a `Next-Action` header or `text/x-component` bodies sent to page URLs. The first container that spawned a shell or `redis-server` is your answer.

## d) Secrets to rotate

No secret was ever committed to this repo. However, **if this container was the entry point, the attacker could read its whole environment.** Rotate:

- `REVALIDATE_SECRET`. The new one must be at least 32 characters (`openssl rand -hex 32`), or the endpoint stays disabled.
- `GITHUB_TOKEN`, if set on this app. Replace it with a fine-grained token: Contents read-only, synced repos only.
- Any other environment variables set on this app in Coolify. Your local `.env` contains `TUTLA_CLIENT_ID`, `TUTLA_CLIENT_SECRET` and `TUTLA_ACCESS_TOKEN`, which this code never reads. If they are also set on this Coolify app, rotate them and remove them from it.
- The miner reached the host, so treat **every secret on the VPS** as exposed, including other apps' env vars, Coolify's own credentials and keys, and any SSH keys stored on the server.

## e) Not fixed automatically: what you should do

1. **Treat the VPS as compromised.** Before redeploying anything, rebuild it from a clean image (preferred), or at minimum check for persistence: cron, systemd units, `~/.ssh/authorized_keys`, unknown Docker containers and images, `/tmp` and `/dev/shm`.
2. **Coolify settings for this app:** switch the build pack from Nixpacks to **Dockerfile** (port 3000). Set resource limits (`--cpus 1 --memory 512m --pids-limit 256`) and custom Docker options `--cap-drop ALL --security-opt no-new-privileges:true`. To pre-render the private `account.tutla.net` docs mount, provide `GITHUB_TOKEN` as a **build secret** (`id=github_token`), not a build arg. Do not make the root filesystem read-only, because ISR writes into `.next/`.
3. **Update the GitHub webhook** on the synced repos: POST to `https://wiki.tutla.net/api/revalidate` with the webhook "Secret" set to the new `REVALIDATE_SECRET`, and no `?secret=` in the URL. GET callers will now receive 405.
4. **CSP still allows `'unsafe-inline'` and `'unsafe-eval'` for scripts.** Next's inline bootstrap scripts need the first, and `next-mdx-remote` evaluates compiled MDX in the browser, which needs the second. Follow-up: render MDX on the server (`next-mdx-remote/rsc`) and add nonces, then drop both.
5. **Rate limits are in-memory and per process.** That is fine for one container. Use Redis or Traefik middleware if you scale out. Behind Cloudflare, the limiter keys on the Cloudflare edge IP.
6. **The image is about 870 MB.** `output: "standalone"` would shrink it a lot, but it changes how the app starts, so I left it out.
7. Pre-existing, not security: the `content/tutla-api` mount returns 404 at build time without a token (private repo), and a few lint warnings remain.
8. `src/e.sh` is a local helper that dumps every file. It is not served, but it is excluded from the Docker context anyway. Delete it if it's no longer used.
