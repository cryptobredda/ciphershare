import { isValidShareId } from "@/lib/domain/security";
import { genericNotFound, noStore } from "@/lib/server/http";
import { services } from "@/lib/server/services";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){const{id}=await params;if(!isValidShareId(id))return genericNotFound();const share=await services().metadata.get(id);if(!share||share.state==="pending"||share.expiresAt<=Date.now())return genericNotFound();return noStore({state:share.state,encryptedManifest:share.encryptedManifest,chunkCount:share.chunkCount,size:share.size,expiresAt:share.expiresAt,oneTime:share.oneTime})}
