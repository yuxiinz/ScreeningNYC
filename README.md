# Screening NYC

Screening NYC tracks repertory and specialty film showtimes in New York City: https://www.screeningnyc.com/

It is anchored to NYC screening data, not a general movie encyclopedia. Three workflows share one movie–showtime graph:

1. Public showtime discovery (home grid, by date, map, film and director pages).
2. Logged-in want lists and watched history for films and directors, with CSV import from Douban or Letterboxd and email reminders when a wanted film starts screening (noon New York time, plus a Friday summary).
3. A ticket marketplace of BUY/SELL posts tied to specific upcoming showtimes. It is an information board only: no payments, escrow, or ticket and identity verification; users exchange contact details and transact off-platform.

Theater scrapers feed the graph daily; the registry of theaters is `lib/ingest/theaters.ts`.

## Code structure

- `app/` and `components/` render the site. Route handlers validate requests and call the services in `lib/`. Public page and cache loaders are read-only.
- `lib/movie/` owns movie matching, TMDB lookups, persistence and canonical merges. Both CSV imports and theater ingest use it.
- `lib/ingest/` owns theater adapters and schedule updates. Adapters return raw listings. The pipeline parses New York times, resolves films and writes showtimes. A partial run keeps successful updates, skips cancellations and exits nonzero.
- `lib/marketplace/`, `lib/user-movies/`, `lib/user-people/` and `lib/watchlist-reminders/` share the PostgreSQL schema in `prisma/`. The job entry points live in `scripts/`.

## Local development

Use Node.js 22.12+ on the 22.x line (CI), or Node.js 24+, and PostgreSQL.

```bash
cp .env.example .env   # every variable the code reads, with notes
npm ci
npx prisma migrate dev
npm run dev            # http://localhost:3000
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Jobs and maintenance scripts are the `scripts` entries in `package.json`.

### PostgreSQL integration tests

Use a separate local database named `screeningnyc_test`. The tests exercise actual merges and schedule updates with fixture data. They do not contact theaters or TMDB.

```bash
createdb screeningnyc_test
(
  export DATABASE_URL="postgresql://localhost:5432/screeningnyc_test"
  npx prisma migrate deploy
  npm run test:integration
)
```

## Operations

The live web app runs on Vercel. For the map, set `NEXT_PUBLIC_CARTO_BASEMAPS_API_KEY` in the Vercel project's environment variables for the target environment, then redeploy. Use a browser-facing CARTO basemaps key.

The [Railway migration plan](docs/deploy-railway.md) covers the web app, PostgreSQL, daily ingest and reminder cron jobs.
