import type { Metadata } from 'next'

import { LoginForm } from '@/components/auth/login-form'

export const metadata: Metadata = {
  title: 'Sign in',
  description:
    'Sign in to Twiggy Genie to see your live cart, order history and taste profile.',
}

export default function LoginPage() {
  return <LoginForm />
}
