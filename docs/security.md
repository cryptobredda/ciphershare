# Security design

## Protocol

For every share the browser generates independent 256-bit content and access secrets. It encrypts fixed-size chunks with AES-256-GCM. Nonces are deterministically derived by HMAC from the content key, share ID, and chunk index; authenticated additional data binds each chunk to its protocol version, share, and index. The encrypted manifest is bound to index `-1` and contains the original filename, MIME type, byte size, and chunk layout.

The unprotected fragment is `v1.<content-key>.<access-secret>`. A protected fragment contains a JSON key-wrap envelope and access secret; PBKDF2-SHA-256 derives an AES-GCM key from the passcode and a random salt. Neither fragment nor passcode is sent to the server. The access secret is sent for authorization, but only its SHA-256 hash is retained.

The recipient first fetches non-consuming encrypted metadata, parses the fragment, optionally unwraps the key, and authenticates/decrypts the manifest. No claim occurs on page load or passcode entry. An explicit reveal/download action claims the share and obtains short-lived object URLs. One-time claims are atomic; the same session claim token may retry for 30 seconds, after which cleanup removes metadata and ciphertext.

## Trust and threats

The design protects stored content and names from an honest-but-curious storage/operator snapshot and prevents unauthenticated URL guessing. AES-GCM detects corrupted, swapped, or context-mismatched chunks. Security headers disable framing, MIME sniffing, referrers, and unnecessary browser capabilities.

The complete link is a bearer capability. Anyone who obtains it (and any passcode) can decrypt. Passcodes should be sent over a separate trusted channel and must have sufficient entropy; PBKDF2 slows but cannot prevent offline guessing. The sender should verify the origin and HTTPS certificate.

Out of scope: endpoint compromise, malicious browser extensions, screen/key logging, denial of service, traffic-size/timing analysis, compromised recipients, and a server that serves altered JavaScript. A public deployment should pin/review releases, protect CI and deployment credentials, enforce TLS/HSTS at the edge, restrict storage/Redis network access, and avoid third-party analytics/scripts.

## Data minimization and deletion

The service stores ciphertext size/count, random identifiers/prefixes, timestamps, one-time state, and hashed access authorization. It does not need filenames, MIME types, plaintext, content keys, or passcodes. Expired objects are deleted by the authenticated cleanup job. One-time objects remain downloadable only during the short claim retry window, then become cleanup-eligible. Storage backups/versioning can extend physical retention and must be configured consistently with operator claims.

## Reporting and changes

Treat crypto format changes as protocol changes: version fragments and authenticated data, add known-answer/tamper tests, and preserve strict parser limits. Do not weaken PBKDF2 iterations or reuse content keys. Report vulnerabilities privately to the repository owner; do not include real share links in reports.
