# CipherShare

CipherShare is a zero-knowledge, end-to-end encrypted file and text sharing app. Encryption, key wrapping, manifest decryption, and chunk decryption happen in the browser. The server stores only ciphertext and operational metadata.

## Features

- AES-256-GCM authenticated, fixed 4 MiB chunks with bounded (3-way) upload concurrency, retries, cancellation, and progress
- Encrypted private manifest (filename, MIME type, size) and direct signed storage upload/download
- Optional passcode key wrapping (PBKDF2-SHA-256, 210,000 iterations)
- One-time claims with a 30-second retry window, expiry, and scheduled object cleanup
- File System Access API downloads with a Blob fallback; small text shares render inline
- Responsive accessible dark UI, drag/drop, expiry controls, share/copy/reset flow
- Redis metadata plus local, S3-compatible, or Cloudflare R2 object storage

## Development

Requires Node 20+ (CI and container use Node 22).

```bash
cp .env.example .env.local
npm ci
npm run dev
```

The in-memory defaults are suitable for API/unit development but are not durable and do not provide browser-facing object URLs. For complete local browser testing, set `SELF_HOSTED=true`, `STORAGE_PROVIDER=local`, `STORAGE_PATH=./data`, and a 32+ character `LOCAL_SIGNING_KEY`. Run Redis or omit `REDIS_URL` for process-local metadata.

Quality gate:

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm audit
```

## Configuration

See [`.env.example`](.env.example). Important variables:

| Variable | Purpose |
| --- | --- |
| `STORAGE_PROVIDER` | `local`, `s3`, or `r2` in production |
| `REDIS_URL` | Durable share metadata and atomic claims |
| `CRON_SECRET` | Bearer secret accepted by `/api/cron/cleanup` |
| `LOCAL_SIGNING_KEY` | Stable 32+ character key for local signed URLs |
| `MAX_FILE_SIZE` | Plaintext upload limit in bytes |
| `DEFAULT_EXPIRY_SECONDS` / `MAX_EXPIRY_SECONDS` | Expiry policy |
| `S3_*` | Bucket, region, optional endpoint, and credentials |

## Deployment

Deployment procedures and proxy/storage notes are in [docs/deployment.md](docs/deployment.md). The repository includes a non-root standalone `Dockerfile`, Compose with persistent app/Redis volumes, a Vercel cron definition, and Coolify-compatible health checking.

## Security model

Read [docs/security.md](docs/security.md) before operating a public instance. In short, the complete URL fragment is the capability: fragments are not sent in HTTP, while the server receives only a hash of the independent access secret. Passcodes never leave the browser. CipherShare does not protect a recipient whose full link and passcode are compromised, browser malware, traffic analysis, or a maliciously modified web application served to a user.

## License

Deploy under the terms supplied with this repository.
