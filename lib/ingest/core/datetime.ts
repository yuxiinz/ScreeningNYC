// lib/ingest/core/datetime.ts

import { DateTime } from 'luxon'
import { APP_TIMEZONE } from '@/lib/timezone'
import { normalizeWhitespace } from './text'

export type ParsedTimeParts = {
  hour: number
  minute: number
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

const WEEKDAY_PATTERN =
  '(?:sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)'

function stripHtml(input?: string | null): string {
  return (input || '').replace(/<[^>]+>/g, ' ')
}

export function normalizeDateLabel(input?: string | null): string {
  return normalizeWhitespace(stripHtml(input)).replace(/\s*,\s*/g, ', ').trim()
}

export function normalizeTimeLabel(input?: string | null): string {
  return normalizeWhitespace(stripHtml(input))
    .replace(/\.(?=\d)/g, ':')
    .replace(/\s*([ap])\.?\s*m\.?$/i, (_, letter: string) => ' ' + letter.toUpperCase() + 'M')
    .trim()
}

export function inferScreeningYear(
  month: number,
  day: number,
  now: Date = new Date()
): number {
  const current = DateTime.fromJSDate(now, { zone: APP_TIMEZONE }).startOf('day')
  const currentYear = current.year

  const candidates = [currentYear - 1, currentYear, currentYear + 1]
    .map((year) => DateTime.fromObject({ year, month, day }, { zone: APP_TIMEZONE }))
    .filter((dt) => dt.isValid)

  if (!candidates.length) {
    return currentYear
  }

  let best = candidates[0]
  let bestDistance = Math.abs(best.diff(current, 'days').days)

  for (const candidate of candidates.slice(1)) {
    const distance = Math.abs(candidate.diff(current, 'days').days)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }

  return best.year
}

const DATE_LABEL = new RegExp(
  `^(?:${WEEKDAY_PATTERN},?\\s+)?([A-Za-z]+)\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$`,
  'i'
)

export function parseDateLabel(
  dateText?: string | null,
  now: Date = new Date()
): Date | null {
  const label = normalizeDateLabel(dateText)
  const named = label.match(DATE_LABEL)
  const numeric = label.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/)
  const iso = label.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!named && !numeric && !iso) return null

  const month = named ? MONTH_MAP[named[1].toLowerCase()] : Number(numeric?.[1] ?? iso?.[2])
  const day = Number(named?.[2] ?? numeric?.[2] ?? iso?.[3])
  if (!month || month > 12 || day < 1 || day > 31) return null

  const explicitYear = named?.[3] ?? numeric?.[3] ?? iso?.[1]
  const year = explicitYear
    ? Number(explicitYear) + (explicitYear.length === 2 ? 2000 : 0)
    : inferScreeningYear(month, day, now)
  const dt = DateTime.fromObject({ year, month, day }, { zone: APP_TIMEZONE })
  return dt.isValid ? dt.toJSDate() : null
}

export function parseTimeLabel(timeText?: string | null): ParsedTimeParts | null {
  const s = normalizeTimeLabel(timeText)
  if (!s) return null

  const match = s.match(/^(\d{1,2})(?::(\d{2}))?(?: (AM|PM))?$/)
  if (!match || (!match[2] && !match[3])) return null

  const hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  const meridiem = match[3]
  if (minute > 59 || hour > 23) return null
  if (!meridiem) return { hour, minute }
  if (hour < 1 || hour > 12) return null
  return { hour: hour % 12 + (meridiem === 'PM' ? 12 : 0), minute }
}

export function combineDateAndTime(
  date: Date,
  timeText?: string | null
): Date | null {
  const time = parseTimeLabel(timeText)
  if (!time) return null

  const base = DateTime.fromJSDate(date, { zone: APP_TIMEZONE })

  const dt = base.set({
    hour: time.hour,
    minute: time.minute,
    second: 0,
    millisecond: 0,
  })

  // Luxon rolls nonexistent local times forward during the spring DST gap.
  return dt.isValid && dt.hour === time.hour ? dt.toJSDate() : null
}

export function parseShowtime(input: {
  dateText?: string | null
  timeText?: string | null
  now?: Date
}): Date | null {
  const date = parseDateLabel(input.dateText, input.now)
  if (!date) return null

  return combineDateAndTime(date, input.timeText)
}

export function buildShowtimeRaw(
  dateText?: string | null,
  timeText?: string | null
): string {
  const parsed = parseShowtime({
    dateText,
    timeText,
  })

  if (parsed) {
    return formatShowtimeRaw(parsed)
  }

  return `${normalizeWhitespace(dateText)} ${normalizeWhitespace(timeText)}`.trim()
}

export function formatShowtimeRaw(date: Date): string {
  return DateTime.fromJSDate(date, { zone: APP_TIMEZONE })
    .setLocale('en-US')
    .toFormat('cccc, LLLL d, yyyy h:mm a')
}
