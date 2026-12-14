import path from 'node:path'
import type { Page } from 'playwright-core'
import {
  defaultScreeningNycStateDir,
  openPersistentBrowserSession,
  type BrowserChannel,
} from '../core/browser-session'
import {
  responseLooksBlocked,
  SourceAccessBlockedError,
} from '../core/source-access'

const DEFAULT_BROWSER_TIMEOUT_MS = 45_000
const DEFAULT_MAX_SHOW_MORE_CLICKS = 20

type MomaBrowserListingResult = {
  cardCount: number
  html: string
  showMoreClicks: number
  title: string
  url: string
}

function readBooleanEnv(name: string, fallback: boolean) {
  const raw = process.env[name]?.trim().toLowerCase()
  if (!raw) return fallback
  if (['1', 'true', 'yes', 'on'].includes(raw)) return true
  if (['0', 'false', 'no', 'off'].includes(raw)) return false
  return fallback
}

function readIntEnv(name: string, fallback: number) {
  const raw = process.env[name]?.trim()
  const value = raw ? Number(raw) : NaN
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}

function readChannelEnv(): BrowserChannel {
  const raw = process.env.MOMA_BROWSER_CHANNEL?.trim().toLowerCase()
  if (raw === 'chromium' || raw === 'msedge') {
    return raw
  }
  return 'chrome'
}

function getBrowserConfig() {
  const profileDir =
    process.env.MOMA_BROWSER_PROFILE_DIR?.trim() ||
    defaultScreeningNycStateDir('moma-profile')

  const artifactDir =
    process.env.MOMA_BROWSER_ARTIFACT_DIR?.trim() ||
    defaultScreeningNycStateDir('moma-artifacts')

  return {
    artifactDir,
    channel: readChannelEnv(),
    headless: readBooleanEnv('MOMA_BROWSER_HEADLESS', true),
    maxShowMoreClicks: readIntEnv(
      'MOMA_BROWSER_MAX_SHOW_MORE_CLICKS',
      DEFAULT_MAX_SHOW_MORE_CLICKS
    ),
    timeoutMs: readIntEnv('MOMA_BROWSER_TIMEOUT_MS', DEFAULT_BROWSER_TIMEOUT_MS),
    userDataDir: profileDir,
  }
}

async function getEventCardCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scoped = document.querySelectorAll(
      '[data-pagination-insertion] a[href*="/calendar/events/"]'
    ).length

    if (scoped > 0) {
      return scoped
    }

    return document.querySelectorAll('a[href*="/calendar/events/"]').length
  })
}

async function pageLooksBlocked(page: Page): Promise<boolean> {
  return responseLooksBlocked({
    body: `${await page.title()}\n${await page.content()}`,
  })
}

async function waitForListingReady(page: Page, listingUrl: string, timeoutMs: number) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeoutMs) {
    const count = await getEventCardCount(page)
    if (count > 0) {
      return count
    }

    await page.waitForTimeout(1_000)
  }

  if (await pageLooksBlocked(page)) {
    throw new SourceAccessBlockedError({
      theaterSlug: 'moma',
      sourceUrl: listingUrl,
      detail:
        'MoMA browser session remained on a Cloudflare/WAF challenge page. Warm the persistent browser profile manually or move the scraper to a more trusted exit IP.',
    })
  }

  throw new Error(
    `[moma] Browser listing page loaded without challenge resolution, but no event cards became visible: ${listingUrl}`
  )
}

function getShowMoreLocator(page: Page) {
  return page
    .locator('button, a, [role="button"]')
    .filter({ hasText: /show more events/i })
    .first()
}

async function waitForCardGrowth(page: Page, previousCount: number, timeoutMs: number) {
  try {
    await page.waitForFunction(
      (prev) => {
        const scoped = document.querySelectorAll(
          '[data-pagination-insertion] a[href*="/calendar/events/"]'
        ).length
        const fallback = document.querySelectorAll('a[href*="/calendar/events/"]').length
        const count = scoped > 0 ? scoped : fallback
        return count > prev
      },
      previousCount,
      { timeout: timeoutMs }
    )
  } catch {
    return await getEventCardCount(page)
  }

  return await getEventCardCount(page)
}

async function expandShowMoreEvents(
  page: Page,
  maxShowMoreClicks: number,
  timeoutMs: number
) {
  let cardCount = await getEventCardCount(page)
  let clicks = 0
  let stagnantRounds = 0

  while (clicks < maxShowMoreClicks) {
    const showMore = getShowMoreLocator(page)
    const isVisible = await showMore.isVisible().catch(() => false)

    if (!isVisible) {
      break
    }

    await showMore.scrollIntoViewIfNeeded().catch(() => {})
    await showMore.click({ timeout: 10_000 })
    clicks += 1

    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})

    const nextCount = await waitForCardGrowth(page, cardCount, Math.min(timeoutMs, 15_000))
    if (nextCount > cardCount) {
      cardCount = nextCount
      stagnantRounds = 0
      continue
    }

    stagnantRounds += 1
    if (stagnantRounds >= 2) {
      break
    }

    await page.waitForTimeout(1_000)
  }

  return {
    cardCount,
    showMoreClicks: clicks,
  }
}

export async function fetchMomaListingHtmlWithBrowser(
  listingUrl: string
): Promise<MomaBrowserListingResult> {
  const config = getBrowserConfig()
  const artifactLabel =
    path.basename(new URL(listingUrl).pathname || 'moma-listing') || 'moma-listing'
  const session = await openPersistentBrowserSession({
    artifactDir: config.artifactDir,
    channel: config.channel,
    defaultTimeoutMs: config.timeoutMs,
    headless: config.headless,
    timezoneId: 'America/New_York',
    userDataDir: config.userDataDir,
  })

  try {
    await session.page.goto(listingUrl, {
      waitUntil: 'domcontentloaded',
    })

    await waitForListingReady(session.page, listingUrl, config.timeoutMs)
    const expanded = await expandShowMoreEvents(
      session.page,
      config.maxShowMoreClicks,
      config.timeoutMs
    )

    return {
      cardCount: expanded.cardCount,
      html: await session.page.content(),
      showMoreClicks: expanded.showMoreClicks,
      title: await session.page.title(),
      url: session.page.url(),
    }
  } catch (error) {
    const artifacts = await session.captureArtifacts(`${artifactLabel}-failure`)
    const artifactDetail =
      artifacts.htmlPath || artifacts.screenshotPath
        ? ` Diagnostics saved to ${[artifacts.htmlPath, artifacts.screenshotPath].filter(Boolean).join(', ')}.`
        : ''

    if (error instanceof SourceAccessBlockedError) {
      throw new SourceAccessBlockedError({
        theaterSlug: 'moma',
        sourceUrl: listingUrl,
        status: error.status,
        detail: `MoMA browser session remained on a Cloudflare/WAF challenge page. Warm the persistent browser profile manually or move the scraper to a more trusted exit IP.${artifactDetail}`,
      })
    }

    throw new Error(
      `[moma] Browser listing fetch failed: ${error instanceof Error ? error.message : String(error)}.${artifactDetail}`
    )
  } finally {
    await session.close()
  }
}
