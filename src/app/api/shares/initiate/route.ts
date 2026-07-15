import { accessHash, newObjectPrefix, newShareId, validateInitiation } from "@/lib/domain/security";
import { json, noStore } from "@/lib/server/http";
import { services } from "@/lib/server/services";
import type { Share } from "@/lib/domain/share";
interface Body {size:number;chunkCount:number;expiresIn:number;oneTime?:boolean;accessSecret:string}
export async function POST(request:Request){try{const body=await json<Body>(request);const {env,metadata}=services();validateInitiation(body.size,body.expiresIn,{maxBytes:env.MAX_FILE_SIZE,maxExpiry:env.MAX_EXPIRY_SECONDS});if(!Number.isInteger(body.chunkCount)||body.chunkCount<1||body.chunkCount>262144||typeof body.accessSecret!=="string"||body.accessSecret.length<1)return noStore({error:"Invalid request"},400);const id=newShareId(),now=Date.now();const share:Share={id,state:"pending",objectPrefix:newObjectPrefix(id),encryptedManifest:null,chunkCount:body.chunkCount,size:body.size,createdAt:now,expiresAt:now+body.expiresIn*1000,accessHash:accessHash(body.accessSecret),oneTime:Boolean(body.oneTime)};await metadata.create(share);return noStore({id,expiresAt:share.expiresAt},201)}catch{return noStore({error:"Invalid request"},400)}}
