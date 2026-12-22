'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  MapPin,
  ReceiptText,
  RotateCcw,
} from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  formatINR,
  formatIstDate,
  formatIstTime,
  formatOrderStatusHint,
} from '@/lib/format'
import type { Order, OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

import { OrderTimeline } from './order-timeline'

function ActiveOrderCard({ order }: { order: Order }) {
  const { cancelOrder } = useApp()
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const status = order.status as OrderStatus
  const canCancel = status === 'PLACED' || status === 'ACCEPTED'

  async function handleCancel() {
    if (cancelling) return
    setCancelling(true)
    setCancelError(null)
    try {
      await cancelOrder(order.id)
    } catch (error) {
      setCancelError(
        error instanceof Error ? error.message : 'Could not cancel this order.'
      )
    } finally {
      setCancelling(false)
    }
  }

  return (
    <article className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm">
      <div className="border-b bg-accent/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
            <span className="twiggy-halo relative flex size-2 rounded-full bg-veg" />
            Live · {order.id}
          </p>
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-semibold tabular-nums">
            <Clock
              className="size-3.5 text-accent-strong"
              aria-hidden="true"
            />
            {status === 'OUT_FOR_DELIVERY'
              ? 'Rider on the way'
              : `Arriving in ~${order.etaMinutes} min`}
          </span>
        </div>

        <h3 className="mt-3 font-display text-2xl leading-tight font-bold tracking-tight">
          {order.restaurant.name}
        </h3>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {formatOrderStatusHint(status)} · placed at{' '}
          {formatIstTime(order.placedAt)}
        </p>
        <p className="mt-2 flex items-start gap-1.5 text-[13px] text-muted-foreground">
          <MapPin
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>
            {order.address.line1}, {order.address.city}
          </span>
        </p>
      </div>

      <div className="p-4 sm:p-6">
        <OrderTimeline order={order} />

        <div className="mt-6 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              In this order
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-foreground/85">
              {order.items
                .map((item) => `${item.qty}× ${item.dish.name}`)
                .join(' · ')}
            </p>
          </div>
          <p className="shrink-0 font-display text-2xl font-bold tracking-tight tabular-nums sm:text-right">
            {formatINR(order.bill.total)}
          </p>
        </div>

        {canCancel && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <p className="text-xs text-muted-foreground">
              Free cancellation available before preparation starts.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cancelling}
              onClick={handleCancel}
              className="h-8 rounded-full px-3.5 text-xs font-semibold text-destructive hover:text-destructive"
            >
              {cancelling ? 'Cancelling…' : 'Cancel order'}
            </Button>
          </div>
        )}
        {cancelError && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {cancelError}
          </p>
        )}
      </div>
    </article>
  )
}

function NoActiveOrder() {
  return (
    <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed bg-card/60 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-strong">
          <ReceiptText className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h3 className="font-display text-base font-semibold">
            No live order right now
          </h3>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            When you confirm a preview in chat, the kitchen&apos;s progress
            shows up here step by step.
          </p>
        </div>
      </div>
      <Link
        href="/chat"
        className={cn(
          buttonVariants(),
          'h-10 shrink-0 rounded-full px-4 font-semibold'
        )}
      >
        Ask Twiggy for dinner
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  )
}

function PastOrderCard({ order }: { order: Order }) {
  const router = useRouter()
  const { reorder } = useApp()
  const [open, setOpen] = useState(false)

  const delivered = order.status === 'DELIVERED'
  const statusLabel = delivered ? 'Delivered' : 'Cancelled'

  function handleReorder() {
    reorder(order)
    router.push('/chat')
  }

  return (
    <article className="rounded-2xl border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg leading-tight font-bold tracking-tight">
              {order.restaurant.name}
            </h3>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold',
                delivered
                  ? 'border-veg/30 bg-veg/10 text-veg'
                  : 'border-border bg-muted text-muted-foreground'
              )}
            >
              {delivered && (
                <Check
                  className="size-3"
                  strokeWidth={3}
                  aria-hidden="true"
                />
              )}
              {statusLabel}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {formatIstDate(order.placedAt)} · {order.id} ·{' '}
            {order.restaurant.cuisine}
          </p>
        </div>
        <p className="font-display text-xl font-bold tracking-tight tabular-nums">
          {formatINR(order.bill.total)}
        </p>
      </div>

      <p className="mt-3 text-[13px] leading-relaxed text-foreground/85">
        {order.items
          .map((item) => `${item.qty}× ${item.dish.name}`)
          .join(' · ')}
      </p>

      {order.note && (
        <p className="mt-2.5 rounded-lg bg-muted/60 px-3 py-2 text-[13px] leading-relaxed text-muted-foreground">
          {order.note}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5">
        <Collapsible
          open={open}
          onOpenChange={setOpen}
          className="min-w-0 flex-1 basis-full sm:basis-auto"
        >
          <CollapsibleTrigger className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 transition-transform duration-200',
                open && 'rotate-180'
              )}
            />
            {delivered ? 'View timeline' : 'View status history'}
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4 pb-1">
            <OrderTimeline order={order} compact />
          </CollapsibleContent>
        </Collapsible>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto h-9 rounded-full px-4 font-semibold"
          onClick={handleReorder}
          aria-label={`Reorder from ${order.restaurant.name}`}
        >
          <RotateCcw aria-hidden="true" />
          Reorder
        </Button>
      </div>
    </article>
  )
}

export function OrdersView() {
  const { orders, activeOrders } = useApp()
  const activeIds = new Set(activeOrders.map((order) => order.id))
  const pastOrders = orders.filter((order) => !activeIds.has(order.id))

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 lg:px-8 lg:py-10">
        <header>
          <p className="text-xs font-semibold tracking-[0.16em] text-accent-strong uppercase">
            Order book
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Your orders
          </h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground text-pretty">
            Track a live kitchen from placed to delivered, or reorder something
            you loved.
          </p>
        </header>

        <section className="mt-7 space-y-4" aria-label="Live orders">
          {activeOrders.length > 0 ? (
            activeOrders.map((order) => (
              <ActiveOrderCard key={order.id} order={order} />
            ))
          ) : (
            <NoActiveOrder />
          )}
        </section>

        <section className="mt-10" aria-label="Past orders">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-xl font-bold tracking-tight">
              Past orders
            </h2>
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {pastOrders.length} order{pastOrders.length === 1 ? '' : 's'}
            </span>
          </div>

          {pastOrders.length > 0 ? (
            <div className="mt-4 space-y-3.5">
              {pastOrders.map((order) => (
                <PastOrderCard key={order.id} order={order} />
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">
              No past orders yet. Your delivered and cancelled orders will live
              here.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
