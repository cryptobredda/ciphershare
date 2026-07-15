export type ShareState = "pending" | "ready" | "claimed" | "expired" | "deleted";
export interface Share { id: string; state: ShareState; objectPrefix: string; encryptedManifest: string | null; chunkCount: number; size: number; expiresAt: number; createdAt: number; accessHash: string; oneTime: boolean; claimToken?: string; claimUntil?: number }
export interface ClaimResult { ok: boolean; share?: Share; reason?: "missing" | "expired" | "claimed" | "pending" }
