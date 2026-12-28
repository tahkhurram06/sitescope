# Launch posts

Drafts to edit in your own voice. They already carry the live address and the repo link. A custom domain would
read better in a post, and changing it means updating `SITE_URL` and redeploying. Run the audit on your own
portfolio first so you know what it says about you.

## Before posting

- [x] Deployed, and `GET /api/health?deep=1` is OK (29 December 2026)
- [x] The speed score shows a number on a real audit
- [ ] You audited a few sites you know and the findings are right
- [x] Licence chosen: MIT
- [x] The repo is public and the README images load (29 December 2026)

## Short post (X, LinkedIn)

> I built a free website audit that explains problems in plain English.
>
> Paste an address, get a score and the three fixes worth making first: security, SEO, accessibility and speed.
> No sign-up.
>
> The hard part was making a tool that visits any URL safely, so it can't be pointed at private networks. It
> audits its own site too.
>
> https://sitescope-liart.vercel.app

## Longer post (dev.to, Hashnode, LinkedIn)

**Title ideas:** "Building a website auditor that's safe to point at any URL" · "What I learned building a
free site audit tool"

> Most website audit tools are written for developers. I wanted one a business owner could read, so I built
> SiteScope: paste an address and get a score and a ranked list of fixes, each with why it matters and how
> to fix it.
>
> The interesting part wasn't the checks, it was safety. A tool that fetches any URL someone types is an
> open door to your internal network. So it refuses private and reserved addresses (including IPv6 forms
> that wrap IPv4), checks the address again when the socket connects so DNS tricks fail, re-checks every
> redirect, and caps time and size, including what a compressed file unpacks to.
>
> I also pointed it at itself, and it found my home page was missing a canonical link, a sitemap and a
> robots file. Fixed, and the live site now scores 100 in all four areas.
>
> It's open source, with 389 tests. https://sitescope-liart.vercel.app · https://github.com/tahkhurram06/sitescope
>
> It also ships as a GitHub Action that fails a pull request when the score drops, and it has extra checks
> for React and Next.js sites: leaked secret keys, development builds in production, public source maps.

## Show HN style (only if you want that scrutiny)

> **Show HN: SiteScope, a plain-English website audit that's safe to point at any URL**
>
> Paste a URL, get security, SEO, accessibility and speed results with a ranked fix list. Next.js,
> Postgres, 24 checks. The part I'd most like feedback on is the fetch safety: addresses are validated at
> connect time (not just resolve time), redirects re-checked, decompressed size capped. https://sitescope-liart.vercel.app

Be ready for people to try to break it. That's the point of publishing it, but check the logs the first
day, and keep the rate limits.

## Where to post

- Your portfolio: add it as a project, with the case study
- LinkedIn and X: the short post, with the share-card image
- dev.to or Hashnode: the longer post
- Reddit communities for web development, only where self-promotion is allowed. Read each rule first.

## Replies you'll probably get

- **"How is this different from Lighthouse?"** Lighthouse is one of the four things it uses. The rest are its
  own checks, and the report is written for non-developers.
- **"Can it audit pages behind a login?"** No. It only sees what an anonymous visitor sees, and it
  refuses private addresses on purpose.
- **"Does it store my site's content?"** Not the page. It stores the report (scores and findings, which can
  quote short details such as your page title or a header value) for 90 days, then deletes it.
