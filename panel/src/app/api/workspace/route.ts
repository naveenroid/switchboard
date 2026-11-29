import { NextResponse, type NextRequest } from "next/server";
import { config, flagsmith, isProductionName, listAll } from "@/lib/server/flagsmith";
import { withSession } from "@/lib/server/session";
import type { Workspace } from "@/lib/types";

type Me = { first_name: string; last_name: string; email: string };
type Org = { id: number; name: string };
type Project = { id: number; name: string; organisation: number };
type Env = { id: number; name: string; api_key: string };

// Everything the signed-in user can see: their projects and environments.
export async function GET(req: NextRequest) {
  return withSession(req, async (token) => {
    const [me, orgs, projects] = await Promise.all([
      flagsmith<Me>(token, "/api/v1/auth/users/me/"),
      listAll<Org>(token, "/api/v1/organisations/"),
      listAll<Project>(token, "/api/v1/projects/"),
    ]);
    const orgNames = new Map(orgs.map((o) => [o.id, o.name]));

    const withEnvironments = await Promise.all(
      projects.map(async (p) => {
        const envs = await listAll<Env>(token, `/api/v1/environments/?project=${p.id}`);
        return {
          id: p.id,
          name: p.name,
          organisationName: orgNames.get(p.organisation) ?? "",
          environments: envs
            .map((e) => ({ id: e.id, name: e.name, apiKey: e.api_key, isProduction: isProductionName(e.name) }))
            // Development first, Production last: the order people promote changes in.
            .sort((a, b) => Number(a.isProduction) - Number(b.isProduction) || a.id - b.id),
        };
      }),
    );

    const body: Workspace = {
      user: { name: `${me.first_name} ${me.last_name}`.trim() || me.email, email: me.email },
      flagsmithUrl: config.publicUrl,
      organisations: orgs.map((o) => ({ id: o.id, name: o.name })),
      projects: withEnvironments,
    };
    return NextResponse.json(body);
  });
}
