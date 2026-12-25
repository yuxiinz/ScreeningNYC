// app/(browse)/date/page.tsx

import Link from 'next/link'

import BackToTopButton from '@/components/BackToTopButton'
import DateSelector from '@/components/DateSelector'
import PosterImage from '@/components/movie/PosterImage'
import DateShowtimes from '@/components/showtime/DateShowtimes'
import type { ShowtimeRowItem } from '@/components/showtime/ShowtimeRow'
import TheaterFilter from '@/components/TheaterFilter'
import MovieExternalLinks from '@/components/movie/MovieExternalLinks'
import {
  getCachedDateShowtimes,
  getCachedTheaterDirectory,
  getRequestTime,
} from '@/lib/cache/public-data'
import {
  cleanDirectorText,
} from '@/lib/movie/display'
import {
  getFirstSearchParamValue,
  parseTheaterSlugs,
} from '@/lib/routing/search-params'
import { APP_TIMEZONE, getDateKeyInAppTimezone } from '@/lib/timezone'
import { DateTime } from 'luxon'

const POSTER_CARD_CLASS =
  'flex aspect-[2/3] w-40 shrink-0 items-center justify-center overflow-hidden rounded-card border border-border-subtle bg-card-bg shadow-poster'

type DatePageSearchParams = {
  date?: string | string[]
  theaters?: string | string[]
}

function formatReadableDate(targetDate: string) {
  return DateTime.fromISO(targetDate, { zone: APP_TIMEZONE }).toFormat(
    'LLLL d, yyyy'
  )
}

function resolveSafeDate(value: string | string[] | undefined, fallbackDate: string) {
  const rawDate = getFirstSearchParamValue(value)?.trim()
  if (!rawDate) {
    return fallbackDate
  }

  const parsedDate = DateTime.fromISO(rawDate, { zone: APP_TIMEZONE })
  if (!parsedDate.isValid) {
    return fallbackDate
  }

  return parsedDate.toFormat('yyyy-MM-dd')
}

export default async function DatePage({
  searchParams,
}: {
  searchParams: Promise<DatePageSearchParams>
}) {
  const params = await searchParams

  const now = await getRequestTime()
  const today = getDateKeyInAppTimezone(now)
  const targetDate = resolveSafeDate(params.date, today)
  const selectedTheaterSlugs = [...new Set(parseTheaterSlugs(params.theaters))].sort()
  const [allTheaters, showtimes] = await Promise.all([
    getCachedTheaterDirectory(),
    getCachedDateShowtimes({
      selectedTheaterSlugs,
      targetDate,
      todayKey: today,
    }),
  ])

  const theatersWithSlug = allTheaters.filter(
    (
      theater: (typeof allTheaters)[number]
    ): theater is (typeof allTheaters)[number] & { slug: string } =>
      theater.slug !== null
  )

  const selectedTheaterNames = theatersWithSlug
    .filter(theater => selectedTheaterSlugs.includes(theater.slug))
    .map(theater => theater.name)

  type GroupedMovie = (typeof showtimes)[number]['movie'] & {
    showtimes: ShowtimeRowItem[]
  }

  // The query orders by start time. A Map keeps the first screening and
  // film order intact, even when the same film plays at several theaters.
  const groupedByMovie = new Map<number, GroupedMovie>()
  for (const { movie, movieId, ...showtime } of showtimes) {
    // Today's cached schedule can still contain a screening that just started.
    if (targetDate === today && showtime.startTime <= now) continue

    const group = groupedByMovie.get(movieId)
    if (group) group.showtimes.push(showtime)
    else groupedByMovie.set(movieId, { ...movie, showtimes: [showtime] })
  }

  const moviesOnDate = [...groupedByMovie.values()]
  const scheduleKey = [targetDate, ...selectedTheaterSlugs].join(':')
  const filmCount = moviesOnDate.length

  const subtitle =
    targetDate === today
      ? selectedTheaterNames.length > 0
        ? `There are ${filmCount} film${filmCount === 1 ? '' : 's'} you can watch today at ${selectedTheaterNames.join(', ')}!`
        : `There are ${filmCount} film${filmCount === 1 ? '' : 's'} you can watch today!`
      : selectedTheaterNames.length > 0
        ? `There are ${filmCount} film${filmCount === 1 ? '' : 's'} you can watch on ${formatReadableDate(targetDate)} at ${selectedTheaterNames.join(', ')}!`
        : `There are ${filmCount} film${filmCount === 1 ? '' : 's'} you can watch on ${formatReadableDate(targetDate)}!`

  return (
    <>
      <main className="mx-auto max-w-[var(--container-main)]">
        <DateSelector currentSafeDate={targetDate} />

        <TheaterFilter
          theaters={theatersWithSlug.map(theater => ({
            slug: theater.slug,
            name: theater.name,
          }))}
          selectedTheaters={selectedTheaterSlugs}
        />

        <p className="mb-[18px] text-[0.98rem] leading-[1.5] text-text-primary">
          {subtitle}
        </p>

        <div className="flex flex-col gap-[60px]">
          {moviesOnDate.length > 0 ? (
            moviesOnDate.map(movie => {
              const director = cleanDirectorText(movie.directorText, 'UNKNOWN')

              return (
                <section
                  key={movie.id}
                  className="flex flex-wrap items-start gap-10 border-b border-border-default pb-[50px]"
                >
                  <Link
                    href={`/films/${movie.id}`}
                    className="shrink-0 text-inherit no-underline"
                  >
                    <div className={POSTER_CARD_CLASS}>
                      {movie.posterUrl ? (
                        <PosterImage src={movie.posterUrl} alt={movie.title} />
                      ) : (
                        <div className="text-[0.9rem] text-text-empty">
                          No Poster
                        </div>
                      )}
                    </div>
                  </Link>

                  <div className="min-w-[280px] flex-1">
                    <h2 className="m-0 mb-2 text-[2rem] font-black leading-[1.1]">
                      <Link
                        href={`/films/${movie.id}`}
                        className="text-text-primary no-underline"
                      >
                        {movie.title.toUpperCase()}
                      </Link>
                    </h2>

                    <p className="mb-5 text-base text-text-dim">
                      DIRECTED BY {director}
                    </p>

                    <MovieExternalLinks
                      imdbUrl={movie.imdbUrl}
                      doubanUrl={movie.doubanUrl}
                      letterboxdUrl={movie.letterboxdUrl}
                      size="sm"
                      showExternalIndicator
                      className="mb-[30px] gap-3 text-[11px] font-bold"
                    />

                    <DateShowtimes
                      key={scheduleKey}
                      movieTitle={movie.title}
                      runtimeMinutes={movie.runtimeMinutes}
                      showtimes={movie.showtimes}
                    />
                  </div>
                </section>
              )
            })
          ) : (
            <div className="mt-[100px] text-center text-[1.2rem] tracking-[1px] text-text-faded">
              NO SCREENINGS FOUND FOR THIS DATE.
            </div>
          )}
        </div>
      </main>

      <BackToTopButton />
      <footer className="h-[100px]" />
    </>
  )
}
