# TydalWorks Status

The status page at **https://status.tydalworks.com**: whether TydalWorks services are working, 90 days of uptime,
and incidents.

- `checks.json`: what is checked (address, and text the answer must contain).
- `check.mjs`: runs the checks every 5 minutes (GitHub Actions, `.github/workflows/status.yml`). A failure is tried
  again after 20 seconds before it counts; slower than 4 seconds shows as "Slow". The previous results are read
  back from the live site, so nothing is committed on each run. Outages are recorded on their own.
- `incidents.json`: incidents written by hand (see below). A push to `main` republishes the page.
- `site/`: the page. The company name and support email come from `https://desk.tydalworks.com/company.json`; the
  footer logo is always the TydalWorks master logo.

Cost: none. GitHub Pages and standard GitHub-hosted runners are free for public repositories. GitHub may run
scheduled checks later than every 5 minutes when it is busy.

## One-time setup

1. Settings › Pages › Build and deployment › Source: **GitHub Actions**.
2. Cloudflare DNS for tydalworks.com: `CNAME status → qsurfusa.github.io` (DNS only, grey cloud, so GitHub can issue the certificate).
3. Settings › Pages › Custom domain: `status.tydalworks.com`, then tick **Enforce HTTPS** once the certificate is ready.
4. Actions › status › Run workflow (or push to `main`) for the first check.

## Writing an incident

Add to `incidents.json` and push:

```json
{
  "incidents": [
    {
      "id": "2026-12-20-sync",
      "title": "Sync is slow for some people",
      "impact": "minor",
      "status": "investigating",
      "started": "2026-12-20T14:05:00Z",
      "resolved": null,
      "updates": [
        { "at": "2026-12-20T14:10:00Z", "status": "investigating", "text": "We're looking into slow syncing." }
      ]
    }
  ]
}
```

`impact`: `minor` or `major`. `status`: `investigating`, `identified`, `monitoring` or `resolved` (set `resolved` too).
Unresolved incidents show at the top; resolved ones stay under Past incidents for 14 days.
