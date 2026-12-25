import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { after } from 'node:test'

import { buildFingerprint } from '@/lib/ingest/core/fingerprint'
import { ingestTheater } from '@/lib/ingest/pipeline'
import { markMissingShowtimesAsCanceled } from '@/lib/ingest/services/persist-service'
import { mergeMovieRecords } from '@/lib/movie/merge-service'
import { upsertMovie } from '@/lib/movie/persistence'
import { importMoviesForUser } from '@/lib/user-movies/import'
import { prisma } from '@/lib/prisma'

if (new URL(process.env.DATABASE_URL || '').pathname !== '/screeningnyc_test') {
  throw new Error('Use a dedicated screeningnyc_test database for integration tests.')
}

const suffix = randomUUID()
const slug = 'test-' + suffix
const title = 'Fixture ' + suffix
const email = suffix + '@example.com'
const startTime = new Date(Date.now() + 86400000)

after(async () => {
  try {
    await prisma.user.deleteMany({ where: { email } })
    await prisma.theater.deleteMany({ where: { slug } })
    await prisma.movie.deleteMany({ where: { title: { endsWith: suffix } } })
    await prisma.person.deleteMany({ where: { name: suffix } })
  } finally {
    await prisma.$disconnect()
  }
})

test('partial ingest keeps omitted screenings and complete ingest cancels them', async () => {
  const run = (...times: string[]) => ingestTheater({
    slug, name: slug, sourceName: slug,
    sourceUrl: 'https://example.com', officialSiteUrl: 'https://example.com',
    latitude: 40, longitude: -74, address: 'Test',
    scrape: async () => times.map((startTimeRaw) => ({
      movieTitle: title, startTimeRaw, forceLocalOnly: true,
    })),
  }, { tmdbApiKey: '' })

  const first = startTime.toISOString()
  const second = new Date(startTime.getTime() + 3600000).toISOString()
  const count = () => prisma.showtime.count({ where: { theater: { slug }, status: 'SCHEDULED' } })

  assert.equal((await run(first, second)).upsertedCount, 2)
  await assert.rejects(run('invalid'), /parseable start time/)
  const partial = await run(first, 'invalid')
  assert.equal(partial.parseFailedCount, 1)
  assert.equal(partial.canceledMarked, false)
  assert.equal(await count(), 2)
  assert.equal((await run(first)).canceledMarked, true)
  assert.equal(await count(), 1)
})

test('merge transfers unique identity, screening verification, reviews and deliveries together', async () => {
  const theater = await prisma.theater.upsert({ where: { slug }, create: { slug, name: slug }, update: {} })
  const source = await prisma.movie.create({ data: { title: 'Source ' + suffix, tmdbId: 1999000001 } })
  const target = await prisma.movie.create({ data: { title: 'Target ' + suffix } })
  const user = await prisma.user.create({ data: { email } })
  const userId = user.id
  const verified = new Date()
  const show = async (movie: typeof source, active: boolean) => {
    const movieId = movie.id
    const fingerprint = buildFingerprint({
      theaterSlug: slug, movieTitle: movie.title, startTimeUtcIso: startTime.toISOString(), formatName: 'Standard',
    })
    const screening = await prisma.showtime.create({ data: {
      movieId, theaterId: theater.id, startTime, fingerprint,
      status: active ? 'SCHEDULED' : 'CANCELED',
      lastVerifiedAt: active ? verified : new Date(0),
    } })
    const item = await prisma.watchlistItem.create({ data: { movieId, userId } })
    await prisma.userMovieWatch.create({ data: {
      movieId, userId, reviewText: active ? 'two words' : 'one', reviewWordCount: active ? 2 : 1,
    } })
    await prisma.marketplacePost.create({ data: {
      userId, showtimeId: screening.id, type: 'BUY', quantity: 1, contactSnapshot: email,
      status: active ? 'ACTIVE' : 'CANCELED', closedAt: active ? null : new Date(),
    } })
    return { showtimeId: screening.id, watchlistItemId: item.id }
  }
  const old = await show(source, true)
  const kept = await show(target, false)
  await prisma.watchlistNotificationDelivery.create({ data: { ...old, sentToEmail: email } })

  await assert.rejects(mergeMovieRecords(target.id, target.id), /itself/)
  await mergeMovieRecords(source.id, target.id)
  await markMissingShowtimesAsCanceled(theater.id, verified)

  const movie = await prisma.movie.findUniqueOrThrow({
    where: { id: target.id },
    include: { showtimes: { include: { marketplacePosts: true } }, userMovieWatches: true },
  })
  assert.equal(movie.tmdbId, source.tmdbId)
  assert.equal(movie.showtimes.length, 1)
  assert.equal(movie.showtimes[0].status, 'SCHEDULED')
  assert.equal(movie.showtimes[0].marketplacePosts[0].closedAt, null)
  assert.equal(movie.userMovieWatches[0].reviewWordCount, 1)
  assert.equal(await prisma.watchlistNotificationDelivery.count({ where: kept }), 1)
})

test('refreshing metadata without director credits retains existing director links', async () => {
  const movie = await prisma.movie.create({ data: {
    title: 'Credits ' + suffix,
    tmdbId: 1999000002,
    peopleLinks: { create: { kind: 'DIRECTOR', person: { create: { name: suffix } } } },
  } })
  await upsertMovie({ title: movie.title, tmdbId: movie.tmdbId! })
  assert.equal(await prisma.moviePerson.count({ where: { movieId: movie.id } }), 1)
})

test('concurrent TMDB imports converge on one movie', async () => {
  const input = { title: 'Concurrent ' + suffix, tmdbId: 1999000003 }
  const [left, right] = await Promise.all([upsertMovie(input), upsertMovie(input)])
  assert.equal(left.id, right.id)
  assert.equal(await prisma.movie.count({ where: { title: input.title } }), 1)
})

test('reimporting a watched film without a date or review preserves the existing values', async () => {
  const user = await prisma.user.upsert({ where: { email }, create: { email }, update: {} })
  const movie = await prisma.movie.create({ data: {
    title: 'Reimport ' + suffix, tmdbId: 1999000004, imdbUrl: 'https://www.imdb.com/title/tt1234567/',
  } })
  const watchedAt = new Date('2020-04-15T12:00:00Z')
  const watch = await prisma.userMovieWatch.create({
    data: { movieId: movie.id, userId: user.id, reviewText: 'Excellent', reviewWordCount: 1, watchedAt },
  })

  const summary = await importMoviesForUser(user.id, {
    listType: 'watched',
    csvContent: 'Title,IMDb ID,Rating10,WatchedDate\n' + movie.title + ',tt1234567,9,',
  })
  assert.equal(summary.alreadyPresentCount, 1)
  const updated = await prisma.userMovieWatch.findUniqueOrThrow({ where: { id: watch.id } })
  assert.equal(updated.rating?.toNumber(), 4.5)
  assert.equal(updated.reviewText, 'Excellent')
  assert.deepEqual(updated.watchedAt, watchedAt)
})
