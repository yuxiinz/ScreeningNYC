import test from 'node:test'
import assert from 'node:assert/strict'
import { DateTime } from 'luxon'

import type { ScrapedShowtime } from '../lib/ingest/adapters/types'
import {
  mergeFilmForumDuplicateRows,
  parseFilmForumWeeklyGrid,
  resolveFilmForumTitleFields,
} from '../lib/ingest/adapters/filmforum-adapter'
import { APP_TIMEZONE } from '../lib/timezone'

test('resolveFilmForumTitleFields keeps event copy in shownTitle and base film in movieTitle', () => {
  assert.deepEqual(
    resolveFilmForumTitleFields({
      movieTitle:
        'GHOST WORLD Post-film conversation with filmmaker Terry Zwigoff and star Illeana Douglas',
      shownTitle:
        'GHOST WORLD Post-film conversation with filmmaker Terry Zwigoff and star Illeana Douglas',
      relatedMovieTitle: 'GHOST WORLD',
    }),
    {
      movieTitle: 'GHOST WORLD',
      shownTitle:
        'GHOST WORLD Post-film conversation with filmmaker Terry Zwigoff and star Illeana Douglas',
    }
  )
})

test('resolveFilmForumTitleFields strips director cut suffix into shownTitle', () => {
  assert.deepEqual(
    resolveFilmForumTitleFields({
      movieTitle: "BAD SANTA: THE DIRECTOR'S CUT",
    }),
    {
      movieTitle: 'BAD SANTA',
      shownTitle: "BAD SANTA: THE DIRECTOR'S CUT",
    }
  )
})

test('mergeFilmForumDuplicateRows prefers event metadata for duplicate showtimes', () => {
  const rows: ScrapedShowtime[] = [
    {
      movieTitle: 'Ghost World',
      startTimeRaw: 'Saturday, April 18, 2026 3:50 PM',
      ticketUrl: 'https://my.filmforum.org/events/ghost-world',
      sourceUrl: 'https://filmforum.org/film/ghost-world-zwigoff',
      posterUrl: 'https://image.tmdb.org/t/p/w500/ghost-world.jpg',
      directorText: 'Terry Zwigoff',
      releaseYear: 2001,
      runtimeMinutes: 111,
    },
    {
      movieTitle: 'Ghost World',
      shownTitle:
        'GHOST WORLD Post-film conversation with filmmaker Terry Zwigoff and star Illeana Douglas',
      startTimeRaw: 'Saturday, April 18, 2026 3:50 PM',
      ticketUrl: 'https://my.filmforum.org/ghost-world/49711',
      sourceUrl: 'https://filmforum.org/events/event/ghost-world-april-18',
      posterUrl: 'https://image.tmdb.org/t/p/w500/ghost-world.jpg',
      directorText: 'Terry Zwigoff',
      releaseYear: 2001,
      runtimeMinutes: 111,
    },
  ]

  assert.deepEqual(mergeFilmForumDuplicateRows(rows), [
    {
      movieTitle: 'Ghost World',
      shownTitle:
        'GHOST WORLD Post-film conversation with filmmaker Terry Zwigoff and star Illeana Douglas',
      startTimeRaw: 'Saturday, April 18, 2026 3:50 PM',
      ticketUrl: 'https://my.filmforum.org/ghost-world/49711',
      sourceUrl: 'https://filmforum.org/events/event/ghost-world-april-18',
      rawFormat: undefined,
      sourceShowtimeId: undefined,
      directorText: 'Terry Zwigoff',
      releaseYear: 2001,
      runtimeMinutes: 111,
      overview: undefined,
      posterUrl: 'https://image.tmdb.org/t/p/w500/ghost-world.jpg',
      tmdbTitleCandidates: undefined,
      preferMovieTitleForDisplay: undefined,
      matchedMovieTitleHint: undefined,
    },
  ])
})

test('mergeFilmForumDuplicateRows normalizes director cut titles before returning rows', () => {
  const rows: ScrapedShowtime[] = [
    {
      movieTitle: "BAD SANTA: THE DIRECTOR'S CUT",
      startTimeRaw: 'Monday, April 20, 2026 2:30 PM',
      ticketUrl: 'https://my.filmforum.org/events/bad-santa',
      sourceUrl: 'https://filmforum.org/film/bad-santa-zwigoff',
    },
  ]

  assert.deepEqual(mergeFilmForumDuplicateRows(rows), [
    {
      movieTitle: 'BAD SANTA',
      shownTitle: "BAD SANTA: THE DIRECTOR'S CUT",
      startTimeRaw: 'Monday, April 20, 2026 2:30 PM',
      ticketUrl: 'https://my.filmforum.org/events/bad-santa',
      sourceUrl: 'https://filmforum.org/film/bad-santa-zwigoff',
    },
  ])
})

const WEEKLY_GRID_HTML = `
<div id="tabs">
  <ul>
    <li class=sun><a href="#tabs-0">SUN</a></li><li class=mon><a href="#tabs-1">MON</a></li>
  </ul>
  <div class="showtimes-container">
    <div id="tabs-0"> <!-- 13 -->
      <p><strong><a href="https://filmforum.org/film/peter-sellers-pink-panther">Peter Sellers in THE PINK PANTHER</a></strong><br /> <span>11:00</span></p>
    </div>
    <div id="tabs-1"> <!-- 14 -->
      <p><strong><a href="https://filmforum.org/film/linnocente">L'INNOCENTE</a></strong><br /> <span>12:20</span> <span>8:10(OC)</span></p>
      <p><a href="https://filmforum.org/series/silent-lubitsch">SILENT LUBITSCH</a><br /><strong><a href="https://filmforum.org/film/the-oyster-princess-silent-lubitsch">THE OYSTER PRINCESS</a></strong><br /> <span>6:00</span></p>
      <p><span class="alert">Special Screening!</span><strong><a href="https://filmforum.org/film/toni-erdmann">The Archive Dive:<br />TONI ERDMANN</a></strong><br /> <span>6:00</span></p>
    </div>
  </div>
</div>`

test('parseFilmForumWeeklyGrid dates each tab and infers AM/PM for unlabeled times', () => {
  const today = DateTime.fromISO('2026-12-14', { zone: APP_TIMEZONE })
  const rows = parseFilmForumWeeklyGrid(WEEKLY_GRID_HTML, 'https://filmforum.org/now_playing', today)

  assert.deepEqual(
    rows.map((row) => [row.dateKey, row.detailUrl.replace('https://filmforum.org/film/', ''), row.startTimeRaw]),
    [
      ['2026-12-13', 'peter-sellers-pink-panther', 'Sunday, December 13, 2026 11:00 AM'],
      ['2026-12-14', 'linnocente', 'Monday, December 14, 2026 12:20 PM'],
      ['2026-12-14', 'linnocente', 'Monday, December 14, 2026 8:10 PM'],
      ['2026-12-14', 'the-oyster-princess-silent-lubitsch', 'Monday, December 14, 2026 6:00 PM'],
      ['2026-12-14', 'toni-erdmann', 'Monday, December 14, 2026 6:00 PM'],
    ]
  )
})

test('parseFilmForumWeeklyGrid rejects a tab whose date cannot be resolved', () => {
  const today = DateTime.fromISO('2026-12-14', { zone: APP_TIMEZONE })

  assert.throws(
    () =>
      parseFilmForumWeeklyGrid(
        WEEKLY_GRID_HTML.replace('<!-- 14 -->', '<!-- 20 -->'),
        'https://filmforum.org/now_playing',
        today
      ),
    /no resolvable date/
  )
})
