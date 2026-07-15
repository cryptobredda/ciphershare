import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
const ID = /^[A-Za-z0-9_-]{16,64}$/;
export const isValidShareId = (id: string) => ID.test(id);
export const newShareId = () => randomBytes(18).toString("base64url");
export const accessHash = (secret: string) => createHash("sha256").update(secret, "utf8").digest("hex");
export function safeEqualHash(a: string, b: string) { const x=Buffer.from(a), y=Buffer.from(b); return x.length === y.length && timingSafeEqual(x,y); }
export function newObjectPrefix(id: string) { if (!isValidShareId(id)) throw new Error("invalid id"); return `shares/${id}/${randomBytes(18).toString("base64url")}`; }
export function newObjectKey(id: string, index: number, prefix = newObjectPrefix(id)) { const expected=new RegExp(`^shares/${id}/[A-Za-z0-9_-]{16,64}$`); if (!isValidShareId(id) || !Number.isSafeInteger(index) || index < 0 || !expected.test(prefix)) throw new Error("unsafe object key"); return `${prefix}/${index}.bin`; }
export function validateInitiation(size: number, expiresIn: number, limits: {maxBytes:number; maxExpiry:number}) { if (!Number.isSafeInteger(size) || size < 1 || (limits.maxBytes > 0 && size > limits.maxBytes)) throw new Error("invalid size"); if (!Number.isInteger(expiresIn) || expiresIn < 300 || expiresIn > limits.maxExpiry) throw new Error("invalid expiry"); }
