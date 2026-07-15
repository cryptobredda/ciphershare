import { z } from "zod";

const bool = z.enum(["true", "false"]).default("false").transform(v => v === "true");
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  STORAGE_PROVIDER: z.enum(["memory", "s3", "r2", "local"]).default("memory"),
  SELF_HOSTED: bool,
  VERCEL: z.string().optional(),
  MAX_FILE_SIZE: z.coerce.number().int().nonnegative().default(1_073_741_824),
  DEFAULT_EXPIRY_SECONDS: z.coerce.number().int().min(300).default(604_800),
  MAX_EXPIRY_SECONDS: z.coerce.number().int().min(300).default(2_592_000),
  REDIS_URL: z.string().optional(), CRON_SECRET: z.string().optional(), LOCAL_SIGNING_KEY: z.string().min(32).optional(),
  STORAGE_PATH: z.string().default("./data"), S3_BUCKET: z.string().optional(), S3_REGION: z.string().default("auto"), S3_ENDPOINT: z.string().url().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(), S3_SECRET_ACCESS_KEY: z.string().optional(),
});
export type AppEnv = z.infer<typeof schema>;
export function parseEnv(input: NodeJS.ProcessEnv | Record<string, string | undefined>): AppEnv {
  const env = schema.parse(input);
  if (env.STORAGE_PROVIDER === "local" && (!env.SELF_HOSTED || Boolean(env.VERCEL))) throw new Error("Local storage requires SELF_HOSTED=true and is unavailable on Vercel");
  if (env.STORAGE_PROVIDER === "local" && !env.LOCAL_SIGNING_KEY) throw new Error("Local storage requires a stable LOCAL_SIGNING_KEY");
  if (["s3", "r2"].includes(env.STORAGE_PROVIDER) && (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)) throw new Error("S3 credentials and bucket are required");
  if (env.DEFAULT_EXPIRY_SECONDS > env.MAX_EXPIRY_SECONDS) throw new Error("Default expiry exceeds maximum");
  return env;
}
export const publicConfig = (env: AppEnv) => ({ maxFileSize: env.MAX_FILE_SIZE, defaultExpirySeconds: env.DEFAULT_EXPIRY_SECONDS, maxExpirySeconds: env.MAX_EXPIRY_SECONDS, storageProvider: env.STORAGE_PROVIDER });
