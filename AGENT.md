# ScreeningNYC Agent Playbook


This note is for future agents who need to keep the film-showtime ingest running or extend it with new theaters. Environment is already set up; focus on how things fit together.

## First Principles
Please think in terms of first principles. Don’t always assume that I know exactly what I want and how to get it. Be cautious, start with the original needs and problems, and if the motivation or goals aren’t clear, stop and discuss it with me.

## Proposal Guidelines
When asked to provide a modification or refactoring proposal, you must adhere to the following guidelines:
Proposals that are merely compatible or serve as workarounds are not permitted.
Over-engineering is not permitted; maintain the shortest possible implementation path without violating the first requirement. Proposals that go beyond the requirements I have provided—such as fallback or downgrade solutions—are not permitted, as these may cause business logic discrepancies.
- You must ensure the proposal’s logic is correct and must undergo end-to-end logical validation.

## Ingest anatomy
- Registry: `lib/ingest/theaters.ts` is the single list of theaters (slug, name, source URL, official site, address/coords, scraper). `THEATER_SLUG_GROUPS` there holds CLI aliases (`angelika`, `nitehawk`).
- Entry: `scripts/ingest_theater.ts` is only the CLI (slug selection, run loop, summary, exit code). No args = every registered theater.
- Pipeline: `lib/ingest/pipeline.ts` runs one theater: scrape → parse/dedupe → group showtimes by film and resolve each film once → upsert that film's showtimes → mark missing showtimes `CANCELED`.
- Adapters return `ScrapedShowtime[]` (see `lib/ingest/adapters/types.ts`) and never touch the DB: required `movieTitle`, `startTimeRaw`; optional metadata such as `ticketUrl`, `directorText`, `releaseYear`, `runtimeMinutes`, `posterUrl`, `rawFormat`, `tmdbTitleCandidates`, `sourceShowtimeId`.
- Adapters must not swallow errors (`catch { continue }`): a source problem has to fail the theater visibly. A failed theater keeps its existing showtimes.
  - The only allowed skip is a page the source links to but no longer serves: check `isMissingPageError` (404/410) from `lib/ingest/core/http.ts` and rethrow everything else. A theater run that "succeeds" cancels every showtime it did not see, so a silently dropped page cancels real showtimes.
  - Zero scraped showtimes fails the theater, unless its registry entry sets `emptyScheduleIsValid` (only for adapters that validate the source payload, e.g. Japan Society).
- Times: Provide local (NYC) strings; parsing is handled by `parseStartTime` in `lib/ingest/core/showtime-parse.ts` using `APP_TIMEZONE = America/New_York`.
- Dedup: Fingerprint is `theaterSlug | canonical movie title | UTC start time | format`. Scheduled showtimes in the next 120 days missing from a run are marked `CANCELED`, but only when every film of that run resolved.
- Movie matching (`lib/movie/match.ts`) only uses indexed lookups. `Movie.normalizedTitle` / `normalizedOriginalTitle` are written by `buildNormalizedTitleFields` on every title write; rerun `npm run backfill:movie-normalized-titles` if `normalizeMovieName` changes.
- Retention: expired showtimes are hard-deleted at the end of each ingest and by `scripts/cleanup_expired_showtimes.ts`.
- Programs vs features: `isProgramContent` flags festival/series language; program items skip TMDB and are stored via `upsertLocalMovie` with `genresText: 'Program'`.
- Formats are normalized by `normalizeFormat`; unknown values fall back to `Standard`.
- Public GET pages never write to the DB. Movies/people are only created by ingest or by logged-in POST actions (`/api/me/*/resolve`, imports).

## Key files / map
- `lib/ingest/theaters.ts`: theater registry.
- `lib/ingest/pipeline.ts`: per-theater ingest.
- `scripts/ingest_theater.ts`: CLI.
- Adapter implementations in `lib/ingest/adapters/*-adapter.ts`.
- `lib/ingest/core/*`: parsing helpers (`datetime`, `meta`, `text`, `url`, `http`).
- `lib/ingest/services/persist-service.ts`: theater/movie/showtime upserts, cancel logic.
- `lib/ingest/services/tmdb-service.ts`: TMDB search + scoring.
- `prisma/schema.prisma`: Movie/Theater/Showtime/Format schema.
- Automation: Railway cron service `ingest` runs `npm run ingest:theater` daily at `0 10 * * *` UTC; the script revalidates the public cache itself (`REVALIDATE_BASE_URL`, `CRON_SECRET`) even if some theaters failed. Deployment details: `docs/deploy-railway.md`.

## Common commands
- Run all theaters: `npm run ingest:theater`
- Limit scope: `npm run ingest:theater -- metrograph filmforum quad`
  - Aliases: `angelika` → `angelikanyc angelikaev`, `nitehawk` → both Nitehawks.

## Adding or fixing a theater scraper
1) Add an adapter under `lib/ingest/adapters/` exporting `scrape<Theater>Showtimes({ sourceUrl, theaterSlug })`. Reuse helpers in `lib/ingest/core/*`.
2) Add one entry to `THEATERS` in `lib/ingest/theaters.ts`.
3) Run `npm run ingest:theater -- <slug>` and watch the summary: raw, parsed, deduped, parseFailed, films, filmFailed, upserted. Failures set a non-zero exit code.
4) Only scrape sources that allow automated access. A source behind a bot challenge or WAF block is not ingested.

## TMDB enrichment notes
- Optional: if `TMDB_API_KEY` is missing the run still succeeds, storing local movies only.
- Matching lives in `lib/ingest/services/tmdb_service.ts`; pass `directorText`, `releaseYear`, `runtimeMinutes`, and `tmdbTitleCandidates` when available for better scores.
- Skip TMDB for obvious programs/series; the adapter can set `preferMovieTitleForDisplay` or `matchedMovieTitleHint` to bias titles.

## Troubleshooting
- Parse failures: log shows `[slug] Failed to parse time: ... | <startTimeRaw>`. Inspect adapter output and ensure `startTimeRaw` has a date + time (or something `parseStartTime` can infer a year for).
- Bad posters: `isBadPosterUrl` in `lib/movie/movie-data.ts` filters veezi/placeholder assets; supply better URLs from the theater page when possible.
- Seen duplicates: same fingerprint means same canonical title, UTC time, and format. If a theater legitimately shows multiple formats at the same time, vary `rawFormat`.

## Safe coding reminders
- This repo runs on Next.js 16 with breaking changes—check `node_modules/next/dist/docs/` before altering app code.
- Timezone-sensitive logic assumes `America/New_York`; avoid hardcoding other zones.

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
