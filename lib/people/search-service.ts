import type {
  DirectorPersonSearchResult,
  DirectorScreeningFilmSearchResult,
  DirectorSearchResult,
} from '@/lib/people/search-types'
import { prisma } from '@/lib/prisma'
import { getUpcomingShowtimeWhere } from '@/lib/showtime/display'

const SCREENING_FILM_RESULT_LIMIT = 5

async function searchDirectorPeople(
  query: string,
  take: number,
  now: Date
): Promise<DirectorPersonSearchResult[]> {
  const nameFilter = {
    contains: query,
    mode: 'insensitive' as const,
  }
  const screeningDirectorLink = {
    kind: 'DIRECTOR' as const,
    movie: {
      showtimes: {
        some: getUpcomingShowtimeWhere(now),
      },
    },
  }
  const personSelect = {
    id: true,
    name: true,
    tmdbId: true,
    _count: {
      select: {
        movieLinks: {
          where: {
            kind: 'DIRECTOR' as const,
          },
        },
      },
    },
  }

  // Directors with films screening now are fetched separately so they are
  // never cut off by the alphabetical limit.
  const [screeningPeople, otherPeople] = await Promise.all([
    prisma.person.findMany({
      where: {
        name: nameFilter,
        movieLinks: { some: screeningDirectorLink },
      },
      select: personSelect,
      orderBy: { name: 'asc' },
      take,
    }),
    prisma.person.findMany({
      where: {
        name: nameFilter,
        movieLinks: { some: { kind: 'DIRECTOR' } },
      },
      select: personSelect,
      orderBy: { name: 'asc' },
      take,
    }),
  ])

  const people = [...screeningPeople, ...otherPeople]
    .filter((person, index, all) => all.findIndex((p) => p.id === person.id) === index)
    .slice(0, take)

  const screeningLinks = people.length
    ? await prisma.moviePerson.findMany({
        where: {
          personId: { in: people.map((person) => person.id) },
          ...screeningDirectorLink,
        },
        select: { personId: true },
      })
    : []

  const screeningCountByPersonId = new Map<number, number>()
  for (const link of screeningLinks) {
    screeningCountByPersonId.set(
      link.personId,
      (screeningCountByPersonId.get(link.personId) || 0) + 1
    )
  }

  return people.map((person) => ({
    kind: 'person',
    id: person.id,
    name: person.name,
    tmdbId: person.tmdbId ?? null,
    filmCount: person._count.movieLinks,
    screeningFilmCount: screeningCountByPersonId.get(person.id) || 0,
  }))
}

async function searchScreeningFilmsByDirectorText(
  query: string,
  now: Date
): Promise<DirectorScreeningFilmSearchResult[]> {
  const movies = await prisma.movie.findMany({
    where: {
      directorText: {
        contains: query,
        mode: 'insensitive',
      },
      peopleLinks: {
        none: { kind: 'DIRECTOR' },
      },
      showtimes: {
        some: getUpcomingShowtimeWhere(now),
      },
    },
    select: {
      id: true,
      title: true,
      directorText: true,
    },
    orderBy: { title: 'asc' },
    take: SCREENING_FILM_RESULT_LIMIT,
  })

  return movies.map((movie) => ({
    kind: 'screening-film',
    id: movie.id,
    title: movie.title,
    directorText: movie.directorText || '',
  }))
}

export async function searchLocalDirectors(
  query: string,
  { take = 8 }: { take?: number } = {}
): Promise<DirectorSearchResult[]> {
  const trimmedQuery = query.trim()

  if (trimmedQuery.length < 2) {
    return []
  }

  const now = new Date()
  const [people, screeningFilms] = await Promise.all([
    searchDirectorPeople(trimmedQuery, take, now),
    searchScreeningFilmsByDirectorText(trimmedQuery, now),
  ])

  const screeningPeople = people.filter((person) => person.screeningFilmCount > 0)
  const otherPeople = people.filter((person) => person.screeningFilmCount === 0)

  return [...screeningPeople, ...screeningFilms, ...otherPeople]
}
