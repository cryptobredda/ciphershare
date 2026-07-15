import type { ClaimResult, Share } from "@/lib/domain/share";
import type { MetadataStore } from "./types";
export class MemoryMetadataStore implements MetadataStore {
  private shares = new Map<string,Share>();
  async create(s:Share) { if(this.shares.has(s.id)) throw new Error("duplicate"); this.shares.set(s.id, structuredClone(s)); }
  async get(id:string) { const s=this.shares.get(id); return s ? structuredClone(s) : null; }
  async complete(id:string, manifest:string, chunks:number) { const s=this.shares.get(id); if(!s || s.state!=="pending" || s.chunkCount!==chunks) return null; s.encryptedManifest=manifest; s.state="ready"; return structuredClone(s); }
  async claim(id:string, token:string, now:number, retryMs:number):Promise<ClaimResult> { const s=this.shares.get(id); if(!s)return {ok:false,reason:"missing"}; if(s.expiresAt<=now){s.state="expired";return {ok:false,reason:"expired"}} if(s.state==="pending")return {ok:false,reason:"pending"}; if(!s.oneTime)return {ok:true,share:structuredClone(s)}; if(s.state==="ready"){s.state="claimed";s.claimToken=token;s.claimUntil=now+retryMs;return {ok:true,share:structuredClone(s)}} if(s.state==="claimed"&&s.claimToken===token&&Number(s.claimUntil)>now)return {ok:true,share:structuredClone(s)}; return {ok:false,reason:"claimed"}; }
  async cleanup(now:number) { const prefixes:string[]=[]; for(const [id,s] of this.shares) if(s.expiresAt<=now||(s.oneTime&&s.state==="claimed"&&Number(s.claimUntil)<=now)){s.state="deleted";prefixes.push(s.objectPrefix);this.shares.delete(id)} return prefixes; }
}
