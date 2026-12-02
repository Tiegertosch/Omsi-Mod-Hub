import { connection } from "next/server";

import { hasApplicationErrorSpike } from "@/server/application-health";

export async function GET() {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  if (hasApplicationErrorSpike()) {
    return Response.json({ status: "error" }, { status: 503, headers });
  }
  return Response.json({ status: "ok" }, { headers });
}
