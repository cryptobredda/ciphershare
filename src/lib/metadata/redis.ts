import type { Redis } from "ioredis";
import type { ClaimResult, Share } from "@/lib/domain/share";
import type { MetadataStore } from "./types";

const key = (id: string) => `ciphershare:share:${id}`;
const EXPIRATIONS = "ciphershare:expirations";
// Keep metadata briefly beyond logical expiry so cleanup can discover the opaque
// object prefix even when a scheduled cleanup invocation is delayed.
const CLEANUP_GRACE_MS = 86_400_000;

export class RedisMetadataStore implements MetadataStore {
  constructor(private redis: Redis) {}

  async create(share: Share) {
    const script = `
      if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
      redis.call('SET', KEYS[1], ARGV[1], 'PXAT', ARGV[2])
      redis.call('ZADD', KEYS[2], ARGV[3], ARGV[4])
      return 1
    `;
    const created = await this.redis.eval(script, 2, key(share.id), EXPIRATIONS,
      JSON.stringify(share), share.expiresAt + CLEANUP_GRACE_MS, share.expiresAt, share.id);
    if (Number(created) !== 1) throw new Error("duplicate");
  }

  async get(id: string) {
    const value = await this.redis.get(key(id));
    return value ? JSON.parse(value) as Share : null;
  }

  async complete(id: string, manifest: string, chunks: number) {
    const script = `
      local value=redis.call('GET',KEYS[1]); if not value then return false end
      local share=cjson.decode(value)
      if share.state~='pending' or tonumber(share.chunkCount)~=tonumber(ARGV[2]) then return false end
      share.state='ready'; share.encryptedManifest=ARGV[1]
      local updated=cjson.encode(share); redis.call('SET',KEYS[1],updated,'KEEPTTL'); return updated
    `;
    const result = await this.redis.eval(script, 1, key(id), manifest, chunks);
    return typeof result === "string" ? JSON.parse(result) as Share : null;
  }

  async claim(id: string, token: string, now: number, retryMs: number): Promise<ClaimResult> {
    const script = `
      local value=redis.call('GET',KEYS[1]); if not value then return {'missing'} end
      local share=cjson.decode(value)
      if tonumber(share.expiresAt)<=tonumber(ARGV[2]) then return {'expired'} end
      if share.state=='pending' then return {'pending'} end
      if not share.oneTime then return {'ok',value} end
      if share.state=='ready' then
        share.state='claimed'; share.claimToken=ARGV[1]; share.claimUntil=tonumber(ARGV[2])+tonumber(ARGV[3])
        local updated=cjson.encode(share); redis.call('SET',KEYS[1],updated,'KEEPTTL'); redis.call('ZADD',KEYS[2],share.claimUntil,share.id); return {'ok',updated}
      end
      if share.state=='claimed' and share.claimToken==ARGV[1] and tonumber(share.claimUntil)>tonumber(ARGV[2]) then return {'ok',value} end
      return {'claimed'}
    `;
    const result = await this.redis.eval(script, 2, key(id), EXPIRATIONS, token, now, retryMs) as string[];
    return result[0] === "ok"
      ? { ok: true, share: JSON.parse(result[1]) as Share }
      : { ok: false, reason: result[0] as ClaimResult["reason"] };
  }

  async cleanup(now: number) {
    const script = `
      local ids=redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',ARGV[1],'LIMIT',0,1000)
      local prefixes={}
      for _,id in ipairs(ids) do
        local metadataKey=ARGV[2]..id
        local value=redis.call('GET',metadataKey)
        if value then
          local share=cjson.decode(value); table.insert(prefixes,share.objectPrefix)
          redis.call('DEL',metadataKey)
        end
        redis.call('ZREM',KEYS[1],id)
      end
      return prefixes
    `;
    return await this.redis.eval(script, 1, EXPIRATIONS, now, "ciphershare:share:") as string[];
  }
}
