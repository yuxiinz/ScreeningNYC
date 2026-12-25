# Railway migration plan

The proposed deployment uses one Railway project (region: US East) with four
services built from this repository:

| Service | Role | Public |
|---|---|---|
| `web` | Next.js app (`next start`) | yes, custom domain |
| `Postgres` | Railway PostgreSQL template | no (private network only) |
| `ingest` | daily theater ingest (cron) | no |
| `reminders` | watchlist reminder emails (cron) | no |

Railway's config-as-code files are deprecated (legacy files stop working on
2027-01-01), so service settings live in the dashboard and are recorded here.
Keep this file in sync when you change a setting.

## Service settings

All three app services use the GitHub repo, branch `main`, builder Railpack.

### web

- Build command: default (`npm run build`)
- Start command: `npm start` (Next.js reads `PORT` from Railway)
- Pre-deploy command: `npx prisma migrate deploy`
- Healthcheck path: `/`
- Restart policy: On failure
- Networking: generate a domain; later add the custom domain
  `www.screeningnyc.com` (and the apex) and point DNS at Railway.

### ingest

- Build command: `npx prisma generate` (the cron job does not need the Next.js build)
- Start command: `npm run ingest:theater`
- Cron schedule: `0 10 * * *` (UTC; ≈ 5–6 AM New York)
- Restart policy: Never
- No public networking

### reminders

- Build command: `npx prisma generate`
- Start command: `npm run reminders:watchlist`
- Cron schedule: `0 16,17 * * *` (UTC). Both runs are needed: the job itself
  sends only on the run that falls at noon New York time, across DST.
- Restart policy: Never
- No public networking

Railway cron schedules are UTC, at least 5 minutes apart, and a run is skipped
while the previous one is still running. Both jobs exit when done.

## Variables

Use Railway references for the database so traffic stays on the private
network (not billed as egress).

| Variable | web | ingest | reminders |
|---|---|---|---|
| `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` | ✓ | ✓ | ✓ |
| `AUTH_SECRET` | ✓ | | |
| `APP_BASE_URL` = `https://www.screeningnyc.com` | ✓ | | ✓ |
| `TMDB_API_KEY` | ✓ | ✓ | |
| `NEXT_PUBLIC_CARTO_BASEMAPS_API_KEY` | ✓ | | |
| `RESEND_API_KEY`, `EMAIL_FROM` | ✓ | | ✓ |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | ✓ | | |
| `CRON_SECRET` | ✓ | ✓ | |
| `REVALIDATE_BASE_URL` = public URL of `web` | | ✓ | |

For the map, [request a CARTO Basemaps key](https://www.carto.com/basemaps/apikey/)
and add it to the `web` service's Variables before building. The browser sends
this key with tile requests, so restrict it to the site's domains in CARTO.
Rebuild and deploy `web` after rotating the key. For local development, set it
in `.env.local` and restart `npm run dev`.

`ingest` calls `POST {REVALIDATE_BASE_URL}/api/cache/revalidate` with
`CRON_SECRET` after every run so new showtimes reach the public pages. Before
the DNS cutover, set `REVALIDATE_BASE_URL` to the Railway-generated domain of
`web`.

## Usage alerts

Workspace → Usage: set a custom email alert (e.g. $15). Leave the hard limit
empty: a hard limit takes every service offline when reached.

## Moving the data from Neon

The Railway database is restored from a dump of the Neon database. Run these
from a machine with a PostgreSQL 17+ client (Neon runs 17; an older `pg_dump`
refuses to dump it): `brew install postgresql@17`, then use
`/opt/homebrew/opt/postgresql@17/bin/pg_dump` and `pg_restore`.

1. Postgres service → Settings → Networking → enable Public Access. This
   creates a TCP proxy and `DATABASE_PUBLIC_URL` (proxy traffic is billed as
   egress; disable it again in step 6). Check the server version with
   `psql "$RAILWAY_URL" -c 'select version()'`; it should be 17 or newer.
2. Dump Neon (use the direct, non-pooler connection string):
   `pg_dump -Fc --no-owner --no-acl "$NEON_URL" -f screeningnyc.dump`
3. Restore into Railway:
   `pg_restore --no-owner --no-acl -d "$RAILWAY_URL" screeningnyc.dump`
4. With `DATABASE_URL="$RAILWAY_URL"` in the shell, from this repo:
   - `npx prisma migrate deploy`
   - Remove Cinema 123 by Angelika (closed October 2026; it would otherwise
     stay in the theater filter and map). Deleting the theater cascades to its
     showtimes; check that none are left first:
     `psql "$RAILWAY_URL" -c "select count(*) from \"Showtime\" s join \"Theater\" t on t.id = s.\"theaterId\" where t.slug = 'angelika123'"`,
     then `psql "$RAILWAY_URL" -c "delete from \"Theater\" where slug = 'angelika123'"`
   - `npm run cleanup:unreferenced-movies` (dry run: prints what would be
     deleted), then `npm run cleanup:unreferenced-movies -- --execute`
   - `npm run backfill:movie-normalized-titles`
5. Deploy `web`, open its Railway domain and check `/`, `/date`, `/people`,
   a film page, login. Run `ingest` once from the dashboard and read its
   summary (theaters, failures, duration).
6. Disable Public Access on the Postgres service. Keep `screeningnyc.dump`.

Users keep writing to Neon until DNS moves. For the final switch, repeat steps
2–4 on a fresh dump right before changing DNS, so no account or list changes
are lost.

## Cutover

1. Final dump and restore (above), then redeploy `web`.
2. Add the custom domain to `web` and update DNS records as Railway shows.
   The domain is unchanged, so Google OAuth redirect URIs and Resend stay as
   they are.
3. Set `REVALIDATE_BASE_URL` on `ingest` to `https://www.screeningnyc.com`.
4. After a few days without problems: delete the Vercel project (cancel Pro at
   the end of its billing period) and the Neon project.

## Backups

Check in the Postgres service whether volume backups are available on your
plan and enable them. Independently, keep a periodic `pg_dump` (step 2 against
Railway) somewhere off Railway.
