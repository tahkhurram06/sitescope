# Case study: SiteScope

**SiteScope** is a free website audit. Paste an address and get a score out of 100 and a ranked list of
fixes for security, SEO, accessibility and speed, written so a business owner understands them and a
developer can act on them.

**Live:** https://sitescope-liart.vercel.app · **Code:** https://github.com/tahkhurram06/sitescope ·
**Stack:** Next.js 16, React 19, TypeScript, Tailwind, Postgres (Neon), deployed on Vercel

![A SiteScope report](screenshots/report.png)

## Why I built it

Most audit tools are made for developers. The people who most need them, small business owners with a site
somebody built years ago, get a wall of jargon. I wanted a report that opens with the three changes worth
making first and says why in plain English, and I wanted to see how hard it is to build a service that
safely visits whatever address a stranger types in.

It went from first commit (21 December 2026) to live on the web (29 December) in eight days, and ships as a
website, a command-line tool and a GitHub Action that all run the same engine.

## The interesting problem: a tool that fetches any URL

Anything that fetches a user-supplied address is an open door. Someone can point it at your private
network, at a cloud metadata endpoint, or at a page that never finishes. Most of the engineering went here:

- **Blocking internal addresses properly.** Not a short blocklist: every private, loopback, link-local and
  reserved range, including IPv6 addresses that wrap an IPv4 one, and disguised forms of localhost.
- **Validating at the moment of connection.** Checking the address when the name is first looked up isn't
  enough, because DNS can answer differently a moment later (DNS rebinding). The address is checked
  when the socket actually connects.
- **Re-checking every redirect**, and capping time and size, including the *decompressed* size, so a
  small compressed file can't unpack into gigabytes. Only ports 80 and 443 are allowed, with a 10-second
  timeout and a 1.5 MB cap.

Each of those has a test written from the attack, not from the implementation. The project has 389 tests in
22 files, and they run on every push.

## What it checks

24 checks of its own (10 security, 12 SEO, 2 accessibility) plus Google's Lighthouse for speed and deeper
accessibility. Some are aimed at modern sites built with React and Next.js: a page that is an empty shell
until JavaScript runs, a leftover "Create Next App" title, a development build left in production, source
maps that publish the original code, and secret keys sitting in the page. When it finds a secret it reports
the kind and where it is, never the value, so a stored report can't leak it again.

## Decisions I'd defend

- **The engine knows nothing about the website.** The audit lives in its own module with no web framework
  in it, so the website, the command line and the GitHub Action all use the same code. The command line
  can fail a build below a chosen score, and the Action ran green on GitHub's own runners.
- **Scoring is simple on purpose.** 100 minus a fixed amount per problem, so anyone can see why they got
  their number. A missing speed score is shown as "not tested", never as a made-up zero.
- **Rate limits live in the database, not in memory**, so they hold across servers. Visitors are
  identified by a keyed hash of their network address, never the address itself.
- **It audits itself.** SiteScope found missing basics on its own home page (no canonical link, no
  sitemap, no robots file) and I fixed them. Its pages send a per-request Content-Security-Policy, and the
  live site scores 100 in all four areas.
- **One database interface, two engines.** A real Postgres in production, and PGlite (Postgres running
  inside Node) in development and tests, so the project runs with no setup. The production driver is
  also tested over the real network protocol.

## What went wrong along the way

- **CI failed on my first push.** Everything passed on my machine, but the Docker build failed on GitHub:
  the Dockerfile copied a `public/` folder that was empty, and git doesn't store empty folders. I only
  found it because CI builds the container, which is why it does.
- **I deployed with the wrong address.** I guessed the site's address when setting `SITE_URL`, and Vercel
  assigned a different one. Nothing looked broken, but the page's canonical link and share image pointed at
  another product's address. I caught it by reading the live page's tags, not by trusting the green deploy,
  and the deploy guide now says to set it after the address is known.
- **Two servers starting at once could break the database setup.** Reading my own migration code, I saw
  that two instances starting on an empty database could collide, and a crash halfway could leave it
  half-built. Setup now runs in one transaction under a database lock, and a test starts five at once.
- An early version of the database layer cached a failed connection forever, so one bad start needed a
  manual restart. It now clears a failed attempt and tries again.
- Running the audit against itself showed the home page was missing the very things it tells others to add.

## Result

Live at https://sitescope-liart.vercel.app, running on free plans for both the host and the database.

- A full audit of example.com, including the Google speed test, finished in about 13 seconds.
- SiteScope scores **100 in security, SEO, accessibility and speed** when it audits its own live address.
- The visitor limit held against forged headers: I sent 36 requests, each claiming a different address,
  and the 31st was refused, as designed.
- Run on my own portfolio it scored 82 (security 66, accessibility 66, SEO 95, speed 100), with a missing
  Content-Security-Policy, no framing protection, low colour contrast and small touch targets as the main
  findings. That is the tool doing its job on its own author.

## Limits

- The secret scan reads only the page's HTML, not its JavaScript files, and the source-map check looks at
  the first two scripts.
- It audits one page at a time, not a whole site.
- The framework checks cover React and Next.js; there are none yet for Vue or Svelte.

![The link preview a shared report gets](screenshots/share-card.png)
