import type { Metadata } from 'next'

import { SignupForm } from '@/components/auth/signup-form'

export const metadata: Metadata = {
  title: 'Create account',
  description:
    'Create a Twiggy Genie account and tell it how you eat so every order is filtered for you.',
}

export default function SignupPage() {
  return <SignupForm />
}
