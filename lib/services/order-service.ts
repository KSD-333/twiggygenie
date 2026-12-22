import { and, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'

import { schema, type DbClient } from '@/db'
import type { ConfirmationItemSnapshot } from '@/db/schema'
import {
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD_INR,
} from '@/lib/constants'
import { getEnforceHours } from '@/lib/env'
import type { Bill, OrderState, OrderStatus } from '@/lib/types'

import { getProfile } from './auth-service'
import { invalidatePendingConfirmations } from './cart-service'
import {
  buildBillFromLines,
  calculateEtaMinutes,
  computeCartHash,
  computeOrderLifecycle,
  isRestaurantOpenNow,
  toPublicRestaurant,
  type PublicRestaurant,
} from './domain'
import { isUniqueViolation, ServiceError } from './errors'
import { checkDishSafety, findSafeAlternatives } from './guardrails'
import { getUserCartRow } from './user-scope'

export const previewOrderInputSchema = z.object({
  stated_budget: z.number().int().positive().max(100_000).optional(),
})

export const placeOrderInputSchema = z.object({
  confirmation_id: z.string().uuid('confirmation_id must be a valid UUID.'),
  acknowledge_high_value: z.boolean().optional().default(false),
  note: z.string().trim().max(250).optional(),
})

export const cancelOrderInputSchema = z.object({
  order_id: z.string().uuid('order_id must be a valid UUID.'),
  reason: z.string().trim().max(250).optional(),
})

export interface OrderPreviewDto {
  confirmationId: string
  restaurant: PublicRestaurant
  items: ConfirmationItemSnapshot[]
  bill: Bill
  total: number
  address: { line1: string; city: string }
  etaMinutes: number
  expiresAt: string
  ttlSeconds: number
  requiresExtraConfirmation: boolean
  profileBudget: number
  exceedsProfileBudget: boolean
  statedBudget: number | null
  exceedsStatedBudget: boolean
  warnings: string[]
}

export interface OrderItemDto {
  dishId: string
  dishName: string
  vegType: string
  jainFriendly: boolean
  spiceLevel: number
  allergens: string[]
  unitPrice: number
  quantity: number
  lineTotal: number
}

export interface OrderDto {
  id: string
  restaurant: PublicRestaurant
  items: OrderItemDto[]
  bill: Bill
  total: number
  address: { line1: string; city: string }
  placedAt: string
  cancelledAt: string | null
  etaMinutes: number
  status: OrderState
  canCancel: boolean
  timeline: { status: OrderStatus; at: string | null }[]
  largeOrderConfirmed: boolean
  note: string | null
}

export interface OrderServiceOptions {
  now?: Date
  enforceHours?: boolean
}

async function buildValidatedCartSnapshot(
  db: DbClient,
  userId: string,
  now: Date,
  enforceHours: boolean
) {
  const profile = await getProfile(db, userId)
  const { cart, items } = await getUserCartRow(db, userId)

  if (items.length === 0 || !cart.restaurantId) {
    throw new ServiceError(
      'BAD_REQUEST',
      'Your cart is empty. Add at least one dish before previewing or placing an order.',
      400
    )
  }

  const [restaurant] = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, cart.restaurantId))
    .limit(1)

  if (!restaurant) {
    throw new ServiceError('NOT_FOUND', 'Restaurant not found.', 404)
  }

  const openStatus = isRestaurantOpenNow(restaurant, now, enforceHours)
  if (!openStatus.open) {
    throw new ServiceError(
      'RESTAURANT_CLOSED',
      openStatus.reason ?? `${restaurant.name} is currently closed.`,
      409,
      {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
      }
    )
  }

  const dishIds = items.map((i) => i.dishId)
  const dishRows = await db
    .select()
    .from(schema.dishes)
    .where(inArray(schema.dishes.id, dishIds))
  const dishMap = new Map(dishRows.map((d) => [d.id, d]))

  const snapshotItems: ConfirmationItemSnapshot[] = []
  let maxPrep = 0

  for (const item of items) {
    const dish = dishMap.get(item.dishId)
    if (!dish) {
      throw new ServiceError(
        'BAD_REQUEST',
        `Dish "${item.dishId}" is no longer available.`,
        400
      )
    }

    if (dish.restaurantId !== restaurant.id) {
      throw new ServiceError(
        'CONFLICT',
        'Cart contains dishes from multiple restaurants.',
        409
      )
    }

    // Re-run hard diet + allergen guardrails on every item
    const violation = checkDishSafety(dish, profile)
    if (violation) {
      const alternatives = await findSafeAlternatives(
        db,
        profile,
        restaurant.id,
        dish.id,
        3
      )
      throw new ServiceError('GUARDRAIL_BLOCKED', violation.reason, 422, {
        violation,
        dishId: dish.id,
        dishName: dish.name,
        alternatives,
      })
    }

    maxPrep = Math.max(maxPrep, dish.prepMinutes)
    snapshotItems.push({
      dishId: dish.id,
      name: dish.name,
      vegType: dish.vegType as 'veg' | 'egg' | 'nonveg',
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      unitPrice: dish.price,
      quantity: item.quantity,
      lineTotal: dish.price * item.quantity,
      prepMinutes: dish.prepMinutes,
      rating: dish.rating,
    })
  }

  snapshotItems.sort((a, b) => a.dishId.localeCompare(b.dishId))

  const pubRestaurant = toPublicRestaurant(
    restaurant,
    profile.lat,
    profile.lng,
    now,
    enforceHours
  )
  const bill = buildBillFromLines(snapshotItems)
  const etaMinutes = calculateEtaMinutes(maxPrep, pubRestaurant.distanceKm)
  const cartHash = computeCartHash({
    restaurantId: restaurant.id,
    items: snapshotItems.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    total: bill.total,
    addressLine1: profile.address,
    city: profile.city,
  })

  return {
    profile,
    cart,
    restaurant,
    pubRestaurant,
    snapshotItems,
    bill,
    etaMinutes,
    cartHash,
  }
}

export async function previewOrder(
  db: DbClient,
  userId: string,
  rawInput: unknown = {},
  options: OrderServiceOptions = {}
): Promise<OrderPreviewDto> {
  const input = previewOrderInputSchema.parse(rawInput ?? {})
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()

  const {
    profile,
    cart,
    restaurant,
    pubRestaurant,
    snapshotItems,
    bill,
    etaMinutes,
    cartHash,
  } = await buildValidatedCartSnapshot(db, userId, now, enforceHours)

  const requiresExtraConfirmation = bill.total > HIGH_VALUE_THRESHOLD_INR
  const exceedsProfileBudget = bill.total > profile.defaultBudget
  const statedBudget = input.stated_budget ?? null
  const exceedsStatedBudget =
    statedBudget !== null && bill.total > statedBudget

  const warnings: string[] = []
  if (requiresExtraConfirmation) {
    warnings.push(
      `High-value order: total ₹${bill.total} is above ₹${HIGH_VALUE_THRESHOLD_INR}. Extra confirmation (acknowledge_high_value: true) is required before placing.`
    )
  }
  if (exceedsProfileBudget) {
    warnings.push(
      `Total ₹${bill.total} exceeds your profile budget of ₹${profile.defaultBudget}. Ask the user to confirm before ordering.`
    )
  }
  if (exceedsStatedBudget && statedBudget !== null) {
    warnings.push(
      `Total ₹${bill.total} exceeds the requested budget limit of ₹${statedBudget}. Ask the user to confirm before ordering.`
    )
  }

  // Supersede any earlier pending previews for this user
  await invalidatePendingConfirmations(db, userId, now)

  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS)
  const [created] = await db
    .insert(schema.confirmations)
    .values({
      userId,
      cartId: cart.id,
      restaurantId: restaurant.id,
      cartHash,
      itemsSnapshot: snapshotItems,
      billSnapshot: bill,
      total: bill.total,
      addressLine1: profile.address,
      city: profile.city,
      etaMinutes,
      requiresExtraConfirmation,
      createdAt: now,
      expiresAt,
    })
    .returning()

  return {
    confirmationId: created.id,
    restaurant: pubRestaurant,
    items: snapshotItems,
    bill,
    total: bill.total,
    address: { line1: profile.address, city: profile.city },
    etaMinutes,
    expiresAt: expiresAt.toISOString(),
    ttlSeconds: Math.floor(CONFIRMATION_TTL_MS / 1000),
    requiresExtraConfirmation,
    profileBudget: profile.defaultBudget,
    exceedsProfileBudget,
    statedBudget,
    exceedsStatedBudget,
    warnings,
  }
}

function hydrateOrderDto(
  order: typeof schema.orders.$inferSelect,
  restaurant: typeof schema.restaurants.$inferSelect,
  items: (typeof schema.orderItems.$inferSelect)[],
  userLat: number,
  userLng: number,
  now: Date,
  enforceHours: boolean
): OrderDto {
  const lifecycle = computeOrderLifecycle(
    order.placedAt,
    order.status,
    order.cancelledAt,
    now
  )

  return {
    id: order.id,
    restaurant: toPublicRestaurant(
      restaurant,
      userLat,
      userLng,
      now,
      enforceHours
    ),
    items: items.map((item) => ({
      dishId: item.dishId,
      dishName: item.dishName,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      spiceLevel: item.spiceLevel,
      allergens: item.allergens,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
    bill: {
      itemTotal: order.itemTotal,
      gst: order.gst,
      deliveryFee: order.deliveryFee,
      platformFee: order.platformFee,
      total: order.total,
      freeDelivery: order.freeDelivery,
    },
    total: order.total,
    address: {
      line1: order.addressLine1,
      city: order.city,
    },
    placedAt: order.placedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    etaMinutes: order.etaMinutes,
    status: lifecycle.status,
    canCancel: lifecycle.canCancel,
    timeline: lifecycle.timeline,
    largeOrderConfirmed: order.largeOrderConfirmed,
    note: order.note,
  }
}

export async function placeOrder(
  db: DbClient,
  userId: string,
  rawInput: unknown,
  options: OrderServiceOptions = {}
): Promise<OrderDto> {
  const input = placeOrderInputSchema.parse(rawInput)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()

  // 1. Load confirmation strictly owned by this user
  const [confirmation] = await db
    .select()
    .from(schema.confirmations)
    .where(
      and(
        eq(schema.confirmations.id, input.confirmation_id),
        eq(schema.confirmations.userId, userId)
      )
    )
    .limit(1)

  if (!confirmation) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'Confirmation ID not found or does not belong to your account. Run preview_order first.',
      404
    )
  }

  if (confirmation.usedAt) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'This confirmation ID has already been used. Run preview_order to create a new preview.',
      409
    )
  }

  if (confirmation.cancelledAt) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'This confirmation ID is no longer active because the cart changed or a newer preview was created.',
      409
    )
  }

  if (confirmation.expiresAt.getTime() <= now.getTime()) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'This confirmation ID has expired (5-minute window). Run preview_order again.',
      410
    )
  }

  // 2. Re-validate live cart, restaurant open hours, diet + allergen guardrails, and bill
  const snapshot = await buildValidatedCartSnapshot(
    db,
    userId,
    now,
    enforceHours
  )

  if (snapshot.restaurant.id !== confirmation.restaurantId) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'Your cart restaurant changed since preview_order. Please run preview_order again.',
      409
    )
  }

  if (
    snapshot.cartHash !== confirmation.cartHash ||
    snapshot.bill.total !== confirmation.total
  ) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'Your cart, total, or delivery address changed since preview_order. Please run preview_order again.',
      409
    )
  }

  // 3. High-value (> ₹2,000) check — MUST NOT consume confirmation on failure
  const needsHighValueAck =
    confirmation.requiresExtraConfirmation ||
    snapshot.bill.total > HIGH_VALUE_THRESHOLD_INR

  if (needsHighValueAck && !input.acknowledge_high_value) {
    throw new ServiceError(
      'HIGH_VALUE_ACK_REQUIRED',
      `Orders over ₹${HIGH_VALUE_THRESHOLD_INR} (total ₹${snapshot.bill.total}) require explicit confirmation. Re-call place_order with acknowledge_high_value: true after the user confirms.`,
      400,
      {
        total: snapshot.bill.total,
        threshold: HIGH_VALUE_THRESHOLD_INR,
      }
    )
  }

  // 4. Atomic single-use claim on confirmation row (safe on Neon HTTP + PGlite)
  const claimed = await db
    .update(schema.confirmations)
    .set({ usedAt: now })
    .where(
      and(
        eq(schema.confirmations.id, confirmation.id),
        eq(schema.confirmations.userId, userId),
        isNull(schema.confirmations.usedAt),
        isNull(schema.confirmations.cancelledAt),
        gt(schema.confirmations.expiresAt, now)
      )
    )
    .returning({ id: schema.confirmations.id })

  if (claimed.length === 0) {
    throw new ServiceError(
      'CONFIRMATION_INVALID',
      'This confirmation ID has already been used or expired.',
      409
    )
  }

  let createdOrder: typeof schema.orders.$inferSelect
  let insertedItems: (typeof schema.orderItems.$inferSelect)[] = []

  try {
    const [orderRow] = await db
      .insert(schema.orders)
      .values({
        userId,
        restaurantId: snapshot.restaurant.id,
        confirmationId: confirmation.id,
        status: 'PLACED',
        itemTotal: snapshot.bill.itemTotal,
        gst: snapshot.bill.gst,
        deliveryFee: snapshot.bill.deliveryFee,
        platformFee: snapshot.bill.platformFee,
        total: snapshot.bill.total,
        freeDelivery: snapshot.bill.freeDelivery,
        addressLine1: snapshot.profile.address,
        city: snapshot.profile.city,
        etaMinutes: snapshot.etaMinutes,
        largeOrderConfirmed: needsHighValueAck
          ? input.acknowledge_high_value
          : false,
        note: input.note ?? null,
        placedAt: now,
      })
      .returning()

    createdOrder = orderRow

    insertedItems = await db
      .insert(schema.orderItems)
      .values(
        snapshot.snapshotItems.map((item) => ({
          orderId: createdOrder.id,
          dishId: item.dishId,
          dishName: item.name,
          vegType: item.vegType,
          jainFriendly: item.jainFriendly,
          spiceLevel: item.spiceLevel,
          allergens: item.allergens,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
        }))
      )
      .returning()

    await db.insert(schema.orderEvents).values({
      orderId: createdOrder.id,
      status: 'PLACED',
      note: 'Order placed with verified confirmation.',
      occurredAt: now,
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError(
        'CONFIRMATION_INVALID',
        'An order was already placed for this confirmation ID.',
        409
      )
    }
    // Release confirmation lock if unexpected DB failure prevented order insertion
    await db
      .update(schema.confirmations)
      .set({ usedAt: null })
      .where(eq(schema.confirmations.id, confirmation.id))
    throw error
  }

  // 5. Clear cart now that order is safely committed
  await db
    .delete(schema.cartItems)
    .where(eq(schema.cartItems.cartId, snapshot.cart.id))
  await db
    .update(schema.carts)
    .set({ restaurantId: null, updatedAt: now })
    .where(eq(schema.carts.id, snapshot.cart.id))

  return hydrateOrderDto(
    createdOrder,
    snapshot.restaurant,
    insertedItems,
    snapshot.profile.lat,
    snapshot.profile.lng,
    now,
    enforceHours
  )
}

export async function listOrders(
  db: DbClient,
  userId: string,
  options: OrderServiceOptions = {}
): Promise<OrderDto[]> {
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const profile = await getProfile(db, userId)

  const orderRows = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.userId, userId))
    .orderBy(desc(schema.orders.placedAt))

  if (orderRows.length === 0) return []

  const restaurantIds = [...new Set(orderRows.map((o) => o.restaurantId))]
  const orderIds = orderRows.map((o) => o.id)

  const [restaurantRows, itemRows] = await Promise.all([
    db
      .select()
      .from(schema.restaurants)
      .where(inArray(schema.restaurants.id, restaurantIds)),
    db
      .select()
      .from(schema.orderItems)
      .where(inArray(schema.orderItems.orderId, orderIds)),
  ])

  const restaurantMap = new Map(restaurantRows.map((r) => [r.id, r]))
  const itemsByOrder = new Map<string, (typeof schema.orderItems.$inferSelect)[]>()
  for (const item of itemRows) {
    const bucket = itemsByOrder.get(item.orderId)
    if (bucket) bucket.push(item)
    else itemsByOrder.set(item.orderId, [item])
  }

  return orderRows.flatMap((order) => {
    const restaurant = restaurantMap.get(order.restaurantId)
    if (!restaurant) return []
    return [
      hydrateOrderDto(
        order,
        restaurant,
        itemsByOrder.get(order.id) ?? [],
        profile.lat,
        profile.lng,
        now,
        enforceHours
      ),
    ]
  })
}

export async function trackOrder(
  db: DbClient,
  userId: string,
  orderId: string,
  options: OrderServiceOptions = {}
): Promise<OrderDto> {
  const parsedId = z.string().uuid('order_id must be a valid UUID.').parse(orderId)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const profile = await getProfile(db, userId)

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(
      and(eq(schema.orders.id, parsedId), eq(schema.orders.userId, userId))
    )
    .limit(1)

  if (!order) {
    throw new ServiceError('NOT_FOUND', 'Order not found.', 404)
  }

  const [[restaurant], items] = await Promise.all([
    db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, order.restaurantId))
      .limit(1),
    db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id)),
  ])

  if (!restaurant) {
    throw new ServiceError('NOT_FOUND', 'Restaurant not found.', 404)
  }

  return hydrateOrderDto(
    order,
    restaurant,
    items,
    profile.lat,
    profile.lng,
    now,
    enforceHours
  )
}

export async function cancelOrder(
  db: DbClient,
  userId: string,
  rawInput: unknown,
  options: OrderServiceOptions = {}
): Promise<OrderDto> {
  const input = cancelOrderInputSchema.parse(rawInput)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const profile = await getProfile(db, userId)

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(
      and(eq(schema.orders.id, input.order_id), eq(schema.orders.userId, userId))
    )
    .limit(1)

  if (!order) {
    throw new ServiceError('NOT_FOUND', 'Order not found.', 404)
  }

  const lifecycle = computeOrderLifecycle(
    order.placedAt,
    order.status,
    order.cancelledAt,
    now
  )

  if (lifecycle.status === 'CANCELLED') {
    throw new ServiceError('CONFLICT', 'Order is already cancelled.', 409)
  }

  if (!lifecycle.canCancel) {
    throw new ServiceError(
      'CONFLICT',
      `Order cannot be cancelled once it reaches ${lifecycle.status}. Cancellation is only allowed before PREPARING.`,
      409,
      { currentStatus: lifecycle.status }
    )
  }

  const updated = await db
    .update(schema.orders)
    .set({ status: 'CANCELLED', cancelledAt: now })
    .where(
      and(
        eq(schema.orders.id, order.id),
        eq(schema.orders.userId, userId),
        ne(schema.orders.status, 'CANCELLED')
      )
    )
    .returning()

  const cancelledOrder = updated[0]
  if (!cancelledOrder) {
    throw new ServiceError('CONFLICT', 'Order is already cancelled.', 409)
  }

  await db.insert(schema.orderEvents).values({
    orderId: order.id,
    status: 'CANCELLED',
    note: input.reason ?? 'Cancelled by user before kitchen preparation.',
    occurredAt: now,
  })

  const [[restaurant], items] = await Promise.all([
    db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, cancelledOrder.restaurantId))
      .limit(1),
    db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, cancelledOrder.id)),
  ])

  if (!restaurant) {
    throw new ServiceError('NOT_FOUND', 'Restaurant not found.', 404)
  }

  return hydrateOrderDto(
    cancelledOrder,
    restaurant,
    items,
    profile.lat,
    profile.lng,
    now,
    enforceHours
  )
}
