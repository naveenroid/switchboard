# Switchboard

**A feature control room for self-hosted Flagsmith.** Big on/off switches for the people who run the product, and a live answer to "is anyone actually using this feature?"

Built for **Toggle Wars: The Flagsmith Experimentation Hackathon**, entered in Track 03 (Build on Open Source Flagsmith) and Track 02 (AI Agents and Feature Flags).

**Demo video (2:41):** https://youtu.be/s24rNHT9_AE · **Repository:** https://github.com/naveenroid/switchboard · **Guide and test report:** [docs/Switchboard-Guide-and-Test-Report.pdf](docs/Switchboard-Guide-and-Test-Report.pdf)

### Track 03 at a glance

| What the judges look for | In Switchboard |
|---|---|
| Self-hosted Flagsmith | One `docker compose up` runs open-source Flagsmith 2.295 (API, task processor, Postgres) next to Switchboard. |
| Integrations and plugins | Add any website: Switchboard reads its code, creates the flags in Flagsmith, and opens the pull request (or patch) that connects it, using a 2 KB runtime that works with any framework. |
| Developer tools | Live per-minute usage straight from Flagsmith's analytics tables, a change history the free plan lacks, and environment-aware safety (confirm, Undo, read-only when change requests are on). |
| Easy for others to reuse | MIT licence, one command to run, no fork of Flagsmith, works against any self-hosted Flagsmith you already have. |

### Track 02 at a glance

Switchboard is a tool that does a Flagsmith job for you: it connects an existing website to feature flags. It doesn't use an AI model. The code analysis is deterministic (pattern detectors with scoring, checked against the live site), so the same code always gives the same suggestions and nothing is made up.

| What the judges look for | In Switchboard |
|---|---|
| Flagsmith CLI, API or MCP server | The Flagsmith REST API: the Admin API creates the project, environments, flags and tags, and the flags API feeds the website. |
| Saves real time | On basrealestates.in it read 79 files in about a second and found 11 switchable parts. One click created the project, 2 environments and 5 flags, and one pull request wired 7 elements across 7 files. |
| A human approves changes | A person picks which switches to create, a developer reviews and merges the pull request, and Production switches need a plain-words confirm. Environments that require change requests stay read-only. |
| Clear output | Each suggestion shows the exact element and `file:line`, the pull request lists every switch and file, and every flip is recorded with who made it and when. |

![Switchboard dashboard](docs/screenshots/dashboard.jpg)

## The problem

Flagsmith's dashboard is built for engineers: segments, identities, multivariate values, JSON, environments, change requests. That's the right tool for whoever writes the code. But the people who decide **when** a feature goes live are often a product manager, a support lead, or someone in ops. They need three things, and they need them to be obvious:

1. **Turn a feature on or off safely**, in plain language, without fear of breaking something.
2. **See what's actually live**: which features real users are hitting right now, and which ones nobody uses any more.
3. **Know who changed what**, so a surprise on Monday morning has an answer.

Running Flagsmith yourself makes two of these harder. Flag usage numbers are rolled up hourly and per day, so "is it being used right now?" has no answer. And the audit log isn't visible on every plan, so the free self-hosted edition can't tell you who flipped a flag.

Switchboard is the tool I wished I had while setting Flagsmith up for a team like that.

### Built on a real website

Switchboard runs a real business site: [basrealestates.in](https://www.basrealestates.in), a land and property agency in Tirunelveli. Its owner has 40 years in real estate and no reason to learn a developer tool. These are the switches he actually wants:

| Switch | What it does on the site |
|---|---|
| Visitor popup | Asks first-time visitors for their name and phone number after 20 seconds |
| Home inquiry form | The Quick Inquiry form on the home page |
| Newsletter signup | The "Stay connected with us" box at the bottom of every page |
| WhatsApp button | The green WhatsApp button in the corner |
| Show prices | Land prices on listings, or "Call for price" instead |
| Nursery section | A plants section that's built but not launched, so Switchboard shows it as "Not used yet" |

Switchboard found these parts in the site's own code and connected them with one generated change (see [Add a website](#add-a-website)). Developers who prefer hooks can use the `useFlag()` helper in [examples/nextjs](examples/nextjs) instead. Every flag defaults to the site's current behavior, so nothing changes until someone flips a switch.

## What it does

| | |
|---|---|
| **Add any website** | Give Switchboard a website's address and its code (a ZIP or a public GitHub repo). It reads the code (never runs it), finds what can be switched (WhatsApp buttons, inquiry forms, newsletters, popups, prices, testimonials, maps, banners, cookie notices and more), shows the exact element each one controls, creates the switches in Flagsmith, and opens a pull request on the website's GitHub repo that connects the site (or gives the same change as a patch). |
| **One switch per feature** | Every flag in an environment becomes a card: a plain-English title (`whatsapp_button` becomes "WhatsApp button"), its description, its area (from Flagsmith tags) and a big ON/OFF switch. |
| **Safe by default in Production** | Environments named like production get a red marker and a banner. Every change asks first, and the dialog says what will happen in human terms: who stops seeing it, how often it was checked in the last hour, and whether some groups have their own rule. |
| **Undo** | Every change shows an Undo button for a few seconds. |
| **Live usage** | Each card shows **In use / Quiet / Not used yet / Not used in 7 days**, checks in the last hour, people in the last 24 h, "last checked 4s ago", and a per-minute chart of the last 30 minutes. |
| **"Right now" meter** | After you flip a switch, a meter shows what share of the last 2 minutes of checks saw it ON, so you can watch a change actually reach users. |
| **Unused feature finder** | A summary tile and a filter for features no app has checked in a week. Those are dead flags a developer can safely remove. |
| **Who changed what** | Every change made through Switchboard is recorded with the person's name. Cards show "Turned off by Demo Admin · 3 min ago" and each environment has a Recent changes list. |
| **Flagsmith stays in charge** | You sign in with your Flagsmith account, so Flagsmith's own permissions decide what you can see and change. Environments that require change requests or use feature versioning are shown read-only, and Switchboard never skips that review. |

| Changing Production asks first, in plain words | The website it controls |
|---|---|
| ![Confirm dialog](docs/screenshots/confirm.jpg) | ![basrealestates.in running against self-hosted Flagsmith](docs/screenshots/site.jpg) |

## Add a website

1. Click **+ Add website**, enter the site's address, and give its code either way (both options are on the same screen):
   - **Upload a ZIP**: works for private code (on GitHub: Code → Download ZIP).
   - **Paste a GitHub repository URL**: public repos; `https://github.com/owner/repo`, `.git`, `git@github.com:owner/repo.git` and branch links (`…/tree/main`) all work.
2. Pick the switches. Each one shows the file and element it controls, and whether it was seen on the live site. Admin pages, API routes, tests and commented-out code are ignored.
3. Click **Create switches**. Switchboard creates the Flagsmith project (Development and Production) and the flags. Flagsmith's free self-hosted plan allows one project per organisation; when that limit is hit, Switchboard gives the website its own organisation and says so.
4. Connect the site, either way:
   - **Open a pull request** (recommended): give the repository (already filled in when the code came from GitHub) and a GitHub token that can push to it. Switchboard opens a pull request with the change and a description of every switch, so the developer only reviews and merges it. The token is used for that one request and never stored; set `GITHUB_TOKEN` on the server to skip pasting it.
   - **Download the patch**: `switchboard-<site>.patch`, then `git apply switchboard-<site>.patch` in the website's folder.
5. Deploy as usual.

The pull request only changes files that are still exactly what Switchboard analyzed: if someone changed one on GitHub since, it stops and asks for a fresh analysis instead of overwriting their work. Opening it twice for the same switches returns the same pull request.

The change adds `data-flag="<switch>"` to each element, one `<script>` tag, and `switchboard-flags.js`: a 2 KB runtime with no dependencies. It reads the switches from Flagsmith every few seconds and hides OFF parts with a CSS rule, so it works with Next.js, React, Vue, Svelte or plain HTML, and reports what visitors saw back to Flagsmith's analytics. Every switch starts ON, and if Flagsmith can't be reached the site keeps its last known state.

The full walkthrough with screenshots of every step is in [docs/Switchboard-Guide-and-Test-Report.pdf](docs/Switchboard-Guide-and-Test-Report.pdf).

## Quick start (one command)

Requirements: Docker with Compose v2 and about 4 GB of memory for Docker.

```bash
git clone https://github.com/naveenroid/switchboard && cd switchboard
docker compose up -d
```

The first run pulls Flagsmith and builds a few small images, which takes a few minutes. Then open:

| What | URL |
|---|---|
| **Switchboard** | http://localhost:3000 (sign in with `admin@switchboard.local` / `bas-demo-2026`) |
| Flagsmith dashboard | http://localhost:8000 (same login) |

The seed step creates the Bas Real Estate project with its six switches. To see live usage without the website, send simulated visitors to its Production environment:

```bash
docker compose --profile demo run --rm --build traffic
```

To start with an empty Flagsmith and add your own website through the wizard instead: `SEED_DEMO_PROJECT=false docker compose up -d`. To send simulated visitors to a project you added: `TRAFFIC_ENV_KEY=<its Production key> docker compose --profile demo run --rm --build traffic`.

To drive a real site, point its Flagsmith SDK at `http://localhost:8000/api/v1/` with the Production key that `docker compose logs seed` prints, then flip a switch in Switchboard. The site changes within a few seconds and the "Right now" meter follows.

To stop everything: `docker compose down`. To delete all data too: `docker compose down -v`.

> The defaults are for a local demo. Before exposing anything, copy `.env.example` to `.env` and change every password and secret in it.

## What's in the box

```mermaid
flowchart LR
  subgraph yours["docker compose up"]
    FS["Flagsmith API + dashboard<br/>:8000"]
    TP["Flagsmith task processor"]
    PG[("Postgres<br/>flags + usage tables")]
    SB["Switchboard panel<br/>:3000"]
  end
  SITE["Your website<br/>e.g. basrealestates.in (Next.js)"]
  PERSON(["Product / support / ops"]) -->|"signs in with Flagsmith account"| SB
  SB -->|"Admin API with the person's own token:<br/>projects, environments, features, on/off"| FS
  SB -.->|"read-only login: 2 usage tables only"| PG
  SITE -->|"JS SDK: flags + analytics"| FS
  FS --> TP --> PG
```

- `panel/`: the Switchboard app (Next.js). All Flagsmith calls happen on the server; the browser never sees a Flagsmith token or database credentials.
- `panel/src/lib/server/analyzer/`: the Add website analyzer (detectors, anchor finding, patch generator) and the browser runtime.
- `panel/src/lib/server/github.ts`: opens the pull request through GitHub's REST API (branch, commit and PR, after checking each file still matches the analyzed code).
- `examples/nextjs/`: the helper that connects a Next.js site (it's the one basrealestates.in uses): the official Flagsmith JS SDK with `enableAnalytics: true` and a `useFlag()` hook with safe defaults.
- `services/seed/`: creates the demo admin, the Bas Real Estate project, Development and Production environments, area tags and six features. It also contains the traffic simulator.
- `services/usage-reader/`: creates the read-only database login described below.

## How Switchboard uses Flagsmith

Flagsmith isn't a side integration here: Switchboard is a front end for it, and every number and switch comes from Flagsmith.

- **Sign-in:** `POST /api/v1/auth/login/` with the person's own Flagsmith email and password. The token is kept in an httpOnly cookie and used for every call, so Flagsmith's permissions apply unchanged. Sign-out revokes the token (`DELETE /api/v1/auth/token/`).
- **What you can see:** `/api/v1/organisations/`, `/api/v1/projects/`, `/api/v1/environments/?project=` and `/api/v1/environments/{key}/`.
- **Features and their state:** `/api/v1/projects/{id}/features/?environment={id}` returns each flag with its environment state, segment and identity override counts, and tags (`/api/v1/projects/{id}/tags/`).
- **On/off:** `PATCH /api/v1/environments/{key}/featurestates/{id}/` changes only the environment default. Segment and per-user overrides are left exactly as they are, and the confirm dialog says so.
- **Respecting governance:** if an environment has `minimum_change_request_approvals` or `use_v2_feature_versioning`, Switchboard switches to read-only for it and sends people to Flagsmith instead of going around the review.
- **Usage, the part self-hosters don't get today:**
  - Flagsmith runs with `USE_POSTGRES_FOR_ANALYTICS=true`, so SDK flag analytics land in Flagsmith's own Postgres. No InfluxDB is needed.
  - `FEATURE_EVALUATION_CACHE_SECONDS=5` (default 60) makes the API flush SDK counts every 5 seconds.
  - Flagsmith's evaluation API (`/features/{id}/evaluation-data/`) only returns **daily** totals, refreshed **hourly**. So Switchboard reads Flagsmith's raw evaluation table (`app_analytics_featureevaluationraw`) through a **read-only Postgres login that can select from the two usage tables and nothing else**. It can't read users, keys or flags. That turns usage into a live, per-minute signal.
  - The JS SDK reports counts through `/api/v1/analytics/flags/`. The simulator uses Flagsmith's v2 endpoint (`/api/v2/analytics/flags/`), which also records the identity and whether the flag was ON when evaluated. That's where "people in 24 h" and the "Right now" meter come from.
  - Without database access, Switchboard falls back to the official `evaluation-data` API automatically and labels the numbers as daily.
- **Demo setup:** the seed step uses the same API, the way Flagsmith's own "run locally" guide does: `POST /api/v1/auth/users/` for the first admin, then organisations, projects, environments, tags and features.

## Use it with your own Flagsmith

Switchboard is a single container. Point it at your instance:

```bash
docker build -t switchboard ./panel
docker run -d -p 3000:3000 \
  -e FLAGSMITH_API_URL=https://flags.your-company.internal \
  -e FLAGSMITH_PUBLIC_URL=https://flags.your-company.internal \
  -e USAGE_DATABASE_URL=postgresql://switchboard_reader:...@your-db:5432/flagsmith \
  -v switchboard-data:/data \
  switchboard
```

| Variable | Required | What it does |
|---|---|---|
| `FLAGSMITH_API_URL` | yes | Where Switchboard talks to the Flagsmith API (server-side). |
| `FLAGSMITH_PUBLIC_URL` | no | The address people use for "Open Flagsmith" links. |
| `USAGE_DATABASE_URL` | no | Read-only login for live usage. Without it, Switchboard shows Flagsmith's daily usage. |
| `SWITCHBOARD_LOGIN_HINT` | no | A line of text on the sign-in page (the demo uses it for the demo login). |
| `ACTIVITY_FILE` | no | Where the change history is kept. Defaults to `/data/activity.jsonl` in the image. |
| `GITHUB_TOKEN` | no | A GitHub token with push access, so Add website can open pull requests without one being pasted each time. |

For live usage, Flagsmith needs `USE_POSTGRES_FOR_ANALYTICS=true`, a shorter `FEATURE_EVALUATION_CACHE_SECONDS`, and your SDKs need analytics on (`enableAnalytics: true` in JS). Create the read-only login with [`services/usage-reader/usage-reader.sh`](services/usage-reader/usage-reader.sh), or run the same `GRANT SELECT` on the two `app_analytics_featureevaluation*` tables yourself.

## Security notes

- The Flagsmith token stays in an httpOnly, SameSite=Lax cookie and is only used server-side. The browser talks to Switchboard's own `/api/*` routes.
- Every request is made as the signed-in person, so Switchboard can't show or change more than Flagsmith allows.
- The usage database login is read-only and limited to two analytics tables.
- Usage and history for an environment are only returned after Flagsmith confirms the person can see that environment.
- A GitHub token pasted in Add website is sent once to Switchboard's server, used for that pull request, and never stored or logged. It needs push access to the repository (classic: `repo`; fine-grained: Contents and Pull requests, read and write).
- Two-factor sign-in isn't supported yet; those accounts get a clear message instead of a half-working session.

## Develop

```bash
# Flagsmith + seed, with Postgres exposed on 127.0.0.1:5433 for the dev panel
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d

cd panel
cp .env.example .env.local   # points at localhost:8000 and :5433
npm install
npm run dev -- -p 3100
```

Run simulated traffic from your machine:

```bash
node services/seed/simulate-traffic.mjs --key <production environment key> --rate 3
```

Get the environment keys with `docker compose logs seed`.

## Limits and next steps

- A private GitHub repository can't be analyzed from its URL yet: upload its ZIP instead. (A pull request can still go to a private repo, with a token.)
- Opening a pull request needs push access to the repository. Opening one from a fork isn't supported yet; download the patch instead.
- The change history covers changes made through Switchboard. Changes made directly in Flagsmith still show up, as the switch simply moves on the next refresh.
- Multivariate and remote-config values are shown read-only. Switchboard is about on and off.
- Environments with change requests or feature versioning are read-only in Switchboard for now. Opening a change request from Switchboard is the natural next step.
- Next ideas: a "compare Development and Production" view, scheduled switches ("turn the promo banner off at midnight"), and Slack notifications for changes.

## License

MIT. See [LICENSE](LICENSE).
