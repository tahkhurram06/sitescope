<p align="center"><img src="docs/logo.svg" alt="SiteScope logo: a hexagon drawn as a score gauge" width="96" height="96"></p>

# SiteScope

**A free website audit in plain English.** Paste an address, get a score out of 100 and a short list of what
to fix first, with the reason each fix matters. No sign-up.

![The SiteScope home page](docs/screenshots/home.png)

It checks four things: **security**, **SEO**, **accessibility** and **speed** (real Lighthouse numbers from
Google's PageSpeed Insights). Every finding says what's wrong, why it matters, and exactly how to fix it,
in words a business owner can read and a developer can act on.

> **Status:** deployed and working: a live instance runs on Vercel with a Neon Postgres database and a real
> Google speed score ([what was checked](docs/DEPLOY.md#what-the-first-deploy-showed)). To run your own, see
> [docs/DEPLOY.md](docs/DEPLOY.md). The speed score needs a free Google API key; without one the report says so
> plainly and everything else still runs.

![An audit report](docs/screenshots/report.png)

*A real report, run against example.com. Speed shows "Not tested" because no API key was set.*

## What you get

- **A score and a ranked fix list.** The three biggest wins come first, each showing how many points it's worth.
- **A shareable link** to the report, with a preview image for social posts and chat apps.
- **An embeddable badge** (an SVG) for a README or website, showing the current score.
- **A command-line version** and a **GitHub Action** that fail a build when the score drops: see [docs/ACTION.md](docs/ACTION.md).
- **A JSON API**, so other tools can start an audit and read the result.

![The link preview image](docs/screenshots/share-card.png)

## What it checks

24 checks, each a small, tested function that returns a finding or a pass. Five are written with JavaScript
apps in mind (React, Next.js, Vite and the like); the secret-key and starter-title checks report on any site:

| Area | Checks |
|---|---|
| Security | HTTPS, redirect from http, HSTS, Content-Security-Policy, framing protection, `nosniff`, Referrer-Policy, leaked server and framework versions. **For JavaScript apps:** secret keys in the page, a development build in production, public source maps |
| SEO | Status code, title, meta description, one `h1`, canonical link, viewport, not blocked from search, link-preview tags, `robots.txt`, sitemap. **For JavaScript apps:** content that only appears after JavaScript runs, a leftover starter-template title ("Create Next App") |
| Accessibility | Page language, images without alt text |
| Speed | Performance score, Core Web Vitals and the biggest opportunities, from PageSpeed Insights |

Each area scores 100 minus 25, 12 or 5 points for every high, medium or low problem. The overall score is
the average of the areas that were tested, so a missing speed score never drags it down or props it up.

## Try it

```bash
npm install
npm run dev        # http://localhost:3000, with a local database and nothing else to install
```

From the command line:

```bash
npm run audit -- example.com            # the fixes
npm run audit -- example.com --all      # include what passed
npm run audit -- example.com --json     # for scripts
npm run audit -- example.com --min-score 80      # exit code 1 if it scores lower
```

```text
https://example.com/  (200, 474 ms)

Score 66/100   security 42   seo 56   accessibility 100   speed n/a

! MEDIUM No Content-Security-Policy
           A CSP limits which scripts and resources a page may load, which is the main defence against
           injected scripts (XSS) stealing data from your visitors.
           Fix: Start with a report-only policy (Content-Security-Policy-Report-Only), see what it would
           block, then enforce it.
```

The API:

```bash
curl -X POST localhost:3000/api/audits -d '{"url":"example.com"}'   # {"id":"...","status":"queued"}
curl localhost:3000/api/audits/<id>                                   # poll until status is "done"
curl localhost:3000/api/badge/<id>                                    # the score badge, as an SVG
```

Copy `.env.example` to `.env.local` for the optional settings. The only one that changes what you see is
`PAGESPEED_API_KEY`.

## Because it fetches whatever address you type

A tool that visits any URL a stranger gives it is a target: someone can point it at your internal network,
at cloud metadata endpoints, or at a page that never ends. Handling that is most of the engineering here.

- **No internal addresses.** Private, loopback, link-local, carrier-grade and reserved ranges are refused,
  including IPv6 forms that wrap an IPv4 address (mapped, NAT64, 6to4, Teredo), and disguised
  forms of localhost like `127.1`, `0x7f000001` and `2130706433`.
- **Checked at connection time.** The address is validated when the socket connects, not just when the
  name is first looked up, so a DNS answer that changes between the two (DNS rebinding) is refused.
- **Every redirect is checked again**, and only ports 80 and 443 are allowed.
- **Hard limits:** a 10-second timeout, a 1.5 MB cap that also counts the *decompressed* size (so a
  compression bomb can't get through), and no non-text bodies.
- **Rate limits**, stored in the database so they hold across servers:

| What | Limit |
|---|---|
| Requests to start an audit, per visitor | 30 a minute |
| New audits, per visitor | 10 an hour, 30 a day |
| New audits of one website, from anyone | 20 an hour |
| Audits running at once | 5 |
| One audit | stopped after 50 seconds |
| Speed tests, all visitors | 2,000 a day (`PAGESPEED_DAILY_LIMIT`) |
| Finished reports kept | 90 days (`RETENTION_DAYS`) |

Repeat requests for an address audited in the last hour, or already running, are answered from the saved
result and don't count. Visitors are told apart by an HMAC of their network address (IPv6 reduced to its
/64), never the address itself, and the log holds hosts and counts only, never addresses or query strings.

SiteScope audits itself, and it's held to its own checks. Its pages send a per-request
Content-Security-Policy nonce, HSTS, framing protection, `nosniff`, a referrer policy and a permissions
policy, and it scores 100 on SEO and accessibility. Run it against a local copy to see.

## How it's built

```text
src/engine/    The audit itself: safe fetching, 24 checks, scoring, the pass/fail gate, PageSpeed. No web framework in here.
src/service/   Starting, caching and running audits; limits; cleanup.
src/db/        A small Db interface, migrations, and the audits table.
src/app/       Pages and API routes (Next.js).
src/cli.ts     The command-line version (src/cli-support has its argument parsing and output).
src/action/    The GitHub Action. Bundled into action/dist/index.js for GitHub to run.
```

- **Next.js 16** (App Router), **React 19**, **TypeScript**, **Tailwind 4**.
- **Postgres**, through one small interface: a hosted database in production (`DATABASE_URL`), and
  [PGlite](https://pglite.dev) (a real Postgres running inside Node) locally and in tests, so nothing needs
  installing. The production driver is also tested over the real network protocol.
- **Vitest**, **250+ tests**, including the attacks the safety code exists for: redirects to the cloud
  metadata address and to localhost, redirect loops, names that resolve to a mix of public and private
  addresses, and files that unpack into something huge.
- **CI** runs lint, types, tests, the build and the Docker image build on every push.

Audits run after the response is sent (`after()`), so starting one returns immediately and the report page
polls until it's done.

## Commands

```bash
npm run dev          # development server
npm run check        # lint, types and tests, as CI runs them
npm run build
npm run audit -- <url>
npm run db:check     # try the database in DATABASE_URL and set up its tables
```

```bash
docker build -t sitescope .
docker run -p 3000:3000 -e DATABASE_URL=... sitescope
```

## In CI

```yaml
- uses: OWNER/sitescope@v1          # once the repo is on GitHub and tagged
  with:
    url: ${{ github.event.deployment_status.target_url }}
    compare-to: https://example.com   # fail if the preview scores lower than production
```

Fails the build below a minimum score, on any problem of a chosen severity, or when a preview scores lower
than the live site, and writes the scores and fixes to the job summary. Full guide, with the exit codes
for the command line: [docs/ACTION.md](docs/ACTION.md). It has run green on GitHub's runners (see the smoke test in the guide), but not yet from another repository.

## What's next

Deploying it, and then whatever real use shows is missing. Ideas: a pull-request comment from the Action,
more framework checks (Vue, Svelte), and checking more than the first page.

## Licence

MIT. See [LICENSE](LICENSE).
