import { flagsmith, humanize, isProductionName, listAll } from "./flagsmith";
import type { Feature, FeaturesResponse, Tag } from "../types";

type RawEnvironment = {
  id: number;
  name: string;
  api_key: string;
  project: number;
  use_v2_feature_versioning?: boolean;
  minimum_change_request_approvals?: number | null;
};

type RawFeature = {
  id: number;
  name: string;
  description: string | null;
  tags: number[];
  type: string;
  is_archived: boolean;
  created_date: string;
  owners?: { first_name: string; last_name: string; email: string }[];
  environment_feature_state: {
    id: number;
    enabled: boolean;
    feature_state_value: string | number | boolean | null;
  } | null;
  num_segment_overrides: number | null;
  num_identity_overrides: number | null;
};

type RawTag = { id: number; label: string; color: string };

export async function getEnvironment(token: string, apiKey: string) {
  const env = await flagsmith<RawEnvironment>(token, `/api/v1/environments/${encodeURIComponent(apiKey)}/`);
  return {
    id: env.id,
    name: env.name,
    apiKey: env.api_key,
    projectId: env.project,
    isProduction: isProductionName(env.name),
    needsChangeRequests: (env.minimum_change_request_approvals ?? 0) > 0,
    usesVersioning: Boolean(env.use_v2_feature_versioning),
  };
}

export async function getFeatures(token: string, apiKey: string): Promise<FeaturesResponse> {
  const env = await getEnvironment(token, apiKey);
  const [rawFeatures, rawTags] = await Promise.all([
    listAll<RawFeature>(token, `/api/v1/projects/${env.projectId}/features/?environment=${env.id}&page_size=100`),
    listAll<RawTag>(token, `/api/v1/projects/${env.projectId}/tags/`),
  ]);
  const tags = new Map<number, Tag>(rawTags.map((t) => [t.id, { id: t.id, label: t.label, color: t.color }]));

  const features: Feature[] = rawFeatures
    .filter((f) => !f.is_archived && f.environment_feature_state)
    .map((f) => ({
      id: f.id,
      name: f.name,
      title: humanize(f.name),
      description: f.description?.trim() ?? "",
      tags: f.tags.map((id) => tags.get(id)).filter((t): t is Tag => Boolean(t)),
      enabled: f.environment_feature_state!.enabled,
      featureStateId: f.environment_feature_state!.id,
      value: f.environment_feature_state!.feature_state_value ?? null,
      segmentOverrides: f.num_segment_overrides ?? 0,
      identityOverrides: f.num_identity_overrides ?? 0,
      owners: (f.owners ?? []).map((o) => `${o.first_name} ${o.last_name}`.trim() || o.email),
      createdAt: f.created_date,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

  const { projectId, ...environment } = env;
  return { environment, projectId, features };
}
