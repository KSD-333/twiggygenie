'use client'

import Image from 'next/image'
import { Minus, Plus, Star } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { formatAllergens, formatINR } from '@/lib/format'
import type { Dish } from '@/lib/types'

import { DietMark } from './diet-mark'
import { SpiceMeter } from './spice-meter'

export interface DishCardProps {
  dish: Dish
  quantity: number
  busy: boolean
  onAdd: (dish: Dish) => void
  onRemove: (dish: Dish) => void
}

export function DishCard({
  dish,
  quantity,
  busy,
  onAdd,
  onRemove,
}: DishCardProps) {
  return (
    <article className="group/card flex w-[264px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm transition-shadow duration-200 hover:shadow-md">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        <Image
          src={dish.imageUrl}
          alt={dish.name}
          fill
          loading="eager"
          sizes="(max-width: 640px) 80vw, 264px"
          className="object-cover transition-transform duration-500 group-hover/card:scale-[1.04]"
        />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-2.5">
          <span className="flex items-center rounded-lg bg-background/90 px-1.5 py-1 shadow-sm backdrop-blur-sm">
            <DietMark diet={dish.diet} label={false} />
          </span>
          <span className="flex items-center gap-1 rounded-lg bg-background/90 px-1.5 py-1 text-xs font-semibold tabular-nums shadow-sm backdrop-blur-sm">
            <Star
              className="size-3 fill-primary text-accent-strong"
              aria-hidden="true"
            />
            {dish.rating.toFixed(1)}
            <span className="sr-only"> rating</span>
          </span>
        </div>
        {dish.jain && (
          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-xs font-semibold text-veg shadow-sm backdrop-blur-sm">
            <svg
              viewBox="0 0 16 16"
              className="size-3"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M13.6 2.2c.3 5.6-2.3 8.9-6.9 9.4-.4.1-.8.1-1.2.1.4-1.6.8-2.9 1.4-4-1 1.2-1.8 2.7-2.4 4.6l-1.3-.3c1-3.9 3.4-6.4 7.3-7.1-.9 1.3-2 2.5-3.4 3.6 2.9-.6 4.9-2.6 6.5-6.3Z" />
            </svg>
            Jain
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        <div>
          <h3 className="font-display text-base leading-snug font-semibold tracking-tight">
            {dish.name}
          </h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {dish.restaurantName} · {dish.etaMinutes} min
          </p>
        </div>

        <p className="line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
          {dish.description}
        </p>

        <div className="mt-auto flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <DietMark diet={dish.diet} />
            <SpiceMeter level={dish.spiceLevel} />
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {formatAllergens(dish.allergens)}
          </p>

          <div className="flex items-center justify-between gap-2 border-t pt-2.5">
            <span className="font-display text-lg leading-none font-bold tabular-nums">
              {formatINR(dish.price)}
            </span>

            {quantity > 0 ? (
              <div
                className="flex items-center gap-0.5 rounded-full border bg-background p-0.5"
                role="group"
                aria-label={`${dish.name} quantity in cart`}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 rounded-full"
                  onClick={() => onRemove(dish)}
                  disabled={busy}
                  aria-label={`Decrease ${dish.name} quantity`}
                >
                  <Minus aria-hidden="true" />
                </Button>
                <span
                  className="min-w-6 text-center text-sm font-semibold tabular-nums"
                  aria-live="polite"
                >
                  {quantity}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 rounded-full"
                  onClick={() => onAdd(dish)}
                  disabled={busy || quantity >= 20}
                  aria-label={`Add another ${dish.name}`}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-full px-3.5 font-semibold"
                onClick={() => onAdd(dish)}
                disabled={busy}
              >
                <Plus aria-hidden="true" />
                Add
              </Button>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
