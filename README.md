<div align="center">
  <img src="web/favicon.svg" width="64" alt="">
  <h1>Trend Atlas</h1>
  <p>A local dashboard for discovering TikTok videos by topic, likes, and growth.</p>
</div>

[![CI](https://github.com/normalevic/trend-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/normalevic/trend-atlas/actions/workflows/ci.yml)
[![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-416140)](https://nodejs.org/)
[![MIT license](https://img.shields.io/badge/license-MIT-385778)](LICENSE)

Define the topics you follow in a JSON file. Trend Atlas searches for recent videos, filters the results, and keeps 30 days of editions on your machine. Switch between weekly and monthly charts, then sort by total likes or likes per day.

## Quick start

Install [Node.js 24 or later](https://nodejs.org/). The commands below work on macOS and Linux. On Windows, use WSL or run `npm run start:demo`, `npm run collect`, and `npm start` in place of the corresponding `./watch` commands.

```sh
git clone https://github.com/normalevic/trend-atlas.git
cd trend-atlas
npm ci --ignore-scripts
npm run build:web
./watch serve-demo
```

Open [127.0.0.1:4173](http://127.0.0.1:4173) to try the dashboard with fictional data. The demo requires no account. Stop it with `Ctrl+C` before starting the live dashboard on the same port.

```sh
cp .env.example .env
cp trend-atlas.config.example.json trend-atlas.config.json
```

Put your [Apify API token](https://console.apify.com/settings/integrations) in `.env` as `APIFY_TOKEN`. Edit the example topics in `trend-atlas.config.json`, then run:

```sh
./watch config-check
./watch collect
./watch serve
```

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

On macOS, `./watch schedule install` sets up a `launchd` job to check every five minutes. On Linux, use a user timer or cron to invoke `watch due`. The dashboard estimates likes per day from publication time until two measurements are available. Collection history, covers, and counters are stored under `data/` and expire after 30 days. Current-month charge records last through the billing month.

## Containers and deployment

GitHub Actions builds and tests the project on pushes to `main` and on pull requests. The separate **Publish container image** workflow is manually triggered from `main`. It publishes `ghcr.io/normalevic/trend-atlas:sha-<commit>` using the workflow token. Deploy with the resulting image digest. The public demo link can be added here after deployment.

To try the same image locally:

```sh
docker build -t trend-atlas .
docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  -p 127.0.0.1:4173:4173 trend-atlas
```

The image runs as a non-root user and starts in demo mode. For a hosted demo, put it behind an HTTPS reverse proxy and set `TREND_ALLOWED_HOSTS` to the demo hostname. For a private live instance, run the image with `serve`, mount a dedicated data volume and a read-only config, and run `collect` separately with the Apify token supplied by the host. Restrict access to the live dashboard with the reverse proxy or a private network. Its archive, keywords, captions and counters are visible to anyone who can reach it.

The container build copies only application files. Pull-request runs receive read-only repository access. The publish job has scoped package write access. Keep production credentials and private data on the deployment host or in a protected GitHub environment. See the [security policy](SECURITY.md) for reporting and the [GitHub Actions security reference](https://docs.github.com/en/actions/reference/security/secure-use) for deployment controls.

## License

[MIT](LICENSE)
