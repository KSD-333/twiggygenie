'use client'

import Image from 'next/image'
import {
  ArrowRight,
  LoaderCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { Button } from '@/components/ui/button'
import { formatINR } from '@/lib/format'
import { cn } from '@/lib/utils'

import { DietMark } from './diet-mark'

export function CartPanel({
  onClose,
  className,
}: {
  onClose?: () => void
  className?: string
}) {
  const {
    cart,
    cartCount,
    cartBill,
    isStreaming,
    sendMessage,
    setQty,
    removeFromCart,
    clearCart,
  } = useApp()

  const isEmpty = cart.length === 0
  const restaurant = cart[0]?.restaurant

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
            <span className="twiggy-halo relative flex size-1.5 rounded-full bg-veg" />
            Live cart
          </p>
          <h2 className="mt-1 font-display text-xl leading-tight font-bold tracking-tight">
            {isEmpty
              ? 'Your cart'
              : `${cartCount} item${cartCount === 1 ? '' : 's'} in your cart`}
          </h2>
          {restaurant && (
            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
              {restaurant.name} · arrives in ~{restaurant.etaMinutes} min
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!isEmpty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={clearCart}
              disabled={isStreaming}
              aria-label="Clear cart"
            >
              <Trash2 aria-hidden="true" />
              Clear
            </Button>
          )}
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-full"
              onClick={onClose}
              aria-label="Close cart"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {isEmpty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-10 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-strong">
            <ShoppingBag className="size-6" aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-base font-semibold">
              Nothing here yet
            </p>
            <p className="mx-auto mt-1 max-w-[230px] text-sm leading-relaxed text-muted-foreground">
              Add a dish from the chat and it lands here in real time.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1 h-9 rounded-full px-4"
            onClick={() => sendMessage('Spicy veg under ₹300 in 30 min')}
            disabled={isStreaming}
          >
            Suggest something
          </Button>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-5">
            <ul className="divide-y">
              {cart.map((line) => (
                <li key={line.dish.id} className="flex gap-3 py-3.5">
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
                    <Image
                      src={line.dish.imageUrl}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display text-sm leading-snug font-semibold">
                        {line.dish.name}
                      </p>
                      <p className="shrink-0 text-sm font-semibold tabular-nums">
                        {formatINR(line.lineTotal)}
                      </p>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <DietMark diet={line.dish.diet} label={false} />
                      {formatINR(line.dish.price)} each
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div
                        className="inline-flex items-center rounded-full border bg-background p-0.5"
                        role="group"
                        aria-label={`${line.dish.name} quantity`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-7 rounded-full"
                          onClick={() => setQty(line.dish.id, line.qty - 1)}
                          disabled={isStreaming}
                          aria-label={`Decrease ${line.dish.name} quantity`}
                        >
                          <Minus aria-hidden="true" />
                        </Button>
                        <span className="min-w-6 text-center text-[13px] font-semibold tabular-nums">
                          {line.qty}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-7 rounded-full"
                          onClick={() => setQty(line.dish.id, line.qty + 1)}
                          disabled={isStreaming || line.qty >= 20}
                          aria-label={`Add another ${line.dish.name}`}
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(line.dish.id)}
                        disabled={isStreaming}
                        className="rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                        aria-label={`Remove ${line.dish.name} from cart`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-auto border-t bg-card/70 px-5 pt-4 pb-5">
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Item total</dt>
                <dd className="tabular-nums">
                  {formatINR(cartBill.itemTotal)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">GST (5%)</dt>
                <dd className="tabular-nums">{formatINR(cartBill.gst)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Delivery</dt>
                <dd
                  className={cn(
                    'tabular-nums',
                    cartBill.freeDelivery && 'font-semibold text-veg'
                  )}
                >
                  {cartBill.freeDelivery
                    ? 'Free'
                    : formatINR(cartBill.deliveryFee)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Platform fee</dt>
                <dd className="tabular-nums">
                  {formatINR(cartBill.platformFee)}
                </dd>
              </div>
            </dl>

            <div className="mt-2.5 flex items-baseline justify-between border-t border-dashed pt-2.5">
              <span className="font-display text-sm font-semibold">Total</span>
              <span className="font-display text-2xl font-bold tracking-tight tabular-nums">
                {formatINR(cartBill.total)}
              </span>
            </div>

            <Button
              type="button"
              className="mt-4 h-11 w-full rounded-xl text-[15px] font-semibold"
              onClick={() => sendMessage('Preview my cart')}
              disabled={isStreaming || isEmpty}
            >
              {isStreaming ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Twiggy is on it…
                </>
              ) : (
                <>
                  Review &amp; place order
                  <ArrowRight aria-hidden="true" />
                </>
              )}
            </Button>
            <p className="mt-2.5 text-center text-xs leading-relaxed text-muted-foreground">
              Twiggy locks prices for 90 seconds when you review.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
