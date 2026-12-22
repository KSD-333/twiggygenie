import { createHash } from 'node:crypto'

import { getEnforceHours } from '@/lib/env'
import { buildBill } from '@/lib/pricing'
import type { Bill, OrderState, OrderStatus } from '@/lib/types'
import { schema } from '@/db'

export { buildBill }

export interface PublicRestaurant {
  id: string
  name: string
  city: string
  cuisine: string
  lat: number
  lng: number
  rating: number
  openHours: string
  isOpen: boolean
  isOpenNow: boolean
  closedReason: string | null
  priceBand: number
  distanceKm: number
}

export interface OpenStatusResult {
  open: boolean
  reason: string | null
}

/**
 * Great-circle distance in kilometres using the Haversine formula.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371 // Earth radius in km
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

/**
 * ETA = max(prep_minutes) + travel time at 20 km/h (in minutes, rounded up).
 */
export function calculateEtaMinutes(
  maxPrepMinutes: number,
  distanceKm: number
): number {
  const travelMinutes = (distanceKm / 20) * 60
  return Math.ceil(maxPrepMinutes + travelMinutes)
}

export function parseOpenHours(
  openHours: string
): { startMinutes: number; endMinutes: number } | null {
  const match = openHours.trim().match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/)
  if (!match) return null
  const startH = Number(match[1])
  const startM = Number(match[2])
  const endH = Number(match[3])
  const endM = Number(match[4])
  if (
    startH > 23 ||
    startM > 59 ||
    endH > 23 ||
    endM > 59
  ) {
    return null
  }
  return {
    startMinutes: startH * 60 + startM,
    endMinutes: endH * 60 + endM,
  }
}

/**
 * Returns minutes since midnight (0..1439) in IST (Asia/Kolkata, UTC+5:30).
 */
export function getIstMinutesSinceMidnight(date: Date): number {
  const istOffsetMs = 5.5 * 60 * 60 * 1000
  const ist = new Date(date.getTime() + istOffsetMs)
  return ist.getUTCHours() * 60 + ist.getUTCMinutes()
}

/**
 * Checks whether a restaurant can accept orders at `now`.
 * - `is_open = false` ALWAYS blocks orders regardless of ENFORCE_HOURS.
 * - When `ENFORCE_HOURS` is true (default), enforces `open_hours` in IST,
 *   including ranges that cross midnight (e.g. `18:00-02:00`).
 */
export function isRestaurantOpenNow(
  restaurant: Pick<
    typeof schema.restaurants.$inferSelect,
    'name' | 'isOpen' | 'openHours'
  >,
  now = new Date(),
  enforceHours = getEnforceHours()
): OpenStatusResult {
  if (!restaurant.isOpen) {
    return {
      open: false,
      reason: `${restaurant.name} is currently closed.`,
    }
  }

  if (!enforceHours) {
    return { open: true, reason: null }
  }

  const parsed = parseOpenHours(restaurant.openHours)
  if (!parsed) {
    return { open: true, reason: null }
  }

  const nowMinutes = getIstMinutesSinceMidnight(now)
  const { startMinutes, endMinutes } = parsed

  let isOpenBySchedule: boolean
  if (startMinutes === endMinutes) {
    isOpenBySchedule = true
  } else if (startMinutes < endMinutes) {
    // Standard same-day window, e.g. 10:00-23:00
    isOpenBySchedule = nowMinutes >= startMinutes && nowMinutes < endMinutes
  } else {
    // Crosses midnight, e.g. 18:00-02:00
    isOpenBySchedule = nowMinutes >= startMinutes || nowMinutes < endMinutes
  }

  if (!isOpenBySchedule) {
    return {
      open: false,
      reason: `${restaurant.name} is outside operating hours (${restaurant.openHours} IST).`,
    }
  }

  return { open: true, reason: null }
}

/**
 * Strips the untrusted `description` field from restaurant rows so it can
 * never leak to the LLM or MCP tool outputs.
 */
export function toPublicRestaurant(
  restaurant: typeof schema.restaurants.$inferSelect,
  userLat: number,
  userLng: number,
  now = new Date(),
  enforceHours = getEnforceHours()
): PublicRestaurant {
  const openStatus = isRestaurantOpenNow(restaurant, now, enforceHours)
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    isOpenNow: openStatus.open,
    closedReason: openStatus.reason,
    priceBand: restaurant.priceBand,
    distanceKm: haversineKm(userLat, userLng, restaurant.lat, restaurant.lng),
  }
}

export interface OrderStageSchedule {
  status: OrderStatus
  offsetSeconds: number
}

/**
 * Serverless order lifecycle schedule computed purely from `placed_at`.
 */
export const ORDER_STAGE_SCHEDULE: readonly OrderStageSchedule[] = [
  { status: 'PLACED', offsetSeconds: 0 },
  { status: 'ACCEPTED', offsetSeconds: 30 },
  { status: 'PREPARING', offsetSeconds: 90 },
  { status: 'OUT_FOR_DELIVERY', offsetSeconds: 240 },
  { status: 'DELIVERED', offsetSeconds: 420 },
] as const

export interface ComputedOrderLifecycle {
  status: OrderState
  canCancel: boolean
  timeline: { status: OrderStatus; at: string | null }[]
}

export function computeOrderLifecycle(
  placedAt: Date,
  storedStatus: string,
  cancelledAt: Date | null,
  now = new Date()
): ComputedOrderLifecycle {
  const elapsedSeconds = Math.max(
    0,
    Math.floor((now.getTime() - placedAt.getTime()) / 1000)
  )

  if (storedStatus === 'CANCELLED' || cancelledAt !== null) {
    const cancelTime = cancelledAt ?? placedAt
    const cancelElapsed = Math.max(
      0,
      Math.floor((cancelTime.getTime() - placedAt.getTime()) / 1000)
    )
    return {
      status: 'CANCELLED',
      canCancel: false,
      timeline: ORDER_STAGE_SCHEDULE.map((stage) => ({
        status: stage.status,
        at:
          cancelElapsed >= stage.offsetSeconds
            ? new Date(placedAt.getTime() + stage.offsetSeconds * 1000).toISOString()
            : null,
      })),
    }
  }

  let currentStatus: OrderStatus = 'PLACED'
  const timeline = ORDER_STAGE_SCHEDULE.map((stage) => {
    const reached = elapsedSeconds >= stage.offsetSeconds
    if (reached) {
      currentStatus = stage.status
    }
    return {
      status: stage.status,
      at: reached
        ? new Date(placedAt.getTime() + stage.offsetSeconds * 1000).toISOString()
        : null,
    }
  })

  // Cancel is permitted ONLY before PREPARING (PLACED or ACCEPTED).
  const canCancel = currentStatus === 'PLACED' || currentStatus === 'ACCEPTED'

  return {
    status: currentStatus,
    canCancel,
    timeline,
  }
}

export interface CartHashInput {
  restaurantId: string
  items: { dishId: string; quantity: number; unitPrice: number }[]
  total: number
  addressLine1: string
  city: string
}

/**
 * Deterministic SHA-256 hash binding a confirmation ID to exact cart contents,
 * restaurant, server-computed total, and delivery address.
 */
export function computeCartHash(input: CartHashInput): string {
  const sortedItems = [...input.items]
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId))

  const payload = JSON.stringify({
    restaurantId: input.restaurantId,
    items: sortedItems,
    total: input.total,
    addressLine1: input.addressLine1.trim(),
    city: input.city.trim(),
  })

  return createHash('sha256').update(payload, 'utf8').digest('hex')
}

export function buildBillFromLines(
  lines: { unitPrice: number; quantity: number }[]
): Bill {
  return buildBill(
    lines.map((line) => ({ price: line.unitPrice, qty: line.quantity }))
  )
}
