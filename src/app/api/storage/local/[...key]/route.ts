import { Readable } from "node:stream";
import { noStore } from "@/lib/server/http";
import { services } from "@/lib/server/services";
import { LocalStorageAdapter } from "@/lib/storage/local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ key: string[] }> };

async function localRequest(request: Request, context: Context, method: "PUT" | "GET") {
  const { env, storage } = services();
  if (env.STORAGE_PROVIDER !== "local" || !env.SELF_HOSTED || !(storage instanceof LocalStorageAdapter)) {
    return noStore({ error: "Not found" }, 404);
  }
  const { key: segments } = await context.params;
  const key = Array.isArray(segments) ? segments.join("/") : "";
  const params = new URL(request.url).searchParams;
  if (!storage.authorize(key, method, params)) return noStore({ error: "Not found" }, 404);

  if (method === "PUT") {
    if (!request.body || request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/octet-stream") {
      return noStore({ error: "Binary body required" }, 415);
    }
    try {
      await storage.put(key, request.body);
      return new Response(null, { status: 201, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return noStore({ error: "Object already exists" }, 409);
      throw error;
    }
  }

  try {
    const stream = storage.stream(key);
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        "cache-control": "private, no-store",
        "content-type": "application/octet-stream",
        "content-disposition": "attachment",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return noStore({ error: "Not found" }, 404);
    throw error;
  }
}

export const PUT = (request: Request, context: Context) => localRequest(request, context, "PUT");
export const GET = (request: Request, context: Context) => localRequest(request, context, "GET");
