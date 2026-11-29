# Switchboard panel

The Next.js app behind Switchboard. See the [main README](../README.md) for what it does and how to run the whole stack.

```bash
cp .env.example .env.local
npm install
npm run dev -- -p 3100
```

- `src/app/api/*`: server routes. Every Flagsmith call is made here with the signed-in person's token.
- `src/lib/server/usage.ts`: live usage (read-only Postgres) with a fallback to Flagsmith's daily evaluation API.
- `src/lib/server/activity.ts`: Switchboard's own change history.
- `src/components/*`: the dashboard UI.
