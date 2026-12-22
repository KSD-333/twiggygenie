import type { Metadata } from 'next'

import { ChatView } from '@/components/chat/chat-view'

export const metadata: Metadata = {
  title: 'Chat',
  description:
    'Order food in one sentence with Twiggy Genie — live cart, profile-safe dish cards and instant order previews.',
}

export default function ChatPage() {
  return <ChatView />
}
