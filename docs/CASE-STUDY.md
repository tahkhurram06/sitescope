# Case study: SiteScope

*A draft for the portfolio. Fill in the bracketed parts once it's live, and cut anything you wouldn't say out loud.*

**SiteScope** is a free website audit. Paste an address and get a score out of 100 and a ranked list of
fixes for security, SEO, accessibility and speed, written so a business owner understands them and a
developer can act on them.

**Live:** [link, once deployed] · **Code:** [repo link] · **Stack:** Next.js, TypeScript, Postgres, Tailwind

![A SiteScope report](screenshots/report.png)

## Why I built it

Most audit tools are made for developers. The people who most need them, small business owners with a site
somebody built years ago, get a wall of jargon. I wanted a report that opens with the three changes worth
making first and says why in plain English, and I wanted to see how hard it is to build a service that
safely visits whatever address a stranger types in.

## The interesting problem: a tool that fetches any URL

Anything that fetches a user-supplied address is an open door. Someone can point it at your private
network, at a cloud metadata endpoint, or at a page that never finishes. Most of the engineering went here:

- **Blocking internal addresses properly.** Not a short blocklist: every private, loopback, link-local and
  reserved range, including IPv6 addresses that wrap an IPv4 one, and disguised forms of localhost.
- **Validating at the moment of connection.** Checking the address when the name is first looked up isn't
  enough, because DNS can answer differently a moment later (DNS rebinding). The address is checked
  when the socket actually connects.
- **Re-checking every redirect**, and capping time and size, including the *decompressed* size, so a
  small compressed file can't unpack into gigabytes.

Each of those has a test written from the attack, not from the implementation. 250+ tests in total.

## Decisions I'd defend

- **The engine knows nothing about the website.** The audit lives in its own module with no web framework
  in it, so the website, the command line and the API all use the same code, and a future GitHub Action
  can too.
- **Scoring is simple on purpose.** 100 minus a fixed amount per problem, so anyone can see why they got
  their number. A missing speed score is shown as "not tested", never as a made-up zero.
- **Rate limits live in the database, not in memory**, so they hold across servers. Visitors are
  identified by a keyed hash of their network address, never the address itself.
- **It audits itself.** SiteScope found missing basics on its own home page (no canonical link, no
  sitemap, no robots file) and I fixed them. Its pages now send a per-request Content-Security-Policy,
  and it scores 100 on its own SEO and accessibility checks.
- **One database interface, two engines.** A real Postgres in production, and PGlite (Postgres running
  inside Node) in development and tests, so the project runs with no setup. The production driver is
  also tested over the real network protocol.

## What went wrong along the way

*(Keep two or three of these. Honest mistakes read well.)*

- A test used a wait-time wording ("90 minutes") that disagreed with the code ("2 hours"). The test
  was right about what a visitor should read, so the code changed.
- An early version of the database layer cached a failed connection forever, so one bad start needed
  a manual restart. It now clears a failed attempt and tries again.
- Running the audit against itself showed the home page was missing the very things it tells others
  to add.

## Result

[Add once live: the address, what it scored when you audited your own portfolio, anything real that
happened after you shared it. Don't add numbers you can't back up.]

![The link preview a shared report gets](screenshots/share-card.png)
