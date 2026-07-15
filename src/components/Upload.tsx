"use client";
import { useEffect, useRef, useState } from "react";
import { createSecrets, encodeBytes, encodeFragment, encodeProtectedFragment, wrapContentKey } from "@/lib/crypto";
import { formatBytes, uploadEncrypted } from "@/lib/client/share";

type Config = { maxFileSize: number; defaultExpirySeconds: number; maxExpirySeconds: number };
const EXPIRIES = [{ label: "1 hour", value: 3600 }, { label: "1 day", value: 86400 }, { label: "7 days", value: 604800 }, { label: "30 days", value: 2592000 }];
export default function Upload() {
  const [config, setConfig] = useState<Config>({ maxFileSize: 1024 ** 3, defaultExpirySeconds: 604800, maxExpirySeconds: 2592000 });
  const [mode, setMode] = useState<"file" | "text">("file"); const [file, setFile] = useState<File | null>(null); const [text, setText] = useState("");
  const [expiry, setExpiry] = useState(604800); const [oneTime, setOneTime] = useState(false); const [protectedShare, setProtectedShare] = useState(false);
  const [passcode, setPasscode] = useState(""); const [confirm, setConfirm] = useState(""); const [busy, setBusy] = useState(false); const [progress, setProgress] = useState(0);
  const [error, setError] = useState(""); const [link, setLink] = useState(""); const controller = useRef<AbortController | null>(null);
  useEffect(() => { fetch("/api/config").then(r => r.ok ? r.json() : Promise.reject()).then((c: Config) => { setConfig(c); setExpiry(c.defaultExpirySeconds); }).catch(() => undefined); }, []);
  const selected = mode === "text" ? new File([text], "message.txt", { type: "text/plain;charset=utf-8" }) : file;
  const choose = (candidate?: File) => { if (!candidate) return; setError(""); if (candidate.size > config.maxFileSize) setError(`File exceeds the ${formatBytes(config.maxFileSize)} limit.`); else setFile(candidate); };
  async function submit() {
    if (!selected || (mode === "text" && !text.trim())) return setError("Choose a file or enter a message.");
    if (selected.size > config.maxFileSize) return setError("This item is too large.");
    if (protectedShare && (!passcode || passcode !== confirm)) return setError("Passcodes must be non-empty and match.");
    setBusy(true); setError(""); const abort = new AbortController(); controller.current = abort;
    try {
      const secrets = createSecrets(); const accessSecret = encodeBytes(secrets.accessSecret);
      const id = await uploadEncrypted({ file: selected, expiresIn: expiry, oneTime, contentKey: secrets.contentKey, accessSecret, signal: abort.signal, onProgress: setProgress });
      const fragment = protectedShare ? encodeProtectedFragment(await wrapContentKey(secrets.contentKey, passcode), secrets.accessSecret) : encodeFragment(secrets);
      setLink(`${location.origin}/s/${id}#${fragment}`);
    } catch (cause) { setError(cause instanceof DOMException && cause.name === "AbortError" ? "Upload cancelled." : cause instanceof Error ? cause.message : "Upload failed."); }
    finally { setBusy(false); controller.current = null; }
  }
  function reset() { setFile(null); setText(""); setPasscode(""); setConfirm(""); setLink(""); setProgress(0); setError(""); }
  if (link) return <section className="panel success" aria-live="polite"><span className="successIcon">✓</span><p className="eyebrow">Encrypted and ready</p><h1>Your private link is ready</h1><p>The decryption key lives after <code>#</code> and was never sent to CipherShare.</p><label className="sr-only" htmlFor="share-link">Share link</label><div className="copyrow"><input id="share-link" readOnly value={link} onFocus={e => e.currentTarget.select()} /><button onClick={() => navigator.clipboard.writeText(link)}>Copy</button></div><div className="actions"><button className="primary" onClick={() => navigator.share?.({ title: "CipherShare", url: link }).catch(() => undefined)}>Share link</button><button className="ghost" onClick={reset}>Share something else</button></div><p className="warning">Anyone with this complete link{protectedShare ? " and the passcode" : ""} can access the content. Send it through a trusted channel.</p></section>;
  return <section className="panel"><p className="eyebrow">Zero-knowledge transfer</p><h1>Share a secret.<br/><span>Leave no trace.</span></h1><p className="lede">Your file is encrypted in this browser before upload. We can’t read its name, contents, or encryption key.</p>
    <div className="tabs" role="tablist" aria-label="Content type"><button role="tab" aria-selected={mode === "file"} onClick={() => setMode("file")}>File</button><button role="tab" aria-selected={mode === "text"} onClick={() => setMode("text")}>Text</button></div>
    {mode === "file" ? <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}><input type="file" onChange={e => choose(e.target.files?.[0])}/><span className="dropIcon">↑</span><strong>{file ? file.name : "Drop a file here"}</strong><small>{file ? formatBytes(file.size) : `or click to browse · up to ${formatBytes(config.maxFileSize)}`}</small></label> : <label className="field"><span>Private message</span><textarea rows={7} maxLength={config.maxFileSize} placeholder="Type or paste sensitive text…" value={text} onChange={e => setText(e.target.value)}/><small>{formatBytes(new TextEncoder().encode(text).length)}</small></label>}
    <div className="options"><label className="field"><span>Expires after</span><select value={expiry} onChange={e => setExpiry(Number(e.target.value))}>{EXPIRIES.filter(x => x.value <= config.maxExpirySeconds).map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label><label className="switch"><input type="checkbox" checked={oneTime} onChange={e => setOneTime(e.target.checked)}/><span><strong>One-time download</strong><small>Delete after the first claim</small></span></label></div>
    <label className="switch protect"><input type="checkbox" checked={protectedShare} onChange={e => setProtectedShare(e.target.checked)}/><span><strong>Add a passcode</strong><small>Recipients must enter it to unlock the key</small></span></label>
    {protectedShare && <div className="options"><label className="field"><span>Passcode</span><input type="password" autoComplete="new-password" value={passcode} onChange={e => setPasscode(e.target.value)}/></label><label className="field"><span>Confirm passcode</span><input type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)}/></label></div>}
    {error && <p className="error" role="alert">{error}</p>}{busy && <div className="progress" aria-label={`Uploading ${Math.round(progress)}%`}><span style={{ width: `${progress}%` }}/></div>}
    <div className="actions"><button className="primary" disabled={busy} onClick={submit}>{busy ? `Encrypting & uploading ${Math.round(progress)}%` : "Encrypt & create link"}</button>{busy && <button className="ghost" onClick={() => controller.current?.abort()}>Cancel</button>}</div>
  </section>;
}
