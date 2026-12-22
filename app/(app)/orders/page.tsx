import type { Metadata } from 'next'

import { OrdersView } from '@/components/orders/orders-view'

export const metadata: Metadata = {
  title: 'Orders',
  description:
    'Track a live Twiggy Genie order from placed to delivered, and reorder favourites in one tap.',
}

export default function OrdersPage() {
  return <OrdersView />
}
