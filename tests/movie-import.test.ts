import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  buildTmdbQueryCandidates,
  expandTmdbQueryVariants,
} from '../lib/movie/tmdb'
import {
  detectCsvProvider,
  parseMovieCsv,
  parseFlexibleRating,
} from '../lib/user-movies/import-parser'

test('detectCsvProvider recognizes Douban headers', () => {
  const provider = detectCsvProvider(['封面', '标题', '打分日期', '条目链接'])

  assert.equal(provider, 'douban')
})

test('Douban import splits multilingual titles and keeps countries', () => {
  const csv = [
    '封面\t标题\t个人评分\t打分日期\t我的短评\t上映日期\t制片国家\t条目链接',
    'https://img9.doubanio.com/view/photo/s_ratio_poster/public/p1371691835.jpg\t秘密/Secret/Himitsu\t3\t2026/03/28\tTest review\t1999/09/25\t日本\thttps://movie.douban.com/subject/1305084/',
  ].join('\n')

  const { rows } = parseMovieCsv(csv)

  assert.equal(rows.length, 1)
  assert.equal(rows[0].title, '秘密')
  assert.deepEqual(rows[0].titleCandidates, ['秘密', 'Secret', 'Himitsu'])
  assert.equal(rows[0].rating, 3)
  assert.equal(rows[0].productionCountriesText, '日本')
  assert.equal(rows[0].releaseDate?.toISOString(), '1999-09-25T12:00:00.000Z')
})

test('Letterboxd import preserves half-star ratings', () => {
  const csv = [
    'LetterboxdURI,tmdbID,imdbID,Title,Year,Directors,Rating,WatchedDate,Review',
    'https://letterboxd.com/film/test/,603,tt0133093,The Matrix,1999,"Lana Wachowski, Lilly Wachowski",4.5,2026-03-28,Still great',
  ].join('\n')

  const { rows } = parseMovieCsv(csv)

  assert.equal(rows.length, 1)
  assert.equal(rows[0].tmdbId, 603)
  assert.equal(rows[0].rating, 4.5)
  assert.equal(rows[0].directorText, 'Lana Wachowski, Lilly Wachowski')
})

test('parseFlexibleRating rejects unsupported increments', () => {
  assert.equal(parseFlexibleRating('3.7'), undefined)
  assert.equal(parseFlexibleRating('5.5'), undefined)
  assert.equal(parseFlexibleRating('4.5'), 4.5)
})

test('expandTmdbQueryVariants restores useful search spacing for compact aliases', () => {
  assert.deepEqual(expandTmdbQueryVariants('TheGodfather'), [
    'TheGodfather',
    'The Godfather',
  ])
  assert.deepEqual(expandTmdbQueryVariants('RomanHoliday'), [
    'RomanHoliday',
    'Roman Holiday',
  ])
  assert.deepEqual(expandTmdbQueryVariants('Leplaisir'), ['Leplaisir', 'Le plaisir'])
})

test('buildTmdbQueryCandidates prefers slash aliases before the first translated title', () => {
  assert.deepEqual(
    buildTmdbQueryCandidates({
      title: '教父',
      titleCandidates: ['教父', 'TheGodfather'],
    }),
    ['TheGodfather', 'The Godfather', '教父']
  )

  assert.deepEqual(
    buildTmdbQueryCandidates({
      title: '乡愁',
      titleCandidates: ['乡愁', 'Ностальгия', '怀乡', 'Nostalghia'],
    }),
    ['Ностальгия', 'Nostalghia', '怀乡', '乡愁']
  )
})

test('invalid dates, numeric suffixes and malformed ratings are not imported as valid data', () => {
  const { rows } = parseMovieCsv('Name,WatchedDate,tmdbID,Rating\nTest,2026-02-30,12x,4.5bad')
  assert.equal(rows[0].watchedAt, undefined)
  assert.equal(rows[0].tmdbId, undefined)
  assert.equal(rows[0].rating, undefined)
})

test('import handles quoted multiline reviews and rejects unsupported columns', () => {
  const { rows } = parseMovieCsv('Name,Letterboxd URI,Review\nFilm,https://letterboxd.com/film/test/,"a,b\nc"')
  assert.equal(rows[0].reviewText, 'a,b\nc')
  assert.throws(() => parseMovieCsv('x,y\n1,2'), /Unsupported CSV columns/)
})
