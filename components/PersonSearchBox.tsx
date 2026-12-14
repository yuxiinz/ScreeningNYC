'use client'

import { useRouter } from 'next/navigation'

import EntitySearchBox from '@/components/search/EntitySearchBox'
import { getErrorMessageFromResponse } from '@/lib/api/client-response'
import {
  createTmdbClientEntityRoutes,
} from '@/lib/api/client-search'
import type {
  DirectorSearchResult,
  MeDirectorSearchExternalResult,
} from '@/lib/people/search-types'

type PersonSearchBoxProps = {
  isAuthenticated?: boolean
}

function getScreeningLabel(screeningFilmCount: number) {
  if (screeningFilmCount === 0) {
    return 'Not screening in NYC now'
  }

  return `${screeningFilmCount} film${screeningFilmCount === 1 ? '' : 's'} now screening in NYC`
}

function getTmdbPersonUrl(tmdbId: number) {
  return `https://www.themoviedb.org/person/${tmdbId}`
}

const personRoutes = createTmdbClientEntityRoutes<
  DirectorSearchResult,
  MeDirectorSearchExternalResult,
  DirectorSearchResult,
  'personId'
>({
  resolve: {
    endpoint: '/api/me/people/resolve',
    errorMessage: 'Could not follow this director right now.',
    idKey: 'personId',
    invalidPayloadErrorMessage: 'Resolved director did not return a person id.',
  },
  search: {
    authenticatedEndpoint: '/api/me/people/search',
    errorMessage: 'Could not search directors right now.',
    invalidPayloadLabel: 'Director search API',
    publicEndpoint: '/api/people/search',
    transformPublicResults: (people) => people,
  },
})

async function followDirector(personId: number) {
  const response = await fetch(`/api/me/people/${personId}/want`, {
    method: 'PUT',
  })

  if (!response.ok) {
    throw new Error(
      await getErrorMessageFromResponse(response, 'Could not follow this director right now.')
    )
  }
}

export default function PersonSearchBox({
  isAuthenticated = false,
}: PersonSearchBoxProps) {
  const router = useRouter()

  return (
    <EntitySearchBox<DirectorSearchResult, MeDirectorSearchExternalResult>
      emptyMessage={
        isAuthenticated
          ? 'No directors found in Screening NYC or TMDB.'
          : 'No director by that name has films in Screening NYC.'
      }
      getExternalKey={(person) => person.tmdbId}
      getLocalKey={(result) => `${result.kind}-${result.id}`}
      isAuthenticated={isAuthenticated}
      onLocalSelect={(result) => {
        router.push(
          result.kind === 'person' ? `/people/${result.id}` : `/films/${result.id}`
        )
      }}
      placeholder="Search all directors"
      renderLocalResult={(result) =>
        result.kind === 'person' ? (
          <>
            <div className="text-[0.92rem] font-medium leading-[1.3]">
              {result.name}
            </div>
            <div
              className={[
                'mt-1 text-[0.78rem]',
                result.screeningFilmCount > 0
                  ? 'font-bold text-accent-positive'
                  : 'text-text-muted',
              ].join(' ')}
            >
              {getScreeningLabel(result.screeningFilmCount)}
            </div>
          </>
        ) : (
          <>
            <div className="text-[0.92rem] font-medium leading-[1.3]">
              {result.title}
            </div>
            <div className="mt-1 text-[0.78rem] font-bold text-accent-positive">
              Now screening in NYC · {result.directorText}
            </div>
          </>
        )
      }
      renderExternalRow={(person, { isPending, isBusy, resolve }) => (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <a
              href={getTmdbPersonUrl(person.tmdbId)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[0.92rem] font-medium leading-[1.3] text-text-primary no-underline hover:underline"
            >
              {person.name} ↗
            </a>
            <div className="mt-1 text-[0.78rem] text-text-muted">
              TMDB · Not screening in NYC now
            </div>
          </div>
          <button
            type="button"
            onClick={resolve}
            disabled={isBusy}
            className="shrink-0 cursor-pointer rounded-panel border border-border-input bg-transparent px-2.5 py-1.5 text-[0.68rem] font-bold tracking-[0.06em] text-text-secondary transition-colors hover:border-text-primary hover:text-text-primary disabled:cursor-wait disabled:opacity-60"
          >
            {isPending ? 'FOLLOWING...' : 'FOLLOW'}
          </button>
        </div>
      )}
      resolveExternal={async (person) => {
        const personId = await personRoutes.resolve(person.tmdbId)

        await followDirector(personId)
        router.push(`/people/${personId}`)
      }}
      search={personRoutes.search}
    />
  )
}
