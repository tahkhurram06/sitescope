# SiteScope

A free website audit in plain English. Paste a URL and get a score and a list
of fixes for speed, SEO, accessibility and security.

> Status: phase 2 done. Audits run as background jobs with an API; there's no website yet.

## Plan

| Phase | What gets built |
|---|---|
| 0 | Repo, CI, Docker, deployed empty site |
| 1 | Safe URL fetching and our own checks, with tests |
| 2 | PageSpeed integration, background job, database |
| 3 | Report page, scoring, plain-English fix text |
| 4 | Share link, share image, score badge |
| 5 | Rate limits, caching, error states, monitoring |
| 6 | Docs, demo, launch |
| 7 | CLI, GitHub Action, React/Next.js checks |

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # lint, types and tests, as CI runs them
npm run build
```

Audit a site from the command line:

```bash
npm run audit -- example.com          # fixes only
npm run audit -- example.com --all    # include what passed
npm run audit -- example.com --json   # machine-readable
```

The API:

```bash
curl -X POST localhost:3000/api/audits -d '{"url":"example.com"}'   # {"id":"...","status":"queued"}
curl localhost:3000/api/audits/<id>                                   # poll until status is done
```

Docker:

```bash
docker build -t sitescope .
docker run -p 3000:3000 sitescope
```

Copy `.env.example` to `.env.local` for the keys later phases need.

## Safety

SiteScope fetches addresses that visitors type in, so phase 1 builds in
blocking of private and internal addresses (including after redirects),
timeouts, size limits and rate limiting, with tests.
