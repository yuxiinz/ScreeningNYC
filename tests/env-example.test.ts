import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

// .env.example is the single list of configuration; this keeps it honest.
const ROOT = join(import.meta.dirname, '..')
const SOURCE_ROOTS = ['app', 'components', 'lib', 'scripts', 'auth.ts', 'prisma.config.ts', 'next.config.ts']
const RUNTIME_PROVIDED = new Set(['NODE_ENV'])
// Unregistered MoMA experiment (see lib/ingest/theaters.ts).
const EXCLUDED_FILES = new Set([
  'lib/ingest/adapters/moma-adapter.ts',
  'lib/ingest/adapters/moma-browser.ts',
  'lib/ingest/core/browser-session.ts',
])

function listSourceFiles(relativePath: string): string[] {
  const absolutePath = join(ROOT, relativePath)
  if (statSync(absolutePath).isFile()) return [relativePath]

  return readdirSync(absolutePath).flatMap((entry) =>
    listSourceFiles(join(relativePath, entry))
  )
}

function readEnvVariablesUsedByCode() {
  const names = new Set<string>()

  for (const file of SOURCE_ROOTS.flatMap(listSourceFiles)) {
    if (!/\.(ts|tsx|mts)$/.test(file) || EXCLUDED_FILES.has(file)) continue

    for (const match of readFileSync(join(ROOT, file), 'utf8').matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
      if (!RUNTIME_PROVIDED.has(match[1])) names.add(match[1])
    }
  }

  return [...names].sort()
}

function readEnvExampleVariables() {
  return readFileSync(join(ROOT, '.env.example'), 'utf8')
    .split('\n')
    .map((line) => line.match(/^([A-Z0-9_]+)=/)?.[1])
    .filter((name): name is string => Boolean(name))
    .sort()
}

test('.env.example lists exactly the environment variables the code reads', () => {
  assert.deepEqual(readEnvExampleVariables(), readEnvVariablesUsedByCode())
})
