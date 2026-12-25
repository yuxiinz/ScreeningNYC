import { notFound } from 'next/navigation'
import { parseRouteId } from '@/lib/api/input'

import BackButton from '@/components/BackButton'
import MovieGridCard from '@/components/movie/MovieGridCard'
import PersonListActions from '@/components/person/PersonListActions'
import { getCurrentUserId } from '@/lib/auth/require-user-id'
import { getCachedPersonDetail } from '@/lib/cache/public-data'
import { getPersonStatesForUser } from '@/lib/user-people/service'

export default async function PersonDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const currentUserIdPromise = getCurrentUserId()
  const { id } = await params
  const personId = parseRouteId(id)

  if (!personId) {
    notFound()
  }

  const detail = await getCachedPersonDetail(personId)

  if (!detail) {
    notFound()
  }

  const { person, localMovies, externalMovies, tmdbUnavailable } = detail

  const screeningMovies = localMovies.filter((movie) => movie._count.showtimes > 0)
  const otherLocalMovies = localMovies.filter((movie) => movie._count.showtimes === 0)

  const localTmdbIds = new Set(
    localMovies
      .map((movie) => movie.tmdbId)
      .filter((tmdbId): tmdbId is number => typeof tmdbId === 'number')
  )

  const tmdbOnlyMovies = externalMovies.filter(
    (movie) => !localTmdbIds.has(movie.tmdbId)
  )
  const currentUserId = await currentUserIdPromise
  const directorState = (
    await getPersonStatesForUser(currentUserId, [person.id])
  ).get(person.id)

  return (
    <main className="mx-auto max-w-[var(--container-wide)]">
      <BackButton fallbackHref="/people" />

      <section className="mb-10 mt-8">
        <h1 className="m-0 mb-3 text-[clamp(2rem,5vw,3.4rem)] font-black leading-[1.05] text-text-primary">
          {person.name}
        </h1>

        <p className="m-0 text-[1rem] leading-[1.5] text-text-secondary">
          Director
        </p>

        {currentUserId ? (
          <PersonListActions
            personId={person.id}
            initialInWant={directorState?.inWant || false}
            className="mt-4"
          />
        ) : null}

        <p className="m-0 mt-3 text-[0.95rem] leading-[1.5] text-text-muted">
          {localMovies.length} directed film{localMovies.length === 1 ? '' : 's'} in
          database
          {tmdbOnlyMovies.length > 0 ? `, plus ${tmdbOnlyMovies.length} from TMDB.` : '.'}
        </p>

        {tmdbUnavailable ? (
          <p className="m-0 mt-2 text-[0.85rem] leading-[1.5] text-text-dim">
            TMDB is not configured, so only local films are shown.
          </p>
        ) : null}
      </section>

      <section className="mb-12">
        <h2 className="mb-5 border-b border-border-strong pb-2.5 text-[1.15rem] font-bold tracking-[0.5px] text-text-primary">
          NOW SCREENING IN NYC
        </h2>

        {screeningMovies.length > 0 ? (
          <div className="grid gap-7 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
            {screeningMovies.map((movie) => (
              <MovieGridCard
                key={movie.id}
                href={`/films/${movie.id}`}
                title={movie.title}
                posterUrl={movie.posterUrl}
                directorText={movie.directorText}
                releaseDate={movie.releaseDate}
              />
            ))}
          </div>
        ) : (
          <p className="text-text-empty">No films by this director are screening in NYC right now.</p>
        )}
      </section>

      <section className="mb-12">
        <h2 className="mb-5 border-b border-border-strong pb-2.5 text-[1.15rem] font-bold tracking-[0.5px] text-text-primary">
          IN DATABASE
        </h2>

        {otherLocalMovies.length > 0 ? (
          <div className="grid gap-7 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
            {otherLocalMovies.map((movie) => (
              <MovieGridCard
                key={movie.id}
                href={`/films/${movie.id}`}
                title={movie.title}
                posterUrl={movie.posterUrl}
                directorText={movie.directorText}
                releaseDate={movie.releaseDate}
              />
            ))}
          </div>
        ) : (
          <p className="text-text-empty">No other films by this director in Screening NYC.</p>
        )}
      </section>

      {tmdbOnlyMovies.length > 0 ? (
        <section>
          <h2 className="mb-5 border-b border-border-strong pb-2.5 text-[1.15rem] font-bold tracking-[0.5px] text-text-primary">
            MORE DIRECTED FILMS FROM TMDB
          </h2>

          <div className="grid gap-7 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
            {tmdbOnlyMovies.map((movie) => (
              <MovieGridCard
                key={movie.tmdbId}
                href={`https://www.themoviedb.org/movie/${movie.tmdbId}`}
                external
                title={movie.title}
                posterUrl={movie.posterUrl}
                secondaryText="TMDB ↗"
                year={movie.year}
              />
            ))}
          </div>
        </section>
      ) : null}

      <footer className="h-[100px]" />
    </main>
  )
}
