// lib/ingest/theaters.ts
//
// Single registry of every ingested theater: identity, source, location and
// scraper. Adding a theater means adding one entry here.
//
// MoMA is not listed: its calendar is behind a Cloudflare bot challenge, so
// there is no source it permits automated access to.

import type { ScrapedShowtime, TheaterAdapterConfig } from './adapters/types'
import { scrapeMetrographShowtimes } from './adapters/metrograph-adapter'
import { scrapeFilmForumShowtimes } from './adapters/filmforum-adapter'
import { scrapeIfcCenterShowtimes } from './adapters/ifc-adapter'
import { scrapeQuadCinemaShowtimes } from './adapters/quad-adapter'
import { scrapeCinemaVillageShowtimes } from './adapters/cinemavillage-adapter'
import { scrapeSpectacleShowtimes } from './adapters/spectacle-adapter'
import { scrapeRoxyShowtimes } from './adapters/roxy-adapter'
import { scrapeAnthologyShowtimes } from './adapters/anthology-adapter'
import { scrapeAngelikaShowtimes } from './adapters/angelika-adapter'
import { scrapeMomiShowtimes } from './adapters/momi-adapter'
import { scrapeBamShowtimes } from './adapters/bam-adapter'
import { scrapeParisShowtimes } from './adapters/paris-adapter'
import { scrapeNitehawkShowtimes } from './adapters/nitehawk-adapter'
import { scrapeJapanSocietyShowtimes } from './adapters/japansociety-adapter'
import { scrapeFlcShowtimes } from './adapters/filmlinc-adapter'

export type TheaterDefinition = {
  slug: string
  name: string
  sourceName: string
  sourceUrl: string
  officialSiteUrl: string
  address: string
  latitude: number
  longitude: number
  scrape: (config: TheaterAdapterConfig) => Promise<ScrapedShowtime[]>
  // Zero scraped showtimes normally means a broken scraper, so the run fails
  // and keeps existing showtimes. Set this only when the adapter validates the
  // source response, so that zero really means "no screenings scheduled".
  emptyScheduleIsValid?: boolean
}

export const THEATERS: TheaterDefinition[] = [
  {
    slug: 'metrograph',
    name: 'Metrograph',
    sourceName: 'metrograph',
    sourceUrl: 'https://t.metrograph.com/Browsing/Cinemas/Details/9999',
    officialSiteUrl: 'https://metrograph.com/',
    address: '7 Ludlow St, New York, NY 10002',
    latitude: 40.7189,
    longitude: -73.9883,
    scrape: scrapeMetrographShowtimes,
  },
  {
    slug: 'filmforum',
    name: 'Film Forum',
    sourceName: 'filmforum',
    sourceUrl: 'https://filmforum.org/now_playing',
    officialSiteUrl: 'https://filmforum.org',
    address: '209 W Houston St, New York, NY 10014',
    latitude: 40.728,
    longitude: -74.0048,
    scrape: scrapeFilmForumShowtimes,
  },
  {
    slug: 'flc',
    name: 'Film at Lincoln Center',
    sourceName: 'flc',
    sourceUrl: 'https://api.filmlinc.org/showtimes',
    officialSiteUrl: 'https://www.filmlinc.org/',
    address: '144 W 65th St, New York, NY 10023',
    latitude: 40.7737,
    longitude: -73.9833,
    scrape: scrapeFlcShowtimes,
  },
  {
    slug: 'ifc',
    name: 'IFC Center',
    sourceName: 'ifc',
    sourceUrl: 'https://www.ifccenter.com/',
    officialSiteUrl: 'https://www.ifccenter.com',
    address: '323 6th Ave, New York, NY 10014',
    latitude: 40.7306,
    longitude: -74.0017,
    scrape: scrapeIfcCenterShowtimes,
  },
  {
    slug: 'quad',
    name: 'Quad Cinema',
    sourceName: 'quad',
    sourceUrl: 'https://quadcinema.com/all/',
    officialSiteUrl: 'https://quadcinema.com',
    address: '34 W 13th St, New York, NY 10011',
    latitude: 40.7357,
    longitude: -73.997,
    scrape: scrapeQuadCinemaShowtimes,
  },
  {
    slug: 'cinemavillage',
    name: 'Cinema Village',
    sourceName: 'cinemavillage',
    sourceUrl: 'https://www.cinemavillage.com/calendar/',
    officialSiteUrl: 'https://www.cinemavillage.com/',
    address: '22 East 12th Street, New York, NY 10003',
    latitude: 40.73405325694438,
    longitude: -73.99335749814759,
    scrape: scrapeCinemaVillageShowtimes,
  },
  {
    slug: 'spectacle',
    name: 'Spectacle',
    sourceName: 'spectacle',
    sourceUrl: 'https://www.spectacletheater.com/',
    officialSiteUrl: 'https://www.spectacletheater.com/',
    address: '124 S 3rd St, Brooklyn, NY 11249',
    latitude: 40.7124693,
    longitude: -73.9628461,
    scrape: scrapeSpectacleShowtimes,
  },
  {
    slug: 'roxy',
    name: 'Roxy Cinema',
    sourceName: 'roxy',
    sourceUrl: 'https://www.roxycinemanewyork.com/now-showing/',
    officialSiteUrl: 'https://www.roxycinemanewyork.com/',
    address: '2 Avenue of the Americas, Cellar Level, New York, NY 10013',
    latitude: 40.7194085,
    longitude: -74.0049093,
    scrape: scrapeRoxyShowtimes,
  },
  {
    slug: 'momi',
    name: 'Museum of the Moving Image',
    sourceName: 'momi',
    sourceUrl:
      'https://movingimage.org/events/list/?tribe_filterbar_category_custom%5B0%5D=253&tribe_filterbar_category_custom%5B1%5D=230',
    officialSiteUrl: 'https://movingimage.org/',
    address: '36-01 35 Ave, Astoria, NY 11106',
    latitude: 40.7563252,
    longitude: -73.9238983,
    scrape: scrapeMomiShowtimes,
  },
  {
    slug: 'anthology',
    name: 'Anthology Film Archives',
    sourceName: 'anthology',
    sourceUrl:
      'https://ticketing.uswest.veezi.com/sessions/?siteToken=bsrxtagjxmgh2qy0b6p646xdcr',
    officialSiteUrl: 'https://www.anthologyfilmarchives.org',
    address: '32 Second Avenue, New York, NY 10003',
    latitude: 40.7247,
    longitude: -73.9901,
    scrape: scrapeAnthologyShowtimes,
  },
  {
    slug: 'bam',
    name: 'BAM',
    sourceName: 'bam',
    sourceUrl: 'https://www.bam.org/film/',
    officialSiteUrl: 'https://www.bam.org/',
    address: '30 Lafayette Ave, Brooklyn, NY 11217',
    latitude: 40.686462,
    longitude: -73.977705,
    scrape: scrapeBamShowtimes,
  },
  {
    slug: 'angelikanyc',
    name: 'Angelika New York',
    sourceName: 'angelika',
    sourceUrl: 'https://angelikafilmcenter.com/nyc/now-playing',
    officialSiteUrl: 'https://angelikafilmcenter.com/nyc/',
    address: '18 W Houston St, New York, NY 10012',
    latitude: 40.7257247,
    longitude: -73.9970561,
    scrape: scrapeAngelikaShowtimes,
  },
  {
    slug: 'angelikaev',
    name: 'Village East by Angelika',
    sourceName: 'angelika',
    sourceUrl: 'https://angelikafilmcenter.com/villageeast/now-playing',
    officialSiteUrl: 'https://angelikafilmcenter.com/villageeast/',
    address: '181-189 2nd Ave, New York, NY 10003',
    latitude: 40.7309569,
    longitude: -73.9863984,
    scrape: scrapeAngelikaShowtimes,
  },
  {
    slug: 'paris',
    name: 'Paris Theater',
    sourceName: 'paris',
    sourceUrl: 'https://www.paristheaternyc.com/',
    officialSiteUrl: 'https://www.paristheaternyc.com/',
    address: '4 W 58th St, New York, NY 10019',
    latitude: 40.7638,
    longitude: -73.976,
    scrape: scrapeParisShowtimes,
  },
  {
    slug: 'nitehawkwilliamsburg',
    name: 'Nitehawk Williamsburg',
    sourceName: 'nitehawk',
    sourceUrl: 'https://nitehawkcinema.com/williamsburg/',
    officialSiteUrl: 'https://nitehawkcinema.com/williamsburg/',
    address: '136 Metropolitan Ave, Brooklyn, NY 11249',
    latitude: 40.7146,
    longitude: -73.9634,
    scrape: scrapeNitehawkShowtimes,
  },
  {
    slug: 'nitehawkprospectpark',
    name: 'Nitehawk Prospect Park',
    sourceName: 'nitehawk',
    sourceUrl: 'https://nitehawkcinema.com/prospectpark/',
    officialSiteUrl: 'https://nitehawkcinema.com/prospectpark/',
    address: '188 Prospect Park W, Brooklyn, NY 11215',
    latitude: 40.6614,
    longitude: -73.9808,
    scrape: scrapeNitehawkShowtimes,
  },
  {
    slug: 'japansociety',
    name: 'Japan Society',
    sourceName: 'japansociety',
    sourceUrl: 'https://japansociety.org/wp-json/events/v1/data?limit=120',
    officialSiteUrl: 'https://japansociety.org/film/',
    address: '333 East 47th Street, New York, NY 10017',
    latitude: 40.7525569,
    longitude: -73.9682461,
    scrape: scrapeJapanSocietyShowtimes,
    // Film is one of many event types there; months without films are normal.
    emptyScheduleIsValid: true,
  },
]

// CLI aliases that expand to several theaters.
export const THEATER_SLUG_GROUPS: Record<string, string[]> = {
  angelika: ['angelikanyc', 'angelikaev'],
  nitehawk: ['nitehawkwilliamsburg', 'nitehawkprospectpark'],
}
