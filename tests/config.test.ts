import { describe, expect, it } from "vitest";
import { parseEnv, publicConfig } from "@/lib/config";

describe("configuration", () => {
  it("applies managed defaults", () => {
    const env = parseEnv({ NODE_ENV: "test" });
    expect(env.MAX_FILE_SIZE).toBe(1_073_741_824);
    expect(env.DEFAULT_EXPIRY_SECONDS).toBe(604_800);
    expect(env.STORAGE_PROVIDER).toBe("memory");
  });
  it("rejects local storage on Vercel, unsafe local mode, and missing signing keys", () => {
    expect(() => parseEnv({ STORAGE_PROVIDER: "local", VERCEL: "1", SELF_HOSTED: "true" })).toThrow();
    expect(() => parseEnv({ STORAGE_PROVIDER: "local", SELF_HOSTED: "false" })).toThrow();
    expect(() => parseEnv({ STORAGE_PROVIDER: "local", SELF_HOSTED: "true" })).toThrow(/signing/i);
  });
  it("exposes no secrets publicly", () => {
    const result = publicConfig(parseEnv({ NODE_ENV: "test", CRON_SECRET: "hidden" }));
    expect(result).toEqual({ maxFileSize: 1_073_741_824, defaultExpirySeconds: 604_800, maxExpirySeconds: 2_592_000, storageProvider: "memory" });
    expect(JSON.stringify(result)).not.toContain("hidden");
  });
});
