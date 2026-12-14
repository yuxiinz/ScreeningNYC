import 'dotenv/config'

import { Prisma } from '@prisma/client'

import { buildNormalizedTitleFields } from '@/lib/movie/normalize'
import { prisma } from '@/lib/prisma'

// Fills Movie.normalizedTitle / normalizedOriginalTitle, the indexed keys used
// by lib/movie/match.ts. Run after the migration that adds the columns, and
// again whenever normalizeMovieName changes. Idempotent.

const BATCH_SIZE = 1000

async function main() {
  let cursor = 0
  let scanned = 0
  let updated = 0

  while (true) {
    const movies = await prisma.movie.findMany({
      where: { id: { gt: cursor } },
      select: {
        id: true,
        title: true,
        originalTitle: true,
        normalizedTitle: true,
        normalizedOriginalTitle: true,
      },
      orderBy: { id: 'asc' },
      take: BATCH_SIZE,
    })

    if (movies.length === 0) break

    cursor = movies[movies.length - 1].id
    scanned += movies.length

    const changed = movies
      .map((movie) => ({ id: movie.id, current: movie, next: buildNormalizedTitleFields(movie) }))
      .filter(
        ({ current, next }) =>
          current.normalizedTitle !== next.normalizedTitle ||
          current.normalizedOriginalTitle !== next.normalizedOriginalTitle
      )

    if (changed.length > 0) {
      const values = Prisma.join(
        changed.map(
          ({ id, next }) =>
            Prisma.sql`(${id}::int, ${next.normalizedTitle}::text, ${next.normalizedOriginalTitle}::text)`
        )
      )

      updated += await prisma.$executeRaw`
        UPDATE "Movie" AS m
        SET "normalizedTitle" = v.normalized_title,
            "normalizedOriginalTitle" = v.normalized_original_title
        FROM (VALUES ${values}) AS v(id, normalized_title, normalized_original_title)
        WHERE m.id = v.id
      `
    }

    console.log(`[backfill_movie_normalized_titles] scanned=${scanned} updated=${updated}`)
  }

  console.log(`[backfill_movie_normalized_titles] done scanned=${scanned} updated=${updated}`)
}

main()
  .catch((error) => {
    console.error('[backfill_movie_normalized_titles] fatal error', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
