import { accessHash, safeEqualHash } from "@/lib/domain/security";
import { noStore } from "@/lib/server/http";
import { services } from "@/lib/server/services";
export async function POST(request:Request){const{env,metadata,storage}=services(),header=request.headers.get("authorization")??"",expected=`Bearer ${env.CRON_SECRET??""}`;if(!env.CRON_SECRET||!safeEqualHash(accessHash(header),accessHash(expected)))return noStore({error:"Unauthorized"},401);const prefixes=await metadata.cleanup(Date.now());await Promise.all(prefixes.map(p=>storage.deletePrefix(p)));return noStore({deleted:prefixes.length})}
export const GET = POST;
