"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { compact, plural, relativeTime, usageStatus } from "@/lib/format";
import type { ActivityEntry, Feature, FeaturesResponse, UsageResponse, Workspace } from "@/lib/types";
import { ConfirmDialog } from "./ConfirmDialog";
import { FeatureCard } from "./FeatureCard";
import { Logo } from "./Logo";

type Toast = { id: number; kind: "success" | "error"; text: string; undo?: { feature: Feature; enabled: boolean } };
type Filter = "all" | "on" | "off" | "unused";

const ENV_STORAGE = "switchboard:env";
const FEATURES_EVERY_MS = 10_000;
const USAGE_EVERY_MS = 5_000;

class SignedOut extends Error {}

export function Dashboard() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [envKey, setEnvKey] = useState<string | null>(null);
  const [dataState, setData] = useState<FeaturesResponse | null>(null);
  const [usageState, setUsage] = useState<{ env: string; value: UsageResponse } | null>(null);
  const [activityState, setActivity] = useState<{ env: string; entries: ActivityEntry[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<{ feature: Feature; next: boolean } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [area, setArea] = useState<string>("");
  // Set from data callbacks (not during render) so the static shell prerenders cleanly.
  const [now, setNow] = useState(0);
  const envRef = useRef<string | null>(null);
  const toastId = useRef(0);
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const api = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        throw new SignedOut();
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      return body as T;
    },
    [router],
  );

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = ++toastId.current;
    setToasts((all) => [...all.slice(-2), { ...toast, id }]);
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), toast.undo ? 8000 : 6000);
  }, []);

  // 1. Who am I, and what can I see?
  useEffect(() => {
    api<Workspace>("/api/workspace")
      .then((ws) => {
        setWorkspace(ws);
        const saved = localStorage.getItem(ENV_STORAGE);
        const all = ws.projects.flatMap((p) => p.environments.map((e) => ({ project: p, env: e })));
        const pick =
          all.find((x) => x.env.apiKey === saved) ??
          all.find((x) => x.env.isProduction) ??
          all[0];
        if (pick) {
          setProjectId(pick.project.id);
          setEnvKey(pick.env.apiKey);
        }
      })
      .catch((err) => {
        if (!(err instanceof SignedOut)) setLoadError(err.message);
      });
  }, [api]);

  // 2. Features and usage for the chosen environment, refreshed while the tab is visible.
  const loadFeatures = useCallback(async () => {
    const key = envRef.current;
    if (!key) return;
    try {
      const next = await api<FeaturesResponse>(`/api/features?env=${encodeURIComponent(key)}`);
      if (envRef.current === key) {
        setData((prev) => {
          if (!prev || prev.environment.apiKey !== key) return next;
          // Keep features that are mid-save as the user just set them.
          return { ...next, features: next.features.map((f) => prev.features.find((p) => p.id === f.id && busyRef.current.has(f.id)) ?? f) };
        });
        setLoadError(null);
        setNow(Date.now());
      }
    } catch (err) {
      if (!(err instanceof SignedOut) && envRef.current === key) setLoadError((err as Error).message);
    }
  }, [api]);

  const loadUsage = useCallback(async () => {
    const key = envRef.current;
    if (!key) return;
    try {
      const next = await api<UsageResponse>(`/api/usage?env=${encodeURIComponent(key)}`);
      if (envRef.current === key) {
        setUsage({ env: key, value: next });
        setNow(Date.now());
      }
    } catch {
      // Usage is a nice-to-have; the switches keep working without it.
    }
  }, [api]);

  const loadActivity = useCallback(async () => {
    const key = envRef.current;
    if (!key) return;
    try {
      const next = await api<{ entries: ActivityEntry[] }>(`/api/activity?env=${encodeURIComponent(key)}`);
      if (envRef.current === key) setActivity({ env: key, entries: next.entries });
    } catch {
      // History is a nice-to-have too.
    }
  }, [api]);

  useEffect(() => {
    envRef.current = envKey;
    if (!envKey) return;
    localStorage.setItem(ENV_STORAGE, envKey);
    loadFeatures();
    loadUsage();
    loadActivity();
    const tick = (fn: () => void) => () => document.visibilityState === "visible" && fn();
    const f = setInterval(
      tick(() => {
        loadFeatures();
        loadActivity();
      }),
      FEATURES_EVERY_MS,
    );
    const u = setInterval(tick(loadUsage), USAGE_EVERY_MS);
    const n = setInterval(() => setNow(Date.now()), USAGE_EVERY_MS);
    return () => {
      clearInterval(f);
      clearInterval(u);
      clearInterval(n);
    };
  }, [envKey, loadFeatures, loadUsage, loadActivity]);

  // Only ever show data for the environment that is selected right now.
  const data = dataState?.environment.apiKey === envKey ? dataState : null;
  const usage = usageState?.env === envKey ? usageState.value : null;
  const activity = useMemo(() => (activityState?.env === envKey ? activityState.entries : []), [activityState, envKey]);
  const lastChangeByFeature = useMemo(() => {
    const map = new Map<number, ActivityEntry>();
    for (const entry of activity) if (!map.has(entry.featureId)) map.set(entry.featureId, entry);
    return map;
  }, [activity]);
  const project = workspace?.projects.find((p) => p.id === projectId) ?? null;
  const environment = data?.environment ?? project?.environments.find((e) => e.apiKey === envKey) ?? null;

  const readOnlyReason = data?.environment.needsChangeRequests
    ? `${data.environment.name} needs approved change requests in Flagsmith. Switchboard won't skip that review: make the change in Flagsmith.`
    : data?.environment.usesVersioning
      ? `${data.environment.name} uses feature versioning. Make changes in Flagsmith for now.`
      : null;

  // 3. Turning a feature on or off.
  const applyToggle = useCallback(
    async (feature: Feature, next: boolean, isUndo = false) => {
      const key = envRef.current;
      if (!key || !data) return;
      const envName = data.environment.name;
      const setEnabled = (enabled: boolean) =>
        setData((prev) =>
          prev && prev.environment.apiKey === key
            ? { ...prev, features: prev.features.map((f) => (f.id === feature.id ? { ...f, enabled } : f)) }
            : prev,
        );
      setBusy((s) => new Set(s).add(feature.id));
      setEnabled(next);
      try {
        await api("/api/features/toggle", {
          method: "POST",
          body: JSON.stringify({ env: key, featureStateId: feature.featureStateId, enabled: next, undo: isUndo }),
        });
        loadActivity();
        pushToast({
          kind: "success",
          text: `${feature.title} is now ${next ? "ON" : "OFF"} in ${envName}.${isUndo ? " Change undone." : ""}`,
          undo: isUndo ? undefined : { feature, enabled: !next },
        });
      } catch (err) {
        setEnabled(!next);
        if (!(err instanceof SignedOut)) pushToast({ kind: "error", text: `Couldn't change ${feature.title}: ${(err as Error).message}` });
      } finally {
        setBusy((s) => {
          const copy = new Set(s);
          copy.delete(feature.id);
          return copy;
        });
      }
    },
    [api, data, pushToast, loadActivity],
  );

  const requestToggle = (feature: Feature, next: boolean) => {
    if (data?.environment.isProduction) setConfirm({ feature, next });
    else applyToggle(feature, next);
  };

  // 4. What to show.
  const rows = useMemo(() => {
    if (!data) return [];
    return data.features.map((f) => ({
      feature: f,
      usage: usage?.features[f.name],
      status: usageStatus(usage?.features[f.name], usage?.source, f.createdAt, now),
    }));
  }, [data, usage, now]);

  const stats = useMemo(
    () => ({
      total: rows.length,
      on: rows.filter((r) => r.feature.enabled).length,
      live: rows.filter((r) => r.status.kind === "live").length,
      unused: rows.filter((r) => r.status.kind === "unused" || r.status.kind === "new").length,
      checksHour: rows.reduce((sum, r) => sum + (r.usage?.lastHour ?? 0), 0),
    }),
    [rows],
  );

  const areas = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) for (const t of r.feature.tags) map.set(t.label, t.color);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [rows]);

  // One balanced grid, ordered by area then name; each card shows its area.
  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (filter === "on" && !r.feature.enabled) return false;
        if (filter === "off" && r.feature.enabled) return false;
        if (filter === "unused" && !(r.status.kind === "unused" || r.status.kind === "new")) return false;
        if (area && !r.feature.tags.some((t) => t.label === area)) return false;
        if (!q) return true;
        return [r.feature.title, r.feature.name, r.feature.description, ...r.feature.tags.map((t) => t.label)]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const areaA = a.feature.tags[0]?.label ?? "~";
        const areaB = b.feature.tags[0]?.label ?? "~";
        return areaA.localeCompare(areaB) || a.feature.title.localeCompare(b.feature.title);
      });
  }, [rows, query, filter, area]);

  async function signOut() {
    await fetch("/api/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  const confirmUsage = confirm ? usage?.features[confirm.feature.name] : undefined;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[17px] font-semibold tracking-tight">Switchboard</span>
          </div>

          {workspace && workspace.projects.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="sr-only" htmlFor="project">
                Project
              </label>
              <select
                id="project"
                value={projectId ?? ""}
                onChange={(e) => {
                  const p = workspace.projects.find((x) => x.id === Number(e.target.value));
                  if (!p) return;
                  setProjectId(p.id);
                  setEnvKey((p.environments.find((x) => x.isProduction) ?? p.environments[0])?.apiKey ?? null);
                }}
                className="rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-medium"
              >
                {workspace.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.organisationName && p.organisationName !== p.name ? `${p.organisationName} · ` : ""}
                    {p.name}
                  </option>
                ))}
              </select>

              <div role="tablist" aria-label="Environment" className="inline-flex rounded-lg border border-line-strong bg-canvas p-0.5">
                {project?.environments.map((e) => (
                  <button
                    key={e.apiKey}
                    role="tab"
                    aria-selected={e.apiKey === envKey}
                    onClick={() => setEnvKey(e.apiKey)}
                    className={[
                      "flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors",
                      e.apiKey === envKey ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                    ].join(" ")}
                  >
                    {e.isProduction && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-danger" />}
                    {e.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="ml-auto flex items-center gap-4 text-sm">
            <Link
              href="/websites/new"
              className="rounded-lg bg-ink px-3 py-1.5 font-semibold text-white hover:bg-ink/90"
            >
              + Add website
            </Link>
            {workspace && (
              <a
                href={workspace.flagsmithUrl}
                target="_blank"
                rel="noreferrer"
                className="text-muted hover:text-ink"
                title="Segments, user rules and everything else live in Flagsmith"
              >
                Open Flagsmith ↗
              </a>
            )}
            {workspace && <span className="hidden text-ink-soft sm:inline">{workspace.user.name}</span>}
            <button onClick={signOut} className="rounded-lg border border-line-strong px-3 py-1.5 font-medium hover:bg-canvas">
              Sign out
            </button>
          </div>
        </div>
      </header>

      {environment?.isProduction && (
        <div className="border-b border-danger/20 bg-danger-soft">
          <p className="mx-auto max-w-6xl px-5 py-2 text-sm text-ink">
            <strong className="font-semibold">You&apos;re in {environment.name}.</strong> Changes reach real customers within
            seconds, so Switchboard asks before each one, and you can undo right after.
          </p>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-5 py-6">
        {loadError && (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm">
            <span>{loadError}</span>
            <button
              onClick={() => window.location.reload()}
              className="shrink-0 rounded-lg border border-danger/30 bg-surface px-3 py-1.5 font-medium hover:bg-canvas"
            >
              Try again
            </button>
          </div>
        )}

        {workspace && workspace.projects.length === 0 && (
          <EmptyState
            title="No websites yet"
            body="Add a website: give Switchboard its address and code, and it finds what can be switched on and off."
            action={{ href: "/websites/new", label: "+ Add your first website" }}
          />
        )}

        {!data && !loadError && workspace?.projects.length !== 0 && <LoadingGrid />}

        {data && (
          <>
            <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile label="Features" value={compact(stats.total)} note={`in ${data.environment.name}`} />
              <StatTile label="Switched on" value={`${stats.on} of ${stats.total}`} note="for everyone" />
              <StatTile
                label="In use now"
                value={usage ? compact(stats.live) : "…"}
                note={usage ? `${plural(stats.checksHour, "check")} in the last hour` : "reading usage"}
              />
              <StatTile
                label="Not used"
                value={usage ? compact(stats.unused) : "…"}
                note="no app checked them this week"
                onClick={stats.unused > 0 ? () => setFilter("unused") : undefined}
              />
            </section>

            <section className="mt-6 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search features"
                aria-label="Search features"
                className="w-full max-w-xs rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm placeholder:text-muted"
              />
              <div role="radiogroup" aria-label="Show" className="inline-flex rounded-lg border border-line-strong bg-surface p-0.5 text-sm">
                {(
                  [
                    ["all", "All"],
                    ["on", "On"],
                    ["off", "Off"],
                    ["unused", "Not used"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={filter === value}
                    onClick={() => setFilter(value)}
                    className={[
                      "rounded-md px-3 py-1 font-medium",
                      filter === value ? "bg-ink text-white" : "text-muted hover:text-ink",
                    ].join(" ")}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {areas.length > 1 && (
                <select
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  aria-label="Area"
                  className="rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-medium"
                >
                  <option value="">All areas</option>
                  {areas.map(([label]) => (
                    <option key={label} value={label}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
              <span className="ml-auto text-[12px] text-muted" title="Where the usage numbers come from">
                {usage?.source === "live"
                  ? "Usage: live from Flagsmith, updates every few seconds"
                  : usage?.source === "daily"
                    ? "Usage: daily totals from Flagsmith (updated hourly)"
                    : null}
              </span>
            </section>

            {visibleRows.length === 0 && (
              <EmptyState
                title={data.features.length === 0 ? "No features yet" : "Nothing matches"}
                body={
                  data.features.length === 0
                    ? "When a developer adds a feature flag in Flagsmith, it shows up here as a switch."
                    : "Try another search or filter."
                }
              />
            )}

            {visibleRows.length > 0 && (
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                {visibleRows.map(({ feature, usage: u, status }) => (
                  <FeatureCard
                    key={feature.id}
                    feature={feature}
                    usage={u}
                    source={usage?.source}
                    status={status}
                    environmentName={data.environment.name}
                    busy={busy.has(feature.id)}
                    readOnlyReason={readOnlyReason}
                    now={now}
                    lastChange={lastChangeByFeature.get(feature.id) ?? null}
                    onToggle={(next) => requestToggle(feature, next)}
                  />
                ))}
              </div>
            )}

            <section className="mt-10" aria-label="Recent changes">
              <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-ink-soft">
                Recent changes in {data.environment.name}
              </h2>
              {activity.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-4 text-sm text-muted">
                  Nothing changed through Switchboard here yet. Every switch you flip is listed here with who did it and when.
                </p>
              ) : (
                <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
                  {activity.slice(0, 8).map((entry) => (
                    <li key={`${entry.at}-${entry.featureId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                      <span
                        className={[
                          "rounded-md px-1.5 py-0.5 text-[12px] font-semibold",
                          entry.enabled ? "bg-good-soft text-on" : "bg-off text-ink-soft",
                        ].join(" ")}
                      >
                        {entry.enabled ? "ON" : "OFF"}
                      </span>
                      <span>
                        <strong className="font-semibold">{entry.userName}</strong> turned {entry.enabled ? "on" : "off"}{" "}
                        <strong className="font-semibold">{entry.featureTitle}</strong>
                        {entry.undo ? " (undo)" : ""}
                      </span>
                      <span className="ml-auto text-[12px] text-muted" title={new Date(entry.at).toLocaleString()}>
                        {now ? relativeTime(entry.at, now) : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-2 text-[12px] text-muted">
                Only changes made through Switchboard are listed. Changes made directly in Flagsmith show up as the switch moving.
              </p>
            </section>
          </>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm ? `Turn ${confirm.next ? "on" : "off"} ${confirm.feature.title} in ${environment?.name}?` : ""}
        confirmLabel={confirm ? `Turn ${confirm.next ? "on" : "off"}` : ""}
        danger={Boolean(confirm && !confirm.next)}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) applyToggle(confirm.feature, confirm.next);
          setConfirm(null);
        }}
      >
        {confirm && (
          <>
            <p>
              Everyone in {environment?.name} will {confirm.next ? "start" : "stop"} seeing{" "}
              <strong>{confirm.feature.title}</strong> within a few seconds.
            </p>
            {confirm.feature.description && <p className="text-muted">{confirm.feature.description}</p>}
            {confirmUsage && confirmUsage.lastHour > 0 && (
              <p>
                Apps checked it <strong>{plural(confirmUsage.lastHour, "time")}</strong> in the last hour
                {confirmUsage.users24h ? `, for ${plural(confirmUsage.users24h, "person", "people")} today` : ""}.
              </p>
            )}
            {confirm.feature.segmentOverrides + confirm.feature.identityOverrides > 0 && (
              <p>
                ⚑ Some groups or users have their own setting for this feature. They keep it; this switch changes everyone
                else.
              </p>
            )}
          </>
        )}
      </ConfirmDialog>

      <div aria-live="polite" className="fixed inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={[
              "flex max-w-lg items-center gap-4 rounded-xl px-4 py-3 text-sm shadow-lg",
              t.kind === "success" ? "bg-ink text-white" : "bg-danger text-white",
            ].join(" ")}
          >
            <span>{t.text}</span>
            {t.undo && (
              <button
                onClick={() => {
                  setToasts((all) => all.filter((x) => x.id !== t.id));
                  applyToggle(t.undo!.feature, t.undo!.enabled, true);
                }}
                className="shrink-0 rounded-md bg-white/15 px-2.5 py-1 font-semibold hover:bg-white/25"
              >
                Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StatTile({ label, value, note, onClick }: { label: string; value: string; note: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={[
        "rounded-2xl border border-line bg-surface px-4 py-3.5 text-left",
        onClick ? "cursor-pointer hover:border-line-strong" : "",
      ].join(" ")}
    >
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      <div className="mt-0.5 text-[12px] text-ink-soft">{note}</div>
    </Tag>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: { href: string; label: string } }) {
  return (
    <div className="mt-8 rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>
      {action && (
        <Link href={action.href} className="mt-4 inline-block rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white">
          {action.label}
        </Link>
      )}
    </div>
  );
}

function LoadingGrid() {
  return (
    <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading features">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-44 animate-pulse rounded-2xl border border-line bg-surface" />
      ))}
    </div>
  );
}
