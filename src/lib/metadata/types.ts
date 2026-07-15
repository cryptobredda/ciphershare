import type { ClaimResult, Share } from "@/lib/domain/share";
export interface MetadataStore { create(share: Share): Promise<void>; get(id:string):Promise<Share|null>; complete(id:string, manifest:string, chunkCount:number):Promise<Share|null>; claim(id:string, token:string, now:number, retryMs:number):Promise<ClaimResult>; cleanup(now:number):Promise<string[]> }
