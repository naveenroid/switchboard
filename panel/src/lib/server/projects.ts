// Creates (or reuses) a Flagsmith project for a website, with Development and
// Production environments, area tags and one flag per switch. Runs with the
// signed-in person's own token, so Flagsmith's permissions apply.

import { flagsmith, FlagsmithError, isProductionName, listAll } from "./flagsmith";
import type { CreateWebsiteResult } from "../types";

type Env = { id: number; name: string; api_key: string };
type Tag = { id: number; label: string };
type Feature = { id: number; name: string };

export type NewSwitch = { key: string; description: string; area: string; color: string };

const ENVIRONMENTS = ["Development", "Production"];

export async function createWebsiteProject(
  token: string,
  organisationId: number,
  projectName: string,
  switches: NewSwitch[],
): Promise<CreateWebsiteResult> {
  const projects = await listAll<{ id: number; name: string; organisation: number }>(token, "/api/v1/projects/");
  let organisationCreated: string | null = null;
  let project = projects.find((p) => p.organisation === organisationId && p.name === projectName);
  if (!project) {
    try {
      project = await flagsmith(token, "/api/v1/projects/", {
        method: "POST",
        body: { name: projectName, organisation: organisationId },
      });
    } catch (err) {
      // Flagsmith's free self-hosted plan allows one project per organisation.
      // Give the website its own organisation instead (reusing one by that name).
      if (!(err instanceof FlagsmithError) || err.status !== 403) throw err;
      const orgs = await listAll<{ id: number; name: string }>(token, "/api/v1/organisations/");
      let org = orgs.find((o) => o.name === projectName);
      if (!org) {
        org = await flagsmith<{ id: number; name: string }>(token, "/api/v1/organisations/", {
          method: "POST",
          body: { name: projectName },
        });
        organisationCreated = projectName;
      }
      project =
        projects.find((p) => p.organisation === org!.id && p.name === projectName) ??
        (await flagsmith(token, "/api/v1/projects/", { method: "POST", body: { name: projectName, organisation: org.id } }));
    }
  }
  const projectId = project!.id;

  const envs = await listAll<Env>(token, `/api/v1/environments/?project=${projectId}`);
  for (const name of ENVIRONMENTS) {
    if (!envs.some((e) => e.name === name)) {
      envs.push(await flagsmith<Env>(token, "/api/v1/environments/", { method: "POST", body: { name, project: projectId } }));
    }
  }

  const tags = await listAll<Tag>(token, `/api/v1/projects/${projectId}/tags/`);
  const tagId = async (label: string, color: string) => {
    let tag = tags.find((t) => t.label === label);
    if (!tag) {
      tag = await flagsmith<Tag>(token, `/api/v1/projects/${projectId}/tags/`, {
        method: "POST",
        body: { label, color, project: projectId },
      });
      tags.push(tag);
    }
    return tag.id;
  };

  const features = await listAll<Feature>(token, `/api/v1/projects/${projectId}/features/?page_size=100`);
  const created: string[] = [];
  const existing: string[] = [];
  for (const s of switches) {
    if (features.some((f) => f.name === s.key)) {
      existing.push(s.key);
      continue;
    }
    // On by default everywhere: the site keeps working exactly as it does today.
    await flagsmith(token, `/api/v1/projects/${projectId}/features/`, {
      method: "POST",
      body: { name: s.key, description: s.description, default_enabled: true, tags: [await tagId(s.area, s.color)] },
    });
    created.push(s.key);
  }

  return {
    projectId,
    projectName,
    organisationCreated,
    created,
    existing,
    environments: envs.map((e) => ({ name: e.name, apiKey: e.api_key, isProduction: isProductionName(e.name) })),
  };
}
