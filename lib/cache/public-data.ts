import { cacheLife, cacheTag, io } from 'next/cache'
import { DateTime } from 'luxon'

import { prisma } from '@/lib/prisma'
import { fetchTmdbDirectorFilmography } from '@/lib/people/tmdb'
import { getUpcomingShowtimeWhere } from '@/lib/showtime/display'
import { TmdbApiKeyMissingError } from '@/lib/tmdb/client'
import {
  dedupeTheatersByNormalizedSlug,
  normalizeTheaterSlug,
} from '@/lib/theater/slug'
import { APP_TIMEZONE, getDateKeyInAppTimezone } from '@/lib/timezone'

export { PUBLIC_CACHE_TAGS } from '@/lib/cache/public-data-tags'
import { PUBLIC_CACHE_TAGS } from '@/lib/cache/public-data-tags'

// Resolve the date per request before passing it to the cached loaders.
export async function getRequestTime() {
  await io()
  return new Date()
}

export async function getRequestDateKey() {
  return getDateKeyInAppTimezone(await getRequestTime())
}

const TODAY_SCHEDULE_CACHE = {
  stale: 300,
  revalidate: 600,
  expire: 3600,
} as const

const DAILY_SCHEDULE_CACHE = {
  stale: 300,
  revalidate: 86400,
  expire: 604800,
} as const

type CachedDateQueryInput = {
  selectedTheaterSlugs: string[]
  targetDate: string
  todayKey: string
}

type CachedHomeQueryInput = {
  selectedTheaterSlugs: string[]
  todayKey: string
  page: number
  pageSize: number
}

async function resolveSelectedTheaterIds(selectedTheaterSlugs: string[]) {
  const normalizedSlugs = [...new Set(
    selectedTheaterSlugs
      .map((slug) => normalizeTheaterSlug(slug))
      .filter(Boolean)
  )]

  if (normalizedSlugs.length === 0) {
    return []
  }

  const theaters = await prisma.theater.findMany({
    where: {
      OR: normalizedSlugs.map((slug) => ({
        slug: {
          equals: slug,
          mode: 'insensitive',
        },
      })),
    },
    select: {
      id: true,
    },
  })

  return theaters.map((theater) => theater.id)
}

export async function getCachedTheaterDirectory() {
  'use cache'

  cacheLife('max')
  cacheTag(PUBLIC_CACHE_TAGS.theaterDirectory)

  const theaters = await prisma.theater.findMany({
    orderBy: {
      name: 'asc',
    },
    select: {
      id: true,
      slug: true,
      name: true,
      updatedAt: true,
    },
  })

  return dedupeTheatersByNormalizedSlug(theaters).map((theater) => ({
    id: theater.id,
    slug: theater.slug,
    name: theater.name,
  }))
}

export async function getCachedHomeMovies({
  selectedTheaterSlugs,
  todayKey,
  page,
  pageSize,
}: CachedHomeQueryInput) {
  'use cache'

  cacheLife(TODAY_SCHEDULE_CACHE)
  cacheTag(PUBLIC_CACHE_TAGS.home, PUBLIC_CACHE_TAGS.todaySensitive, todayKey)

  const theaterIds = await resolveSelectedTheaterIds(selectedTheaterSlugs)

  if (selectedTheaterSlugs.length > 0 && theaterIds.length === 0) {
    return {
      totalCount: 0,
      totalPages: 1,
      safePage: 1,
      movies: [],
    }
  }

  const now = new Date()
  const upcomingShowtimeWhere = {
    ...getUpcomingShowtimeWhere(now),
    ...(theaterIds.length > 0
      ? {
          theaterId: {
            in: theaterIds,
          },
        }
      : {}),
  }
  const movieWhere = {
    showtimes: {
      some: upcomingShowtimeWhere,
    },
  }
  const totalCount = await prisma.movie.count({
    where: movieWhere,
  })
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const safePage = Math.min(page, totalPages)
  const skip = (safePage - 1) * pageSize

  const orderedMovieGroups = await prisma.showtime.groupBy({
    by: ['movieId'],
    where: upcomingShowtimeWhere,
    _min: {
      startTime: true,
    },
    orderBy: [
      {
        _min: {
          startTime: 'asc',
        },
      },
      {
        movieId: 'asc',
      },
    ],
    skip,
    take: pageSize,
  })
  const movieIds = orderedMovieGroups.map((group) => group.movieId)

  const movieRows =
    movieIds.length === 0
      ? []
      : await prisma.movie.findMany({
          where: {
            id: {
              in: movieIds,
            },
          },
          select: {
            id: true,
            title: true,
            releaseDate: true,
            posterUrl: true,
            directorText: true,
            imdbUrl: true,
            doubanUrl: true,
            letterboxdUrl: true,
          },
        })
  const movieById = new Map(movieRows.map((movie) => [movie.id, movie]))
  const movies = movieIds
    .map((movieId) => movieById.get(movieId))
    .filter((movie): movie is (typeof movieRows)[number] => Boolean(movie))

  return {
    totalCount,
    totalPages,
    safePage,
    movies,
  }
}

export async function getCachedDateShowtimes({
  selectedTheaterSlugs,
  targetDate,
  todayKey,
}: CachedDateQueryInput) {
  'use cache'

  const isToday = targetDate === todayKey

  cacheLife(isToday ? TODAY_SCHEDULE_CACHE : DAILY_SCHEDULE_CACHE)
  cacheTag(PUBLIC_CACHE_TAGS.date, `date:${targetDate}`)

  if (isToday) {
    cacheTag(PUBLIC_CACHE_TAGS.todaySensitive, todayKey)
  }

  const theaterIds = await resolveSelectedTheaterIds(selectedTheaterSlugs)

  if (selectedTheaterSlugs.length > 0 && theaterIds.length === 0) {
    return []
  }

  const nowNy = DateTime.now().setZone(APP_TIMEZONE)
  const startOfDayNy = DateTime.fromISO(targetDate, {
    zone: APP_TIMEZONE,
  }).startOf('day')
  const endOfDayNy = DateTime.fromISO(targetDate, {
    zone: APP_TIMEZONE,
  }).endOf('day')
  const queryStartNy = isToday ? nowNy : startOfDayNy

  return prisma.showtime.findMany({
    where: {
      startTime: {
        gte: queryStartNy.toUTC().toJSDate(),
        lte: endOfDayNy.toUTC().toJSDate(),
      },
      status: 'SCHEDULED',
      ...(theaterIds.length > 0
        ? {
            theaterId: {
              in: theaterIds,
            },
          }
        : {}),
    },
    select: {
      id: true,
      movieId: true,
      startTime: true,
      runtimeMinutes: true,
      ticketUrl: true,
      shownTitle: true,
      movie: {
        select: {
          id: true,
          title: true,
          posterUrl: true,
          directorText: true,
          runtimeMinutes: true,
          imdbUrl: true,
          doubanUrl: true,
          letterboxdUrl: true,
        },
      },
      theater: {
        select: {
          name: true,
        },
      },
      format: {
        select: {
          name: true,
        },
      },
    },
    orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
  })
}

export async function getMapTheaters() {
  const rawTheaters = await prisma.theater.findMany({
    orderBy: {
      name: 'asc',
    },
    select: {
      id: true,
      name: true,
      slug: true,
      latitude: true,
      longitude: true,
      address: true,
      updatedAt: true,
    },
  })

  return dedupeTheatersByNormalizedSlug(rawTheaters)
    .filter(
      (
        theater
      ): theater is typeof theater & {
        latitude: NonNullable<typeof theater.latitude>
        longitude: NonNullable<typeof theater.longitude>
      } => theater.latitude !== null && theater.longitude !== null
    )
    .map((theater) => ({
      id: theater.id,
      name: theater.name,
      slug: theater.slug,
      latitude: Number(theater.latitude),
      longitude: Number(theater.longitude),
      address: theater.address,
    }))
}

export async function getCachedMovieDetail(movieId: number, todayKey: string) {
  'use cache'

  const movie = await prisma.movie.findUnique({
    where: { id: movieId },
    select: {
      id: true,
      tmdbId: true,
      title: true,
      posterUrl: true,
      directorText: true,
      releaseDate: true,
      runtimeMinutes: true,
      overview: true,
      imdbUrl: true,
      doubanUrl: true,
      letterboxdUrl: true,
      showtimes: {
        select: {
          id: true,
          startTime: true,
          runtimeMinutes: true,
          ticketUrl: true,
          shownTitle: true,
          theater: {
            select: {
              name: true,
            },
          },
          format: {
            select: {
              name: true,
            },
          },
        },
        where: getUpcomingShowtimeWhere(),
        orderBy: { startTime: 'asc' },
      },
    },
  })

  const hasTodayShowtime = movie?.showtimes.some(
    (showtime) => getDateKeyInAppTimezone(showtime.startTime) === todayKey
  )

  cacheLife(hasTodayShowtime ? TODAY_SCHEDULE_CACHE : DAILY_SCHEDULE_CACHE)
  cacheTag(
    PUBLIC_CACHE_TAGS.movieDetail,
    `${PUBLIC_CACHE_TAGS.movieDetail}:${movieId}`
  )

  if (hasTodayShowtime) {
    cacheTag(PUBLIC_CACHE_TAGS.todaySensitive, todayKey)
  }

  return movie
}

export async function getMovieDirectorPeople(movieId: number) {
  return prisma.moviePerson.findMany({
    where: {
      movieId,
      kind: 'DIRECTOR',
    },
    select: {
      billingOrder: true,
      person: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: {
      billingOrder: 'asc',
    },
  })
}

// Person pages are public and crawlable; caching keeps each visit from hitting
// the database and TMDB. Refreshed by tag after ingest, and every 10 minutes
// while the director has films screening (so expired showtimes drop off).
export async function getCachedPersonDetail(personId: number) {
  'use cache'

  cacheTag(
    PUBLIC_CACHE_TAGS.personDetail,
    `${PUBLIC_CACHE_TAGS.personDetail}:${personId}`
  )

  const person = await prisma.person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      name: true,
      tmdbId: true,
    },
  })

  if (!person) {
    cacheLife(DAILY_SCHEDULE_CACHE)
    return null
  }

  const localMovies = await prisma.movie.findMany({
    where: {
      peopleLinks: {
        some: {
          personId: person.id,
          kind: 'DIRECTOR',
        },
      },
    },
    select: {
      id: true,
      tmdbId: true,
      title: true,
      releaseDate: true,
      posterUrl: true,
      directorText: true,
      _count: {
        select: {
          showtimes: {
            where: getUpcomingShowtimeWhere(),
          },
        },
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { title: 'asc' }],
  })

  let tmdbUnavailable = false
  let externalMovies: Awaited<ReturnType<typeof fetchTmdbDirectorFilmography>> = []

  if (person.tmdbId) {
    try {
      externalMovies = await fetchTmdbDirectorFilmography(person.tmdbId)
    } catch (error) {
      if (!(error instanceof TmdbApiKeyMissingError)) {
        throw error
      }

      tmdbUnavailable = true
    }
  }

  const hasScreeningMovie = localMovies.some((movie) => movie._count.showtimes > 0)

  cacheLife(hasScreeningMovie ? TODAY_SCHEDULE_CACHE : DAILY_SCHEDULE_CACHE)

  if (hasScreeningMovie) {
    cacheTag(PUBLIC_CACHE_TAGS.todaySensitive)
  }

  return {
    person,
    localMovies,
    externalMovies,
    tmdbUnavailable,
  }
}
