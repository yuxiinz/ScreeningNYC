import assert from 'node:assert/strict'
import test from 'node:test'

import { selectJapanSocietyFilmEvents } from '../lib/ingest/adapters/japansociety-adapter'

test('selectJapanSocietyFilmEvents keeps only events in the Film category', () => {
  const events = selectJapanSocietyFilmEvents({
    events: [
      { id: '1-0', title: 'A Film', terms: { events_categories: [{ id: 9127 }] } },
      { id: 2, title: 'Kabuki', terms: { events_categories: [{ id: 12331 }] } },
      { id: 3, title: 'No terms' },
    ],
    availableEvents: 3,
  })

  assert.deepEqual(
    events.map((event) => event.title),
    ['A Film']
  )
})

test('selectJapanSocietyFilmEvents returns no events when none are films', () => {
  assert.deepEqual(selectJapanSocietyFilmEvents({ events: [] }), [])
})

test('selectJapanSocietyFilmEvents rejects an unexpected payload', () => {
  assert.throws(() => selectJapanSocietyFilmEvents([]), /no events array/)
  assert.throws(() => selectJapanSocietyFilmEvents(null), /no events array/)
})
