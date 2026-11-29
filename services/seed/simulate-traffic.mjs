// Simulates visitors browsing the Bas Real Estate website, so Switchboard has live usage to show.
//
// Each simulated visitor fetches their flags from Flagsmith (like the JS SDK does)
// and reports which features the shop checked, through Flagsmith's own
// analytics endpoint. Nothing is written anywhere except Flagsmith.
//
//   docker compose --profile demo run --rm traffic
//   node services/seed/simulate-traffic.mjs --env production --rate 3 --minutes 10

import { readFile } from "node:fs/promises";
import { join } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith("--")) pairs.push([arg.slice(2), all[i + 1]?.startsWith("--") ? "true" : all[i + 1]]);
    return pairs;
  }, []),
);

const API = (process.env.FLAGSMITH_API_URL || args.api || "http://localhost:8000").replace(/\/$/, "");
const ENV_NAME = (args.env || process.env.TRAFFIC_ENV || "production").toLowerCase();
const RATE = Number(args.rate || process.env.TRAFFIC_RATE || 3); // visitors per second
const MINUTES = Number(args.minutes || process.env.TRAFFIC_MINUTES || 0); // 0 = until stopped
const OUT_DIR = process.env.OUT_DIR || "./.switchboard";

// The features the website's code actually checks. nursery_section is left out on purpose:
// it is built but not launched, so Switchboard shows it as unused.
const USED_FEATURES = ["visitor_popup", "inquiry_form", "newsletter_signup", "whatsapp_button", "show_prices"];
const VISITOR_POOL = 400;

async function environmentKey() {
  if (args.key || process.env.TRAFFIC_ENV_KEY) return args.key || process.env.TRAFFIC_ENV_KEY;
  const config = JSON.parse(await readFile(join(OUT_DIR, "config.json"), "utf8"));
  const key = config.environments?.[ENV_NAME];
  if (!key) throw new Error(`no "${ENV_NAME}" environment key in ${OUT_DIR}/config.json`);
  return key;
}

async function main() {
  const key = await environmentKey();
  const headers = { "X-Environment-Key": key, "Content-Type": "application/json" };
  const pending = new Map(); // "feature|visitor|enabled" -> count
  let visits = 0;

  async function visit() {
    const visitor = `visitor-${1 + Math.floor(Math.random() * VISITOR_POOL)}`;
    const res = await fetch(`${API}/api/v1/identities/?identifier=${visitor}`, { headers });
    if (!res.ok) throw new Error(`flags request failed: ${res.status}`);
    const { flags } = await res.json();
    for (const flag of flags) {
      const name = flag.feature.name;
      if (!USED_FEATURES.includes(name)) continue;
      // Not every page checks every feature: only some visits reach the home page
      // inquiry form or a listing with a price.
      if (name === "inquiry_form" && Math.random() < 0.5) continue;
      if (name === "show_prices" && Math.random() < 0.3) continue;
      const k = `${name}|${visitor}|${flag.enabled}`;
      pending.set(k, (pending.get(k) || 0) + 1);
    }
    visits++;
  }

  async function flush() {
    if (pending.size === 0) return;
    const evaluations = [...pending.entries()].map(([k, count]) => {
      const [feature_name, identity_identifier, enabled] = k.split("|");
      return { feature_name, identity_identifier, enabled_when_evaluated: enabled === "true", count };
    });
    pending.clear();
    const res = await fetch(`${API}/api/v2/analytics/flags/`, {
      method: "POST",
      headers,
      body: JSON.stringify({ evaluations }),
    });
    if (!res.ok) console.error(`[traffic] analytics post failed: ${res.status} ${await res.text()}`);
  }

  console.log(`[traffic] ${RATE} visitors/second on "${ENV_NAME}" at ${API}${MINUTES ? ` for ${MINUTES} min` : ""}. Ctrl+C to stop.`);
  const stopAt = MINUTES ? Date.now() + MINUTES * 60_000 : Infinity;
  const visitTimer = setInterval(() => {
    for (let i = 0; i < RATE; i++) visit().catch((e) => console.error("[traffic]", e.message));
  }, 1000);
  const flushTimer = setInterval(() => flush().catch((e) => console.error("[traffic]", e.message)), 3000);
  const statusTimer = setInterval(() => console.log(`[traffic] ${visits} visits so far`), 15000);

  const stop = async () => {
    clearInterval(visitTimer);
    clearInterval(flushTimer);
    clearInterval(statusTimer);
    await flush().catch(() => {});
    console.log(`[traffic] stopped after ${visits} visits`);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  if (Number.isFinite(stopAt)) setTimeout(stop, stopAt - Date.now());
}

main().catch((err) => {
  console.error("[traffic] failed:", err.message);
  process.exit(1);
});
