import path from "node:path";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { SignedUrl, StorageAdapter } from "./types";

const SAFE_KEY = /^shares\/[A-Za-z0-9_-]{16,64}\/[A-Za-z0-9_-]{16,64}\/\d+\.bin$/;
const SAFE_PREFIX = /^shares\/[A-Za-z0-9_-]{16,64}\/[A-Za-z0-9_-]{16,64}$/;

export class LocalStorageAdapter implements StorageAdapter {
  private readonly signingKey: Uint8Array;

  constructor(private root: string, private apiBase = "/api/storage/local", signingKey?: Uint8Array) {
    this.signingKey = signingKey?.slice() ?? randomBytes(32);
    if (this.signingKey.length < 32) throw new Error("local URL signing key must be at least 256 bits");
  }

  pathFor(key: string) {
    if (!SAFE_KEY.test(key)) throw new Error("unsafe object key");
    const target = path.resolve(this.root, key);
    const base = path.resolve(this.root) + path.sep;
    if (!target.startsWith(base)) throw new Error("path traversal");
    return target;
  }

  private signature(key: string, method: "PUT" | "GET", expires: number) {
    return createHmac("sha256", this.signingKey).update(`${method}\n${key}\n${expires}`).digest("base64url");
  }

  private signedUrl(key: string, method: "PUT" | "GET", ttlSeconds: number): SignedUrl {
    this.pathFor(key);
    const ttl = Math.max(1, Math.min(Math.floor(ttlSeconds), 900));
    const expiresAt = Date.now() + ttl * 1000;
    const expires = Math.floor(expiresAt / 1000);
    const signature = this.signature(key, method, expires);
    return { url: `${this.apiBase}/${key}?expires=${expires}&signature=${signature}`, method, expiresAt: expires * 1000 };
  }

  createUploadUrl(key: string, ttlSeconds: number): Promise<SignedUrl> {
    return Promise.resolve(this.signedUrl(key, "PUT", ttlSeconds));
  }
  createDownloadUrl(key: string, ttlSeconds: number): Promise<SignedUrl> {
    return Promise.resolve(this.signedUrl(key, "GET", ttlSeconds));
  }

  authorize(key: string, method: "PUT" | "GET", params: URLSearchParams, now = Date.now()) {
    try {
      this.pathFor(key);
      const expiresRaw = params.get("expires");
      const provided = params.get("signature");
      if (!expiresRaw || !/^[0-9]{10}$/.test(expiresRaw) || !provided) return false;
      const expires = Number(expiresRaw);
      if (expires * 1000 < now || expires * 1000 > now + 901_000) return false;
      const expected = Buffer.from(this.signature(key, method, expires));
      const actual = Buffer.from(provided);
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }

  async put(key: string, data: Uint8Array | ReadableStream<Uint8Array>) {
    const target = this.pathFor(key);
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    if (data instanceof Uint8Array) await writeFile(target, data, { flag: "wx", mode: 0o600 });
    else await pipeline(Readable.fromWeb(data as never), createWriteStream(target, { flags: "wx", mode: 0o600 }));
  }
  async get(key: string) {
    try { return new Uint8Array(await readFile(this.pathFor(key))); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  }
  stream(key: string) { return createReadStream(this.pathFor(key)); }
  async deletePrefix(prefix: string) {
    if (!SAFE_PREFIX.test(prefix)) throw new Error("unsafe prefix");
    const target = path.resolve(this.root, prefix);
    const base = path.resolve(this.root) + path.sep;
    if (!target.startsWith(base)) throw new Error("path traversal");
    await rm(target, { recursive: true, force: true });
  }
}
