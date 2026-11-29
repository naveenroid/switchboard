import { NextResponse, type NextRequest } from "next/server";
import { config, flagsmith } from "@/lib/server/flagsmith";
import { getEnvironment } from "@/lib/server/environments";
import { loadAnalysis } from "@/lib/server/analyzer/analyze";
import { buildPatch } from "@/lib/server/analyzer/patch";
import { errorResponse, withSession } from "@/lib/server/session";

// GET /api/websites/:id/patch?switches=a,b&env=<environment key>[&format=json]
// The patch that connects the website to its switches (git apply).
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const keys = (req.nextUrl.searchParams.get("switches") ?? "").split(",").filter(Boolean);
  const envKey = req.nextUrl.searchParams.get("env") ?? "";
  if (!keys.length || !envKey) return errorResponse(400, "Missing switches or environment.");

  return withSession(req, async (token) => {
    const stored = await loadAnalysis(id);
    const me = await flagsmith<{ email: string }>(token, "/api/v1/auth/users/me/");
    if (!stored || stored.analysis.createdBy !== me.email) return errorResponse(404, "That analysis has expired. Analyze the site again.");
    await getEnvironment(token, envKey); // must be an environment this person can see

    const result = buildPatch(stored.analysis, stored.files, keys, envKey, `${config.publicUrl}/api/v1/`);
    if (req.nextUrl.searchParams.get("format") === "json") return NextResponse.json(result);
    return new NextResponse(result.patch, {
      headers: {
        "Content-Type": "text/x-diff; charset=utf-8",
        "Content-Disposition": `attachment; filename="switchboard-${stored.analysis.hostname}.patch"`,
      },
    });
  });
}
