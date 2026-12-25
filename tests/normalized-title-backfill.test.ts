import assert from 'node:assert/strict'
import test from 'node:test'

process.env.DATABASE_URL ||= 'postgresql://localhost:5432/screeningnyc-test'

// Movie.normalizedTitle / normalizedOriginalTitle are stored copies of
// normalizeMovieName output and are what matching looks up.
const EXPECTED: Record<string, string> = {
  'The Matrix': 'the matrix',
  'Sirât': 'sirat',
  'Amélie (2001)': 'amelie',
  'IN THE MOOD FOR LOVE': 'in the mood for love',
  'Dune: Part Three in 70MM': 'dune part three',
  'Seven Samurai + Q&A': 'seven samurai',
  'Ran 4K Restoration': 'ran 4k restoration',
  "L'Avventura": 'lavventura',
  'Jeanne Dielman, 23 quai du Commerce, 1080 Bruxelles': 'jeanne dielman 23 quai du commerce 1080 bruxelles',
  '花样年华': '花样年华',
}

test('normalizeMovieName output is unchanged (stored normalized titles depend on it)', async () => {
  const { normalizeMovieName } = await import('../lib/movie/normalize')
  const actual = Object.fromEntries(
    Object.keys(EXPECTED).map((title) => [title, normalizeMovieName(title)])
  )

  assert.deepEqual(
    actual,
    EXPECTED,
    'normalizeMovieName changed. Stored Movie.normalizedTitle values are now stale: ' +
      'update EXPECTED and run `npm run backfill:movie-normalized-titles` against every database.'
  )
})
