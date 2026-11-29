import { NextResponse, type NextRequest } from "next/server";
import { flagsmith } from "@/lib/server/flagsmith";
import { loadAnalysis } from "@/lib/server/analyzer/analyze";
import { createWebsiteProject } from "@/lib/server/projects";
import { errorResponse, withSession } from "@/lib/server/session";

type Body = {
  analysisId?: string;
  organisationId?: number;
  projectName?: string;
  switches?: { key: string; description?: string }[];
};

// POST /api/websites/create: creates the Flagsmith project and one switch per
// chosen feature, using the signed-in person's own Flagsmith account.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.analysisId || !body.organisationId || !body.projectName?.trim() || !body.switches?.length) {
    return errorResponse(400, "Pick at least one switch, an organisation and a project name.");
  }

  return withSession(req, async (token) => {
    const stored = await loadAnalysis(body.analysisId!);
    const me = await flagsmith<{ email: string }>(token, "/api/v1/auth/users/me/");
    if (!stored || stored.analysis.createdBy !== me.email) return errorResponse(404, "That analysis has expired. Analyze the site again.");

    const byKey = new Map(stored.analysis.candidates.map((c) => [c.key, c]));
    const switches = body.switches!
      .filter((s) => byKey.has(s.key))
      .map((s) => {
        const c = byKey.get(s.key)!;
        return { key: c.key, description: s.description?.trim() || c.description, area: c.area, color: c.color };
      });
    if (!switches.length) return errorResponse(400, "None of those switches were found in the analysis.");

    const result = await createWebsiteProject(token, body.organisationId!, body.projectName!.trim(), switches);
    return NextResponse.json(result);
  });
}
