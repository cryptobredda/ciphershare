import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStorageAdapter } from "@/lib/storage/local";
import { MemoryStorageAdapter } from "@/lib/storage/memory";

describe("storage adapters", () => {
  let dir = ""; afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });
  it("stores local objects and prevents traversal", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "cipher-")); const store = new LocalStorageAdapter(dir, "/api/storage/local");
    const key = "shares/AbcdefghijkL2345/ZYXwvutsrqponm987/0.bin";
    await store.put(key, new Uint8Array([1,2,3]));
    expect(await store.get(key)).toEqual(new Uint8Array([1,2,3]));
    expect(() => store.pathFor("../secret")).toThrow();
    const upload = await store.createUploadUrl(key, 60);
    expect(upload.url).toContain("/api/storage/local/");
    expect(store.authorize(key, "PUT", new URL(upload.url, "http://localhost").searchParams)).toBe(true);
  });
  it("supports the development memory adapter", async () => {
    const store = new MemoryStorageAdapter(); await store.put("shares/a/b/0.bin", new Uint8Array([9]));
    expect(await store.get("shares/a/b/0.bin")).toEqual(new Uint8Array([9])); await store.deletePrefix("shares/a"); expect(await store.get("shares/a/b/0.bin")).toBeNull();
  });
});
