"use client";

import { compact, plural, relativeTime, type UsageStatus } from "@/lib/format";
import type { ActivityEntry, Feature, FeatureUsage, UsageResponse } from "@/lib/types";
import { Switch } from "./Switch";
import { UsageBars } from "./UsageBars";

type Props = {
  feature: Feature;
  usage: FeatureUsage | undefined;
  source: UsageResponse["source"] | undefined;
  status: UsageStatus;
  environmentName: string;
  busy: boolean;
  readOnlyReason: string | null;
  now: number;
  lastChange: ActivityEntry | null;
  onToggle: (next: boolean) => void;
};

const STATUS_STYLE: Record<UsageStatus["kind"], { dot: string; icon: string; chip: string }> = {
  live: { dot: "bg-good", icon: "●", chip: "bg-good-soft text-ink" },
  quiet: { dot: "bg-warning", icon: "◐", chip: "bg-warning-soft text-ink" },
  new: { dot: "bg-muted", icon: "○", chip: "bg-canvas text-ink-soft" },
  unused: { dot: "bg-muted", icon: "○", chip: "bg-canvas text-ink-soft" },
  loading: { dot: "bg-line-strong", icon: "…", chip: "bg-canvas text-muted" },
};

function formatValue(value: Feature["value"]): string | null {
  if (value === null || value === "") return null;
  const text = String(value);
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

export function FeatureCard({
  feature,
  usage,
  source,
  status,
  environmentName,
  busy,
  readOnlyReason,
  now,
  lastChange,
  onToggle,
}: Props) {
  const style = STATUS_STYLE[status.kind];
  const value = formatValue(feature.value);
  const notUsed = status.kind === "unused" || status.kind === "new";

  return (
    <article
      className={[
        "flex flex-col rounded-2xl border bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors",
        feature.enabled ? "border-line" : "border-line",
      ].join(" ")}
    >
      <div className="flex items-start gap-4 p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-[17px] font-semibold leading-snug text-ink">{feature.title}</h3>
          <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
            {feature.description || <span className="italic text-muted">No description yet. Add one in Flagsmith so everyone knows what this does.</span>}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px]">
            {feature.tags.map((tag) => (
              <span key={tag.id} className="inline-flex items-center gap-1.5 rounded-md bg-canvas px-1.5 py-0.5 font-medium text-ink-soft">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: tag.color }} />
                {tag.label}
              </span>
            ))}
            <code className="rounded-md bg-canvas px-1.5 py-0.5 font-mono text-muted" title="Name in the code">
              {feature.name}
            </code>
            {feature.segmentOverrides > 0 && (
              <span
                className="rounded-md bg-warning-soft px-1.5 py-0.5 text-ink"
                title="Some groups of users have their own setting. The switch changes everyone else."
              >
                ⚑ {plural(feature.segmentOverrides, "group rule")}
              </span>
            )}
            {feature.identityOverrides > 0 && (
              <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-ink" title="Some individual users have their own setting.">
                ⚑ {plural(feature.identityOverrides, "user rule")}
              </span>
            )}
            {value && (
              <span className="rounded-md bg-canvas px-1.5 py-0.5 text-muted" title="This feature also carries a setting value">
                value: <span className="font-mono">{value}</span>
              </span>
            )}
          </div>
          {lastChange && now > 0 && (
            <p className="mt-2 text-[12px] text-muted" title={new Date(lastChange.at).toLocaleString()}>
              Turned {lastChange.enabled ? "on" : "off"} by {lastChange.userName} · {relativeTime(lastChange.at, now)}
            </p>
          )}
        </div>
        <div className="flex flex-col items-center gap-1 pt-0.5">
          <Switch
            checked={feature.enabled}
            busy={busy}
            disabled={Boolean(readOnlyReason)}
            onChange={onToggle}
            label={`${feature.title} in ${environmentName}`}
          />
          <span className="text-[12px] text-muted">{busy ? "Saving…" : feature.enabled ? "On for everyone" : "Off for everyone"}</span>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-line px-5 py-3.5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium ${style.chip}`}>
              <span aria-hidden className={`h-2 w-2 rounded-full ${style.dot} ${status.kind === "live" ? "animate-pulse" : ""}`} />
              {status.label}
            </span>
            {status.detail && <span className="text-ink-soft">{status.detail}</span>}
          </div>
          {usage && source === "live" && (usage.users24h || usage.lastSeen) && (
            <div className="text-[12px] text-muted">
              {usage.users24h ? `${plural(usage.users24h, "person", "people")} in 24 h` : null}
              {usage.users24h && usage.lastSeen ? " · " : null}
              {usage.lastSeen ? `last checked ${relativeTime(usage.lastSeen, now)}` : null}
            </div>
          )}
          {usage?.onShareNow !== null && usage?.onShareNow !== undefined && (
            <div className="flex items-center gap-2 text-[12px] text-ink-soft" title="Of the checks in the last 2 minutes, how many saw it ON">
              <span>Right now</span>
              <span className="relative h-2 w-24 overflow-hidden rounded-full bg-off" aria-hidden>
                <span className="absolute inset-y-0 left-0 rounded-full bg-on" style={{ width: `${Math.round(usage.onShareNow * 100)}%` }} />
              </span>
              <span className="tabular-nums">{Math.round(usage.onShareNow * 100)}% see it ON</span>
            </div>
          )}
          {notUsed && (
            <p className="max-w-sm text-[12px] leading-relaxed text-muted">
              {status.kind === "unused"
                ? "No app has asked for this feature in a week. It may be safe to remove: check with a developer."
                : "If it's new, a developer may still be adding it to the app."}
            </p>
          )}
        </div>
        {usage?.perMinute && usage.perMinute.some((v) => v > 0) && (
          <UsageBars
            values={usage.perMinute}
            bucketLabel={(i) => {
              const ago = usage.perMinute!.length - 1 - i;
              return ago === 0 ? "this minute" : `${ago} min ago`;
            }}
            summary={`${compact(usage.perMinute.reduce((a, b) => a + b, 0))} checks in the last 30 minutes`}
            caption="checks per minute, last 30 min"
          />
        )}
        {usage?.perDay && usage.perDay.some((d) => d.count > 0) && (
          <UsageBars
            values={usage.perDay.map((d) => d.count)}
            bucketLabel={(i) => usage.perDay![i].day}
            summary={`${compact(usage.last7d)} checks in the last 7 days`}
            caption="checks per day, last 7 days"
          />
        )}
      </div>
      {readOnlyReason && <p className="border-t border-line px-5 py-2 text-[12px] text-muted">{readOnlyReason}</p>}
    </article>
  );
}
