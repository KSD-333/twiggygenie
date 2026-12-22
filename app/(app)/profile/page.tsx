import type { Metadata } from 'next'

import { ProfileView } from '@/components/profile/profile-view'

export const metadata: Metadata = {
  title: 'Profile',
  description:
    'Set your delivery address, diet, allergens and default budget, and manage your Twiggy Genie MCP token.',
}

export default function ProfilePage() {
  return <ProfileView />
}
