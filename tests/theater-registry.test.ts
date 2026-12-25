import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { THEATERS, THEATER_SLUG_GROUPS } from '../lib/ingest/theaters'

const ADAPTERS_DIR = join(import.meta.dirname, '..', 'lib', 'ingest', 'adapters')
// Adapters deliberately left out of the registry, with the reason.
const UNREGISTERED_ADAPTERS: Record<string, string> = {
  'moma-adapter.ts': 'MoMA blocks automated access (Cloudflare bot challenge)',
}

test('theater slugs are unique and lowercase', () => {
  const slugs = THEATERS.map((theater) => theater.slug)
  assert.equal(new Set(slugs).size, slugs.length)
  for (const slug of slugs) assert.match(slug, /^[a-z0-9]+$/)
})

test('CLI aliases only expand to registered theaters', () => {
  const slugs = new Set(THEATERS.map((theater) => theater.slug))

  for (const [alias, members] of Object.entries(THEATER_SLUG_GROUPS)) {
    assert.ok(!slugs.has(alias), `alias "${alias}" shadows a theater slug`)
    for (const member of members) assert.ok(slugs.has(member), `${alias} -> ${member}`)
  }
})

test('every adapter module is registered in lib/ingest/theaters.ts', async () => {
  const registeredScrapers = new Set(THEATERS.map((theater) => theater.scrape))
  const adapterFiles = readdirSync(ADAPTERS_DIR).filter(
    (file) => file.endsWith('-adapter.ts') && !(file in UNREGISTERED_ADAPTERS)
  )

  for (const file of adapterFiles) {
    const adapterModule = (await import(join(ADAPTERS_DIR, file))) as Record<string, unknown>
    const scrapers = Object.entries(adapterModule).filter(
      ([name, value]) => /^scrape\w*Showtimes$/.test(name) && typeof value === 'function'
    )

    assert.ok(scrapers.length > 0, `${file} exports no scrape*Showtimes function`)
    for (const [name, scraper] of scrapers) {
      assert.ok(registeredScrapers.has(scraper as never), `${file}: ${name} is not used by any THEATERS entry`)
    }
  }
})
