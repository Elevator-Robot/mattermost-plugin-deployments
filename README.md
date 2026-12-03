# Deployments for Mattermost

[![CI](https://github.com/Elevator-Robot/mattermost-plugin-deployments/actions/workflows/ci.yml/badge.svg)](https://github.com/Elevator-Robot/mattermost-plugin-deployments/actions/workflows/ci.yml)

Browse Amplify deployment report snapshots inside Mattermost: apps, branches,
build/deploy/verify steps, durations, failure details, and links to reports.
Community-maintained, MIT licensed, **pre-1.0**; not an official Mattermost product
or Marketplace-approved plugin.

## Install and configure

1. Download the `.tar.gz` and `.sha256` from [Releases](https://github.com/Elevator-Robot/mattermost-plugin-deployments/releases).
2. Run `sha256sum -c com.elevatorrobot.deployments-0.1.1.tar.gz.sha256`.
3. Back up and test on a non-production server. Upload through **System Console →
   Plugins → Plugin Management**, then enable.
4. Configure **Apps** under the plugin's System Console settings. It defaults to
   an empty array, not a particular organization's deployment:

```json
[
  {
    "key": "example",
    "name": "Example App",
    "app_id": "dexample",
    "channel_id": "aaaaaaaaaaaaaaaaaaaaaaaaaa",
    "site_url": "https://example.com"
  }
]
```

Replace the placeholder app and channel IDs with your real values. App keys must
be unique lowercase letters/digits/hyphens, at most 40 characters. Up to 20 apps.
5. Open **Deployments** from the main menu/header, or run `/deployments`.
   `/deployments example` gives an ephemeral status summary.

An administrator must allow uploads server-side, then restore the previous policy.
Bundles are unsigned; do not disable signature enforcement to install them.
Use a properly signed build where required. Checksums are not signatures.

## Reporting feed contract

This plugin **does not call AWS, deploy apps, or create a reporting pipeline**.
It reads existing Mattermost report posts. Configure your own trusted reporter
using a channel-locked incoming webhook; keep its URL secret and outside this repo.
There is no webhook credential stored by this plugin.

Reports must be non-deleted webhook-marked posts with attachments containing:

- `title_link`: `https://us-east-1.console.aws.amazon.com/amplify/apps/APP_ID/branches/BRANCH/deployments/JOB`
- Fields `Branch`, `Deployment` (`#42`), and `Status` (`SUCCEED`, `FAILED`, `RUNNING`,
  `CREATED`, `PENDING`, `PROVISIONING`, `CANCELLING`, or `CANCELLED`).
- Optional fields such as `Commit`, `Duration`, `Environment`, `Trigger`, `Started`,
  `Finished`, and `Observed` (UTC timestamp `YYYY-MM-DD HH:MM:SS UTC`).
- Optional pipe-table rows `| BUILD | SUCCEED | 1m 2s |` in attachment `text`.

Only `us-east-1` console links are currently parsed. Branch/job identity in the
link must agree with the fields. `tests/fixtures.mjs` contains synthetic examples.
This repository does not contain the original organization's AWS pipeline,
private infrastructure, app routes, or webhook secrets.

## Access, trust, and limits

Users see only apps whose report channels their Mattermost permissions allow
them to read. The server rechecks this, not just the UI. The plugin doesn't grant
channel access, start builds, or mutate reports. It scans at most 1,000 recent
posts per app, collapses progress snapshots by branch/job, and labels timestamps.
Refresh reads new posts, not live AWS state.

Report text/props are **not cryptographic proof** of deployment state. Anyone
who can write relevant channel content may be able to imitate a report. Restrict
posting/webhook permissions to trusted reporters when authenticity matters, and
verify operational decisions in AWS. Do not place secrets in build logs or posts.

## Compatibility and development

Target: Mattermost **11.7+**, Linux **amd64/arm64**, web/desktop. Native mobile
panels are unsupported. Earlier private builds were used on Mattermost 11.7;
public revisions have unit/simulated UI tests, not broad version certification.

Go **1.26.11+**, Node.js **24**, npm, make, tar:

```sh
make setup
npx playwright install chromium
make test
make dist
```

For system Chromium set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`.
`dist/` contains the bundle/checksum; the host supplies React at runtime.
No private AWS credentials are needed for these tests.

Back up configuration before upgrades and retain a previous compatible bundle.
Disable rather than uninstall for rollback. Generic defaults do not overwrite
explicitly configured Apps settings.

See [contributing](CONTRIBUTING.md), [security](SECURITY.md),
[changelog](CHANGELOG.md), and [license](LICENSE).
