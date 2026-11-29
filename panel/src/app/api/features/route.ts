import { NextResponse, type NextRequest } from "next/server";
import { getFeatures } from "@/lib/server/environments";
import { errorResponse, withSession } from "@/lib/server/session";

// GET /api/features?env=<environment key>: every feature with its on/off state there.
export async function GET(req: NextRequest) {
  const env = req.nextUrl.searchParams.get("env");
  if (!env) return errorResponse(400, "Pick an environment.");
  return withSession(req, async (token) => NextResponse.json(await getFeatures(token, env)));
}
