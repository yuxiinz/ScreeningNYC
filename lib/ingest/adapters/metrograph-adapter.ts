import * as cheerio from 'cheerio'
import type { AnyNode } from 'domhandler'
import type { ScrapedShowtime, TheaterAdapterConfig } from './types'
import { fetchHtml } from '../core/http'
import { normalizeWhitespace } from '../core/text'
import { buildAbsoluteUrl } from '../core/url'

const METROGRAPH_TICKETING_URL =
  'https://t.metrograph.com/Browsing/Cinemas/Details/9999'

function getTicketingUrl(sourceUrl: string): string {
  try {
    const url = new URL(sourceUrl)
    if (url.hostname === 't.metrograph.com') {
      return url.toString()
    }
  } catch {
    // Use the official ticketing URL below.
  }

  return METROGRAPH_TICKETING_URL
}

function extractSourceShowtimeId(
  pageUrl: string,
  href?: string | null
): string | undefined {
  const absoluteHref = buildAbsoluteUrl(pageUrl, href)
  if (!absoluteHref) return undefined

  try {
    return new URL(absoluteHref).searchParams.get('txtSessionId') || undefined
  } catch {
    return undefined
  }
}

function pickSessionFormat(
  $: cheerio.CheerioAPI,
  sessionLink: cheerio.Cheerio<AnyNode>
): string | undefined {
  const formats = sessionLink
    .find('img[alt]')
    .map((_, image) => normalizeWhitespace($(image).attr('alt')))
    .get()
    .filter(Boolean)

  return formats[0] || undefined
}

export function parseMetrographTicketingPage(
  html: string,
  pageUrl = METROGRAPH_TICKETING_URL
): ScrapedShowtime[] {
  const $ = cheerio.load(html)
  const rows: ScrapedShowtime[] = []
  const seen = new Set<string>()

  $('.film-list .film-item').each((_, filmElement) => {
    const film = $(filmElement)
    const movieTitle = normalizeWhitespace(film.find('h3.film-title').first().text())
    if (!movieTitle) return

    const detailHref = film.find('.film-header a[href]').first().attr('href')
    const sourceUrl = buildAbsoluteUrl(pageUrl, detailHref)
    const posterUrl = buildAbsoluteUrl(
      pageUrl,
      film.find('.movie-image img:not(.rating-image)').first().attr('src')
    )

    film.find('.session').each((__, sessionElement) => {
      const session = $(sessionElement)
      const dateLabel = normalizeWhitespace(session.find('.session-date').first().text())
      if (!dateLabel) return

      session.find('a.session-time[href]').each((___, linkElement) => {
        const link = $(linkElement)
        const time = link.find('time').first()
        const localDateTime = normalizeWhitespace(time.attr('datetime'))
        const timeText = normalizeWhitespace(time.text() || link.text())
        const startTimeRaw = localDateTime || `${dateLabel} ${timeText}`.trim()
        if (!startTimeRaw || !timeText) return

        const ticketUrl = buildAbsoluteUrl(pageUrl, link.attr('href'))
        const sourceShowtimeId = extractSourceShowtimeId(pageUrl, link.attr('href'))
        const dedupeKey =
          sourceShowtimeId || `${movieTitle}__${startTimeRaw}__${ticketUrl || ''}`
        if (seen.has(dedupeKey)) return
        seen.add(dedupeKey)

        rows.push({
          movieTitle,
          shownTitle: movieTitle,
          startTimeRaw,
          ticketUrl,
          sourceUrl,
          rawFormat: pickSessionFormat($, link),
          sourceShowtimeId,
          posterUrl,
        })
      })
    })
  })

  return rows
}

export async function scrapeMetrographShowtimes(
  config: TheaterAdapterConfig
): Promise<ScrapedShowtime[]> {
  const ticketingUrl = getTicketingUrl(config.sourceUrl)
  const html = await fetchHtml(ticketingUrl)
  const rows = parseMetrographTicketingPage(html, ticketingUrl)

  if (rows.length === 0) {
    throw new Error(
      `[metrograph] Official ticketing page returned no parseable showtimes: ${ticketingUrl}`
    )
  }

  console.log(`[metrograph] Official ticketing rows parsed: ${rows.length}`)
  return rows
}
