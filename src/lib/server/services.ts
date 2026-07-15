import Redis from "ioredis";
import { S3Client } from "@aws-sdk/client-s3";
import { parseEnv } from "@/lib/config";
import type { MetadataStore } from "@/lib/metadata/types";
import { MemoryMetadataStore } from "@/lib/metadata/memory";
import { RedisMetadataStore } from "@/lib/metadata/redis";
import type { StorageAdapter } from "@/lib/storage/types";
import { MemoryStorageAdapter } from "@/lib/storage/memory";
import { LocalStorageAdapter } from "@/lib/storage/local";
import { S3StorageAdapter } from "@/lib/storage/s3";
let metadata:MetadataStore|undefined,storage:StorageAdapter|undefined;
export function services():{env:ReturnType<typeof parseEnv>;metadata:MetadataStore;storage:StorageAdapter}{const env=parseEnv(process.env);if(!metadata)metadata=env.REDIS_URL?new RedisMetadataStore(new Redis(env.REDIS_URL,{maxRetriesPerRequest:2})):new MemoryMetadataStore();if(!storage){if(env.STORAGE_PROVIDER==="local")storage=new LocalStorageAdapter(env.STORAGE_PATH,"/api/storage/local",env.LOCAL_SIGNING_KEY?new TextEncoder().encode(env.LOCAL_SIGNING_KEY):undefined);else if(env.STORAGE_PROVIDER==="s3"||env.STORAGE_PROVIDER==="r2")storage=new S3StorageAdapter(new S3Client({region:env.S3_REGION,endpoint:env.S3_ENDPOINT,forcePathStyle:Boolean(env.S3_ENDPOINT),credentials:{accessKeyId:env.S3_ACCESS_KEY_ID!,secretAccessKey:env.S3_SECRET_ACCESS_KEY!}}),env.S3_BUCKET!);else storage=new MemoryStorageAdapter()}return{env,metadata,storage}}
export function resetServices(){metadata=undefined;storage=undefined}
