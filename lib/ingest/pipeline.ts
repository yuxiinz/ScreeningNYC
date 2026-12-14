// lib/ingest/pipeline.ts
//
// Ingest of one theater in three steps:
//   1. scrape  - the theater's adapter returns ScrapedShowtime[] (no DB access)
//   2. resolve - showtimes are grouped by film and each film is matched to a
//                Movie once (local match, TMDB, or a local-only record)
//   3. persist - the film's showtimes are upserted; after all films, when
//                every film resolved, scheduled showtimes missing from this
//                scrape are marked CANCELED
//
// A film that fails to resolve only drops its own showtimes, and cancel
// marking is skipped for that run so existing showtimes are never canceled
// because of an unrelated error.

import type { Movie } from '@prisma/client'
import { DateTime } from 'luxon'

import type { ScrapedShowtime } from './adapters/types'
import type { TheaterDefinition } from './theaters'
import { buildFingerprint } from './core/fingerprint'
import { isProgramContent } from './core/program-content'
import {
  canonicalizeTitle,
  normalizeScreeningMovieTitle,
} from './core/screening-title'
import { normalizeFormat, parseStartTime } from './core/showtime-parse'
import {
  markMissingShowtimesAsCanceled,
  upsertFormat,
  upsertLocalMovie,
  upsertMovie,
  upsertShowtime,
  upsertTheater,
} from './services/persist-service'
import { searchTmdbMovie } from './services/tmdb-service'
import { shouldAttemptCanonicalTmdbLookup } from '@/lib/movie/canonical-lookup'
import { findLocalMovieByImportMatch } from '@/lib/movie/match'
import { mergeMovieMetadata } from '@/lib/movie/movie-data'
import { APP_TIMEZONE } from '@/lib/timezone'

export type TheaterRunStats = {
  theaterSlug: string
  theaterName: string
  rawCount: number
  parsedCount: number
  dedupedCount: number
  parseFailedCount: number
  filmCount: number
  filmFailedCount: number
  upsertedCount: number
  canceledMarked: boolean
  durationMs: number
}

type ParsedShowtime = {
  item: ScrapedShowtime
  startTime: Date
  formatName: string
}

function formatLocalTime(date: Date): string {
  return DateTime.fromJSDate(date).setZone(APP_TIMEZONE).toFormat('yyyy-MM-dd HH:mm')
}

function computeEndTime(startTime: Date, runtimeMinutes?: number): Date | undefined {
  if (!runtimeMinutes || runtimeMinutes <= 0) return undefined
  return new Date(startTime.getTime() + runtimeMinutes * 60 * 1000)
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function getCanonicalTitle(item: ScrapedShowtime) {
  return canonicalizeTitle(normalizeScreeningMovieTitle(item.movieTitle || item.shownTitle))
}

// Every ScrapedShowtime field that affects movie resolution. Showtimes with
// the same key resolve to the same Movie, so each key is resolved once.
function buildFilmKey(item: ScrapedShowtime): string {
  return JSON.stringify([
    item.movieTitle,
    item.movieTitle ? '' : item.shownTitle,
    item.matchedMovieTitleHint,
    item.tmdbTitleCandidates,
    item.directorText,
    item.releaseYear,
    item.runtimeMinutes,
    item.overview,
    item.posterUrl,
    item.sourceUrl,
    item.preferMovieTitleForDisplay,
    item.forceLocalOnly,
  ])
}

type ResolveContext = {
  theaterName: string
  tmdbApiKey: string
  canonicalLookupAttemptedMovieIds: Set<number>
}

async function resolveMovie(item: ScrapedShowtime, context: ResolveContext): Promise<Movie> {
  const { theaterName, tmdbApiKey } = context
  const canonicalTitle = getCanonicalTitle(item)
  const fallbackMovieTitle =
    canonicalTitle ||
    canonicalizeTitle(normalizeScreeningMovieTitle(item.shownTitle || item.movieTitle))
  const matchedMovieTitle = canonicalizeTitle(
    normalizeScreeningMovieTitle(item.matchedMovieTitleHint || item.movieTitle || item.shownTitle)
  )
  const localMovieData = {
    title: fallbackMovieTitle,
    titleCandidates: item.tmdbTitleCandidates,
    releaseYear: item.releaseYear,
    runtimeMinutes: item.runtimeMinutes,
    overview: item.overview,
    posterUrl: item.posterUrl,
    officialSiteUrl: item.sourceUrl,
    directorText: item.directorText,
  }

  const isProgram =
    item.forceLocalOnly ||
    isProgramContent({
      title: canonicalTitle || item.movieTitle,
      overview: item.overview,
    })

  if (isProgram) {
    return upsertLocalMovie({ ...localMovieData, genresText: 'Program' })
  }

  const tmdbQuery = {
    title: canonicalTitle || item.movieTitle,
    titleCandidates: item.tmdbTitleCandidates,
    directorText: item.directorText,
    releaseYear: item.releaseYear,
    runtimeMinutes: item.runtimeMinutes,
    tmdbApiKey,
  }
  const matchInput = {
    title: fallbackMovieTitle || canonicalTitle || item.movieTitle,
    titleCandidates: item.tmdbTitleCandidates,
    directorText: item.directorText,
    releaseYear: item.releaseYear,
  }
  const existingMovie = await findLocalMovieByImportMatch(matchInput)

  if (existingMovie) {
    const fallbackData = {
      title: matchedMovieTitle || fallbackMovieTitle || existingMovie.title,
      titleCandidates: item.tmdbTitleCandidates,
      directorText: item.directorText,
      releaseYear: item.releaseYear,
      runtimeMinutes: item.runtimeMinutes,
      overview: item.overview,
      posterUrl: item.posterUrl,
      officialSiteUrl: item.sourceUrl,
      genresText: theaterName,
      preferTitle: item.preferMovieTitleForDisplay,
    }

    const shouldRetryCanonicalLookup =
      Boolean(tmdbApiKey) &&
      !context.canonicalLookupAttemptedMovieIds.has(existingMovie.id) &&
      shouldAttemptCanonicalTmdbLookup(existingMovie, matchInput)

    context.canonicalLookupAttemptedMovieIds.add(existingMovie.id)

    if (shouldRetryCanonicalLookup) {
      const tmdbMovie = await searchTmdbMovie(tmdbQuery)

      if (tmdbMovie.tmdbId) {
        return upsertMovie(tmdbMovie, fallbackData)
      }
    }

    return (await mergeMovieMetadata(existingMovie.id, fallbackData)) || existingMovie
  }

  if (tmdbApiKey) {
    const tmdbMovie = await searchTmdbMovie(tmdbQuery)

    if (tmdbMovie.tmdbId) {
      return upsertMovie(tmdbMovie, {
        title: canonicalizeTitle(
          tmdbMovie.matchedQueryTitle || matchedMovieTitle || canonicalTitle
        ),
        directorText: item.directorText,
        releaseYear: item.releaseYear,
        runtimeMinutes: item.runtimeMinutes,
        overview: item.overview,
        posterUrl: item.posterUrl,
        officialSiteUrl: item.sourceUrl,
        genresText: theaterName,
        preferTitle: item.preferMovieTitleForDisplay,
      })
    }
  }

  return upsertLocalMovie({ ...localMovieData, genresText: theaterName })
}

export async function ingestTheater(
  theater: TheaterDefinition,
  { tmdbApiKey }: { tmdbApiKey: string }
): Promise<TheaterRunStats> {
  const startedAt = Date.now()
  const log = (message: string) => console.log(`[${theater.slug}] ${message}`)
  const warn = (message: string) => console.warn(`[${theater.slug}] ${message}`)

  const theaterRecord = await upsertTheater({
    theaterName: theater.name,
    theaterSlug: theater.slug,
    sourceName: theater.sourceName,
    officialSiteUrl: theater.officialSiteUrl,
    address: theater.address,
    latitude: theater.latitude,
    longitude: theater.longitude,
  })

  // 1. scrape
  const scrapeStartedAt = Date.now()
  const scraped = await theater.scrape({
    sourceUrl: theater.sourceUrl,
    theaterSlug: theater.slug,
  })
  log(`Scraped ${scraped.length} raw showtimes in ${Date.now() - scrapeStartedAt}ms`)

  if (scraped.length === 0 && !theater.emptyScheduleIsValid) {
    throw new Error(
      `[${theater.slug}] Scraper returned zero showtimes; existing showtimes were left unchanged`
    )
  }

  // Parse start times and drop exact duplicates from the scrape.
  const parsedShowtimes: ParsedShowtime[] = []
  const seenPreFingerprints = new Set<string>()
  let parseFailedCount = 0
  let dedupedCount = 0

  for (const item of scraped) {
    const startTime = parseStartTime(item.startTimeRaw)

    if (!startTime) {
      parseFailedCount += 1
      warn(`Failed to parse time: ${item.movieTitle} | ${item.startTimeRaw}`)
      continue
    }

    const formatName = normalizeFormat(item.rawFormat)
    const preFingerprint = buildFingerprint({
      theaterSlug: theater.slug,
      movieTitle: getCanonicalTitle(item),
      startTimeUtcIso: startTime.toISOString(),
      formatName,
    })

    if (seenPreFingerprints.has(preFingerprint)) {
      dedupedCount += 1
      warn(`Duplicate scraped showtime skipped: ${item.movieTitle} | ${formatLocalTime(startTime)} | ${formatName}`)
      continue
    }

    seenPreFingerprints.add(preFingerprint)
    parsedShowtimes.push({ item, startTime, formatName })
  }

  const parsedCount = parsedShowtimes.length + dedupedCount

  if (scraped.length > 0 && parsedCount === 0) {
    throw new Error(
      `[${theater.slug}] None of the ${scraped.length} scraped showtimes had a parseable start time; existing showtimes were left unchanged`
    )
  }

  // 2 + 3. resolve each film once, then persist its showtimes right away:
  // resolving a later film can merge an earlier Movie into another one
  // (reconcileCanonicalMovie), which moves only showtimes already written.
  const showtimesByFilm = new Map<string, ParsedShowtime[]>()

  for (const parsed of parsedShowtimes) {
    const key = buildFilmKey(parsed.item)
    const group = showtimesByFilm.get(key)

    if (group) group.push(parsed)
    else showtimesByFilm.set(key, [parsed])
  }

  const processingStartedAt = Date.now()
  const resolveContext: ResolveContext = {
    theaterName: theater.name,
    tmdbApiKey,
    canonicalLookupAttemptedMovieIds: new Set<number>(),
  }
  const fingerprints: string[] = []
  const formatIdByName = new Map<string, number>()
  let filmFailedCount = 0
  let upsertedCount = 0

  for (const showtimes of showtimesByFilm.values()) {
    const firstItem = showtimes[0].item
    let movie: Movie

    try {
      movie = await resolveMovie(firstItem, resolveContext)
    } catch (error) {
      filmFailedCount += 1
      console.error(
        `[${theater.slug}] Failed to resolve film "${firstItem.movieTitle}" (${showtimes.length} showtimes skipped): ${toErrorMessage(error)}`
      )
      continue
    }

    for (const { item, startTime, formatName } of showtimes) {
      let formatId = formatIdByName.get(formatName)

      if (formatId === undefined) {
        formatId = (await upsertFormat(formatName)).id
        formatIdByName.set(formatName, formatId)
      }

      const fingerprint = buildFingerprint({
        theaterSlug: theater.slug,
        movieTitle: movie.title,
        startTimeUtcIso: startTime.toISOString(),
        formatName,
      })

      fingerprints.push(fingerprint)

      await upsertShowtime({
        movieId: movie.id,
        theaterId: theaterRecord.id,
        formatId,
        startTime,
        endTime: computeEndTime(startTime, item.runtimeMinutes ?? movie.runtimeMinutes ?? undefined),
        runtimeMinutes: item.runtimeMinutes,
        ticketUrl: item.ticketUrl,
        shownTitle: item.shownTitle,
        sourceUrl: item.sourceUrl,
        sourceShowtimeId: item.sourceShowtimeId,
        fingerprint,
        sourceName: theater.sourceName,
      })

      upsertedCount += 1
    }

    log(`Upserted ${showtimes.length} showtime(s): ${movie.title}`)
  }

  log(
    `Processed ${showtimesByFilm.size - filmFailedCount}/${showtimesByFilm.size} films in ${Date.now() - processingStartedAt}ms`
  )

  const canceledMarked = filmFailedCount === 0

  if (canceledMarked) {
    await markMissingShowtimesAsCanceled(theaterRecord.id, fingerprints)
  } else {
    warn(`${filmFailedCount} film(s) failed to resolve; skipped cancel marking for this run`)
  }

  return {
    theaterSlug: theater.slug,
    theaterName: theater.name,
    rawCount: scraped.length,
    parsedCount,
    dedupedCount,
    parseFailedCount,
    filmCount: showtimesByFilm.size,
    filmFailedCount,
    upsertedCount,
    canceledMarked,
    durationMs: Date.now() - startedAt,
  }
}
