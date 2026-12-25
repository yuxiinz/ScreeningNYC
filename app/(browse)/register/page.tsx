import { redirect } from 'next/navigation'

import { getCurrentUserId } from '@/lib/auth/require-user-id'
import RegisterForm from '@/components/auth/RegisterForm'

export default async function RegisterPage() {
  const userId = await getCurrentUserId()

  if (userId) {
    redirect('/me')
  }

  return (
    <main className="mx-auto max-w-[560px]">
      <RegisterForm />
    </main>
  )
}
