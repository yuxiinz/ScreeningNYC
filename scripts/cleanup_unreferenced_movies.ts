import 'dotenv/config'

import { Prisma } from '@prisma/client'

import { prisma } from '@/lib/prisma'

// One-off cleanup for Movie rows created by crawlers through the removed
// GET /films/tmdb/[tmdbId] route. A movie is deleted only when nothing
// references it AND it does not look like a past NYC screening:
// - no Showtime / WatchlistItem / UserMovieWatch / DirectorWatchlistNotificationDelivery
// - has a tmdbId (local-only movies were always created by ingest or imports)
// - officialSiteUrl is not a theater source URL and genresText is not a
//   theater name or 'Program' (ingest writes those for screened films)
// Then people left without any movie link or follower are deleted.
//
// Dry run by default; pass --execute to delete.

const BATCH_SIZE = 1000

const THEATER_SOURCE_URL_PATTERN =
  '(metrograph|filmforum|filmlinc|ifccenter|quadcinema|cinemavillage|spectacletheater|roxycinema|moma\\.org|movingimage|anthologyfilmarchives|veezi|bam\\.org|angelikafilmcenter|paristheater|nitehawk|japansociety)'

const DELETABLE_MOVIE_WHERE = Prisma.sql`
  m."tmdbId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Showtime" s WHERE s."movieId" = m.id)
  AND NOT EXISTS (SELECT 1 FROM "WatchlistItem" w WHERE w."movieId" = m.id)
  AND NOT EXISTS (SELECT 1 FROM "UserMovieWatch" u WHERE u."movieId" = m.id)
  AND NOT EXISTS (SELECT 1 FROM "DirectorWatchlistNotificationDelivery" d WHERE d."movieId" = m.id)
  AND COALESCE(m."officialSiteUrl", '') !~* ${THEATER_SOURCE_URL_PATTERN}
  AND COALESCE(m."genresText", '') <> 'Program'
  AND COALESCE(m."genresText", '') NOT IN (SELECT name FROM "Theater")
`

const DELETABLE_PERSON_WHERE = Prisma.sql`
  NOT EXISTS (SELECT 1 FROM "MoviePerson" mp WHERE mp."personId" = p.id)
  AND NOT EXISTS (SELECT 1 FROM "DirectorWatchlistItem" d WHERE d."personId" = p.id)
`

async function countRows() {
  const [[movies], [people], [movieTotal], [personTotal]] = await Promise.all([
    prisma.$queryRaw<[{ count: number }]>`SELECT COUNT(*)::int AS count FROM "Movie" m WHERE ${DELETABLE_MOVIE_WHERE}`,
    prisma.$queryRaw<[{ count: number }]>`SELECT COUNT(*)::int AS count FROM "Person" p WHERE ${DELETABLE_PERSON_WHERE}`,
    prisma.$queryRaw<[{ count: number }]>`SELECT COUNT(*)::int AS count FROM "Movie"`,
    prisma.$queryRaw<[{ count: number }]>`SELECT COUNT(*)::int AS count FROM "Person"`,
  ])

  return {
    deletableMovies: movies.count,
    deletablePeopleNow: people.count,
    movieTotal: movieTotal.count,
    personTotal: personTotal.count,
  }
}

async function deleteInBatches(label: string, selectIds: () => Promise<{ id: number }[]>, deleteIds: (ids: number[]) => Promise<number>) {
  let total = 0

  while (true) {
    const ids = (await selectIds()).map((row) => row.id)
    if (ids.length === 0) break

    total += await deleteIds(ids)
    console.log(`[cleanup_unreferenced_movies] deleted ${label}=${total}`)
  }

  return total
}

async function main() {
  const execute = process.argv.includes('--execute')
  const before = await countRows()

  console.log('[cleanup_unreferenced_movies] before', before)

  if (!execute) {
    console.log('[cleanup_unreferenced_movies] dry run; pass --execute to delete')
    return
  }

  // MoviePerson / MovieTag rows cascade with the movie.
  const deletedMovies = await deleteInBatches(
    'movies',
    () => prisma.$queryRaw<{ id: number }[]>`SELECT m.id FROM "Movie" m WHERE ${DELETABLE_MOVIE_WHERE} LIMIT ${BATCH_SIZE}`,
    async (ids) => (await prisma.movie.deleteMany({ where: { id: { in: ids } } })).count
  )

  const deletedPeople = await deleteInBatches(
    'people',
    () => prisma.$queryRaw<{ id: number }[]>`SELECT p.id FROM "Person" p WHERE ${DELETABLE_PERSON_WHERE} LIMIT ${BATCH_SIZE}`,
    async (ids) => (await prisma.person.deleteMany({ where: { id: { in: ids } } })).count
  )

  console.log('[cleanup_unreferenced_movies] deleted', { deletedMovies, deletedPeople })
  console.log('[cleanup_unreferenced_movies] after', await countRows())
}

main()
  .catch((error) => {
    console.error('[cleanup_unreferenced_movies] fatal error', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
