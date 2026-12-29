# SiteScope in CI

Audit a site on every pull request, and fail the build if it gets worse. There are two ways to use it:
a GitHub Action, and the command line.

> **Checked on GitHub's runners.** The Action's logic is covered by tests, and the **Action smoke test**
> workflow (below) ran it on a real runner against a live site: it passed with no rules, failed a minimum
> score of 100 as it should, and passed a comparison of a site with itself. The repo is public and tagged
> `v1`, so another repository can use it with `uses: tahkhurram06/sitescope@v1`. That works: the portfolio
> repository ([tahkhurram06/portfolio](https://github.com/tahkhurram06/portfolio)) runs it against its live site, and a
> manual run on 30 Dec 2026 passed.

To see it work on GitHub's own runners, open the Actions tab, pick **Action smoke test** and click
**Run workflow**. It runs the Action three ways against a public site (no rules, an impossible minimum score,
and a site compared with itself) and fails if any of them behaves wrongly. It's manual only, because it
audits a live website over the internet.

## The GitHub Action

Another repository uses it like this. `v1` follows the latest 1.x release; pin `v1.0.0` if you want it to
never change.

```yaml
name: Site audit
on: pull_request

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: tahkhurram06/sitescope@v1
        with:
          url: https://staging.example.com
          min-score: 80
```

No checkout step is needed. The job summary shows the scores and the fixes, and the log shows the worst
problems as annotations.

### Inputs

| Input | What it does | Default |
|---|---|---|
| `url` | The website to audit. **Required.** | |
| `min-score` | Fail if the overall score (0 to 100) is lower | no minimum |
| `fail-on` | Fail if there's any problem this bad or worse: `high`, `medium` or `low` | never |
| `compare-to` | A second website, usually production. Fail if `url` scores lower than it | |
| `max-drop` | With `compare-to`: how many points the score may fall | `0` |
| `pagespeed-api-key` | A free Google PageSpeed key, to include the speed score. Pass it as a secret | no speed score |

Rules combine: the build fails if any of them fails, and every failed rule is listed.

### Outputs

`score`, `security`, `seo`, `accessibility`, `speed` (empty if not tested), `problems` (a count) and
`passed` (`true` or `false`). Use them in later steps:

```yaml
- id: audit
  uses: tahkhurram06/sitescope@v1
  with: { url: https://staging.example.com }
- run: echo "Scored ${{ steps.audit.outputs.score }}"
```

### Fail a pull request when the score drops

Audit the preview and the live site, and fail if the preview is worse:

```yaml
name: Site audit
on: deployment_status

jobs:
  audit:
    if: github.event.deployment_status.state == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: tahkhurram06/sitescope@v1
        with:
          url: ${{ github.event.deployment_status.target_url }}
          compare-to: https://example.com
          max-drop: 0
```

The summary lists what's new and what's fixed compared with the live site. If the live site can't be
reached, the action warns and skips the comparison, so a flaky production doesn't block every pull request.

### Including the speed score

```yaml
        with:
          url: https://staging.example.com
          compare-to: https://example.com
          max-drop: 5
          pagespeed-api-key: ${{ secrets.PAGESPEED_API_KEY }}
```

**Speed results vary between runs**, often by several points, so when you use a key, allow a few points in
`max-drop`. Without a key, every other check is deterministic and `max-drop: 0` is safe.

## Things to know

- **It sees what an anonymous visitor sees.** Previews behind a login (Vercel's Deployment Protection, basic
  auth) show the login page, and that's what gets audited. Audit a public staging address instead.
- **It only audits public websites.** Like the website, it refuses private and internal addresses
  (including `localhost`), so it can't audit a server started inside the workflow. It's meant for deployed
  previews and staging.
- **Reports stay in your run.** The action doesn't send results anywhere; it fetches your site from the
  runner and writes the summary there. The speed test is the exception, because it asks Google to test the
  address.
- **The bundle is committed.** The Action is one file, `action/dist/index.js`, built with
  `npm run build:action`. CI rebuilds it and fails if it doesn't match the source.

## The command line

The same rules, for scripts and other CI systems:

```bash
npm run audit -- https://staging.example.com --min-score 80
npm run audit -- https://staging.example.com --fail-on high
npm run audit -- https://staging.example.com --compare-to https://example.com --max-drop 3
npm run audit -- https://staging.example.com --json      # includes the comparison and the verdict
```

| Exit code | Meaning |
|---|---|
| 0 | Fine, or no rules were set |
| 1 | A rule failed |
| 2 | Bad usage, such as an unknown option |
| 3 | The site couldn't be audited (unreachable, or a refused address) |

Set `PAGESPEED_API_KEY` in the environment to include the speed score.
