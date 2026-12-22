import Link from 'next/link'
import { Bike, Check, CookingPot, ReceiptText } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import { formatOrderStatus, formatOrderStatusHint } from '@/lib/format'
import type { Order } from '@/lib/types'
import { cn } from '@/lib/utils'

export function LiveOrderCard({ order }: { order: Order }) {
  if (order.status === 'CANCELLED') return null

  const status = order.status
  const totalSteps = order.timeline.length
  const currentIndex = order.timeline.findIndex(
    (event) => event.status === status
  )
  const progress =
    totalSteps > 0 ? ((currentIndex + 1) / totalSteps) * 100 : 0

  const Icon =
    status === 'OUT_FOR_DELIVERY'
      ? Bike
      : status === 'PREPARING'
        ? CookingPot
        : status === 'DELIVERED'
          ? Check
          : ReceiptText

  return (
    <div className="px-4 pt-4 lg:px-6">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3 rounded-2xl border bg-card p-3 text-card-foreground shadow-sm">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
            <span className="twiggy-halo relative flex size-2 rounded-full bg-veg" />
            Live order · {order.id}
          </p>
          <p className="mt-0.5 truncate font-display text-[15px] leading-tight font-semibold">
            {formatOrderStatus(status)}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {order.restaurant.name} · {formatOrderStatusHint(status)}
          </p>
          <div
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <Link
          href="/orders"
          aria-label={`Track order ${order.id}`}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'h-8 shrink-0 rounded-full px-3.5 font-semibold'
          )}
        >
          Track
        </Link>
      </div>
    </div>
  )
}
