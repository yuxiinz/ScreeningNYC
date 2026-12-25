// lib/ingest/core/url.ts

// URL parsing that reports bad input as null, so adapters can fall back
// without a catch block (adapters must rethrow every error they catch).
export function parseUrl(input: string, base?: string): URL | null {
  try {
    return new URL(input, base)
  } catch {
    return null
  }
}

export function buildAbsoluteUrl(
  baseUrl: string,
  maybeRelative?: string | null
): string | undefined {
  if (!maybeRelative) return undefined

  return parseUrl(maybeRelative, baseUrl)?.toString()
}

export function pickFirstAbsoluteUrl(
  baseUrl: string,
  candidates: Array<string | null | undefined>
): string | undefined {
  for (const candidate of candidates) {
    const abs = buildAbsoluteUrl(baseUrl, candidate)
    if (abs) return abs
  }

  return undefined
}