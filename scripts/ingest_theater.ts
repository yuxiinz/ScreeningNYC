// scripts/ingest_theater.ts
//
// CLI: npm run ingest:theater -- [slug|group ...]
// Theaters are defined in lib/ingest/theaters.ts; per-theater work lives in
// lib/ingest/pipeline.ts. Each theater runs independently: one failure never
// stops the others, and any failure makes the process exit non-zero.
// Runs as a scheduled job (see docs/deploy-railway.md) and refreshes the web
// app's public cache when it finishes.

import 'dotenv/config'

import { PUBLIC_CACHE_TAGS } from '../lib/cache/public-data-tags'
import { requestPublicCacheRevalidation } from '../lib/cache/revalidate-client'
import { ingestTheater, type TheaterRunStats } from '../lib/ingest/pipeline'
import { THEATERS, THEATER_SLUG_GROUPS } from '../lib/ingest/theaters'
import { isSourceAccessBlockedError } from '../lib/ingest/core/source-access'
import {
  deleteExpiredShowtimesBatch,
  disconnectPrisma,
  getIngestTableCounts,
} from '../lib/ingest/services/db-admin'

type TheaterRunResult =
  | { status: 'success'; stats: TheaterRunStats }
  | { status: 'skipped' | 'failed'; theaterSlug: string; reason: string }

const TMDB_API_KEY = process.env.TMDB_API_KEY || ''
const SOFT_SKIP_BLOCKED_SOURCES =
  process.env.GITHUB_ACTIONS === 'true' &&
  process.env.INGEST_SKIP_BLOCKED_SOURCES?.trim().toLowerCase() !== 'false'

function getRequestedTheaterSlugs(): string[] {
  const requested = process.argv
    .slice(2)
    .map((slug) => slug.trim().toLowerCase())
    .filter(Boolean)

  return [...new Set(requested.flatMap((slug) => THEATER_SLUG_GROUPS[slug] || [slug]))]
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function cleanupExpiredShowtimes() {
  const batchSize = 1000
  let totalDeleted = 0

  while (true) {
    const deleted = await deleteExpiredShowtimesBatch(batchSize)
    totalDeleted += deleted
    if (deleted < batchSize) break
  }

  console.log(`[cleanup] Expired showtimes deleted after ingest: ${totalDeleted}`)
}

function isRunFailure(result: TheaterRunResult) {
  return (
    result.status === 'failed' ||
    (result.status === 'success' && result.stats.filmFailedCount > 0)
  )
}

function formatResult(result: TheaterRunResult) {
  if (result.status !== 'success') {
    return `[${result.theaterSlug}] ${result.status} | reason=${result.reason}`
  }

  const s = result.stats
  return [
    `[${s.theaterSlug}] ${s.filmFailedCount > 0 ? 'partial' : 'success'}`,
    `raw=${s.rawCount}`,
    `parsed=${s.parsedCount}`,
    `deduped=${s.dedupedCount}`,
    `parseFailed=${s.parseFailedCount}`,
    `films=${s.filmCount}`,
    `filmFailed=${s.filmFailedCount}`,
    `upserted=${s.upsertedCount}`,
    `cancelMarked=${s.canceledMarked}`,
    `durationMs=${s.durationMs}`,
  ].join(' | ')
}

async function main() {
  const requestedSlugs = getRequestedTheaterSlugs()
  const theaters =
    requestedSlugs.length > 0
      ? THEATERS.filter((theater) => requestedSlugs.includes(theater.slug))
      : THEATERS

  const unknownSlugs = requestedSlugs.filter(
    (slug) => !THEATERS.some((theater) => theater.slug === slug)
  )

  if (unknownSlugs.length > 0) {
    console.warn(`Unknown theater slug(s): ${unknownSlugs.join(', ')}`)
  }

  if (theaters.length === 0) {
    throw new Error('No valid theaters found for this run.')
  }

  if (!TMDB_API_KEY) {
    console.warn(
      '[ingest] TMDB_API_KEY is missing. Unmatched titles will be stored as local movies only.'
    )
  }

  if (SOFT_SKIP_BLOCKED_SOURCES) {
    console.log(
      '[ingest] GitHub Actions detected. Sources blocked by Cloudflare/WAF are skipped without canceling existing showtimes.'
    )
  }

  console.log(`Preparing to ingest ${theaters.length} theater(s): ${theaters.map((t) => t.slug).join(', ')}`)

  const results: TheaterRunResult[] = []

  for (const theater of theaters) {
    console.log(`\n========== Start ingesting ${theater.name} ==========`)

    try {
      const stats = await ingestTheater(theater, { tmdbApiKey: TMDB_API_KEY })
      results.push({ status: 'success', stats })
      console.log(formatResult(results[results.length - 1]))
    } catch (error) {
      const status =
        SOFT_SKIP_BLOCKED_SOURCES && isSourceAccessBlockedError(error) ? 'skipped' : 'failed'
      const result: TheaterRunResult = {
        status,
        theaterSlug: theater.slug,
        reason: toErrorMessage(error),
      }

      results.push(result)
      console.error(formatResult(result))
    }
  }

  console.log('\n========== Ingest summary ==========')
  results.forEach((result) => console.log(formatResult(result)))

  await cleanupExpiredShowtimes()

  const counts = await getIngestTableCounts()

  console.log('\n========== Table totals ==========')
  console.log(
    [
      `Theater=${counts.theaterCount}`,
      `Movie=${counts.movieCount}`,
      `Format=${counts.formatCount}`,
      `Showtime=${counts.showtimeCount}`,
      `ShowtimeScheduled=${counts.scheduledShowtimeCount}`,
      `ShowtimeCanceled=${counts.canceledShowtimeCount}`,
    ].join(' | ')
  )

  // Theaters are independent, so successful ones must reach the public pages
  // even when others failed.
  if (results.some((result) => result.status === 'success')) {
    await requestPublicCacheRevalidation([
      PUBLIC_CACHE_TAGS.home,
      PUBLIC_CACHE_TAGS.date,
      PUBLIC_CACHE_TAGS.movieDetail,
      PUBLIC_CACHE_TAGS.personDetail,
    ])
  }

  const failedCount = results.filter(isRunFailure).length

  if (failedCount > 0) {
    process.exitCode = 1
    console.error(`\nIngest finished with ${failedCount} failed or partial theater(s).`)
  } else {
    console.log('\nAll theaters ingestion finished successfully.')
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await disconnectPrisma()
  })
