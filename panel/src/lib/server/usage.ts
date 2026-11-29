// Feature usage, i.e. "is any app actually checking this feature?"
//
// Two sources, best first:
//  1. live  - Flagsmith's own raw evaluation table, read through a read-only
//             database login (USAGE_DATABASE_URL). Updates within seconds.
//  2. daily - Flagsmith's evaluation-data API. No extra setup, but Flagsmith
//             only rolls it up hourly and per day.
// Both are fed by the SDKs' built-in analytics (enableAnalytics: true).

import { Pool } from "pg";
import { config, flagsmith } from "./flagsmith";
import type { FeatureUsage, UsageResponse } from "../types";

const MINUTES = 30;

let pool: Pool | null = null;
function getPool(): Pool | null {
  if (!config.usageDatabaseUrl) return null;
  pool ??= new Pool({ connectionString: config.usageDatabaseUrl, max: 3, idleTimeoutMillis: 30_000 });
  return pool;
}

function empty(): FeatureUsage {
  return {
    lastHour: 0,
    last24h: 0,
    last7d: 0,
    users24h: null,
    lastSeen: null,
    onShareNow: null,
    perMinute: null,
    perDay: null,
  };
}

type SummaryRow = {
  feature_name: string;
  last_hour: number;
  last_24h: number;
  last_7d: number;
  users_24h: number;
  last_seen: Date | null;
  on_now: number;
  known_now: number;
};

async function liveUsage(db: Pool, environmentId: number, names: string[]): Promise<Record<string, FeatureUsage>> {
  const [summary, series] = await Promise.all([
    db.query<SummaryRow>(
      `SELECT feature_name,
              COALESCE(SUM(evaluation_count) FILTER (WHERE created_at > now() - interval '1 hour'), 0)::int    AS last_hour,
              COALESCE(SUM(evaluation_count) FILTER (WHERE created_at > now() - interval '24 hours'), 0)::int  AS last_24h,
              COALESCE(SUM(evaluation_count), 0)::int                                                          AS last_7d,
              COUNT(DISTINCT identity_identifier) FILTER (WHERE created_at > now() - interval '24 hours')::int AS users_24h,
              MAX(created_at)                                                                                   AS last_seen,
              COALESCE(SUM(evaluation_count) FILTER (WHERE enabled_when_evaluated
                         AND created_at > now() - interval '2 minutes'), 0)::int                               AS on_now,
              COALESCE(SUM(evaluation_count) FILTER (WHERE enabled_when_evaluated IS NOT NULL
                         AND created_at > now() - interval '2 minutes'), 0)::int                               AS known_now
         FROM app_analytics_featureevaluationraw
        WHERE environment_id = $1
          AND feature_name = ANY($2)
          AND created_at > now() - interval '7 days'
        GROUP BY feature_name`,
      [environmentId, names],
    ),
    db.query<{ feature_name: string; minutes_ago: number; n: number }>(
      `SELECT feature_name,
              FLOOR(EXTRACT(EPOCH FROM (now() - created_at)) / 60)::int AS minutes_ago,
              SUM(evaluation_count)::int                               AS n
         FROM app_analytics_featureevaluationraw
        WHERE environment_id = $1
          AND feature_name = ANY($2)
          AND created_at > now() - interval '${MINUTES} minutes'
        GROUP BY 1, 2`,
      [environmentId, names],
    ),
  ]);

  const out: Record<string, FeatureUsage> = {};
  for (const name of names) out[name] = { ...empty(), perMinute: new Array(MINUTES).fill(0) };
  for (const row of summary.rows) {
    const u = out[row.feature_name];
    if (!u) continue;
    u.lastHour = row.last_hour;
    u.last24h = row.last_24h;
    u.last7d = row.last_7d;
    u.users24h = row.users_24h > 0 ? row.users_24h : null;
    u.lastSeen = row.last_seen ? row.last_seen.toISOString() : null;
    u.onShareNow = row.known_now > 0 ? row.on_now / row.known_now : null;
  }
  for (const row of series.rows) {
    const u = out[row.feature_name];
    const index = MINUTES - 1 - row.minutes_ago;
    if (u?.perMinute && index >= 0 && index < MINUTES) u.perMinute[index] += row.n;
  }
  return out;
}

async function dailyUsage(
  token: string,
  projectId: number,
  environmentId: number,
  features: { id: number; name: string }[],
): Promise<Record<string, FeatureUsage>> {
  const out: Record<string, FeatureUsage> = {};
  await Promise.all(
    features.map(async (f) => {
      const days = await flagsmith<{ day: string; count: number }[]>(
        token,
        `/api/v1/projects/${projectId}/features/${f.id}/evaluation-data/?environment_id=${environmentId}&period=7`,
      ).catch(() => []);
      const u = empty();
      u.perDay = days.map((d) => ({ day: d.day, count: d.count }));
      u.last7d = days.reduce((sum, d) => sum + d.count, 0);
      const today = new Date().toISOString().slice(0, 10);
      u.last24h = days.filter((d) => d.day >= today).reduce((sum, d) => sum + d.count, 0);
      const lastDay = [...days].reverse().find((d) => d.count > 0);
      u.lastSeen = lastDay ? `${lastDay.day}T12:00:00.000Z` : null;
      out[f.name] = u;
    }),
  );
  return out;
}

export async function getUsage(
  token: string,
  projectId: number,
  environmentId: number,
  features: { id: number; name: string }[],
): Promise<UsageResponse> {
  const db = getPool();
  if (db) {
    try {
      return {
        source: "live",
        generatedAt: new Date().toISOString(),
        features: await liveUsage(
          db,
          environmentId,
          features.map((f) => f.name),
        ),
      };
    } catch (err) {
      console.warn("[usage] live usage unavailable, falling back to Flagsmith's daily data:", (err as Error).message);
    }
  }
  return {
    source: "daily",
    generatedAt: new Date().toISOString(),
    features: await dailyUsage(token, projectId, environmentId, features),
  };
}
