import { redirect } from 'next/navigation'

import { getCurrentUserId } from '@/lib/auth/require-user-id'
import LoginPanel from '@/components/auth/LoginPanel'
import { getAuthFeatureFlags } from '@/lib/auth/env'
import { getFirstSearchParamValue } from '@/lib/routing/search-params'

type LoginPageSearchParams = {
  email?: string | string[]
  redirectTo?: string | string[]
}

function getSafeRedirectTo(value?: string | string[]) {
  const candidate = getFirstSearchParamValue(value)

  // Only same-site paths: "//host" and "/\\host" are read as other origins.
  if (
    !candidate ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\')
  ) {
    return '/me'
  }

  return candidate
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<LoginPageSearchParams>
}) {
  const userId = await getCurrentUserId()
  const params = await searchParams

  if (userId) {
    redirect(getSafeRedirectTo(params.redirectTo))
  }

  const authFeatures = getAuthFeatureFlags()

  return (
    <main className="mx-auto max-w-[560px]">
      <LoginPanel
        redirectTo={getSafeRedirectTo(params.redirectTo)}
        initialEmail={getFirstSearchParamValue(params.email) || ''}
        googleEnabled={authFeatures.google}
        magicLinkEnabled={authFeatures.magicLink}
      />
    </main>
  )
}
