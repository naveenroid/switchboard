import { NextResponse, type NextRequest } from "next/server";
import { getEnvironment } from "@/lib/server/environments";
import { readActivity } from "@/lib/server/activity";
import { errorResponse, withSession } from "@/lib/server/session";

// GET /api/activity?env=<environment key>: recent changes made through Switchboard.
// Asking Flagsmith for the environment first means you only see history for
// environments your own account can see.
export async function GET(req: NextRequest) {
  const env = req.nextUrl.searchParams.get("env");
  if (!env) return errorResponse(400, "Pick an environment.");
  return withSession(req, async (token) => {
    const environment = await getEnvironment(token, env);
    return NextResponse.json({ entries: await readActivity(environment.apiKey) });
  });
}
