'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BadgeCheck,
  Clock,
  LoaderCircle,
  MapPin,
  RotateCw,
  Ticket,
  Timer,
  TriangleAlert,
} from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useNow } from '@/hooks/use-now'
import { formatCountdown, formatINR } from '@/lib/format'
import type { OrderPreview, PreviewStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

import { DietMark } from './diet-mark'

function StatusBadge({ status }: { status: PreviewStatus }) {
  const styles: Record<PreviewStatus, string> = {
    pending: 'border-primary/50 bg-accent text-accent-foreground',
    confirming: 'border-primary/50 bg-accent text-accent-foreground',
    confirmed: 'border-veg/30 bg-veg/10 text-veg',
    cancelled: 'border-border bg-muted text-muted-foreground',
    expired: 'border-destructive/30 bg-destructive/10 text-destructive',
    superseded: 'border-border bg-muted text-muted-foreground',
  }
  const labels: Record<PreviewStatus, string> = {
    pending: 'Awaiting confirmation',
    confirming: 'Placing order',
    confirmed: 'Confirmed',
    cancelled: 'Cancelled',
    expired: 'Expired',
    superseded: 'Out of date',
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        styles[status]
      )}
    >
      {status === 'confirming' && (
        <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
      )}
      {labels[status]}
    </span>
  )
}

function BillRow({
  label,
  value,
  valueClassName,
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('tabular-nums', valueClassName)}>{value}</dd>
    </div>
  )
}

export function OrderPreviewCard({
  preview,
  busy,
  canRebuild,
  onConfirm,
  onCancel,
  onExpire,
  onRebuild,
}: {
  preview: OrderPreview
  busy: boolean
  canRebuild: boolean
  onConfirm: (preview: OrderPreview, acknowledged: boolean) => void
  onCancel: (previewId: string) => void
  onExpire: (previewId: string) => void
  onRebuild: () => void
}) {
  const now = useNow(1000)
  const [acknowledged, setAcknowledged] = useState(false)

  const remainingMs =
    now === null
      ? preview.ttlMs
      : Math.max(0, preview.expiresAt - now)
  const isPending = preview.status === 'pending'
  const isConfirming = preview.status === 'confirming'
  const isActive = isPending || isConfirming
  const needsAck = preview.requiresLargeOrderConfirmation

  useEffect(() => {
    if (now !== null && preview.status === 'pending' && now >= preview.expiresAt) {
      onExpire(preview.id)
    }
  }, [now, preview.status, preview.expiresAt, preview.id, onExpire])

  const progress = Math.max(
    0,
    Math.min(100, (remainingMs / preview.ttlMs) * 100)
  )
  const countdownUrgent = remainingMs <= 15_000

  return (
    <article
      aria-label={`Order preview from ${preview.restaurant.name}`}
      className="relative w-full max-w-[460px] rounded-2xl border bg-card text-card-foreground shadow-sm"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-strong">
            <Ticket className="size-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
              Order preview
            </p>
            <h3 className="mt-0.5 font-display text-lg leading-tight font-bold tracking-tight">
              {preview.restaurant.name}
            </h3>
            <p className="text-[13px] text-muted-foreground">
              {preview.restaurant.cuisine} · {preview.etaMinutes} min
            </p>
          </div>
        </div>
        <StatusBadge status={preview.status} />
      </div>

      <div className="relative" aria-hidden="true">
        <div className="border-t border-dashed" />
        <span className="absolute top-0 -left-[11px] size-[22px] -translate-y-1/2 rounded-full bg-background" />
        <span className="absolute top-0 -right-[11px] size-[22px] -translate-y-1/2 rounded-full bg-background" />
      </div>

      <div className="px-4 pt-3">
        <ul className="space-y-2">
          {preview.items.map((item) => (
            <li
              key={item.dish.id}
              className="flex items-start gap-2.5 text-[13px]"
            >
              <span className="mt-0.5">
                <DietMark diet={item.dish.diet} label={false} />
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="font-medium">{item.dish.name}</span>{' '}
                <span className="text-muted-foreground">× {item.qty}</span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {formatINR(item.lineTotal)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-3 space-y-1.5 border-t pt-3 text-[13px]">
          <BillRow
            label="Item total"
            value={formatINR(preview.bill.itemTotal)}
          />
          <BillRow label="GST (5%)" value={formatINR(preview.bill.gst)} />
          <BillRow
            label="Delivery"
            value={
              preview.bill.freeDelivery
                ? 'Free'
                : formatINR(preview.bill.deliveryFee)
            }
            valueClassName={
              preview.bill.freeDelivery ? 'font-semibold text-veg' : undefined
            }
          />
          <BillRow
            label="Platform fee"
            value={formatINR(preview.bill.platformFee)}
          />
        </dl>

        <div className="mt-2.5 flex items-baseline justify-between border-t border-dashed pt-2.5">
          <span className="font-display text-sm font-semibold">Total</span>
          <span className="font-display text-2xl font-bold tracking-tight tabular-nums">
            {formatINR(preview.bill.total)}
          </span>
        </div>

        <div className="mt-3 grid gap-1.5 text-[13px]">
          <p className="flex items-start gap-2 text-muted-foreground">
            <MapPin
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              <span className="text-foreground">{preview.address.line1}</span>
              , {preview.address.city}
            </span>
          </p>
          <p className="flex items-center gap-2 text-muted-foreground">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            Arriving in about {preview.etaMinutes} min
          </p>
        </div>
      </div>

      {isActive && (
        <div className="mx-4 mt-3 rounded-xl border bg-muted/50 p-2.5">
          {isConfirming ? (
            <p className="flex items-center gap-2 text-[13px] font-medium">
              <LoaderCircle
                className="size-4 animate-spin text-accent-strong"
                aria-hidden="true"
              />
              Placing your order with {preview.restaurant.name}…
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="flex items-center gap-2 font-medium">
                  <Timer
                    className="size-4 text-accent-strong"
                    aria-hidden="true"
                  />
                  Prices held for
                </span>
                <span
                  role="timer"
                  aria-label="Time left to confirm this order"
                  className={cn(
                    'font-display text-sm font-bold tabular-nums',
                    countdownUrgent ? 'text-destructive' : 'text-foreground'
                  )}
                >
                  {formatCountdown(remainingMs)}
                </span>
              </div>
              <div
                className="mt-2 h-1 overflow-hidden rounded-full bg-border"
                aria-hidden="true"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-700 ease-linear',
                    countdownUrgent ? 'bg-destructive' : 'bg-primary'
                  )}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </>
          )}
        </div>
      )}

      {needsAck && isActive && (
        <div className="mx-4 mt-2.5 flex items-start gap-2.5 rounded-xl border border-accent-strong/30 bg-accent/60 p-3">
          <Checkbox
            id={`large-order-${preview.id}`}
            checked={acknowledged}
            onCheckedChange={(checked) => setAcknowledged(checked)}
            disabled={isConfirming}
            className="mt-0.5"
          />
          <div className="min-w-0">
            <Label
              htmlFor={`large-order-${preview.id}`}
              className="text-[13px] leading-snug font-semibold text-foreground"
            >
              I&apos;ll be available to receive this{' '}
              {formatINR(preview.bill.total)} order
            </Label>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Orders over ₹2,000 need a quick confirmation so a rider
              isn&apos;t sent to an empty door.
            </p>
          </div>
        </div>
      )}

      {preview.status === 'confirmed' && (
        <div className="mx-4 mt-3 mb-4 rounded-xl border border-veg/30 bg-veg/10 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <BadgeCheck className="size-4 text-veg" aria-hidden="true" />
            Order placed{preview.orderId ? ` · ${preview.orderId}` : ''}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            The kitchen has your order. Live progress is pinned at the top of
            this chat.
          </p>
          <Link
            href="/orders"
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'mt-2.5 h-8 rounded-full px-3.5 font-semibold'
            )}
          >
            Track order
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      )}

      {(preview.status === 'cancelled' ||
        preview.status === 'expired' ||
        preview.status === 'superseded') && (
        <div className="mx-4 mt-3 mb-4 rounded-xl border bg-muted/50 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <TriangleAlert
              className={cn(
                'size-4',
                preview.status === 'expired'
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              )}
              aria-hidden="true"
            />
            {preview.status === 'expired'
              ? 'Preview expired'
              : preview.status === 'superseded'
                ? 'Preview out of date'
                : 'Preview cancelled'}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            {preview.status === 'expired'
              ? 'Prices and ETAs may have moved. Rebuild it from your cart to lock them again.'
              : preview.status === 'superseded'
                ? 'Your cart changed after this preview was built, so items and totals may differ. Rebuild it to continue.'
                : 'Nothing was sent to the kitchen. Your cart is unchanged.'}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2.5 h-8 rounded-full px-3.5 font-semibold"
            onClick={onRebuild}
            disabled={busy || !canRebuild}
          >
            <RotateCw aria-hidden="true" />
            Rebuild preview
          </Button>
        </div>
      )}

      {isActive && (
        <div className="grid grid-cols-[auto_1fr] gap-2 px-4 pb-4">
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl px-4"
            onClick={() => onCancel(preview.id)}
            disabled={isConfirming}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="h-11 rounded-xl text-[15px] font-semibold"
            onClick={() => onConfirm(preview, acknowledged)}
            disabled={isConfirming || (needsAck && !acknowledged)}
          >
            {isConfirming ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Placing order…
              </>
            ) : (
              <span className="tabular-nums">
                {formatINR(preview.bill.total)} · Confirm order
              </span>
            )}
          </Button>
        </div>
      )}
    </article>
  )
}
