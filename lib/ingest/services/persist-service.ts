import { DateTime } from 'luxon'
import { prisma } from '../../prisma'
import { APP_TIMEZONE } from '../../timezone'
import {
  chooseCanonicalTheaterRecord,
  normalizeTheaterSlug,
} from '@/lib/theater/slug'

type PersistConfig = {
  theaterName: string
  theaterSlug: string
  sourceName: string
  officialSiteUrl?: string
  address?: string
  latitude?: number
  longitude?: number
}

const SHOWTIME_CANCEL_LOOKAHEAD_DAYS = 120

export async function upsertTheater(config: PersistConfig) {
  const canonicalSlug = normalizeTheaterSlug(config.theaterSlug)

  return prisma.$transaction(async (tx) => {
    const matchingTheaters = await tx.theater.findMany({
      where: {
        slug: {
          equals: canonicalSlug,
          mode: 'insensitive',
        },
      },
      orderBy: [
        { updatedAt: 'desc' },
        { id: 'desc' },
      ],
    })

    const canonicalTheater = chooseCanonicalTheaterRecord(matchingTheaters)

    if (!canonicalTheater) {
      return tx.theater.create({
        data: {
          name: config.theaterName,
          slug: canonicalSlug,
          sourceName: config.sourceName,
          officialSiteUrl: config.officialSiteUrl || null,
          address: config.address || null,
          latitude: typeof config.latitude === 'number' ? config.latitude : null,
          longitude: typeof config.longitude === 'number' ? config.longitude : null,
        },
      })
    }

    const duplicateTheaterIds = matchingTheaters
      .filter((theater) => theater.id !== canonicalTheater.id)
      .map((theater) => theater.id)

    if (duplicateTheaterIds.length > 0) {
      await tx.showtime.updateMany({
        where: {
          theaterId: {
            in: duplicateTheaterIds,
          },
        },
        data: {
          theaterId: canonicalTheater.id,
        },
      })

      await tx.theater.deleteMany({
        where: {
          id: {
            in: duplicateTheaterIds,
          },
        },
      })
    }

    return tx.theater.update({
      where: {
        id: canonicalTheater.id,
      },
      data: {
        name: config.theaterName,
        slug: canonicalSlug,
        sourceName: config.sourceName,
        officialSiteUrl: config.officialSiteUrl || null,
        ...(config.address !== undefined ? { address: config.address } : {}),
        ...(config.latitude !== undefined ? { latitude: config.latitude } : {}),
        ...(config.longitude !== undefined ? { longitude: config.longitude } : {}),
      },
    })
  })
}

export async function upsertFormat(name: string) {
  return prisma.format.upsert({
    where: { name },
    update: {},
    create: { name },
  })
}

export async function upsertShowtime(params: {
  movieId: number
  theaterId: number
  formatId?: number
  startTime: Date
  endTime?: Date
  runtimeMinutes?: number
  ticketUrl?: string
  shownTitle?: string
  sourceUrl?: string
  sourceShowtimeId?: string
  fingerprint: string
  sourceName: string
}) {
  const sharedData = {
    movieId: params.movieId,
    theaterId: params.theaterId,
    formatId: params.formatId,
    startTime: params.startTime,
    endTime: params.endTime,
    runtimeMinutes: params.runtimeMinutes,
    ticketUrl: params.ticketUrl,
    sourceUrl: params.sourceUrl,
    sourceName: params.sourceName,
    sourceShowtimeId: params.sourceShowtimeId,
    status: 'SCHEDULED' as const,
    lastVerifiedAt: new Date(),
    shownTitle: params.shownTitle,
  }

  return prisma.showtime.upsert({
    where: { fingerprint: params.fingerprint },
    update: sharedData,
    create: {
      ...sharedData,
      fingerprint: params.fingerprint,
    },
  })
}

export async function markMissingShowtimesAsCanceled(
  theaterId: number,
  runStartedAt: Date
) {
  const now = new Date()
  const futureLookahead = DateTime.now()
    .setZone(APP_TIMEZONE)
    .plus({ days: SHOWTIME_CANCEL_LOOKAHEAD_DAYS })
    .toJSDate()

  await prisma.showtime.updateMany({
    where: {
      theaterId,
      startTime: { gte: now, lte: futureLookahead },
      status: 'SCHEDULED',
      // A canonical merge may change the fingerprint of an earlier upsert.
      // Keep every screening verified during this run (or by a newer run).
      fingerprint: { not: null },
      OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: runStartedAt } }],
    },
    data: {
      status: 'CANCELED',
      lastVerifiedAt: new Date(),
    },
  })
}
