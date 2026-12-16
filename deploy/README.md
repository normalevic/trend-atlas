# Deploy Trend Atlas through Cloudflare

GitHub Actions continues to push the installable HTML and its icons to `cdn.rinetix.net` over the existing SSH connection. The Worker serves that same HTML. The browser requests the public archive separately, so the deploy job can compare the published HTML byte for byte whether visitors see demo or live data.

## Start the archive feed

On the server, update a checkout of `normalevic/trend-atlas`, build the image from that checkout, and install the service. The default container user is UID/GID 1000. Use a single shared data directory for the feed and collector and give that user access to it.

```sh
docker build -t trend-atlas-server .
sudo install -d -o 1000 -g 1000 -m 0700 /etc/trend-atlas /var/lib/trend-atlas/data
sudo install -m 0644 deploy/trend-atlas-feed.service /etc/systemd/system/trend-atlas-feed.service
sudo systemctl daemon-reload
sudo systemctl enable --now trend-atlas-feed.service
```

The feed should return `204` from `http://127.0.0.1:4174/feed.json` while `/etc/trend-atlas/.env` is absent or `APIFY_TOKEN` is blank. It rereads that file on each request. When a token is present, the public page shows the real archive or an empty state while waiting for the first collection. The feed serves editions, covers, and spending totals. The Apify token stays in the server file and is used by the collector for its requests to Apify. Keep `.env` readable only by the container user and the server administrator.

Use the existing collection command when the first collection is needed, and use the same archive and budget database for later runs. For a server with a separate collector already in use, use its existing data directory and schedule. Running another collector with the same token against a separate database creates a second budget ledger.

```sh
docker run --rm --cap-drop=ALL --security-opt=no-new-privileges \
  -e TREND_ENV_FILE=/app/config/.env -e TREND_DATA_DIR=/app/data \
  -v /etc/trend-atlas:/app/config:ro -v /var/lib/trend-atlas/data:/app/data \
  trend-atlas-server collect
```

The switch and web requests cost $0 per day and $0 per month on Apify. Collection uses the existing reservations, capped by `APIFY_DAILY_USD` and `APIFY_MONTHLY_USD` (defaults $0.35 per UTC day and $5 per calendar month). The included two-topic configuration reserves approximately $0.014 per ordinary day, $0.028 on a sweep day, and up to $0.504 in a 31-day month. For custom topics, run `config-check` before enabling a collection schedule. When the feed runtime changes, rebuild `trend-atlas-server` and restart `trend-atlas-feed`.

## Establish the Cloudflare route

1. Generate a 32-byte secret with `openssl rand -hex 32`. Save it as a Worker **Secret** named `ORIGIN_TOKEN`. Save the same value in the server snippet `/etc/nginx/snippets/trend-atlas-origin-token.conf`, owned by `root` with mode `0600`.

   ```nginx
   if ($http_x_trend_atlas_origin_token != "REPLACE_WITH_THE_64_HEX_CHARACTERS") { return 404; }
   ```

2. Install `deploy/nginx-trend-atlas.conf` and include it inside the existing HTTPS `server` block for `cdn.rinetix.net`. During the transition, comment out the two initial `location` blocks that return `404` for `/trend-atlas` and `/trend-atlas/`. Run `sudo nginx -t && sudo systemctl reload nginx`.
3. Paste `deploy/cloudflare-worker.mjs` into a Worker named `trend-atlas`, use the current compatibility date, and enable its `workers.dev` route. Check that the Worker URL returns the dashboard, `/manifest.json` returns a standalone manifest, and `/feed.json` returns `204` without credentials or `200` with credentials.
4. In GitHub, set the `production` environment variable `DEPLOY_PUBLIC_URL` to the Worker root URL, including its trailing slash. Rerun the latest successful `main` CI run. It should verify the HTML through the Worker. From the public URL, verify the page with credentials absent and with credentials present on the server. With credentials present, everyone who visits the Worker URL can see the archive.
5. Enable the two direct-path `404` blocks, validate the config, and reload Nginx again. The Worker URL should still return `200`. Requests without the secret to the former origin URL, the direct HTML file, and the protected endpoints should return `404`.

On iPhone, use Safari's **Add to Home Screen** with **Open as Web App**. On Android Chrome, use **Install app** or **Add to Home screen**. Create the shortcut from the final Worker URL.
