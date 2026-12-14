// Called by scheduled jobs (which run outside the web process) to refresh the
// web app's public cache through app/api/cache/revalidate.

export async function requestPublicCacheRevalidation(tags: string[]) {
  const baseUrl = process.env.REVALIDATE_BASE_URL?.trim()
  const secret = process.env.CRON_SECRET?.trim()

  if (!baseUrl) {
    console.log('[revalidate] REVALIDATE_BASE_URL is not set; skipping cache revalidation')
    return
  }

  if (!secret) {
    throw new Error('[revalidate] CRON_SECRET is required when REVALIDATE_BASE_URL is set')
  }

  const response = await fetch(new URL('/api/cache/revalidate', baseUrl), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tags }),
  })

  if (!response.ok) {
    throw new Error(
      `[revalidate] ${response.status} ${response.statusText}: ${await response.text()}`
    )
  }

  console.log(`[revalidate] revalidated tags: ${tags.join(', ')}`)
}
