import Image from 'next/image'
import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'

import { formatINR } from '@/lib/format'
import type { BlockedReason, Dish } from '@/lib/types'

export function BlockedDishCard({
  dish,
  reason,
}: {
  dish: Dish
  reason: BlockedReason
}) {
  return (
    <div className="w-full max-w-[460px] rounded-2xl border border-dashed border-destructive/40 bg-destructive/[0.045] p-3.5">
      <div className="flex items-center gap-2 text-destructive">
        <ShieldAlert className="size-4" aria-hidden="true" />
        <h3 className="text-xs font-semibold tracking-[0.14em] uppercase">
          Blocked by your profile
        </h3>
      </div>

      <div className="mt-3 flex items-start gap-3">
        <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border bg-muted">
          <Image
            src={dish.imageUrl}
            alt=""
            fill
            sizes="56px"
            className="object-cover opacity-50 grayscale"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] leading-snug font-semibold">
            {dish.name}{' '}
            <span className="font-sans text-[13px] font-medium tabular-nums text-muted-foreground">
              · {formatINR(dish.price)}
            </span>
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            {reason.reason}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-dashed border-destructive/25 pt-2.5">
        <span className="text-xs text-muted-foreground">
          Kept out of your cart automatically
        </span>
        <Link
          href="/profile"
          className="shrink-0 rounded-sm text-xs font-semibold text-accent-strong underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Update profile
        </Link>
      </div>
    </div>
  )
}
