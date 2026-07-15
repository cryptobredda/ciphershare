import { describe, expect, it, vi } from "vitest";
import { createSecrets, encryptChunk } from "@/lib/crypto";
import { downloadAndDecryptEach } from "@/lib/client/share";

describe("streamed recipient downloads", () => {
  it("decrypts chunks in index order and releases each chunk to the writer", async () => {
    const { contentKey } = createSecrets();
    const id = "abcdefghijklmnopqrstuvwx";
    const first = await encryptChunk(contentKey, id, 0, new Uint8Array([1, 2]));
    const second = await encryptChunk(contentKey, id, 1, new Uint8Array([3, 4]));
    const bodies = new Map([["https://store/0", first], ["https://store/1", second]]);
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL | Request) => new Response(bodies.get(String(url)), { status: 200 })));
    const writes: number[][] = [];
    const progress: number[] = [];

    await downloadAndDecryptEach(
      [{ index: 1, url: "https://store/1" }, { index: 0, url: "https://store/0" }],
      contentKey,
      id,
      async chunk => { writes.push([...chunk]); },
      value => progress.push(value),
    );

    expect(writes).toEqual([[1, 2], [3, 4]]);
    expect(progress.at(-1)).toBe(100);
    vi.unstubAllGlobals();
  });
});
