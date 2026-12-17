<div align="center">
  <img src="web/favicon.svg" width="64" alt="">
  <h1>Trend Atlas</h1>
  <p>A local dashboard for discovering TikTok videos by topic, likes, and growth.</p>
</div>

[![CI](https://github.com/normalevic/trend-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/normalevic/trend-atlas/actions/workflows/ci.yml)
[![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-416140)](https://nodejs.org/)
[![MIT license](https://img.shields.io/badge/license-MIT-385778)](LICENSE)

**[Open the live demo](https://trend-atlas.conetech.co)** · fictional videos, no account needed. You can [install it as an app](#install-as-an-app) on your phone or computer.

<details>
<summary><strong>Preview</strong></summary>
<br>
<p align="center">
  <img src="docs/preview.jpg" width="640" alt="Trend Atlas dashboard: topic filters, period and sort switches, and a grid of video cards with covers, views, and likes per day">
  &nbsp;
  <img src="docs/preview-mobile.jpg" width="180" alt="The same dashboard on a phone">
</p>
</details>

Define the topics you follow in a JSON file. Trend Atlas searches for recent videos, filters the results, and keeps 30 days of editions on your machine. Switch between weekly and monthly charts, then sort by total likes or likes per day.

## Quick start

Install [Node.js 24 or later](https://nodejs.org/), then run this from the parent folder where you want to install Trend Atlas.

```sh
npx --yes --ignore-scripts https://github.com/normalevic/trend-atlas/releases/download/v0.1.0/trend-atlas-0.1.0.tgz init trend-atlas --demo
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). The demo uses built-in fictional videos and counters: three short clips per topic with covers that play in the page. You can try the topic filters, charts, sorting, and playback without an account or provider requests. Use `Ctrl+C` to stop it, or omit `--demo` to install without starting a server.

The installer works on macOS, Linux, and Windows with npm. It creates a new directory containing the prebuilt app, a blank `.env` template, and a sample `trend-atlas.config.json`. Choose a different directory name if the default already exists.

For live results, set `APIFY_TOKEN` in `.env` using your [Apify account](https://console.apify.com/settings/integrations) and edit `trend-atlas.config.json`.

```sh
cd trend-atlas
npm run config:check
npm run collect
npm start
```

### Build from source

```sh
git clone https://github.com/normalevic/trend-atlas.git
cd trend-atlas
npm ci --ignore-scripts
npm run build:web
npm run start:demo
```

For a live source checkout, copy `.env.example` to `.env` and `trend-atlas.config.example.json` to `trend-atlas.config.json`. The bundled `./watch` commands are also available on macOS and Linux.

## Install as an app

Trend Atlas is a Progressive Web App (PWA). When the dashboard is served over HTTPS, you can add it to your Home Screen or desktop and open it in its own window, without the browser's address bar, like a native app. The page ships a web app manifest with the name, dark theme colours, and 192 px and 512 px icons.

| Device | How to install |
| --- | --- |
| iPhone and iPad | Open the demo in Safari, tap **Share**, then **Add to Home Screen**. Keep **Open as Web App** on. |
| Android | Open the demo in Chrome, open the menu, then tap **Install app** or **Add to Home screen**. |
| Desktop Chrome and Edge | Click the install icon in the address bar, or use the install option in the browser menu. |

The app always loads the latest page from the server, so it needs a connection and stays up to date. Installation needs the page to be served over HTTPS, or from `127.0.0.1` on the same computer. A dashboard opened as a local file works in the browser but cannot be installed. See the [Cloudflare deployment guide](deploy/README.md) to host your own installable copy.

## Configure a topic

```json
{
  "region": "GB",
  "topics": [
    {
      "name": "Home Coffee",
      "keywords": ["home espresso", "pour over coffee", "coffee setup"],
      "queriesPerDay": 2,
      "minLikes": 1000,
      "requiredTerms": ["coffee", "espresso", "pourover"],
      "excludedTerms": ["giveaway"]
    }
  ]
}
```

| Field | What it controls |
| --- | --- |
| `region` | Two-letter search region. Defaults to `GB`, or `TREND_SEARCH_REGION` if set. It influences the search market. |
| `topics[].name` | The topic shown in the dashboard. Use a unique name. |
| `topics[].keywords` | Search phrases sent to the TikTok search actor. Start with a few specific phrases per topic. |
| `queriesPerDay` | The number of phrases rotated through each day. Defaults to every phrase in the topic. |
| `minLikes` | Minimum likes for a video to appear, default `1000`. Set `0` for small niches. |
| `requiredTerms` | Keep results whose caption or hashtags contain at least one of these words or phrases. Omit for keyword search alone. |
| `excludedTerms` | Drop results whose caption or hashtags contain any of these words or phrases. |

Term filters ignore case and accents and match whole words or phrases. Add compact forms such as `pourover` when creators use them as hashtags. Search keywords and video captions can use Unicode. Ads, commercial listings, and lodging offers are filtered before ranking.

Set `TREND_CONFIG` in `.env` to load a different file and `TREND_DATA_DIR` to keep independent archives. Use a separate data directory for each installation or for topics you want to keep private from dashboard viewers. Without a local config, existing installations retain the bundled topic preset.

## Collection and spending

Trend Atlas uses the [TikTok search actor on Apify](https://apify.com/kaitoeasyapi/tiktok-search-scraper), with up to 10 results per phrase for the last seven days. It also searches the last 30 days on a weekly cadence for each topic. Config changes take effect on the next collection. Re-running the same search on the same UTC day reuses finished runs and resumes runs with a saved ID. Changing filter terms or the likes floor reuses collected results. Changing the region or search phrases can start new runs within the remaining budget.

The default reservations are capped at **$0.35 per UTC day** and **$5 per calendar month** per data directory. Every configured search uses those same ceilings, including searches started after a config edit. The included two-topic example reserves about **$0.014 per ordinary day**, **$0.028 on a sweep day**, and **up to $0.504 in a 31-day month** before limits. `./watch config-check` estimates the reservation for your own topics without calling Apify. Keep the Apify account’s own spending controls enabled, especially if several installations share a token.

| Command | What it does |
| --- | --- |
| `./watch collect` | Collect or resume today's edition. |
| `./watch serve` | Open the local dashboard at `127.0.0.1:4173`. |
| `./watch serve-demo` | Serve the dashboard with built-in fictional data. |
| `./watch dashboard` | Rebuild `data/index.html` from the saved archive. |
| `./watch due` | Run daily collection after 06:00 UTC. Suitable for a local scheduler. |
| `./watch refresh` | Update known video counters with optional `yt-dlp`, without using Apify. |
| `./watch test` | Run the tests after building the frontend. The tests mock provider requests. |
| `npm run demo:media` | Re-render the fictional demo covers in `web/demo/` with Playwright and Chrome. |

On macOS, `./watch schedule install` sets up a `launchd` job to check every five minutes. On Linux, use a user timer or cron to invoke `watch due`. The dashboard estimates likes per day from publication time until two measurements are available. Collection history, covers, and counters are stored under `data/` and expire after 30 days. Current-month charge records last through the billing month.

## Containers and deployment

GitHub Actions builds and tests the project on pushes to `main` and on pull requests. The separate **Publish container image** workflow is manually triggered from `main`. It publishes `ghcr.io/normalevic/trend-atlas:sha-<commit>` using the workflow token. Deploy with the resulting image digest.

Every push to `main` deploys the [public demo](https://trend-atlas.conetech.co) after the test and container jobs pass. The deploy job builds the demo from the pushed commit, uploads the self-contained HTML over SSH, and compares it with the page served over HTTPS. Demo data is built in and incurs no Apify charges.

The GitHub `production` environment has the `DEPLOY_SSH_KEY` secret and the `DEPLOY_KNOWN_HOSTS` variable. The server authorizes the deployment key only for the command in `deploy/publish-demo.sh`. Install that script as `/usr/local/libexec/trend-atlas-publish` and give the `trend-atlas-deploy` user write access to `/var/www/html/trend-atlas`. Nginx serves the published `index.html` from that directory.

See the [Cloudflare deployment guide](deploy/README.md) for a protected origin, the optional public archive feed, and Home Screen installation.

To try the same image locally:

```sh
docker build -t trend-atlas .
docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  -p 127.0.0.1:4173:4173 trend-atlas
```

The image runs as a non-root user and starts in demo mode. For a hosted demo, put it behind an HTTPS reverse proxy and set `TREND_ALLOWED_HOSTS` to the demo hostname. For a private live instance, run the image with `serve`, mount a dedicated data volume and a read-only config, and run `collect` separately with the Apify token supplied by the host. Restrict access to the live dashboard with the reverse proxy or a private network. Its archive, keywords, captions and counters are visible to anyone who can reach it.

The container build copies only application files. Pull-request runs receive read-only repository access. The publish job has scoped package write access. Keep production credentials and private data on the deployment host or in a protected GitHub environment. See the [security policy](SECURITY.md) for reporting and the [GitHub Actions security reference](https://docs.github.com/en/actions/reference/security/secure-use) for deployment controls.

## License

[MIT](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for bundled libraries.
