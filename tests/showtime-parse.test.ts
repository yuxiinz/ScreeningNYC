import assert from 'node:assert/strict'
import test from 'node:test'
import { Settings } from 'luxon'

import { buildShowtimeRaw, parseShowtime } from '@/lib/ingest/core/datetime'
import { parseStartTime } from '@/lib/ingest/core/showtime-parse'

test('screening labels and generated source times stay in New York on a UTC worker', () => {
  const previous = Settings.defaultZone
  Settings.defaultZone = 'UTC'
  try {
    const dateText = 'Friday, December 25, 2026'
    const timeText = '9:30AM'
    const raw = buildShowtimeRaw(dateText, timeText)
    assert.equal(raw, 'Friday, December 25, 2026 9:30 AM')
    assert.equal(parseShowtime({ dateText, timeText })?.toISOString(), '2026-12-25T14:30:00.000Z')
    assert.equal(parseStartTime(raw)?.toISOString(), '2026-12-25T14:30:00.000Z')
  } finally {
    Settings.defaultZone = previous
  }
})

test('morning showtimes, SQL timestamps and offset timestamps preserve the intended instant', () => {
  for (const raw of [
    '2026-07-14 09:15',
    '2026-07-14 09:15:00',
    '2026-07-14T09:15:00',
    '2026-07-14T13:15:00Z',
    '2026-07-14T08:15:00-05:00',
    'July 14, 2026 9:15am',
    '2026-07-14 09:15:00 AM',
    'Tue July 14 2026 9:15 a.m.',
    '7/14/26 9:15 AM',
  ]) {
    assert.equal(parseStartTime(raw)?.toISOString(), '2026-07-14T13:15:00.000Z', raw)
  }
})

test('yearless dates cross New Year in both directions', () => {
  const now = new Date('2027-01-01T02:00:00Z')
  assert.equal(parseStartTime('Jan 2 7:30PM', now)?.toISOString(), '2027-01-03T00:30:00.000Z')
  assert.equal(parseStartTime('12/30 8:00 PM', now)?.toISOString(), '2026-12-31T01:00:00.000Z')
})

test('impossible dates, missing dates and spring DST gaps are rejected', () => {
  for (const raw of ['2026-02-30 19:00', 'April 31, 2026 8 PM', '7:00 PM', '2026-03-08T02:30', 'March 8, 2026 2:30 AM']) {
    assert.equal(parseStartTime(raw), null, raw)
  }
})
