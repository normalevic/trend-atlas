# Security policy

## Report a vulnerability

Use [GitHub private vulnerability reporting](https://github.com/normalevic/trend-atlas/security/advisories/new) for issues that could expose credentials, collection data, or systems running Trend Atlas. Include the affected commit or release and the observed behavior. Redact tokens and private archive contents from the report.

## Installation and deployment

- Store Apify tokens in a local `.env` or use the deployment host's secret store. Keep custom configs and archive contents out of Git and container build contexts.
- The default web server listens on `127.0.0.1`. For a hosted instance, bind it behind your HTTPS reverse proxy and set `TREND_ALLOWED_HOSTS` to its external hostname. Apply access control at the proxy for live instances.
- Use `serve-demo` for anonymous public access. It only renders built-in fictional data and has no access to the playback resolver or archive routes.
- Keep paid collection on the private host. Use one persistent data directory for each budget ledger. Restrict file access to the collection process and dashboard user.
- The CI workflow uses read-only repository permissions and pinned actions. Run publication from a reviewed commit on `main` that passed CI, then deploy the selected image digest. Bind future production deployment credentials to a protected GitHub environment.
