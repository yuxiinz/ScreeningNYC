# Screening NYC

Screening NYC tracks repertory and specialty film showtimes in New York City: https://www.screeningnyc.com/

It is anchored to NYC screening data, not a general movie encyclopedia. Three workflows share one movie–showtime graph:

1. Public showtime discovery (home grid, by date, map, film and director pages).
2. Logged-in want lists and watched history for films and directors, with CSV import from Douban or Letterboxd and email reminders when a wanted film starts screening (noon New York time, plus a Friday summary).
3. A ticket marketplace of BUY/SELL posts tied to specific upcoming showtimes. It is an information board only: no payments, escrow, or ticket and identity verification; users exchange contact details and transact off-platform.

Theater scrapers feed the graph daily; the registry of theaters is `lib/ingest/theaters.ts`.

## Local development

Requires Node.js 20+ and PostgreSQL.

```bash
cp .env.example .env   # every variable the code reads, with notes
npm install
npx prisma migrate dev
npm run dev            # http://localhost:3000
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Jobs and maintenance scripts are the `scripts` entries in `package.json`.

## Operations

Production (web app, PostgreSQL, daily ingest and reminder cron jobs) runs on Railway: [docs/deploy-railway.md](docs/deploy-railway.md).
