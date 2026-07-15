import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { SignedUrl, StorageAdapter } from "./types";
export class S3StorageAdapter implements StorageAdapter {
 constructor(private client:S3Client,private bucket:string){}
 private safe(key:string){if(!/^shares\/[A-Za-z0-9_-]{16,64}\/[A-Za-z0-9_-]{16,64}\/\d+\.bin$/.test(key))throw new Error("unsafe object key")}
 async createUploadUrl(key:string,ttl:number):Promise<SignedUrl>{this.safe(key);const seconds=Math.max(1,Math.min(Math.floor(ttl),900));return{url:await getSignedUrl(this.client,new PutObjectCommand({Bucket:this.bucket,Key:key,ContentType:"application/octet-stream"}),{expiresIn:seconds}),method:"PUT",expiresAt:Date.now()+seconds*1000}}
 async createDownloadUrl(key:string,ttl:number):Promise<SignedUrl>{this.safe(key);const seconds=Math.max(1,Math.min(Math.floor(ttl),900));return{url:await getSignedUrl(this.client,new GetObjectCommand({Bucket:this.bucket,Key:key}),{expiresIn:seconds}),method:"GET",expiresAt:Date.now()+seconds*1000}}
 async put(key:string,data:Uint8Array|ReadableStream<Uint8Array>){this.safe(key);if(!(data instanceof Uint8Array))throw new Error("direct S3 streams use presigned URLs");await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:data}))}
 async get(key:string):Promise<Uint8Array|null>{this.safe(key);try{const result=await this.client.send(new GetObjectCommand({Bucket:this.bucket,Key:key}));return result.Body?await result.Body.transformToByteArray():new Uint8Array()}catch(error){const status=(error as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode;if(status===404)return null;throw error}}
 async deletePrefix(prefix:string){if(!/^shares\/[A-Za-z0-9_-]{16,64}\/[A-Za-z0-9_-]{16,64}$/.test(prefix))throw new Error("unsafe prefix");let token:string|undefined;do{const page=await this.client.send(new ListObjectsV2Command({Bucket:this.bucket,Prefix:prefix+"/",ContinuationToken:token}));if(page.Contents?.length)await this.client.send(new DeleteObjectsCommand({Bucket:this.bucket,Delete:{Objects:page.Contents.flatMap(x=>x.Key?[{Key:x.Key}]:[])}}));token=page.NextContinuationToken}while(token)}
}
