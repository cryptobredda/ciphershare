export interface Manifest {
  version: 1;
  name: string;
  type: string;
  size: number;
  chunkSize: number;
  chunks: number;
}

export interface Secrets { contentKey: Uint8Array; accessSecret: Uint8Array }
export interface WrappedKey { version: 1; salt: string; nonce: string; ciphertext: string; iterations: number }

const encoder = new TextEncoder();
const MAX_PBKDF2_ITERATIONS = 2_000_000;

// Make an ArrayBuffer-backed copy. TS's WebCrypto declarations intentionally reject
// views which could be backed by SharedArrayBuffer.
const buffer = (value: Uint8Array): ArrayBuffer => Uint8Array.from(value).buffer;
const b64 = (value: Uint8Array) => {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64 = (value: string) => {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error("Invalid base64url");
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
};
export const encodeBytes = b64;
export const decodeBytes = unb64;
const aesKey = (raw: Uint8Array, usages: KeyUsage[]) => {
  if (raw.length !== 32) throw new Error("AES-256 key required");
  return crypto.subtle.importKey("raw", buffer(raw), "AES-GCM", false, usages);
};
async function nonce(raw: Uint8Array, label: string) {
  const hmac = await crypto.subtle.importKey("raw", buffer(raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", hmac, buffer(encoder.encode(label)))).slice(0, 12);
}

export function createSecrets(): Secrets {
  return {
    contentKey: crypto.getRandomValues(new Uint8Array(32)),
    accessSecret: crypto.getRandomValues(new Uint8Array(32)),
  };
}
export function encodeFragment(secrets: Secrets) {
  if (secrets.contentKey.length !== 32 || secrets.accessSecret.length !== 32) throw new Error("Invalid secrets");
  return `v1.${b64(secrets.contentKey)}.${b64(secrets.accessSecret)}`;
}
export function decodeFragment(fragment: string): Secrets {
  const parts = fragment.replace(/^#/, "").split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("Unsupported fragment");
  const contentKey = unb64(parts[1]);
  const accessSecret = unb64(parts[2]);
  if (contentKey.length !== 32 || accessSecret.length !== 32) throw new Error("Invalid fragment");
  return { contentKey, accessSecret };
}

export type ShareFragment =
  | { mode: "open"; contentKey: Uint8Array; accessSecret: Uint8Array }
  | { mode: "protected"; wrappedKey: WrappedKey; accessSecret: Uint8Array };

export function encodeProtectedFragment(wrappedKey: WrappedKey, accessSecret: Uint8Array) {
  if (accessSecret.length !== 32) throw new Error("Invalid access secret");
  return `v1p.${b64(encoder.encode(JSON.stringify(wrappedKey)))}.${b64(accessSecret)}`;
}
export function decodeShareFragment(fragment: string): ShareFragment {
  const value = fragment.replace(/^#/, "");
  if (value.startsWith("v1.")) return { mode: "open", ...decodeFragment(value) };
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1p") throw new Error("Unsupported fragment");
  const accessSecret = unb64(parts[2]);
  if (accessSecret.length !== 32) throw new Error("Invalid fragment");
  let wrappedKey: WrappedKey;
  try { wrappedKey = JSON.parse(new TextDecoder().decode(unb64(parts[1]))) as WrappedKey; }
  catch { throw new Error("Invalid fragment"); }
  if (!wrappedKey || wrappedKey.version !== 1 || typeof wrappedKey.salt !== "string" ||
      typeof wrappedKey.nonce !== "string" || typeof wrappedKey.ciphertext !== "string" ||
      !Number.isSafeInteger(wrappedKey.iterations)) throw new Error("Invalid fragment");
  const salt = unb64(wrappedKey.salt), iv = unb64(wrappedKey.nonce), sealed = unb64(wrappedKey.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || sealed.length !== 48 || wrappedKey.iterations < 10_000 || wrappedKey.iterations > MAX_PBKDF2_ITERATIONS) throw new Error("Invalid fragment");
  return { mode: "protected", wrappedKey, accessSecret };
}

export async function encryptChunk(raw: Uint8Array, shareId: string, index: number, plain: Uint8Array) {
  if (!Number.isSafeInteger(index) || index < -1 || !shareId) throw new Error("Invalid chunk context");
  const iv = await nonce(raw, `chunk:${shareId}:${index}`);
  const additionalData = encoder.encode(`ciphershare:v1:${shareId}:${index}`);
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: buffer(iv), additionalData: buffer(additionalData), tagLength: 128 },
    await aesKey(raw, ["encrypt"]),
    buffer(plain),
  );
  const result = new Uint8Array(12 + sealed.byteLength);
  result.set(iv);
  result.set(new Uint8Array(sealed), 12);
  return result;
}
export async function decryptChunk(raw: Uint8Array, shareId: string, index: number, sealed: Uint8Array) {
  if (sealed.length < 29) throw new Error("Invalid chunk");
  const expected = await nonce(raw, `chunk:${shareId}:${index}`);
  // Reject a mismatched nonce before invoking AES-GCM. The nonce is not secret.
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected[i] ^ sealed[i];
  if (mismatch !== 0) throw new Error("Invalid chunk");
  const additionalData = encoder.encode(`ciphershare:v1:${shareId}:${index}`);
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: buffer(sealed.slice(0, 12)), additionalData: buffer(additionalData), tagLength: 128 },
    await aesKey(raw, ["decrypt"]),
    buffer(sealed.slice(12)),
  ));
}
export const encryptManifest = (raw: Uint8Array, id: string, manifest: Manifest) =>
  encryptChunk(raw, id, -1, encoder.encode(JSON.stringify(manifest)));
export async function decryptManifest(raw: Uint8Array, id: string, value: Uint8Array): Promise<Manifest> {
  const parsed: unknown = JSON.parse(new TextDecoder().decode(await decryptChunk(raw, id, -1, value)));
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid manifest");
  const manifest = parsed as Partial<Manifest>;
  if (manifest.version !== 1 || typeof manifest.name !== "string" || typeof manifest.type !== "string" ||
      !Number.isSafeInteger(manifest.size) || Number(manifest.size) < 0 ||
      !Number.isSafeInteger(manifest.chunkSize) || Number(manifest.chunkSize) < 1 ||
      !Number.isSafeInteger(manifest.chunks) || Number(manifest.chunks) < 1) throw new Error("Invalid manifest");
  return manifest as Manifest;
}

export async function wrapContentKey(raw: Uint8Array, passcode: string, iterations = 210_000): Promise<WrappedKey> {
  if (raw.length !== 32 || typeof passcode !== "string" || iterations < 10_000 || iterations > MAX_PBKDF2_ITERATIONS || !Number.isSafeInteger(iterations)) throw new Error("Invalid key-wrap parameters");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey("raw", buffer(encoder.encode(passcode)), "PBKDF2", false, ["deriveKey"]);
  const derived = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: buffer(salt), iterations }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: buffer(iv), additionalData: buffer(encoder.encode("ciphershare-key-wrap-v1")), tagLength: 128 }, derived, buffer(raw));
  return { version: 1, salt: b64(salt), nonce: b64(iv), ciphertext: b64(new Uint8Array(sealed)), iterations };
}
export async function unwrapContentKey(wrapped: WrappedKey, passcode: string) {
  if (wrapped.version !== 1 || !Number.isSafeInteger(wrapped.iterations) || wrapped.iterations < 10_000 || wrapped.iterations > MAX_PBKDF2_ITERATIONS) throw new Error("Invalid wrapped key");
  const salt = unb64(wrapped.salt), iv = unb64(wrapped.nonce), ciphertext = unb64(wrapped.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length !== 48) throw new Error("Invalid wrapped key");
  const material = await crypto.subtle.importKey("raw", buffer(encoder.encode(passcode)), "PBKDF2", false, ["deriveKey"]);
  const derived = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: buffer(salt), iterations: wrapped.iterations }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buffer(iv), additionalData: buffer(encoder.encode("ciphershare-key-wrap-v1")), tagLength: 128 }, derived, buffer(ciphertext)));
}
