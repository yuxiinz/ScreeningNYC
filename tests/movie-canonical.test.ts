import test from 'node:test'
import assert from 'node:assert/strict'

import {
  directorTextLikelyMatches,
  isLikelyCanonicalDuplicate,
  planCanonicalMovieMerge,
  pickDistinctOriginalTitle,
  scoreCanonicalMovieTarget,
} from '../lib/movie/canonical'

test('directorTextLikelyMatches tolerates common name variants and minor typos', () => {
  assert.equal(
    directorTextLikelyMatches(
      'Phil Lord & Chris Miller',
      'Phil Lord, Christopher Miller'
    ),
    true
  )

  assert.equal(
    directorTextLikelyMatches(
      'Joel Cohen, Ethan Coen',
      'Joel Coen'
    ),
    true
  )
})

test('pickDistinctOriginalTitle prefers distinct non-English aliases over redundant TMDB originals', () => {
  assert.equal(
    pickDistinctOriginalTitle('Panda', [
      'Panda',
      '伤寒杂病论',
      '傷寒雜病論',
    ]),
    '伤寒杂病论'
  )
})

test('isLikelyCanonicalDuplicate allows TMDB/local merges despite placeholder year drift', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 2161,
        title: 'Project Hail Mary',
        originalTitle: null,
        directorText: 'Phil Lord, Christopher Miller',
        releaseDate: new Date('2026-02-13T00:00:00.000Z'),
        tmdbId: 687163,
      },
      {
        id: 19783,
        title: 'Project Hail Mary',
        originalTitle: null,
        directorText: 'Phil Lord & Chris Miller',
        releaseDate: new Date('2025-01-01T00:00:00.000Z'),
        tmdbId: null,
      }
    ),
    true
  )
})

test('isLikelyCanonicalDuplicate matches localized rows through originalTitle aliases', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 412,
        title: 'Two Mountains Weighing Down My Chest',
        originalTitle: null,
        directorText: 'Haonan Wang',
        releaseDate: new Date('2025-05-15T00:00:00.000Z'),
        tmdbId: 1400123,
      },
      {
        id: 913,
        title: '东山飘雨西山晴',
        originalTitle: 'Two Mountains Weighing Down My Chest',
        directorText: 'Haonan Wang',
        releaseDate: new Date('2025-01-01T00:00:00.000Z'),
        tmdbId: null,
      }
    ),
    true
  )
})

test('isLikelyCanonicalDuplicate keeps curatorial program prefixes mergeable when the single-film title is intact', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 29010,
        title: 'Paint Me a Road Out of Here',
        originalTitle: 'Paint Me a Road Out of Here',
        directorText: 'Catherine Gund',
        releaseDate: new Date('2024-01-01T00:00:00.000Z'),
        tmdbId: 1283226,
      },
      {
        id: 60553,
        title: 'ARTIST LEGACY PGM 7 PAINT ME A ROAD OUT OF HERE',
        originalTitle: null,
        directorText: 'Catherine Gund',
        releaseDate: new Date('2024-01-01T00:00:00.000Z'),
        tmdbId: null,
      }
    ),
    true
  )
})

test('isLikelyCanonicalDuplicate refuses to merge double-bill titles into a single film', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 29536,
        title: 'La mort de Molière',
        originalTitle: 'La mort de Molière',
        directorText: 'Robert Wilson',
        releaseDate: new Date('1994-01-01T00:00:00.000Z'),
        tmdbId: 927799,
      },
      {
        id: 57868,
        title: 'STATIONS + LA MORT DE MOLIÈRE',
        originalTitle: null,
        directorText: null,
        releaseDate: new Date('1982-01-01T00:00:00.000Z'),
        tmdbId: null,
      }
    ),
    false
  )
})

test('isLikelyCanonicalDuplicate refuses program-header substring matches like PGM 1 vs PGM 11', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 60537,
        title: 'ALLEN GINSBERG PGM 1',
        originalTitle: null,
        directorText: null,
        releaseDate: new Date('1959-01-01T00:00:00.000Z'),
        tmdbId: null,
      },
      {
        id: 60539,
        title: 'Rolling Thunder Revue: A Bob Dylan Story by Martin Scorsese',
        originalTitle: 'ALLEN GINSBERG PGM 11: ROLLING THUNDER REVUE',
        directorText: 'Martin Scorsese',
        releaseDate: new Date('2019-01-01T00:00:00.000Z'),
        tmdbId: 574638,
      }
    ),
    false
  )
})

test('isLikelyCanonicalDuplicate refuses loose one-word containment matches', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 57816,
        title: 'CREELEY',
        originalTitle: null,
        directorText: null,
        releaseDate: new Date('1982-01-01T00:00:00.000Z'),
        tmdbId: null,
      },
      {
        id: 57817,
        title: 'Two: Creeley/McClure',
        originalTitle: 'CREELEY/BRAKHAGE',
        directorText: 'Stan Brakhage',
        releaseDate: new Date('1965-01-01T00:00:00.000Z'),
        tmdbId: 146810,
      }
    ),
    false
  )
})

test('isLikelyCanonicalDuplicate refuses series-prefix containment without directors on both sides', () => {
  // Anthology "Narrow Rooms" series: the program row's alias is the series name,
  // which every film of the series carries in its own alias.
  const program = {
    id: 140629,
    title: 'Narrow Rooms: 2 X HISAYASU SATŌ',
    originalTitle: 'Narrow Rooms',
    directorText: null,
    releaseDate: new Date('1989-01-01T00:00:00.000Z'),
    tmdbId: null,
  }

  for (const film of [
    {
      id: 105692,
      title: 'Jerker',
      originalTitle: 'Narrow Rooms: JERKER',
      directorText: 'Hugh Harrison',
      releaseDate: new Date('1991-01-01T00:00:00.000Z'),
      tmdbId: 279368,
    },
    {
      id: 25333,
      title: 'Strangers on a Train',
      originalTitle: 'Narrow Rooms: STRANGERS ON A TRAIN',
      directorText: 'Alfred Hitchcock',
      releaseDate: new Date('1951-06-27T00:00:00.000Z'),
      tmdbId: 845,
    },
  ]) {
    assert.equal(isLikelyCanonicalDuplicate(program, film, [program.title]), false)
    assert.equal(isLikelyCanonicalDuplicate(film, program), false)
  }
})

test('isLikelyCanonicalDuplicate refuses to merge different tmdb ids', () => {
  assert.equal(
    isLikelyCanonicalDuplicate(
      {
        id: 7354,
        title: 'Funny Games',
        originalTitle: 'Funny Games',
        directorText: 'Michael Haneke',
        releaseDate: new Date('1997-01-01T00:00:00.000Z'),
        tmdbId: 10234,
      },
      {
        id: 18833,
        title: 'Funny Games',
        originalTitle: 'Funny Games',
        directorText: 'Michael Haneke',
        releaseDate: new Date('2008-01-01T00:00:00.000Z'),
        tmdbId: 8461,
      }
    ),
    false
  )
})

test('planCanonicalMovieMerge stops before merge when a local row bridges multiple tmdb ids', () => {
  const plan = planCanonicalMovieMerge({
    currentMovie: {
      id: 60554,
      title: 'JORDAN BELSON RARITIES',
      originalTitle: null,
      directorText: null,
      releaseDate: new Date('2026-01-01T00:00:00.000Z'),
      tmdbId: null,
      posterUrl: null,
      imdbUrl: null,
      showtimeCount: 1,
    },
    candidates: [
      {
        id: 18624,
        title: 'Untitled Labyrinth Sequel',
        originalTitle: null,
        directorText: 'Robert Eggers',
        releaseDate: new Date('2026-01-01T00:00:00.000Z'),
        tmdbId: 452381,
        posterUrl: null,
        imdbUrl: null,
        showtimeCount: 0,
      },
      {
        id: 18966,
        title: 'Untitled Mission: Impossible 9',
        originalTitle: null,
        directorText: null,
        releaseDate: new Date('2026-01-01T00:00:00.000Z'),
        tmdbId: 1637876,
        posterUrl: null,
        imdbUrl: null,
        showtimeCount: 0,
      },
    ],
  })

  assert.equal(plan.kind, 'conflict')
  if (plan.kind !== 'conflict') {
    assert.fail('expected a conflict plan')
  }

  assert.deepEqual(plan.tmdbIds, [452381, 1637876])
  assert.deepEqual(
    plan.rows.map((row) => row.id),
    [60554, 18624, 18966]
  )
})

test('scoreCanonicalMovieTarget strongly prefers TMDB-backed rows', () => {
  const tmdbScore = scoreCanonicalMovieTarget({
    title: 'Mother Mary',
    originalTitle: 'Mother Mary',
    posterUrl: 'https://image.tmdb.org/t/p/w500/example.jpg',
    imdbUrl: 'https://www.imdb.com/title/tt1234567',
    tmdbId: 1102883,
    showtimeCount: 34,
  })

  const localScore = scoreCanonicalMovieTarget({
    title: 'MOTHER MARY: Q&A with Filmmaker David Lowery',
    originalTitle: null,
    posterUrl: null,
    imdbUrl: null,
    tmdbId: null,
    showtimeCount: 3,
  })

  assert.ok(tmdbScore > localScore)
})
