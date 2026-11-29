// Seeds a fresh self-hosted Flagsmith with the Switchboard demo: an admin
// login and the features of a real website, Bas Real Estate
// (basrealestates.in), a land and property agency in Tirunelveli.
// Development and Production environments, area tags and six plain-English
// features that the site's owner can switch on and off.
//
// Safe to run again: it reuses anything that already exists and never
// overwrites a flag someone has changed.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const API = (process.env.FLAGSMITH_API_URL || "http://localhost:8000").replace(/\/$/, "");
const PUBLIC_API = (process.env.FLAGSMITH_PUBLIC_URL || "http://localhost:8000").replace(/\/$/, "");
const EMAIL = process.env.SWITCHBOARD_ADMIN_EMAIL || "admin@switchboard.local";
const PASSWORD = process.env.SWITCHBOARD_ADMIN_PASSWORD || "bas-demo-2026";
const OUT_DIR = process.env.OUT_DIR || "./.switchboard";

const ORG_NAME = "Bas Real Estate";
const PROJECT_NAME = "basrealestates.in";
const ENVIRONMENTS = ["Development", "Production"];

const TAGS = [
  { label: "Leads", color: "#3E63DD" },
  { label: "Contact", color: "#30A46C" },
  { label: "Listings", color: "#E5484D" },
  { label: "Nursery", color: "#8E4EC6" },
];

// `production` is the starting state in Production. Development starts with everything on.
// The names match src/lib/flags.tsx in the website.
const FEATURES = [
  {
    name: "visitor_popup",
    description: "Asks first-time visitors for their name and phone number after 20 seconds on the site.",
    tag: "Leads",
    production: true,
  },
  {
    name: "inquiry_form",
    description: "The Quick Inquiry form on the home page (buy, sell or other).",
    tag: "Leads",
    production: true,
  },
  {
    name: "newsletter_signup",
    description: "The “Stay connected with us” newsletter box at the bottom of every page.",
    tag: "Leads",
    production: true,
  },
  {
    name: "whatsapp_button",
    description: "The green WhatsApp button in the corner, so buyers can message us directly.",
    tag: "Contact",
    production: true,
  },
  {
    name: "show_prices",
    description: "Shows land prices on listings. Turn off to show “Call for price” instead.",
    tag: "Listings",
    production: true,
  },
  {
    // Built in the site but not launched yet (the code is still commented out),
    // so Switchboard shows it as "Not used yet".
    name: "nursery_section",
    description: "The Premium Nursery plants section on the home page. Built, not launched yet.",
    tag: "Nursery",
    production: false,
  },
];

const log = (...args) => console.log("[seed]", ...args);

async function request(method, path, { token, body, allow = [] } = {}) {
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (token) headers.Authorization = `Token ${token}`;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok && !allow.includes(res.status)) {
    throw new Error(`${method} ${path} -> ${res.status}: ${typeof data === "string" ? data : JSON.stringify(data)}`);
  }
  return { status: res.status, data };
}

const results = (data) => (Array.isArray(data) ? data : data?.results ?? []);

async function waitForFlagsmith() {
  for (let attempt = 1; attempt <= 120; attempt++) {
    try {
      const res = await fetch(`${API}/health/liveness/`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    if (attempt % 10 === 0) log(`waiting for Flagsmith at ${API} ...`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Flagsmith did not come up at ${API}`);
}

async function getToken() {
  const { data: version } = await request("GET", "/version/");
  if (!version?.self_hosted_data?.has_users) {
    log(`creating the first admin user ${EMAIL}`);
    const { data } = await request("POST", "/api/v1/auth/users/", {
      body: {
        email: EMAIL,
        password: PASSWORD,
        re_password: PASSWORD,
        first_name: "Demo",
        last_name: "Admin",
        superuser: true,
      },
    });
    return data.key;
  }
  const { status, data } = await request("POST", "/api/v1/auth/login/", {
    body: { email: EMAIL, password: PASSWORD },
    allow: [400, 401, 403],
  });
  if (status !== 200 || !data?.key) {
    log(`this Flagsmith already has users and ${EMAIL} could not log in; leaving it untouched.`);
    return null;
  }
  return data.key;
}

async function findOrCreate(listPath, createPath, match, body, token, label) {
  const { data } = await request("GET", listPath, { token });
  const existing = results(data).find(match);
  if (existing) return { item: existing, created: false };
  const { data: created } = await request("POST", createPath, { token, body });
  log(`created ${label}`);
  return { item: created, created: true };
}

async function main() {
  await waitForFlagsmith();
  const token = await getToken();
  if (!token) return;

  const { item: org } = await findOrCreate(
    "/api/v1/organisations/",
    "/api/v1/organisations/",
    (o) => o.name === ORG_NAME,
    { name: ORG_NAME },
    token,
    `organisation "${ORG_NAME}"`,
  );

  if (process.env.SEED_DEMO_PROJECT === "false") {
    log("done. SEED_DEMO_PROJECT=false: no demo project; add a website from Switchboard (Add website).");
    log(`Switchboard login: ${EMAIL} / ${PASSWORD === "bas-demo-2026" ? "bas-demo-2026 (default, change it)" : "(the password you set)"}`);
    return;
  }

  const { item: project } = await findOrCreate(
    `/api/v1/projects/?organisation=${org.id}`,
    "/api/v1/projects/",
    (p) => p.name === PROJECT_NAME,
    { name: PROJECT_NAME, organisation: org.id },
    token,
    `project "${PROJECT_NAME}"`,
  );

  const environments = {};
  for (const name of ENVIRONMENTS) {
    const { item } = await findOrCreate(
      `/api/v1/environments/?project=${project.id}`,
      "/api/v1/environments/",
      (e) => e.name === name,
      { name, project: project.id },
      token,
      `environment "${name}"`,
    );
    environments[name] = item;
  }

  const tagIds = {};
  for (const tag of TAGS) {
    const { item } = await findOrCreate(
      `/api/v1/projects/${project.id}/tags/`,
      `/api/v1/projects/${project.id}/tags/`,
      (t) => t.label === tag.label,
      { label: tag.label, color: tag.color, project: project.id },
      token,
      `tag "${tag.label}"`,
    );
    tagIds[tag.label] = item.id;
  }

  const production = environments.Production;
  for (const feature of FEATURES) {
    const { item, created } = await findOrCreate(
      `/api/v1/projects/${project.id}/features/?search=${encodeURIComponent(feature.name)}&page_size=100`,
      `/api/v1/projects/${project.id}/features/`,
      (f) => f.name === feature.name,
      {
        name: feature.name,
        description: feature.description,
        default_enabled: true,
        tags: [tagIds[feature.tag]],
      },
      token,
      `feature "${feature.name}"`,
    );
    if (!created) continue;

    // New features start on everywhere; set the Production starting state.
    const { data } = await request(
      "GET",
      `/api/v1/environments/${production.api_key}/featurestates/?feature=${item.id}`,
      { token },
    );
    const state = results(data).find((s) => !s.feature_segment && !s.identity);
    if (state && state.enabled !== feature.production) {
      await request("PATCH", `/api/v1/environments/${production.api_key}/featurestates/${state.id}/`, {
        token,
        body: { enabled: feature.production },
      });
    }
  }

  const runtime = {
    api: `${PUBLIC_API}/api/v1/`,
    environments: Object.fromEntries(
      Object.entries(environments).map(([name, env]) => [name.toLowerCase(), env.api_key]),
    ),
  };
  // Read by the traffic simulator (and handy for wiring a website to this Flagsmith).
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(join(OUT_DIR, "config.json"), JSON.stringify(runtime, null, 2));

  log("done.");
  log(`Switchboard login: ${EMAIL} / ${PASSWORD === "bas-demo-2026" ? "bas-demo-2026 (default, change it)" : "(the password you set)"}`);
  log(`Environment keys: ${Object.entries(runtime.environments).map(([k, v]) => `${k}=${v}`).join(", ")}`);
  log(`Website .env: NEXT_PUBLIC_FLAGSMITH_API_URL=${runtime.api} NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY=${runtime.environments.production}`);
}

main().catch((err) => {
  console.error("[seed] failed:", err.message);
  process.exit(1);
});
