import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { chromium, type BrowserContext, type Page } from 'playwright-core'

export type BrowserChannel = 'chrome' | 'chromium' | 'msedge'

export type BrowserArtifactPaths = {
  htmlPath?: string
  screenshotPath?: string
}

export type PersistentBrowserSessionConfig = {
  artifactDir?: string
  channel?: BrowserChannel
  defaultTimeoutMs?: number
  headless?: boolean
  timezoneId?: string
  userDataDir: string
}

export type PersistentBrowserSession = {
  captureArtifacts: (label: string) => Promise<BrowserArtifactPaths>
  close: () => Promise<void>
  context: BrowserContext
  page: Page
}

export function defaultScreeningNycStateDir(...segments: string[]) {
  return path.join(homedir() || process.cwd(), '.screeningnyc', ...segments)
}

function sanitizeArtifactLabel(value: string) {
  return value.replace(/[^a-z0-9._-]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
}

export async function openPersistentBrowserSession(
  config: PersistentBrowserSessionConfig
): Promise<PersistentBrowserSession> {
  await mkdir(config.userDataDir, { recursive: true })

  if (config.artifactDir) {
    await mkdir(config.artifactDir, { recursive: true })
  }

  const context = await chromium.launchPersistentContext(config.userDataDir, {
    channel: config.channel || 'chrome',
    headless: config.headless ?? true,
    locale: 'en-US',
    timezoneId: config.timezoneId || 'America/New_York',
    viewport: { width: 1440, height: 1600 },
  })

  const page = context.pages()[0] || (await context.newPage())
  const timeoutMs = config.defaultTimeoutMs || 45_000

  context.setDefaultNavigationTimeout(timeoutMs)
  context.setDefaultTimeout(timeoutMs)
  page.setDefaultNavigationTimeout(timeoutMs)
  page.setDefaultTimeout(timeoutMs)

  async function captureArtifacts(label: string): Promise<BrowserArtifactPaths> {
    if (!config.artifactDir) {
      return {}
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const prefix = `${stamp}-${sanitizeArtifactLabel(label || 'artifact')}`
    const htmlPath = path.join(config.artifactDir, `${prefix}.html`)
    const screenshotPath = path.join(config.artifactDir, `${prefix}.png`)

    try {
      await writeFile(htmlPath, await page.content(), 'utf8')
    } catch {
      // Best-effort diagnostics only.
    }

    try {
      await page.screenshot({
        fullPage: true,
        path: screenshotPath,
      })
    } catch {
      // Best-effort diagnostics only.
    }

    return {
      htmlPath,
      screenshotPath,
    }
  }

  return {
    captureArtifacts,
    close: async () => {
      await context.close()
    },
    context,
    page,
  }
}
