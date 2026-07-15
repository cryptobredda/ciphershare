import { decodeBytes, decryptChunk, encryptChunk, encryptManifest, type Manifest } from "@/lib/crypto";

export const CHUNK_SIZE = 4 * 1024 * 1024;
export const formatBytes = (size: number) => size < 1024 ? `${size} B` : size < 1024 ** 2 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 ** 2).toFixed(1)} MB`;

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  let value: unknown = null;
  try { value = await response.json(); } catch { /* response may be empty */ }
  if (!response.ok) throw new Error((value as { error?: string } | null)?.error || `Request failed (${response.status})`);
  return value as T;
}

async function retry<T>(job: () => Promise<T>, signal: AbortSignal, attempts = 3): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
    try { return await job(); } catch (error) {
      last = error;
      if (attempt < attempts - 1) await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 300 * (2 ** attempt));
        signal.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Upload cancelled", "AbortError")); }, { once: true });
      });
    }
  }
  throw last;
}

export interface UploadInput { file: File; expiresIn: number; oneTime: boolean; contentKey: Uint8Array; accessSecret: string; signal: AbortSignal; onProgress: (value: number) => void }
export async function uploadEncrypted(input: UploadInput) {
  const { file, contentKey, accessSecret, signal } = input;
  const chunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
  const initiated = await api<{ id: string }>("/api/shares/initiate", { method: "POST", headers: { "content-type": "application/json" }, signal, body: JSON.stringify({ size: file.size, chunkCount: chunks, expiresIn: input.expiresIn, oneTime: input.oneTime, accessSecret }) });
  const indexes = Array.from({ length: chunks }, (_, index) => index);
  let completed = 0;
  for (let offset = 0; offset < indexes.length; offset += 50) {
    const batch = indexes.slice(offset, offset + 50);
    const signed = await api<{ urls: { index: number; url: string }[] }>(`/api/shares/${initiated.id}/upload-urls`, { method: "POST", headers: { "content-type": "application/json" }, signal, body: JSON.stringify({ indexes: batch, accessSecret }) });
    const queue = [...signed.urls];
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length) {
        const item = queue.shift(); if (!item) return;
        await retry(async () => {
          const plain = new Uint8Array(await file.slice(item.index * CHUNK_SIZE, Math.min(file.size, (item.index + 1) * CHUNK_SIZE)).arrayBuffer());
          const sealed = await encryptChunk(contentKey, initiated.id, item.index, plain);
          const response = await fetch(item.url, { method: "PUT", body: sealed, headers: { "content-type": "application/octet-stream" }, signal });
          if (!response.ok) throw new Error(`Chunk ${item.index + 1} failed`);
        }, signal);
        completed++; input.onProgress(completed / chunks * 90);
      }
    }));
  }
  const manifest: Manifest = { version: 1, name: file.name, type: file.type || "application/octet-stream", size: file.size, chunkSize: CHUNK_SIZE, chunks };
  const encryptedManifest = btoa(String.fromCharCode(...await encryptManifest(contentKey, initiated.id, manifest)));
  await api(`/api/shares/${initiated.id}/complete`, { method: "POST", headers: { "content-type": "application/json" }, signal, body: JSON.stringify({ encryptedManifest, accessSecret }) });
  input.onProgress(100);
  return initiated.id;
}

export async function downloadAndDecryptEach(
  urls: { index: number; url: string }[],
  key: Uint8Array,
  id: string,
  write: (chunk: Uint8Array) => Promise<void>,
  onProgress: (value: number) => void,
) {
  for (const [position, item] of [...urls].sort((a, b) => a.index - b.index).entries()) {
    const response = await fetch(item.url);
    if (!response.ok) throw new Error(`Download failed (${response.status})`);
    const chunk = await decryptChunk(key, id, item.index, new Uint8Array(await response.arrayBuffer()));
    await write(chunk);
    onProgress((position + 1) / urls.length * 100);
  }
}

export async function downloadAndDecrypt(urls: { index: number; url: string }[], key: Uint8Array, id: string, onProgress: (value: number) => void) {
  const output: Uint8Array[] = [];
  await downloadAndDecryptEach(urls, key, id, async chunk => { output.push(chunk); }, onProgress);
  return output;
}
export const manifestBytes = (value: string) => value.includes("-") || value.includes("_") ? decodeBytes(value) : Uint8Array.from(atob(value), c => c.charCodeAt(0));
