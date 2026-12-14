import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMomiApiResponse } from '../lib/ingest/adapters/momi-adapter'

test('parseMomiApiResponse maps screening events and rejects non-screening events', () => {
  const result = parseMomiApiResponse(
    JSON.stringify({
      total_pages: 2,
      events: [
        {
          id: 10004672,
          title: 'The Untouchables (70mm)',
          description:
            '<p>Dir. Brian De Palma. 1987, 119 mins. 70mm.</p><p><a href="https://altru1282.sky.blackbaud.com/1282/tickets?txobjid=abc">Order tickets.</a></p>',
          excerpt: '<p>A landmark crime film.</p>',
          start_date: '2026-08-14 18:30:00',
          url: 'https://movingimage.org/event/the-untouchables-3/2026-08-14/',
          website: 'https://altru1282.sky.blackbaud.com/1282/tickets?txobjid=abc',
          image: { url: 'https://movingimage.org/poster.jpg' },
          categories: [{ id: 230, slug: 'screening' }],
        },
        {
          id: 10004874,
          title: 'Jim Henson Exhibition Guided Tours',
          start_date: '2026-08-13 16:00:00',
          url: 'https://movingimage.org/event/30518/2026-08-13/',
          categories: [{ id: 253, slug: 'event' }],
        },
      ],
    })
  )

  assert.equal(result.totalPages, 2)
  assert.deepEqual(result.rows, [
    {
      movieTitle: 'The Untouchables (70mm)',
      shownTitle: 'The Untouchables (70mm)',
      startTimeRaw: '2026-08-14 18:30:00',
      ticketUrl:
        'https://altru1282.sky.blackbaud.com/1282/tickets?txobjid=abc',
      sourceUrl:
        'https://movingimage.org/event/the-untouchables-3/2026-08-14/',
      rawFormat: '70mm',
      sourceShowtimeId: 'momi_event_10004672',
      directorText: 'Brian De Palma',
      releaseYear: 1987,
      runtimeMinutes: 119,
      overview: 'A landmark crime film.',
      posterUrl: 'https://movingimage.org/poster.jpg',
    },
  ])
})

test('parseMomiApiResponse fails loudly for a non-JSON proxy response', () => {
  assert.throws(
    () => parseMomiApiResponse('## Performing security verification'),
    /Invalid events API response/
  )
})
