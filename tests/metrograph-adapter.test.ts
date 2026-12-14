import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMetrographTicketingPage } from '../lib/ingest/adapters/metrograph-adapter'

test('parseMetrographTicketingPage maps official Vista ticketing sessions', () => {
  const html = `
    <div class="film-list">
      <div class="film-item">
        <div class="movie-image">
          <img src="//metro-c-web/CDN/media/entity/get/FilmPosterGraphic/f-A000000802" />
        </div>
        <div class="film-header">
          <a href="//t.metrograph.com/Browsing/Movies/Details/f-A000000802">
            <h3 class="film-title">Chungking Express</h3>
          </a>
        </div>
        <div class="session">
          <h4 class="session-date">Friday, 14 August 2026</h4>
          <a class="session-time" href="//t.metrograph.com/Ticketing/visSelectTickets.aspx?cinemacode=9999&amp;txtSessionId=30553&amp;visLang=1">
            <img alt="4K DCP" />
            <img alt="DCP" />
            <time datetime="2026-08-14T22:50:00">10:50 PM</time>
          </a>
        </div>
      </div>
    </div>
  `

  assert.deepEqual(parseMetrographTicketingPage(html), [
    {
      movieTitle: 'Chungking Express',
      shownTitle: 'Chungking Express',
      startTimeRaw: '2026-08-14T22:50:00',
      ticketUrl:
        'https://t.metrograph.com/Ticketing/visSelectTickets.aspx?cinemacode=9999&txtSessionId=30553&visLang=1',
      sourceUrl:
        'https://t.metrograph.com/Browsing/Movies/Details/f-A000000802',
      rawFormat: '4K DCP',
      sourceShowtimeId: '30553',
      posterUrl:
        'https://metro-c-web/CDN/media/entity/get/FilmPosterGraphic/f-A000000802',
    },
  ])
})
