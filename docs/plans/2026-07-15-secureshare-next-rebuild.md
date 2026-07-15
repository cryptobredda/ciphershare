# SecureShare Next Rebuild Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Rebuild SecureShare as an easy, zero-knowledge encrypted sharing application that supports Vercel, S3/R2, Docker/VPS local disks, and one-click Coolify deployments.

**Architecture:** Replace the Vite/Express/Redis blob design with a Next.js App Router control plane. Files are chunk-encrypted in the browser with AES-256-GCM and uploaded directly to a selected object-storage adapter via signed URLs; only encrypted metadata and lifecycle state are stored server-side. Vercel never proxies large payloads. Local disk is available only in self-hosted mode through streaming route handlers backed by a persistent volume.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS, Web Crypto, AWS SDK S3 presigning, Redis metadata, Vitest, Playwright, Docker, Coolify, Vercel.

---

## Product decisions

- Product name: **CipherShare**; repository name: `secureshare-next`.
- Default expiry: 7 days; configurable from 5 minutes to an operator-set maximum.
- Default managed tier limit: 1 GiB (`1073741824` bytes).
- S3, R2, and self-hosted local storage use the operator-configured capacity limit; `0` means no application limit.
- The service stores ciphertext only. Filenames, MIME types, text, and the content key are encrypted in the browser.
- The key remains in the URL fragment and is never sent in HTTP requests.
- Optional passcodes wrap the random content key using PBKDF2-SHA-256 + AES-GCM. The UI warns that weak passcodes permit offline guessing.
- Retrieval requires an explicit click so crawlers/link previews cannot consume shares.
- One-time mode means one atomic redemption session with a short retry window; expiry-only mode permits repeated downloads until expiration.
- Vercel requires object storage and Redis. Local disk mode is rejected on Vercel.

## Task 1: Replace legacy workspaces with a tested Next.js scaffold

**Files:** Create `src/app`, `src/components`, `src/lib`, `tests`; replace package/config files; preserve old implementation under git history only.

1. Write configuration-schema tests first.
2. Verify tests fail.
3. Add Next.js, Tailwind, Vitest, ESLint, TypeScript configuration and strict security headers.
4. Add typed environment parsing and public `/api/config` response.
5. Verify unit tests, typecheck, lint, and production build.

## Task 2: Implement the browser cryptographic protocol with strict TDD

**Files:** `src/lib/crypto/*`, `tests/crypto/*`.

1. Test random content/access secrets, URL-fragment encoding, chunk round trips, tamper rejection, deterministic nonce uniqueness, encrypted manifests, passcode wrapping, and wrong-passcode rejection.
2. Run tests and verify expected failures.
3. Implement AES-256-GCM chunk encryption with independent nonces and authenticated chunk indexes.
4. Implement encrypted manifest containing original filename, MIME type, size, and chunk geometry.
5. Implement random content-key wrapping using PBKDF2-SHA-256 and AES-GCM.
6. Run targeted and full tests.

## Task 3: Implement metadata state and storage abstractions with strict TDD

**Files:** `src/lib/domain/*`, `src/lib/metadata/*`, `src/lib/storage/*`, `tests/domain/*`, `tests/storage/*`.

1. Test lifecycle transitions (`pending -> ready -> claimed/expired -> deleted`), expiry validation, quota validation, access-secret hashing, one-time atomic claim behavior, and object-key safety.
2. Add metadata interface with Redis implementation and in-memory test implementation.
3. Add storage interface with S3/R2 implementation using S3-compatible presigned URLs and a local filesystem implementation with path traversal prevention.
4. Ensure every object key is server-generated and each signed operation is short-lived.
5. Verify tests.

## Task 4: Implement control-plane and self-hosted data-plane APIs with strict TDD

**Files:** `src/app/api/shares/**`, `src/app/api/storage/local/**`, `src/app/api/cron/cleanup/route.ts`, route tests.

1. Test initiation, part URL issuance, completion, metadata lookup, unlock, claim, cleanup, invalid IDs, expired shares, wrong access secrets, oversized files, and local-mode rejection on Vercel.
2. Implement small JSON control routes only for object storage.
3. Implement streaming local PUT/GET routes only when `STORAGE_PROVIDER=local` and `SELF_HOSTED=true`.
4. Add rate-limit hooks, constant-time secret verification, no-store responses, generic errors, and cleanup authorization.
5. Verify route tests.

## Task 5: Build the simplified responsive upload experience

**Files:** `src/app/page.tsx`, `src/components/upload/*`, `src/app/globals.css`.

1. Add component tests for file selection, drag/drop, text share, expiry, passcode confirmation, one-time toggle, limits, progress, cancellation, errors, and copy-link success.
2. Build a polished single-screen flow with clear privacy explanation and progressive advanced options.
3. Encrypt fixed-size slices client-side; upload with bounded concurrency and retries; never base64 or buffer the whole file.
4. Add accessible keyboard, focus, status, motion-reduction, mobile, tablet, and desktop behavior.
5. Verify component tests and responsive browser rendering.

## Task 6: Build safe recipient reveal/download flow

**Files:** `src/app/s/[id]/page.tsx`, `src/components/share/*`.

1. Add tests proving no claim occurs on mount, passcode is required when configured, wrong passcodes fail locally, explicit reveal triggers claim, and filenames are restored after decryption.
2. Add non-consuming landing state, expiry/one-time disclosure, passcode prompt, and explicit reveal/download button.
3. Stream encrypted chunks directly from storage and decrypt incrementally. Use File System Access API when available and a bounded Blob fallback with warnings.
4. Add clear expired, consumed, corrupt-link, interrupted, and unsupported-browser states.
5. Verify tests and browser behavior.

## Task 7: Add deployment automation and operator documentation

**Files:** `Dockerfile`, `docker-compose.yml`, `coolify.yaml`, `vercel.json`, `.env.example`, `README.md`, `docs/*`, `.github/workflows/ci.yml`.

1. Add multi-stage standalone Next.js Docker image with non-root runtime and health check.
2. Add Compose services for app + Redis and a persistent local data volume.
3. Add Coolify one-click configuration and health endpoint.
4. Add Vercel Deploy button and explicit setup matrix for managed, S3, and R2 modes.
5. Document bucket CORS, lifecycle cleanup, limits, threat model, privacy claims, one-time-session semantics, backup, and upgrades.
6. Add CI for tests, lint, typecheck, build, and dependency audit.

## Task 8: Final verification and publication

1. Run unit/integration/component tests, ESLint, TypeScript, production build, `npm audit`, secret scan, and independent security/code review.
2. Start the production container and verify `/`, `/api/config`, and `/api/health`.
3. Run Playwright at mobile and desktop widths and inspect screenshots.
4. Fix all critical/important findings and rerun every gate.
5. Create public `cryptobredda/secureshare-next`, retain attribution to the original project, push `main`, add topics/description, and verify the remote commit and CI run.
