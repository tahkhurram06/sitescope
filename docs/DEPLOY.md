# Deploying SiteScope

It has been deployed once, to Vercel's free plan with a Neon database and a real Google key, and the
checklist below passed ([the results](#what-the-first-deploy-showed)). Docker is the other supported route
and has been built in CI but not run on a host. Whichever you use, run the checklist against your own
address.

## What you need

| Thing | Why | Cost |
|---|---|---|
| A host for the app | Runs Next.js | Free tiers exist |
| A Postgres database | Stores reports and the rate-limit counters | Free tiers exist |
| A Google PageSpeed API key | The speed score. Without it the report says "Not tested" | Free |
| A long random string | `RATE_LIMIT_SECRET` | Free |

Creating the accounts and the API key is yours to do. Nothing in this repo creates them or needs them to
exist to build.

**A database is required on any host with temporary storage** (Vercel and most container platforms).
Without `DATABASE_URL` the app falls back to a local PGlite folder, which is wiped on every deploy and isn't
shared between instances.

## The database

Any hosted Postgres should work. **Neon is the one I'd start with**: it has a free plan, and I expect its
certificates to come from a public authority. That matters because the `pg` driver treats
`sslmode=require` as full certificate checking, so a provider whose certificates come from a private
authority can fail to connect unless you add that provider's certificate (this is a known snag with some
poolers, Supabase's among them, though I haven't tested it). Whichever you pick, the check below is what
tells you whether it works.

1. Create a project in the region closest to where the app will run (Vercel's default is US East).
2. Copy the **pooled** connection string. Serverless hosts open many short-lived connections, and the
   pooled address is built for that. The app is safe behind a pooler: it uses no session-level features.
3. Check it from your own computer. Put the string in `.env.local` as `DATABASE_URL=...` (that file is
   git-ignored), then run:
   ```bash
   npm run db:check
   ```
   It connects, creates the tables if they're missing, proves the account can write (and undoes the
   test row), and shows only the host, never the connection string or password. It's safe to run again.
   A warning from `pg` about `sslmode` is harmless. Running it first also means the tables exist before
   the app starts, so no first visitor pays for the setup.
4. Remove the line from `.env.local` afterwards if you don't want local development to use the hosted
   database. With no `DATABASE_URL`, local runs use the built-in test database.

If two servers start at the same time on an empty database, they take turns setting it up, and a step that
fails leaves the database untouched. That's tested, but only against a stand-in server, so the first real
deploy is still the real test.

## Settings

Set these on the host. `.env.example` explains each one.

| Name | Value |
|---|---|
| `DATABASE_URL` | Your Postgres connection string |
| `SITE_URL` | The public address, e.g. `https://sitescope.example`, no trailing slash |
| `PAGESPEED_API_KEY` | Your Google key |
| `RATE_LIMIT_SECRET` | A long random string. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `TRUSTED_PROXY_HOPS` | `1` when the host puts one proxy in front of the app. See below. |

Leave `PAGESPEED_DEMO` unset. It's ignored in production anyway.

**`TRUSTED_PROXY_HOPS` matters.** Visitors are told apart by the address the host's proxy reports in
`X-Forwarded-For`, counted from the *end* of the header so a visitor can't fake it. If the number is too
low, everyone behind your proxy shares one allowance. If it's too high, a visitor can choose their own.
Check it after deploying (below).

## Option 1: Vercel

1. Push the repo to GitHub, then import it on Vercel (a private repo needs you to allow it under "Adjust
   GitHub App Permissions"). The Next.js settings are detected.
2. Add the settings above under Environment Variables, **before** the first deploy. Mark the secrets
   Sensitive.
3. Use the database from [the section above](#the-database), checked with `npm run db:check`. The app also
   creates its tables itself on first start.
4. Deploy.
5. **Set `SITE_URL` to the address Vercel actually gave you, then redeploy.** It's easy to get wrong: a
   project called `sitescope` doesn't necessarily get `sitescope.vercel.app` (the first deploy here got
   `sitescope-liart.vercel.app`). A wrong `SITE_URL` doesn't break anything visibly, but the canonical link
   and share images then point at another address, which is worse than it sounds if someone else owns it.
   Variables only apply to new deployments, so a redeploy is required.

Audits run after the response is sent and can take up to about 50 seconds, so the audit route asks for a
60-second function limit. Vercel's documentation says projects on its current default ("Fluid compute")
allow 300 seconds on the free plan, so 60 fits. An older project without Fluid compute may have a lower cap;
if audits fail with the "took too long" message, check that setting first.

## Option 2: Docker, anywhere

```bash
docker build -t sitescope .
docker run -p 3000:3000 \
  -e DATABASE_URL=postgres://... \
  -e SITE_URL=https://sitescope.example \
  -e PAGESPEED_API_KEY=... \
  -e RATE_LIMIT_SECRET=... \
  -e TRUSTED_PROXY_HOPS=1 \
  sitescope
```

Put it behind something that does https (a platform load balancer, Caddy or nginx). The container runs as
a non-root user and answers `GET /api/health` for health checks.

## After the first deploy

Run these against the live address.

1. **It's up and the database works.**
   ```bash
   curl https://YOUR-SITE/api/health?deep=1      # {"status":"ok","database":"ok"}
   ```
2. **A real audit finishes with a speed score.** Audit a site you own on the home page. The Speed card
   should show a number, not "Not tested".
3. **Rate limits can't be dodged with a fake header.** This should return `429` on the 31st request and
   keep returning it even when you vary the first entry:
   ```bash
   for i in $(seq 1 32); do curl -s -o /dev/null -w "%{http_code} " -X POST https://YOUR-SITE/api/audits \
     -H "X-Forwarded-For: 1.1.1.$i" -d '{"url":"localhost"}'; done
   ```
   If you see no `429` at all, `TRUSTED_PROXY_HOPS` is too high, or your host isn't adding the header: lower
   it. If a second device on another network is also refused, it's too low.
4. **The share image and badge work.** Open a report, then `/audit/<id>/opengraph-image` and
   `/api/badge/<id>`.
5. **It passes its own audit.** Audit your SiteScope address with SiteScope. It should score 100 on SEO,
   accessibility and security.
6. **The logs are quiet and clean.** Look for lines with `"event":"audit.failed"` and check their codes.

## What the first deploy showed

Run on 29 December 2026 against the live Vercel address, after correcting `SITE_URL`.

| Check | Result |
|---|---|
| Health, with the database | `{"status":"ok","database":"ok"}` |
| A real audit | Finished in about 13 seconds, including the Google speed test. example.com scored 73 overall with speed 100, the same as running the command line locally |
| Rate limit and `TRUSTED_PROXY_HOPS=1` | 36 requests, each with a different fake `X-Forwarded-For`: the first 30 were accepted, the 31st onwards got `429` |
| Report page, its share image, the badge | All served (HTML, a PNG, an SVG reading "SiteScope: 73/100"). An unknown badge id gives 404 |
| Canonical link, `og:image`, `robots.txt`, sitemap | All use the real address once `SITE_URL` was fixed |
| SiteScope audits itself | 100 on security, SEO, accessibility and speed |
| Security headers on the home page | CSP with a per-request nonce, HSTS, no framing, nosniff, referrer policy |

**Not checked:** the logs on Vercel (look for lines with `"event":"audit.failed"` and confirm no connection
string, key or visitor address appears in any of them), a visitor on a second network being refused
(the "too low" case for `TRUSTED_PROXY_HOPS`), and behaviour under real traffic.

## Running costs and limits

Google's free PageSpeed quota is large, and `PAGESPEED_DAILY_LIMIT` (default 2,000 a day) keeps a rush from
using it all. When the budget is spent, audits still run and the report says the speed test has reached its
limit for today. Reports are deleted after `RETENTION_DAYS` (default 90) and their share links stop working.
