import { describe, expect, it } from "vitest";
import { accessHash, isValidShareId, newObjectKey, safeEqualHash, validateInitiation } from "@/lib/domain/security";
import { MemoryMetadataStore } from "@/lib/metadata/memory";
import type { Share } from "@/lib/domain/share";

const ready = (oneTime = true): Share => ({ id: "AbcdefghijkL2345", state: "ready", objectPrefix: "shares/x", encryptedManifest: "sealed", chunkCount: 2, size: 5, expiresAt: Date.now() + 60_000, createdAt: Date.now(), accessHash: accessHash("secret"), oneTime });

describe("domain and metadata", () => {
  it("validates IDs, expiry and quota", () => {
    expect(isValidShareId("AbcdefghijkL2345")).toBe(true); expect(isValidShareId("../bad")).toBe(false);
    expect(() => validateInitiation(11, 60, { maxBytes: 10, maxExpiry: 100 })).toThrow("size");
    expect(() => validateInitiation(1, 101, { maxBytes: 10, maxExpiry: 100 })).toThrow("expiry");
    expect(() => validateInitiation(1, 299, { maxBytes: 0, maxExpiry: 1000 })).toThrow("expiry");
  });
  it("hashes access secrets and compares in constant-time style", () => {
    const hash = accessHash("secret"); expect(hash).not.toContain("secret");
    expect(safeEqualHash(hash, accessHash("secret"))).toBe(true);
    expect(safeEqualHash(hash, accessHash("wrong"))).toBe(false);
  });
  it("generates safe opaque keys", () => {
    const key = newObjectKey("AbcdefghijkL2345", 3); expect(key).toMatch(/^shares\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/3\.bin$/); expect(key).not.toContain("..");
    expect(() => newObjectKey("AbcdefghijkL2345", 3, "shares/AbcdefghijkL2345/../../etc")).toThrow();
  });
  it("atomically claims one-time shares with a retry token", async () => {
    const store = new MemoryMetadataStore(); await store.create(ready());
    const first = await store.claim("AbcdefghijkL2345", "token-a", Date.now(), 30_000); expect(first.ok).toBe(true);
    expect((await store.claim("AbcdefghijkL2345", "token-b", Date.now(), 30_000)).ok).toBe(false);
    expect((await store.claim("AbcdefghijkL2345", "token-a", Date.now(), 30_000)).ok).toBe(true);
  });
  it("cleans a claimed one-time share after its retry window", async () => {
    const store = new MemoryMetadataStore(); const share = ready(true); await store.create(share);
    await store.claim(share.id, "download", 1_000, 30_000);
    expect(await store.cleanup(30_999)).toEqual([]);
    expect(await store.cleanup(31_000)).toEqual([share.objectPrefix]);
    expect(await store.get(share.id)).toBeNull();
  });
  it("transitions pending to ready and expiry/deletion", async () => {
    const store = new MemoryMetadataStore(); const share = ready(false); share.state = "pending"; await store.create(share);
    expect((await store.complete(share.id, "sealed", 2))?.state).toBe("ready");
    expect(await store.cleanup(Date.now() + 100_000)).toEqual([share.objectPrefix]);
    expect(await store.get(share.id)).toBeNull();
  });
});
