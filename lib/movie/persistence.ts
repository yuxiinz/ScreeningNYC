import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { TmdbMovie } from './tmdb'
import { findLocalMovieByImportMatch } from '@/lib/movie/match'
import {
  syncMovieDirectors,
  syncMovieTags,
} from '@/lib/movie/relations'
import {
  type FallbackMovieData,
  buildMovieCreateData,
  buildMovieMergeData,
  mergeMovieMetadata,
  normalizeFallbackMovieTitle,
  shouldPreferIncomingMovieTitle,
  getFallbackReleaseDate,
} from '@/lib/movie/movie-data'
import { reconcileCanonicalMovie } from '@/lib/movie/canonical-merge'

type DbClient = typeof prisma | Prisma.TransactionClient

export class MovieIdentityConflictError extends Error {
  constructor(message = 'Existing movie matched the import signature with a different TMDB id.') {
    super(message)
    this.name = 'MovieIdentityConflictError'
  }
}

export async function mergeMovieImportLinks(
  movieId: number,
  fallback: Pick<FallbackMovieData, 'imdbUrl' | 'doubanUrl' | 'letterboxdUrl'>,
  db: DbClient = prisma
) {
  const existing = await db.movie.findUnique({
    where: {
      id: movieId,
    },
  })

  if (!existing) {
    return null
  }

  const data = {
    imdbUrl: existing.imdbUrl || fallback.imdbUrl,
    doubanUrl: existing.doubanUrl || fallback.doubanUrl,
    letterboxdUrl: existing.letterboxdUrl || fallback.letterboxdUrl,
  }

  if (
    data.imdbUrl === existing.imdbUrl &&
    data.doubanUrl === existing.doubanUrl &&
    data.letterboxdUrl === existing.letterboxdUrl
  ) {
    return existing
  }

  return db.movie.update({
    where: { id: existing.id },
    data,
  })
}

export async function upsertLocalMovie(fallback: FallbackMovieData) {
  const canonicalTitle = normalizeFallbackMovieTitle(fallback.title)
  const existing = await findLocalMovieByImportMatch({
    title: canonicalTitle,
    titleCandidates: fallback.titleCandidates,
    directorText: fallback.directorText,
    releaseYear: fallback.releaseYear,
    imdbId: fallback.imdbUrl,
    doubanUrl: fallback.doubanUrl,
    letterboxdUrl: fallback.letterboxdUrl,
  })
  const data = { ...fallback, title: canonicalTitle }
  const movie = existing
    ? await mergeMovieMetadata(existing.id, data)
    : await prisma.movie.create({
        data: buildMovieCreateData(null, data, canonicalTitle, getFallbackReleaseDate(data)),
      })

  if (!movie) {
    throw new Error(`Movie ${existing?.id} disappeared during local upsert.`)
  }

  await syncMovieTags(movie.id, movie.genresText)
  return reconcileCanonicalMovie({
    movieId: movie.id,
    seedTitles: [fallback.title, ...(fallback.titleCandidates || [])],
  })
}

export async function upsertMovie(tmdb: TmdbMovie, fallback?: FallbackMovieData) {
  const fallbackTitle = normalizeFallbackMovieTitle(fallback?.title || tmdb.title || 'Untitled')
  const fallbackReleaseDate = getFallbackReleaseDate(fallback)
  const preferredTitle = normalizeFallbackMovieTitle(tmdb.title || fallbackTitle || 'Untitled')
  const releaseYear =
    fallback?.releaseYear ||
    (fallbackReleaseDate ? fallbackReleaseDate.getUTCFullYear() : undefined) ||
    (tmdb.releaseDate ? new Date(tmdb.releaseDate).getUTCFullYear() : undefined)

  const matchInput = {
    title: fallbackTitle,
    titleCandidates: fallback?.titleCandidates,
    directorText: fallback?.directorText || tmdb.directorText,
    releaseYear,
    imdbId: fallback?.imdbUrl || tmdb.imdbUrl,
    doubanUrl: fallback?.doubanUrl,
    letterboxdUrl: fallback?.letterboxdUrl,
  }

  async function persist(tx: Prisma.TransactionClient) {
    if (tmdb.tmdbId) {
      const existingByTmdbId = await tx.movie.findUnique({
        where: {
          tmdbId: tmdb.tmdbId,
        },
      })

      if (existingByTmdbId) {
        return tx.movie.update({
          where: {
            id: existingByTmdbId.id,
          },
          data: buildMovieMergeData({
            existing: existingByTmdbId,
            tmdb,
            fallback,
            preferredTitle,
            fallbackReleaseDate,
            preferIncomingTitle: true,
          }),
        })
      }
    }

    const existingBySignature = await findLocalMovieByImportMatch(matchInput, tx)

    if (existingBySignature) {
      if (
        tmdb.tmdbId &&
        existingBySignature.tmdbId &&
        existingBySignature.tmdbId !== tmdb.tmdbId
      ) {
        const conflictTitle = preferredTitle || fallbackTitle || tmdb.title || 'Untitled'
        const conflictDirector = matchInput.directorText || tmdb.directorText || 'n/a'
        const conflictYear = releaseYear ?? 'n/a'
        const conflictMessage = [
          'Existing movie matched the import signature with a different TMDB id.',
          `title=${conflictTitle}`,
          `existingId=${existingBySignature.id}`,
          `existingTmdbId=${existingBySignature.tmdbId}`,
          `incomingTmdbId=${tmdb.tmdbId}`,
          `director=${conflictDirector}`,
          `year=${conflictYear}`,
          tmdb.matchedQueryTitle ? `matchedQuery=${tmdb.matchedQueryTitle}` : '',
        ]
          .filter(Boolean)
          .join(' ')

        throw new MovieIdentityConflictError(conflictMessage)
      }

      return tx.movie.update({
        where: {
          id: existingBySignature.id,
        },
        data: {
          ...buildMovieMergeData({
            existing: existingBySignature,
            tmdb,
            fallback,
            preferredTitle,
            fallbackReleaseDate,
            preferIncomingTitle:
              fallback?.preferTitle ||
              shouldPreferIncomingMovieTitle(existingBySignature.title, preferredTitle),
          }),
          ...(tmdb.tmdbId && !existingBySignature.tmdbId
            ? { tmdbId: tmdb.tmdbId }
            : {}),
        },
      })
    }

    return tx.movie.create({
      data: buildMovieCreateData(tmdb, fallback, preferredTitle, fallbackReleaseDate),
    })
  }

  // A concurrent import can claim the same TMDB id after our lookup. PostgreSQL
  // aborts the transaction on a unique violation, so retry in a fresh one.
  const movie = await prisma.$transaction(persist).catch((error: unknown) => {
    if (tmdb.tmdbId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return prisma.$transaction(persist)
    }
    throw error
  })

  const reconciledMovie = await reconcileCanonicalMovie({
    movieId: movie.id,
    desiredTmdbId: tmdb.tmdbId,
    seedTitles: [
      fallback?.title,
      ...(fallback?.titleCandidates || []),
      tmdb.title,
      tmdb.originalTitle,
      tmdb.matchedQueryTitle,
    ],
  })

  await syncMovieTags(reconciledMovie.id, reconciledMovie.genresText || fallback?.genresText)
  await syncMovieDirectors(reconciledMovie.id, tmdb.directorCredits || [])

  return reconciledMovie
}
