import { NextResponse, type NextRequest } from "next/server";
import { getFeatures } from "@/lib/server/environments";
import { errorResponse, withSession } from "@/lib/server/session";
import { getUsage } from "@/lib/server/usage";

// GET /api/usage?env=<environment key>: how much each feature is being checked.
// The feature list is read through the user's own Flagsmith token first, so
// people only ever see usage for environments Flagsmith lets them see.
export async function GET(req: NextRequest) {
  const env = req.nextUrl.searchParams.get("env");
  if (!env) return errorResponse(400, "Pick an environment.");
  return withSession(req, async (token) => {
    const { environment, projectId, features } = await getFeatures(token, env);
    return NextResponse.json(await getUsage(token, projectId, environment.id, features));
  });
}
