import { parseEnv, publicConfig } from "@/lib/config";
import { noStore } from "@/lib/server/http";
export function GET(){return noStore(publicConfig(parseEnv(process.env)))}
