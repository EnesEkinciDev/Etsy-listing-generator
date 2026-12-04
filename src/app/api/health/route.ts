import { backendMode } from "@/lib/config/env";

export function GET() {
  return Response.json({ ok: true, backend: backendMode(), time: new Date().toISOString() });
}
