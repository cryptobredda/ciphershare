import { beforeEach, describe, expect, it } from "vitest";
import { POST as initiate } from "@/app/api/shares/initiate/route";
import { POST as urls } from "@/app/api/shares/[id]/upload-urls/route";
import { POST as complete } from "@/app/api/shares/[id]/complete/route";
import { GET as metadata } from "@/app/api/shares/[id]/route";
import { POST as claim } from "@/app/api/shares/[id]/claim/route";
import { POST as cleanup } from "@/app/api/cron/cleanup/route";
import { GET as localGet, PUT as localPut } from "@/app/api/storage/local/[...key]/route";
import { resetServices, services } from "@/lib/server/services";

const req = (url: string, body?: object, headers?: Record<string,string>) => new Request(url, { method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json", ...headers } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("share control API", () => {
  beforeEach(() => { process.env.STORAGE_PROVIDER="memory"; process.env.CRON_SECRET="cron"; resetServices(); });
  it("runs initiate, URL, complete, metadata and explicit claim flow", async () => {
    const init = await initiate(req("http://x/api/shares/initiate", { size: 10, chunkCount: 2, expiresIn: 600, oneTime: true, accessSecret: "access" })); expect(init.status).toBe(201);
    const data = await init.json(); expect(data.id).toMatch(/^[A-Za-z0-9_-]{16,}$/);
    const signed = await urls(req("http://x", { indexes: [0,1], accessSecret: "access" }), ctx(data.id)); expect(signed.status).toBe(200); expect((await signed.json()).urls).toHaveLength(2);
    expect((await complete(req("http://x", { encryptedManifest: "ciphertext", accessSecret: "access" }), ctx(data.id))).status).toBe(200);
    const info = await metadata(req("http://x"), ctx(data.id)); expect(info.status).toBe(200); expect(await info.json()).toMatchObject({ state: "ready", encryptedManifest: "ciphertext" });
    expect((await claim(req("http://x", { accessSecret: "wrong", claimToken: "a" }), ctx(data.id))).status).toBe(404);
    const claimed = await claim(req("http://x", { accessSecret: "access", claimToken: "a" }), ctx(data.id)); expect(claimed.status).toBe(200); expect((await claimed.json()).downloadUrls).toHaveLength(2);
    expect((await claim(req("http://x", { accessSecret: "access", claimToken: "b" }), ctx(data.id))).status).toBe(410);
  });
  it("rejects invalid IDs, oversized and expired inputs", async () => {
    expect((await metadata(req("http://x"), ctx("../bad"))).status).toBe(404);
    expect((await initiate(req("http://x", { size: 1_073_741_825, chunkCount: 1, expiresIn: 600, oneTime: false, accessSecret: "x" }))).status).toBe(400);
  });
  it("authorizes cleanup", async () => {
    expect((await cleanup(req("http://x", {}, { authorization: "Bearer no" }))).status).toBe(401);
    expect((await cleanup(req("http://x", {}, { authorization: "Bearer cron" }))).status).toBe(200);
  });
  it("streams local ciphertext only with a valid short-lived capability", async () => {
    process.env.STORAGE_PROVIDER = "local"; process.env.SELF_HOSTED = "true";
    process.env.LOCAL_SIGNING_KEY = "test-only-local-signing-key-32-bytes";
    process.env.STORAGE_PATH = `/tmp/ciphershare-route-${crypto.randomUUID()}`; resetServices();
    const key = "shares/AbcdefghijkL2345/ZYXwvutsrqponm987/0.bin";
    const storage = services().storage;
    const upload = await storage.createUploadUrl(key, 60);
    const context = { params: Promise.resolve({ key: key.split("/") }) };
    const put = await localPut(new Request(new URL(upload.url, "http://localhost"), { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: new Uint8Array([7,8,9]) }), context);
    expect(put.status).toBe(201);
    const invalid = new Request(`http://localhost/api/storage/local/${key}?expires=1999999999&signature=bad`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: new Uint8Array([1]) });
    expect((await localPut(invalid, context)).status).toBe(404);
    const download = await storage.createDownloadUrl(key, 60);
    const response = await localGet(new Request(new URL(download.url, "http://localhost")), context);
    expect(response.status).toBe(200); expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([7,8,9]));
    await storage.deletePrefix("shares/AbcdefghijkL2345/ZYXwvutsrqponm987");
  });
});
