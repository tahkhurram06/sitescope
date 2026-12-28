# Deploying SiteScope

It hasn't been deployed to a real host yet. What has been checked: the app, the production build, the
Postgres driver (over the real network protocol) and the security headers locally, and, on GitHub, CI
(lint, types, tests, the build and the Docker image build) and the GitHub Action on a real runner. What
hasn't: running on a host with a hosted database, and the speed score with a real Google key. Treat the first
deploy as the test, and use the checklist at the end.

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

1. Push the repo to GitHub, then import it on Vercel. The Next.js settings are detected.
2. Add the settings above under Project Settings, Environment Variables.
3. Create the Postgres database (Vercel's marketplace or any hosted Postgres) and put its connection
   string in `DATABASE_URL`. The app creates its tables on first start.
4. Deploy.

Audits run after the response is sent and can take up to about 50 seconds, so the audit route asks for a
60-second function limit. **Check that your Vercel plan allows functions to run that long.** If it caps
lower, audits will fail with the "took too long" message.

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

## Running costs and limits

Google's free PageSpeed quota is large, and `PAGESPEED_DAILY_LIMIT` (default 2,000 a day) keeps a rush from
using it all. When the budget is spent, audits still run and the report says the speed test has reached its
limit for today. Reports are deleted after `RETENTION_DAYS` (default 90) and their share links stop working.
