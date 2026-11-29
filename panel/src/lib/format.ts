import type { FeatureUsage, UsageResponse } from "./types";

export function compact(n: number): string {
  if (n < 1000) return n.toLocaleString("en-US");
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${compact(n)} ${n === 1 ? one : many}`;
}

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export type UsageKind = "live" | "quiet" | "new" | "unused" | "loading";

export type UsageStatus = { kind: UsageKind; label: string; detail: string };

const LIVE_WINDOW_MS = 15 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function usageStatus(
  usage: FeatureUsage | undefined,
  source: UsageResponse["source"] | undefined,
  createdAt: string,
  now = Date.now(),
): UsageStatus {
  if (!usage || !source) return { kind: "loading", label: "Checking usage", detail: "" };
  const lastSeen = usage.lastSeen ? new Date(usage.lastSeen).getTime() : null;

  if (source === "daily") {
    if (usage.last24h > 0) return { kind: "live", label: "Used today", detail: `${plural(usage.last24h, "check")} today` };
    if (lastSeen) return { kind: "quiet", label: "Quiet", detail: `Last used ${relativeTime(usage.lastSeen!, now)}` };
  } else {
    if (lastSeen && now - lastSeen < LIVE_WINDOW_MS) {
      return { kind: "live", label: "In use", detail: `${plural(usage.lastHour, "check")} in the last hour` };
    }
    if (lastSeen) return { kind: "quiet", label: "Quiet", detail: `Last checked ${relativeTime(usage.lastSeen!, now)}` };
  }

  if (now - new Date(createdAt).getTime() < WEEK_MS) {
    return { kind: "new", label: "Not used yet", detail: "No app has checked this feature yet" };
  }
  return { kind: "unused", label: "Not used in 7 days", detail: "No app has checked this feature in a week" };
}
