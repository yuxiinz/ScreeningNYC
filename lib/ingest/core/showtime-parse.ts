import { DateTime } from 'luxon'
import { APP_TIMEZONE } from '../../timezone'
import { combineDateAndTime, parseDateLabel } from './datetime'
import { normalizeWhitespace } from './text'

export function normalizeFormat(raw?: string | null): string {
  const s = normalizeWhitespace(raw).toLowerCase()

  if (!s) return 'Standard'
  if (s.includes('70mm')) return '70mm'
  if (s.includes('35mm')) return '35mm'
  if (s.includes('16mm')) return '16mm'
  if (s.includes('super-8') || s.includes('super 8')) return 'Super 8'
  if (s.includes('imax')) return 'IMAX'
  if (s.includes('3d')) return '3D'
  if (s.includes('dolby')) return 'Dolby'
  if (s.includes('digital')) return 'Digital'
  if (s.includes('4k dcp')) return '4K DCP'
  if (s.includes('dcp')) return 'DCP'

  return 'Standard'
}

// Parse offset-bearing instants before local labels. Never hand an unzoned
// cinema time to Date.parse, which would use the worker's system time zone.
export function parseStartTime(raw: string, now = new Date()): Date | null {
  const cleaned = normalizeWhitespace(raw)
  if (!cleaned) return null

  const timestamp = cleaned.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2}.*)$/i)
  if (timestamp && !/[ap]\.?\s*m\.?$/i.test(cleaned)) {
    const [, date, hour, rest] = timestamp
    const dt = DateTime.fromISO(`${date}T${hour}:${rest}`, {
      zone: APP_TIMEZONE,
      setZone: true,
    })
    return dt.isValid && dt.hour === Number(hour) ? dt.toJSDate() : null
  }

  const label = cleaned
    .replace(/(\d{1,2}:\d{2}):00(?=\s*[ap]\.?m\.?$)/i, '$1')
    .replace(/\s+at\s+/i, ' ')
    .replace(/,\s+/g, ' ')
    .replace(/(\d{1,2}:\d{2}\s*[ap]m)\s+(\d{4})$/i, '$2 $1')
  const match = label.match(/^(.+?)\s+(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?|\d{1,2}:\d{2})$/i)
  const date = parseDateLabel(match?.[1] ?? label, now)
  if (!date) return null

  // Preserve the existing noon convention for date-only listings.
  return combineDateAndTime(date, match?.[2] ?? '12:00 PM')
}
