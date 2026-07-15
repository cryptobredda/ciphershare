import { describe, expect, it } from "vitest";
import { createSecrets, decodeFragment, decodeShareFragment, decryptChunk, decryptManifest, encodeProtectedFragment, encryptChunk, encryptManifest, encodeFragment, unwrapContentKey, wrapContentKey } from "@/lib/crypto";

const bytes = (s: string) => new TextEncoder().encode(s);

describe("browser crypto protocol", () => {
  it("creates random 256-bit content and access secrets and fragment round trips", () => {
    const a = createSecrets(), b = createSecrets();
    expect(a.contentKey).toHaveLength(32); expect(a.accessSecret).toHaveLength(32);
    expect(a.contentKey).not.toEqual(b.contentKey);
    expect(decodeFragment(encodeFragment(a))).toEqual(a);
  });
  it("encrypts independent authenticated chunks and rejects tampering/index swaps", async () => {
    const { contentKey } = createSecrets();
    const encrypted = await encryptChunk(contentKey, "share", 7, bytes("secret"));
    expect(new TextDecoder().decode(await decryptChunk(contentKey, "share", 7, encrypted))).toBe("secret");
    await expect(decryptChunk(contentKey, "share", 8, encrypted)).rejects.toThrow();
    encrypted[0] ^= 1;
    await expect(decryptChunk(contentKey, "share", 7, encrypted)).rejects.toThrow();
  });
  it("uses unique deterministic nonces per chunk", async () => {
    const { contentKey } = createSecrets();
    const a = await encryptChunk(contentKey, "share", 0, bytes("same"));
    const b = await encryptChunk(contentKey, "share", 1, bytes("same"));
    expect(a.slice(0, 12)).not.toEqual(b.slice(0, 12));
    expect((await encryptChunk(contentKey, "share", 0, bytes("same"))).slice(0, 12)).toEqual(a.slice(0, 12));
  });
  it("encrypts manifests", async () => {
    const { contentKey } = createSecrets();
    const manifest = { version: 1 as const, name: "private.txt", type: "text/plain", size: 6, chunkSize: 4, chunks: 2 };
    const sealed = await encryptManifest(contentKey, "share", manifest);
    expect(new TextDecoder().decode(sealed)).not.toContain("private.txt");
    expect(await decryptManifest(contentKey, "share", sealed)).toEqual(manifest);
  });
  it("wraps a random key with passcodes and rejects a wrong passcode", async () => {
    const { contentKey } = createSecrets();
    const wrapped = await wrapContentKey(contentKey, "correct", 10_000);
    expect(await unwrapContentKey(wrapped, "correct")).toEqual(contentKey);
    await expect(unwrapContentKey(wrapped, "wrong")).rejects.toThrow();
    await expect(unwrapContentKey({ ...wrapped, iterations: 20_000_000 }, "correct")).rejects.toThrow();
  });
  it("round trips protected fragments without exposing the passcode or raw key", async () => {
    const secrets = createSecrets();
    const wrapped = await wrapContentKey(secrets.contentKey, "my memorable phrase", 10_000);
    const fragment = encodeProtectedFragment(wrapped, secrets.accessSecret);
    expect(fragment).not.toContain("my memorable phrase");
    expect(fragment).not.toContain(encodeFragment(secrets).split(".")[1]);
    const parsed = decodeShareFragment(`#${fragment}`);
    expect(parsed.mode).toBe("protected");
    if (parsed.mode === "protected") {
      expect(parsed.accessSecret).toEqual(secrets.accessSecret);
      expect(await unwrapContentKey(parsed.wrappedKey, "my memorable phrase")).toEqual(secrets.contentKey);
    }
    expect(() => decodeShareFragment("#v1p.not-json.bad")).toThrow();
  });
});
