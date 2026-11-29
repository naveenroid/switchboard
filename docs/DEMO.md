# Demo video script (about 3 minutes)

The judges look for: the problem, what you built, and how Flagsmith fits in. This script covers all three on a real website. Keep two browser windows side by side: **Switchboard** (http://localhost:3000) on the left and **basrealestates.in running locally** (http://localhost:3001) on the right.

## Before you record

```bash
# In switchboard/
docker compose up -d                                 # wait until http://localhost:3000 loads
docker compose logs seed | grep "Website .env"        # copy the two NEXT_PUBLIC_FLAGSMITH_* values
docker compose --profile demo run --rm --build traffic   # leave running in its own terminal

# In the website folder (with the Switchboard pull request merged, or the patch applied)
#   put the two values in .env.local, then:
npm run dev -- -p 3001
```

Let the traffic run for a minute or two so the usage charts have bars. Sign in to Switchboard with `admin@switchboard.local` / `bas-demo-2026` and pick **Production**. Make sure every switch except **Nursery section** is ON before you start.

## 1. The problem (0:00 to 0:30)

> "This is basrealestates.in, a land and property agency in Tirunelveli. The owner has 40 years in real estate, but he isn't a developer. He wants to decide things like 'hide prices this week' or 'turn off that popup', without calling a developer and waiting for a redeploy."

> "Flagsmith can do that with feature flags, but its dashboard is built for engineers: segments, identities, JSON. And when you self-host it, you can't see which features visitors are using right now, and the audit log isn't on the free plan. So I built Switchboard: a control room for self-hosted Flagsmith, for the people who run the business."

## 2. One command, real Flagsmith (0:30 to 0:50)

> "One `docker compose up` runs open-source Flagsmith, its task processor and Postgres, and Switchboard. The website uses the Flagsmith JS SDK through one small helper file. Every flag defaults to how the site works today, so adding them changed nothing until someone flips a switch. I signed in with my Flagsmith account, so Flagsmith's own permissions apply."

## 3. Live usage (0:50 to 1:30)

Point at the stat tiles and the WhatsApp card.

> "Every feature of the site is a card with a plain-English name and a big switch. Underneath is live usage: the WhatsApp button was shown this many times in the last hour, last checked just now. The bars are per minute."

> "Self-hosted Flagsmith normally gives you daily numbers, refreshed hourly. Switchboard reads Flagsmith's own usage table through a read-only database login that can see two tables and nothing else, so usage is live."

Point at **Nursery section**.

> "And this one: the nursery section is built but was never launched, so no visitor has ever seen it. Switchboard shows that at a glance."

## 3b. Add a website (optional, if you start with `SEED_DEMO_PROJECT=false`)

Click **+ Add website**, enter `https://www.basrealestates.in/`, upload the site's ZIP and click **Analyze website**.

> "Switchboard reads the code, never runs it, and finds what can be switched: 11 things here, each with the exact element it controls. I create five switches, and it opens a pull request on the site's GitHub repository with the change: a data-flag on each element and one script tag. The developer just reviews and merges it."

Paste a GitHub token that can push to the repository and click **Open pull request**, then open the pull request on GitHub to show its description. (Or download the patch and `git apply switchboard-basrealestates.in.patch` in the website folder.)

## 4. Flip a switch on the real site (1:30 to 2:20)

In the website window, scroll down so the green WhatsApp button and the footer newsletter are visible. In Switchboard, click **WhatsApp button**.

> "We're in Production, so Switchboard asks first, in plain words: everyone stops seeing it, and it was shown this many times in the last hour."

Click **Turn off**. Within a few seconds the WhatsApp button disappears from the website, with no redeploy.

> "Gone from the live site in a few seconds."

Point at the **Right now** meter on the card as it drops.

> "And here I can watch the change reach visitors: the share of visitors who still see it drops to zero."

Optional: turn **Newsletter signup** off and show the footer box disappear.

## 5. Undo and who changed what (2:20 to 2:45)

Click **Undo** in the toast; the WhatsApp button comes back. Scroll to **Recent changes**.

> "Every change has an Undo, and every change is recorded with who made it, so 'who turned that off?' always has an answer."

## 6. Close (2:45 to 3:00)

> "Switchboard is open source and runs next to any self-hosted Flagsmith as one container. Point it at your Flagsmith, add the helper to your site, and the people who run the business can control it safely."
