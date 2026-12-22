'use client'

import { useState } from 'react'
import { Bell, Check, Clock, Store } from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { Restaurant } from '@/lib/types'

export function RestaurantClosedCard({
  restaurant,
  opensAt,
  message,
  busy,
  onShowOpen,
}: {
  restaurant: Restaurant
  opensAt: string
  message: string
  busy: boolean
  onShowOpen: () => void
}) {
  const [reminded, setReminded] = useState(false)

  return (
    <section
      aria-label={`${restaurant.name} is closed`}
      className="w-full max-w-[460px] overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm"
    >
      <div className="flex items-start gap-3 border-b bg-accent/60 p-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background text-accent-strong shadow-sm">
          <Store className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
            Kitchen closed
          </p>
          <h3 className="mt-0.5 font-display text-base leading-snug font-semibold">
            {restaurant.name} is closed right now
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-muted-foreground">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            Opens at {opensAt}
            <span aria-hidden="true">·</span>
            {restaurant.cuisine}
          </p>
        </div>
      </div>

      <div className="p-3.5">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {message}
        </p>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            className="h-9 rounded-full px-4 font-semibold"
            onClick={onShowOpen}
            disabled={busy}
          >
            Show open kitchens
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 rounded-full px-4"
            onClick={() => setReminded(true)}
            disabled={reminded || busy}
          >
            {reminded ? (
              <>
                <Check aria-hidden="true" />
                Reminder set
              </>
            ) : (
              <>
                <Bell aria-hidden="true" />
                Notify me at {opensAt}
              </>
            )}
          </Button>
        </div>
      </div>
    </section>
  )
}
