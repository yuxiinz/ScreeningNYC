import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import * as cheerio from 'cheerio'
import { DateTime } from 'luxon'
import type { ScrapedShowtime } from './types'
import { parseFormat, parseRuntimeMinutes, parseYear } from '../core/meta'
import { decodeHtmlEntities, normalizeWhitespace } from '../core/text'
import { APP_TIMEZONE, getTodayInAppTimezone } from '../../timezone'

const execFileAsync = promisify(execFile)

const MOMI_EVENTS_API_URL =
  'https://movingimage.org/wp-json/tribe/events/v1/events'
const MOMI_SCREENING_CATEGORY_ID = '230'
const MOMI_LOOKAHEAD_DAYS = 90
const MOMI_PAGE_SIZE = 50
const CURL_TIMEOUT_MS = 60_000
const CURL_MAX_BUFFER_BYTES = 25 * 1024 * 1024

type MomiApiCategory = {
  id?: number
  slug?: string
}

type MomiApiImage = {
  url?: string
}

type MomiApiEvent = {
  id?: number
  title?: string
  description?: string
  excerpt?: string
  start_date?: string
  timezone?: string
  url?: string
  website?: string
  image?: MomiApiImage | false | null
  categories?: MomiApiCategory[]
}

type MomiApiResponse = {
  events?: MomiApiEvent[]
  total_pages?: number
}

function cleanText(value?: string | null): string {
  return normalizeWhitespace(decodeHtmlEntities(value).replace(/\u00a0/g, ' '))
}

function buildJinaUrl(targetUrl: string): string {
  return `https://r.jina.ai/${targetUrl}`
}

function unwrapJinaContent(raw: string): string {
  const marker = 'Markdown Content:\n'
  const markerIndex = raw.indexOf(marker)

  if (markerIndex >= 0) {
    return raw.slice(markerIndex + marker.length).trim()
  }

  return raw.trim()
}

async function fetchJinaContent(targetUrl: string): Promise<string> {
  const { stdout } = await execFileAsync('curl', ['-L', buildJinaUrl(targetUrl)], {
    encoding: 'utf8',
    timeout: CURL_TIMEOUT_MS,
    maxBuffer: CURL_MAX_BUFFER_BYTES,
  })

  const text = unwrapJinaContent(typeof stdout === 'string' ? stdout : String(stdout))
  if (!text) {
    throw new Error(`[momi] Empty response from Jina proxy for ${targetUrl}`)
  }

  if (/Attention Required!|Target URL returned error 403|Cloudflare/i.test(text)) {
    throw new Error(`[momi] Events API was blocked for ${targetUrl}`)
  }

  return text
}

function buildApiUrl(page: number): string {
  const start = DateTime.fromISO(getTodayInAppTimezone(), {
    zone: APP_TIMEZONE,
  }).startOf('day')
  const end = start.plus({ days: MOMI_LOOKAHEAD_DAYS }).endOf('day')
  const url = new URL(MOMI_EVENTS_API_URL)

  url.searchParams.set('categories', MOMI_SCREENING_CATEGORY_ID)
  url.searchParams.set('start_date', start.toFormat('yyyy-MM-dd'))
  url.searchParams.set('end_date', end.toFormat('yyyy-MM-dd'))
  url.searchParams.set('per_page', String(MOMI_PAGE_SIZE))
  url.searchParams.set('page', String(page))

  return url.toString()
}

function parseApiJson(raw: string, sourceUrl: string): MomiApiResponse {
  try {
    const parsed = JSON.parse(raw) as MomiApiResponse
    if (!Array.isArray(parsed.events)) {
      throw new Error('response has no events array')
    }
    return parsed
  } catch (error) {
    throw new Error(
      `[momi] Invalid events API response from ${sourceUrl}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

function htmlToText(html?: string): string {
  if (!html) return ''
  return cleanText(cheerio.load(`<body>${html}</body>`)('body').text())
}

function extractTicketUrl(event: MomiApiEvent): string | undefined {
  const website = cleanText(event.website)
  if (website) return website

  const $ = cheerio.load(`<body>${event.description || ''}</body>`)
  const ticketLink = $('a[href]')
    .filter((_, element) => {
      const href = cleanText($(element).attr('href'))
      const label = cleanText($(element).text())
      return (
        /order tickets|purchase tickets|buy tickets|reserve|rsvp/i.test(label) ||
        /altru\d+\.sky\.blackbaud\.com|docs\.google\.com\/forms|forms\.gle\//i.test(
          href
        )
      )
    })
    .first()

  return cleanText(ticketLink.attr('href')) || undefined
}

function parseDirectorText(text: string): string | undefined {
  const match = text.match(/\bDir\.\s+(.+?)\.\s+(?:18|19|20)\d{2}\b/i)
  return match?.[1] ? cleanText(match[1]) : undefined
}

function looksLikeProgram(title: string, description: string): boolean {
  const text = `${title}\n${description}`.toLowerCase()
  return (
    text.includes('opening night') ||
    text.includes('double feature') ||
    text.includes('festival') ||
    text.includes('shorts') ||
    text.includes('program') ||
    text.includes('discussion with filmmakers') ||
    text.includes('free with rsvp')
  )
}

export function mapMomiApiEvent(event: MomiApiEvent): ScrapedShowtime | null {
  const eventId = Number(event.id)
  const movieTitle = cleanText(event.title)
  const sourceUrl = cleanText(event.url)
  const startTimeRaw = cleanText(event.start_date)
  const categories = event.categories || []
  const isScreening = categories.some(
    (category) =>
      category.id === Number(MOMI_SCREENING_CATEGORY_ID) ||
      cleanText(category.slug).toLowerCase() === 'screening'
  )

  if (!Number.isFinite(eventId) || !movieTitle || !sourceUrl || !startTimeRaw) {
    return null
  }
  if (!isScreening) return null

  const description = htmlToText(event.description)
  const overview = htmlToText(event.excerpt) || description || undefined
  const treatAsProgram = looksLikeProgram(movieTitle, description)

  return {
    movieTitle,
    shownTitle: movieTitle,
    startTimeRaw,
    ticketUrl: extractTicketUrl(event),
    sourceUrl,
    rawFormat: treatAsProgram ? undefined : parseFormat(description),
    sourceShowtimeId: `momi_event_${eventId}`,
    directorText: treatAsProgram ? undefined : parseDirectorText(description),
    releaseYear: treatAsProgram ? undefined : parseYear(description),
    runtimeMinutes: treatAsProgram ? undefined : parseRuntimeMinutes(description),
    overview,
    posterUrl:
      event.image && typeof event.image === 'object'
        ? cleanText(event.image.url) || undefined
        : undefined,
  }
}

export function parseMomiApiResponse(raw: string, sourceUrl = MOMI_EVENTS_API_URL) {
  const response = parseApiJson(raw, sourceUrl)
  return {
    rows: (response.events || [])
      .map(mapMomiApiEvent)
      .filter((row): row is ScrapedShowtime => Boolean(row)),
    totalPages: Math.max(1, Number(response.total_pages) || 1),
  }
}

export async function scrapeMomiShowtimes(): Promise<ScrapedShowtime[]> {
  const rows: ScrapedShowtime[] = []
  const seen = new Set<string>()
  let page = 1
  let totalPages = 1

  do {
    const apiUrl = buildApiUrl(page)
    const raw = await fetchJinaContent(apiUrl)
    const parsed = parseMomiApiResponse(raw, apiUrl)
    totalPages = parsed.totalPages

    for (const row of parsed.rows) {
      const key = row.sourceShowtimeId || `${row.movieTitle}__${row.startTimeRaw}`
      if (seen.has(key)) continue
      seen.add(key)
      rows.push(row)
    }

    page += 1
  } while (page <= totalPages)

  if (rows.length === 0) {
    throw new Error('[momi] Official events API returned no screening showtimes')
  }

  console.log(
    `[momi] Official events API parsed ${rows.length} screening showtimes across ${totalPages} page(s)`
  )

  return rows
}
