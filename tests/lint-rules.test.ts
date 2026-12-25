import assert from 'node:assert/strict'
import test from 'node:test'

import { ESLint } from 'eslint'

// The project rules in eslint.config.mjs replace prose instructions. These
// cases prove each rule still fires for the files it is meant to cover.
// Virtual file paths cannot be resolved by the import plugin's graph rules.
const eslint = new ESLint({
  overrideConfig: { rules: { 'import/no-cycle': 'off', 'import/no-unresolved': 'off' } },
})

async function ruleMessages(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath })
  return result.messages
    .filter((message) =>
      ['no-restricted-syntax', 'no-restricted-imports'].includes(message.ruleId || '')
    )
    .map((message) => message.message)
}

test('adapters may not swallow errors', async () => {
  const messages = await ruleMessages(
    'lib/ingest/adapters/example-adapter.ts',
    `export async function scrape(load: () => Promise<string>) {
  try {
    return await load()
  } catch {
    return ''
  }
}
`
  )
  assert.ok(messages.some((message) => message.startsWith('Adapters must not swallow errors')))
})

test('adapters may rethrow after checking for a missing page', async () => {
  const messages = await ruleMessages(
    'lib/ingest/adapters/example-adapter.ts',
    `import { isMissingPageError } from '../core/http'
export async function scrape(load: () => Promise<string>) {
  try {
    return await load()
  } catch (error) {
    if (!isMissingPageError(error)) throw error
    return null
  }
}
`
  )
  assert.deepEqual(messages, [])
})

test('adapters may not import the database or persistence services', async () => {
  for (const source of ['@/lib/prisma', '../services/persist-service', '@/lib/movie/persistence', '@prisma/client']) {
    const messages = await ruleMessages(
      'lib/ingest/adapters/example-adapter.ts',
      `import { x } from '${source}'\nexport const y = x\n`
    )
    assert.ok(
      messages.some((message) => message.includes('Adapters return ScrapedShowtime[]')),
      source
    )
  }
})

test('public pages and cache loaders may not write to the database', async () => {
  const cases: Array<[string, string]> = [
    ['lib/cache/public-data.ts', `import { upsertMovie } from '@/lib/movie/persistence'\nexport const load = upsertMovie\n`],
    ['app/(browse)/films/[id]/page.tsx', `import { prisma } from '@/lib/prisma'\nexport default async function Page() { await prisma.movie.update({ where: { id: 1 }, data: {} }); return null }\n`],
    ['app/(browse)/people/[id]/page.tsx', `import { syncMovieDirectors } from '@/lib/movie/relations'\nexport default async function Page() { await syncMovieDirectors(1, []); return null }\n`],
    ['lib/cache/public-data.ts', `import { resolveMovieFromTmdbId } from '@/lib/movie/resolve'\nexport const load = resolveMovieFromTmdbId\n`],
    ['app/(browse)/page.tsx', `import { prisma } from '@/lib/prisma'\nexport default async function Page() { await prisma.$executeRaw\`delete from "Movie"\`; return null }\n`],
  ]

  for (const [filePath, code] of cases) {
    const messages = await ruleMessages(filePath, code)
    assert.ok(
      messages.some((message) => message.includes('Public pages and public cache loaders never write')),
      filePath
    )
  }
})

test('public pages may still read', async () => {
  const messages = await ruleMessages(
    'app/(browse)/films/[id]/page.tsx',
    `import { prisma } from '@/lib/prisma'
import { getMovieStatesForUser } from '@/lib/user-movies/service'
export default async function Page() { await prisma.movie.findMany(); await getMovieStatesForUser('u', [1]); return null }
`
  )
  assert.deepEqual(messages, [])
})

test('time zones come from APP_TIMEZONE', async () => {
  const messages = await ruleMessages(
    'lib/showtime/example.ts',
    `export const zone = 'America/New_York'\n`
  )
  assert.ok(messages.some((message) => message.startsWith('Use APP_TIMEZONE')))
})
