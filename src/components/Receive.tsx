"use client";
import { useEffect, useState } from "react";
import { decodeShareFragment, decryptManifest, encodeBytes, type Manifest, unwrapContentKey } from "@/lib/crypto";
import { api, downloadAndDecrypt, downloadAndDecryptEach, formatBytes, manifestBytes } from "@/lib/client/share";

type Metadata = { state: string; encryptedManifest: string; expiresAt: number; oneTime: boolean };
type FileWriter = { write(data: Uint8Array | Blob): Promise<void>; close(): Promise<void>; abort?(): Promise<void> };
type SaveWindow = Window & { showSaveFilePicker?: (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<{ createWritable(): Promise<FileWriter> }> };
export default function Receive({ id }: { id: string }) {
  const [metadata, setMetadata] = useState<Metadata | null>(null); const [manifest, setManifest] = useState<Manifest | null>(null);
  const [key, setKey] = useState<Uint8Array | null>(null); const [passcode, setPasscode] = useState(""); const [needsPasscode, setNeedsPasscode] = useState(false);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [progress, setProgress] = useState(0); const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    (async () => { try {
      const meta = await api<Metadata>(`/api/shares/${id}`); if (!active) return; setMetadata(meta);
      const fragment = decodeShareFragment(location.hash); if (fragment.mode === "protected") setNeedsPasscode(true);
      else { const decoded = await decryptManifest(fragment.contentKey, id, manifestBytes(meta.encryptedManifest)); if (active) { setKey(fragment.contentKey); setManifest(decoded); } }
    } catch { if (active) setError("This share is invalid, expired, or the private link is incomplete."); } })();
    return () => { active = false; };
  }, [id]);
  async function unlock() { if (!metadata) return; setBusy(true); setError(""); try { const fragment = decodeShareFragment(location.hash); if (fragment.mode !== "protected") throw new Error(); const unlocked = await unwrapContentKey(fragment.wrappedKey, passcode); const decoded = await decryptManifest(unlocked, id, manifestBytes(metadata.encryptedManifest)); setKey(unlocked); setManifest(decoded); setNeedsPasscode(false); } catch { setError("That passcode is incorrect, or the link was altered."); } finally { setBusy(false); } }
  async function reveal() {
    if (!key || !manifest) return; setBusy(true); setError("");
    let writer: FileWriter | null = null;
    try {
      const picker = (window as SaveWindow).showSaveFilePicker;
      const shouldStream = !manifest.type.startsWith("text/") && Boolean(picker);
      if (shouldStream && picker) {
        const extension = `.${manifest.name.split(".").pop() || "bin"}`;
        const handle = await picker({ suggestedName: manifest.name, types: [{ description: manifest.type || "File", accept: { [manifest.type || "application/octet-stream"]: [extension] } }] });
        writer = await handle.createWritable();
      }
      const fragment = decodeShareFragment(location.hash); const claimToken = sessionStorage.getItem(`claim:${id}`) || crypto.randomUUID(); sessionStorage.setItem(`claim:${id}`, claimToken);
      const result = await api<{ downloadUrls: { index: number; url: string }[] }>(`/api/shares/${id}/claim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessSecret: encodeBytes(fragment.accessSecret), claimToken }) });
      if (writer) {
        await downloadAndDecryptEach(result.downloadUrls, key, id, chunk => writer!.write(chunk), setProgress);
        await writer.close(); writer = null;
      } else {
        const chunks = await downloadAndDecrypt(result.downloadUrls, key, id, setProgress); const blob = new Blob(chunks.map(chunk => Uint8Array.from(chunk).buffer), { type: manifest.type });
        if (manifest.type.startsWith("text/") && manifest.size <= 1024 * 1024) setText(await blob.text());
        else await save(blob, manifest);
      }
    } catch (cause) {
      await writer?.abort?.().catch(() => undefined);
      if ((cause as DOMException).name !== "AbortError") setError(cause instanceof Error ? cause.message : "Could not retrieve this share.");
    } finally { setBusy(false); }
  }
  async function save(blob: Blob, item: Manifest) {
    const picker = (window as SaveWindow).showSaveFilePicker;
    if (picker) { try { const handle = await picker({ suggestedName: item.name, types: [{ description: item.type, accept: { [item.type]: [`.${item.name.split(".").pop() || "bin"}`] } }] }); const writable = await handle.createWritable(); await writable.write(blob); await writable.close(); return; } catch (cause) { if ((cause as DOMException).name === "AbortError") return; } }
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = item.name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return <section className="panel receive"><p className="eyebrow">Private delivery</p><h1>{manifest ? "Ready to reveal" : "Unlock your share"}</h1>
    {error && <p className="error" role="alert">{error}</p>}
    {!error && !manifest && !needsPasscode && <div className="skeleton" aria-label="Loading share"/>}
    {needsPasscode && <form onSubmit={e => { e.preventDefault(); unlock(); }}><p>The sender protected the local encryption key with a passcode. It is processed only in this browser.</p><label className="field"><span>Passcode</span><input autoFocus type="password" value={passcode} onChange={e => setPasscode(e.target.value)} autoComplete="current-password"/></label><button className="primary" disabled={busy || !passcode}>{busy ? "Unlocking…" : "Unlock share"}</button></form>}
    {manifest && <><div className="filecard"><span className="fileIcon">◇</span><div><strong>{manifest.name}</strong><small>{formatBytes(manifest.size)} · {manifest.type || "File"}</small></div></div><dl><div><dt>Expires</dt><dd>{metadata && new Date(metadata.expiresAt).toLocaleString()}</dd></div><div><dt>Access</dt><dd>{metadata?.oneTime ? "One-time" : "Until expiry"}</dd></div></dl>{text === null ? <><p className="privacy">Nothing has been claimed yet. Clicking below starts the download{metadata?.oneTime ? " and reserves this one-time share for you" : ""}.</p>{busy && <div className="progress"><span style={{ width: `${progress}%` }}/></div>}<button className="primary full" disabled={busy} onClick={reveal}>{busy ? `Decrypting ${Math.round(progress)}%` : manifest.type.startsWith("text/") && manifest.size <= 1024 * 1024 ? "Reveal message" : "Download & decrypt"}</button></> : <><pre className="message">{text}</pre><button className="ghost full" onClick={() => save(new Blob([text], { type: manifest.type }), manifest)}>Save message</button></>}</>}
    <p className="footnote">End-to-end encrypted · keys never reach the server</p>
  </section>;
}
