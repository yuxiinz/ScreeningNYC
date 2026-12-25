import assert from 'node:assert/strict'
import test from 'node:test'
import { getPositiveIntegerParam } from '@/lib/api/route'
import { fetchJson, isHttpError } from '@/lib/http/server-fetch'
import { parseMarketplacePostUpsertBody } from '@/lib/marketplace/request-body'
import { MarketplaceValidationError } from '@/lib/marketplace/shared'

test('route ids must fit a positive database integer with no trailing characters', async () => {
  const read = (id: string) => getPositiveIntegerParam(Promise.resolve({ id }), 'id')
  assert.equal(await read('42'), 42)
  for (const raw of ['42abc', '2.4', '-5', '0', '2147483648', '1e3']) {
    assert.equal(await read(raw), null)
  }
})

test('non-object JSON is a marketplace validation error', () => {
  for (const body of [null, [], 5]) {
    assert.throws(() => parseMarketplacePostUpsertBody(body), MarketplaceValidationError)
  }
})

test('HTTP errors exclude query parameters while the actual request carries them', async (t) => {
  const url = 'https://example.com/movie'
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    assert.equal(new URL(input).searchParams.get('api_key'), 'test-key')
    return new Response('', { status: 503 })
  })
  await assert.rejects(fetchJson(url, { params: { api_key: 'test-key' } }), (error) => {
    assert.ok(isHttpError(error))
    assert.equal(error.url, url)
    assert.doesNotMatch(error.message, /test-key/)
    return true
  })
})
