// lib/ingest/core/http.ts

import { fetchText, isHttpError } from '@/lib/http/server-fetch'

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml',
  'Accept-Language': 'en-US,en;q=0.9',
}

// A page the source itself links to but no longer serves. Adapters may skip
// such pages; any other fetch failure must fail the theater, because a
// "successful" run cancels every showtime it did not see.
export function isMissingPageError(error: unknown): boolean {
  return isHttpError(error) && (error.status === 404 || error.status === 410)
}

export async function fetchHtml(url: string): Promise<string> {
  const res = await fetchText(url, {
    timeout: 20000,
    headers: DEFAULT_HEADERS,
  })

  return res.data
}
