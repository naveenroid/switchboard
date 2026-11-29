import { NextResponse, type NextRequest } from "next/server";
import { flagsmith, humanize } from "@/lib/server/flagsmith";
import { getEnvironment } from "@/lib/server/environments";
import { recordActivity } from "@/lib/server/activity";
import { errorResponse, withSession } from "@/lib/server/session";

type Body = { env?: string; featureStateId?: number; enabled?: boolean; undo?: boolean };
type FeatureState = { id: number; enabled: boolean; feature: number; environment: number };
type Me = { first_name: string; last_name: string; email: string };

// POST /api/features/toggle  { env, featureStateId, enabled, undo? }
// Turns a feature on or off for everyone in one environment. Segment and
// per-user rules are left exactly as they are.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.env || typeof body.featureStateId !== "number" || typeof body.enabled !== "boolean") {
    return errorResponse(400, "Missing environment, feature or new state.");
  }
  const { env: apiKey, featureStateId, enabled } = body;

  return withSession(req, async (token) => {
    const env = await getEnvironment(token, apiKey);
    if (env.needsChangeRequests) {
      return errorResponse(
        409,
        `${env.name} needs an approved change request for every change. Open it in Flagsmith to request one.`,
      );
    }
    if (env.usesVersioning) {
      return errorResponse(409, `${env.name} uses feature versioning. Make this change in Flagsmith for now.`);
    }

    const path = `/api/v1/environments/${encodeURIComponent(apiKey)}/featurestates/${featureStateId}/`;
    const state = await flagsmith<FeatureState>(token, path);
    if (state.environment !== env.id) return errorResponse(400, "That feature isn't in this environment.");

    const updated = await flagsmith<{ enabled: boolean }>(token, path, { method: "PATCH", body: { enabled } });

    const [me, feature] = await Promise.all([
      flagsmith<Me>(token, "/api/v1/auth/users/me/"),
      flagsmith<{ id: number; name: string }>(token, `/api/v1/projects/${env.projectId}/features/${state.feature}/`),
    ]);
    await recordActivity({
      at: new Date().toISOString(),
      userName: `${me.first_name} ${me.last_name}`.trim() || me.email,
      userEmail: me.email,
      environmentKey: env.apiKey,
      environmentName: env.name,
      featureId: feature.id,
      featureName: feature.name,
      featureTitle: humanize(feature.name),
      enabled: updated.enabled,
      undo: Boolean(body.undo),
    });

    return NextResponse.json({ featureStateId, enabled: updated.enabled });
  });
}
