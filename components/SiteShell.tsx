import { getCurrentUserId } from '@/lib/auth/require-user-id'

import Header from '@/components/Header'

export default async function SiteShell({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const userId = await getCurrentUserId()
  const isAuthenticated = Boolean(userId)

  return (
    <div className="min-h-screen bg-page-bg px-5 py-10 text-text-primary">
      <Header
        accountHref={isAuthenticated ? '/me' : '/login'}
        accountLabel={isAuthenticated ? 'ME' : 'LOGIN'}
        accountActivePrefixes={
          isAuthenticated ? ['/me'] : ['/login', '/register', '/verify-email']
        }
      />
      {children}
    </div>
  )
}
