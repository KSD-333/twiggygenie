import { Check } from 'lucide-react'

import {
  formatIstTime,
  formatOrderStatus,
  formatOrderStatusHint,
} from '@/lib/format'
import type { Order } from '@/lib/types'
import { cn } from '@/lib/utils'

export function OrderTimeline({
  order,
  compact = false,
}: {
  order: Order
  compact?: boolean
}) {
  const steps = order.timeline.map((event) => event.status)
  const currentIndex =
    order.status === 'CANCELLED' ? -1 : steps.indexOf(order.status)

  return (
    <ol
      aria-label={`Order ${order.id} progress`}
      className="flex flex-col sm:flex-row sm:items-start"
    >
      {steps.map((step, index) => {
        const event = order.timeline[index]
        const isDelivered = order.status === 'DELIVERED'
        const isDone = index < currentIndex || isDelivered
        const isCurrent = index === currentIndex && !isDelivered
        const isUpcoming = !isDone && !isCurrent
        const hasNext = index < steps.length - 1
        const nextIsReached = index + 1 <= currentIndex || isDelivered

        return (
          <li
            key={step}
            aria-current={isCurrent ? 'step' : undefined}
            className={cn(
              'relative flex flex-1 gap-3 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center',
              hasNext && (compact ? 'pb-4' : 'pb-6')
            )}
          >
            {hasNext && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute rounded-full',
                  compact
                    ? 'top-5 left-[9px] h-[calc(100%-1.25rem)] w-0.5 sm:top-[9px] sm:left-[calc(50%+10px)] sm:h-0.5 sm:w-[calc(100%-20px)]'
                    : 'top-7 left-[13px] h-[calc(100%-1.75rem)] w-0.5 sm:top-[13px] sm:left-[calc(50%+14px)] sm:h-0.5 sm:w-[calc(100%-28px)]',
                  nextIsReached ? 'bg-primary' : 'bg-border'
                )}
              />
            )}

            <span
              className={cn(
                'relative z-10 flex shrink-0 items-center justify-center rounded-full',
                compact ? 'size-5' : 'size-7',
                isDone && 'bg-primary text-primary-foreground',
                isCurrent &&
                  'bg-primary text-primary-foreground shadow-[0_0_0_4px] shadow-primary/20',
                isUpcoming && 'border-2 border-border bg-card'
              )}
            >
              {isDone ? (
                <Check
                  className={compact ? 'size-3' : 'size-3.5'}
                  strokeWidth={3}
                  aria-hidden="true"
                />
              ) : isCurrent ? (
                <span
                  className="size-2 rounded-full bg-primary-foreground"
                  aria-hidden="true"
                />
              ) : (
                <span
                  className="size-1.5 rounded-full bg-muted-foreground/40"
                  aria-hidden="true"
                />
              )}
            </span>

            <div className="min-w-0 sm:mt-1">
              <p
                className={cn(
                  'leading-tight',
                  compact ? 'text-xs' : 'text-[13px]',
                  isUpcoming
                    ? 'font-medium text-muted-foreground'
                    : 'font-semibold text-foreground'
                )}
              >
                {formatOrderStatus(step)}
              </p>
              <p
                className={cn(
                  'mt-0.5 tabular-nums text-muted-foreground',
                  compact ? 'text-xs' : 'text-[13px]'
                )}
              >
                {event?.at ? formatIstTime(event.at) : '—'}
              </p>
              {isCurrent && !compact && (
                <p className="mt-0.5 text-xs font-medium text-accent-strong">
                  {formatOrderStatusHint(step)}
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
