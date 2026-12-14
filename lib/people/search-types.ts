export type DirectorPersonSearchResult = {
  kind: 'person'
  id: number
  name: string
  tmdbId: number | null
  filmCount: number
  screeningFilmCount: number
}

// A film currently screening in NYC whose director is only known as text
// (no linked Person), matched by its directorText.
export type DirectorScreeningFilmSearchResult = {
  kind: 'screening-film'
  id: number
  title: string
  directorText: string
}

export type DirectorSearchResult =
  | DirectorPersonSearchResult
  | DirectorScreeningFilmSearchResult

export type MeDirectorSearchExternalResult = {
  source: 'TMDB'
  tmdbId: number
  name: string
}
