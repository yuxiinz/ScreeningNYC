import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeMomaTimeLabel,
  parseInlineMeta,
  parseListingPage,
} from '../lib/ingest/adapters/moma-adapter'

test('parseInlineMeta extracts title, release year, and director from MoMA listing text', () => {
  assert.deepEqual(
    parseInlineMeta(`The Silent Treatment. 2025. Written
and directed by Caroline Strubbe`),
    {
      movieTitle: 'The Silent Treatment',
      directorText: 'Caroline Strubbe',
      releaseYear: 2025,
    }
  )
})

test('normalizeMomaTimeLabel collapses time ranges to the starting time label', () => {
  assert.equal(normalizeMomaTimeLabel('4:00 p.m.–6:15 p.m.'), '4:00 PM')
})

test('parseListingPage extracts listing-only showtime metadata from official MoMA HTML', () => {
  const rows = parseListingPage(`
    <ul data-pagination-insertion>
      <li>
        <h2>Sat, May 9</h2>
        <a href="/calendar/events/11410">
          <img src="/poster.jpg" alt="The Silent Treatment. 2025. Written and directed by Caroline Strubbe" />
          <p>The Silent Treatment. 2025. Written and directed by Caroline Strubbe</p>
          <p>4:00 p.m.</p>
          <p>MoMA, Floor T2</p>
        </a>
        <div data-occurrence-begin-datetime="20260509T160000"></div>
        <a href="https://membership.moma.org/tickets/film/select?id=test&event_id=11410&occ_id=32283">
          Reserve tickets
        </a>
      </li>
    </ul>
  `)

  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], {
    movieTitle: 'The Silent Treatment',
    dateText: 'Sat, May 9',
    timeText: '4:00 PM',
    locationText: 'MoMA, Floor T2',
    ticketUrl:
      'https://membership.moma.org/tickets/film/select?id=test&event_id=11410&occ_id=32283',
    sourceUrl: 'https://www.moma.org/calendar/events/11410',
    posterUrl: 'https://www.moma.org/poster.jpg',
    directorText: 'Caroline Strubbe',
    releaseYear: 2025,
    startTimeRaw: 'Saturday, May 9, 2026 4:00 PM',
    sourceShowtimeId: 'moma_occ_32283',
  })
})
