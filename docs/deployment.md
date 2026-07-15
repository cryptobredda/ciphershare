# Deployment

## Docker Compose

Generate secrets with `openssl rand -base64 48`, export `LOCAL_SIGNING_KEY` and `CRON_SECRET`, then run:

```bash
docker compose up -d --build
docker compose ps
docker compose exec app wget -qO- http://localhost:3000/api/health
```

Compose persists encrypted objects in `shares` and append-only Redis data in `redis`. Put the app behind a TLS reverse proxy, forward `Host`/`X-Forwarded-*`, cap request bodies above the encrypted chunk size (allow at least 5 MiB), and do not cache API or signed local-storage responses. Back up both volumes together. Invoke cleanup hourly with `curl -H "Authorization: Bearer $CRON_SECRET" https://host/api/cron/cleanup`.

## Coolify

Create a **Docker Compose** resource from this repository. Add `LOCAL_SIGNING_KEY` and `CRON_SECRET` as secrets, map the app service to your HTTPS domain on port 3000, and retain both named volumes. Coolify uses the Docker health check at `/api/health`. Do not expose Redis. For multiple app replicas, use S3/R2 (local disk is node-local), the same Redis, and the same secrets.

## Vercel

Vercel has no durable local filesystem. Provision Redis and S3/R2, then set `STORAGE_PROVIDER=s3` (or `r2`), `REDIS_URL`, all `S3_*` values, and `CRON_SECRET` in Production settings. Set the bucket CORS policy to permit your exact deployment origin to `PUT` and `GET`, and expose the required response headers. Never use `STORAGE_PROVIDER=local` on Vercel. `vercel.json` invokes authenticated cleanup hourly; Vercel automatically sends `Authorization: Bearer $CRON_SECRET` when that environment variable is configured.

Deploy with `vercel --prod`. Confirm `/api/health`, upload/download a test item, and inspect cron history.

## S3 / R2 policy

Use a private bucket and credentials restricted to object operations under the application prefix. Disable public listing/access and lifecycle version retention unless it matches your deletion policy. Signed URLs expire after five minutes. Configure CORS for `GET`, `PUT`, and `Content-Type` only from the app origin.

## Upgrades and operations

Run the full quality gate before release. Deploy application changes before changing configuration. Monitor 5xx rates, Redis availability, bucket growth, and cleanup results; never log request bodies, URL fragments, signed URLs, access secrets, claim tokens, or object keys. Test restoration and one-time cleanup in staging. The cleanup endpoint processes up to 1,000 due shares per call; invoke it repeatedly when draining a backlog.
