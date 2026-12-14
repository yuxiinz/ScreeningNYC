import { canonicalizeTitle } from '@/lib/ingest/core/screening-title'

export function normalizeMovieName(input?: string | null): string {
  return canonicalizeTitle(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
// Indexed match keys stored on Movie. Every write that sets title or
// originalTitle must also write these, so matching never has to scan the table.
// If normalizeMovieName changes, rerun scripts/backfill_movie_normalized_titles.ts.
export function buildNormalizedTitleFields(fields: {
  title: string
  originalTitle?: string | null
}) {
  return {
    normalizedTitle: normalizeMovieName(fields.title),
    normalizedOriginalTitle: fields.originalTitle
      ? normalizeMovieName(fields.originalTitle) || null
      : null,
  }
}
