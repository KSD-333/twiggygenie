import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'

import { schema, type DbClient } from '@/db'
import { getEnforceHours } from '@/lib/env'
import type { Bill } from '@/lib/types'

import { getProfile } from './auth-service'
import {
  buildBillFromLines,
  calculateEtaMinutes,
  isRestaurantOpenNow,
  toPublicRestaurant,
  type PublicRestaurant,
} from './domain'
import { ServiceError } from './errors'
import { checkDishSafety, findSafeAlternatives } from './guardrails'
import { getUserCartRow } from './user-scope'

export const addToCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(1).max(20).default(1),
  replace_cart: z.boolean().optional(),
})

export const updateCartItemInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(0).max(20),
})

export interface CartItemDto {
  dishId: string
  name: string
  vegType: string
  jainFriendly: boolean
  spiceLevel: number
  allergens: string[]
  unitPrice: number
  quantity: number
  lineTotal: number
  prepMinutes: number
  rating: number
  safeForUser: boolean
  blockedReason: string | null
}

export interface CartDto {
  cartId: string
  restaurant: PublicRestaurant | null
  items: CartItemDto[]
  itemCount: number
  bill: Bill
  etaMinutes: number | null
  profileBudget: number
  exceedsProfileBudget: boolean
  warnings: string[]
}

export interface CartServiceOptions {
  now?: Date
  enforceHours?: boolean
}

export async function invalidatePendingConfirmations(
  db: DbClient,
  userId: string,
  now = new Date()
): Promise<void> {
  await db
    .update(schema.confirmations)
    .set({ cancelledAt: now })
    .where(
      and(
        eq(schema.confirmations.userId, userId),
        isNull(schema.confirmations.usedAt),
        isNull(schema.confirmations.cancelledAt)
      )
    )
}

export async function viewCart(
  db: DbClient,
  userId: string,
  options: CartServiceOptions = {}
): Promise<CartDto> {
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const profile = await getProfile(db, userId)
  const { cart, items } = await getUserCartRow(db, userId)

  if (items.length === 0 || !cart.restaurantId) {
    return {
      cartId: cart.id,
      restaurant: null,
      items: [],
      itemCount: 0,
      bill: buildBillFromLines([]),
      etaMinutes: null,
      profileBudget: profile.defaultBudget,
      exceedsProfileBudget: false,
      warnings: [],
    }
  }

  const [restaurant] = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, cart.restaurantId))
    .limit(1)

  if (!restaurant) {
    return {
      cartId: cart.id,
      restaurant: null,
      items: [],
      itemCount: 0,
      bill: buildBillFromLines([]),
      etaMinutes: null,
      profileBudget: profile.defaultBudget,
      exceedsProfileBudget: false,
      warnings: [],
    }
  }

  const dishIds = items.map((i) => i.dishId)
  const dishRows = await db
    .select()
    .from(schema.dishes)
    .where(inArray(schema.dishes.id, dishIds))
  const dishMap = new Map(dishRows.map((d) => [d.id, d]))

  const pubRestaurant = toPublicRestaurant(
    restaurant,
    profile.lat,
    profile.lng,
    now,
    enforceHours
  )

  const lines: CartItemDto[] = []
  let maxPrep = 0
  const warnings: string[] = []

  for (const item of items) {
    const dish = dishMap.get(item.dishId)
    if (!dish) continue
    const safety = checkDishSafety(dish, profile)
    if (safety) {
      warnings.push(safety.reason)
    }
    maxPrep = Math.max(maxPrep, dish.prepMinutes)
    lines.push({
      dishId: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      unitPrice: dish.price,
      quantity: item.quantity,
      lineTotal: dish.price * item.quantity,
      prepMinutes: dish.prepMinutes,
      rating: dish.rating,
      safeForUser: safety === null,
      blockedReason: safety?.reason ?? null,
    })
  }

  lines.sort((a, b) => a.dishId.localeCompare(b.dishId))

  const bill = buildBillFromLines(lines)
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0)
  const etaMinutes =
    lines.length > 0
      ? calculateEtaMinutes(maxPrep, pubRestaurant.distanceKm)
      : null
  const exceedsProfileBudget = bill.total > profile.defaultBudget

  if (!pubRestaurant.isOpenNow && pubRestaurant.closedReason) {
    warnings.push(pubRestaurant.closedReason)
  }
  if (exceedsProfileBudget) {
    warnings.push(
      `Cart total ₹${bill.total} exceeds your profile budget of ₹${profile.defaultBudget}.`
    )
  }

  return {
    cartId: cart.id,
    restaurant: pubRestaurant,
    items: lines,
    itemCount,
    bill,
    etaMinutes,
    profileBudget: profile.defaultBudget,
    exceedsProfileBudget,
    warnings,
  }
}

export async function addToCart(
  db: DbClient,
  userId: string,
  rawInput: unknown,
  options: CartServiceOptions = {}
): Promise<CartDto> {
  const input = addToCartInputSchema.parse(rawInput)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const profile = await getProfile(db, userId)

  const [dish] = await db
    .select()
    .from(schema.dishes)
    .where(eq(schema.dishes.id, input.dish_id))
    .limit(1)

  if (!dish) {
    throw new ServiceError(
      'NOT_FOUND',
      `Dish "${input.dish_id}" was not found.`,
      404
    )
  }

  const [restaurant] = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, dish.restaurantId))
    .limit(1)

  if (!restaurant) {
    throw new ServiceError('NOT_FOUND', 'Restaurant not found.', 404)
  }

  // 1. Restaurant closed / operating-hours check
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

  // 2. Hard diet & allergen guardrail (with safe alternatives)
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

  // 3. One restaurant per cart enforcement (atomic conditional claim)
  const { cart, items } = await getUserCartRow(db, userId)
  if (
    cart.restaurantId &&
    cart.restaurantId !== restaurant.id &&
    items.length > 0 &&
    !input.replace_cart
  ) {
    const [currentRest] = await db
      .select({ id: schema.restaurants.id, name: schema.restaurants.name })
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, cart.restaurantId))
      .limit(1)

    throw new ServiceError(
      'CONFLICT',
      `Your cart already has items from ${currentRest?.name ?? cart.restaurantId}. Clear your cart or pass replace_cart: true to switch to ${restaurant.name}.`,
      409,
      {
        currentRestaurantId: cart.restaurantId,
        currentRestaurantName: currentRest?.name ?? cart.restaurantId,
        requestedRestaurantId: restaurant.id,
        requestedRestaurantName: restaurant.name,
      }
    )
  }

  if (input.replace_cart && cart.restaurantId !== restaurant.id) {
    await db
      .delete(schema.cartItems)
      .where(eq(schema.cartItems.cartId, cart.id))
    await db
      .update(schema.carts)
      .set({ restaurantId: restaurant.id, updatedAt: now })
      .where(eq(schema.carts.id, cart.id))
  } else {
    // Atomic claim prevents two concurrent add_to_cart calls from mixing restaurants on an empty cart.
    const claimedCart = await db
      .update(schema.carts)
      .set({ restaurantId: restaurant.id, updatedAt: now })
      .where(
        and(
          eq(schema.carts.id, cart.id),
          or(
            isNull(schema.carts.restaurantId),
            eq(schema.carts.restaurantId, restaurant.id)
          )
        )
      )
      .returning({ id: schema.carts.id })

    if (claimedCart.length === 0) {
      const [latestCart] = await db
        .select({ restaurantId: schema.carts.restaurantId })
        .from(schema.carts)
        .where(eq(schema.carts.id, cart.id))
        .limit(1)
      const otherId = latestCart?.restaurantId ?? 'another restaurant'
      throw new ServiceError(
        'CONFLICT',
        `Your cart already has items from ${otherId}. Clear your cart or pass replace_cart: true to switch to ${restaurant.name}.`,
        409,
        {
          currentRestaurantId: otherId,
          currentRestaurantName: otherId,
          requestedRestaurantId: restaurant.id,
          requestedRestaurantName: restaurant.name,
        }
      )
    }
  }

  // Atomic upsert prevents duplicate-key (23505) errors under concurrent add_to_cart calls.
  await db
    .insert(schema.cartItems)
    .values({
      cartId: cart.id,
      dishId: dish.id,
      quantity: input.quantity,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [schema.cartItems.cartId, schema.cartItems.dishId],
      set: {
        quantity: sql`least(20, ${schema.cartItems.quantity} + excluded.quantity)`,
        updatedAt: now,
      },
    })

  await invalidatePendingConfirmations(db, userId, now)

  return viewCart(db, userId, options)
}

export async function updateCartItem(
  db: DbClient,
  userId: string,
  rawInput: unknown,
  options: CartServiceOptions = {}
): Promise<CartDto> {
  const input = updateCartItemInputSchema.parse(rawInput)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const { cart, items } = await getUserCartRow(db, userId)

  const existing = items.find((i) => i.dishId === input.dish_id)
  if (!existing) {
    throw new ServiceError(
      'NOT_FOUND',
      `Dish "${input.dish_id}" is not in your cart.`,
      404
    )
  }

  if (input.quantity === 0) {
    await db
      .delete(schema.cartItems)
      .where(eq(schema.cartItems.id, existing.id))

    const remainingCount = items.length - 1
    if (remainingCount <= 0) {
      await db
        .update(schema.carts)
        .set({ restaurantId: null, updatedAt: now })
        .where(eq(schema.carts.id, cart.id))
    } else {
      await db
        .update(schema.carts)
        .set({ updatedAt: now })
        .where(eq(schema.carts.id, cart.id))
    }

    await invalidatePendingConfirmations(db, userId, now)
    return viewCart(db, userId, options)
  }

  // Increasing/keeping item: re-verify safety & restaurant open status
  if (input.quantity > existing.quantity) {
    const profile = await getProfile(db, userId)
    const [dish] = await db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.id, input.dish_id))
      .limit(1)
    if (!dish) {
      throw new ServiceError('NOT_FOUND', 'Dish not found.', 404)
    }
    const [restaurant] = await db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, dish.restaurantId))
      .limit(1)
    if (restaurant) {
      const openStatus = isRestaurantOpenNow(restaurant, now, enforceHours)
      if (!openStatus.open) {
        throw new ServiceError(
          'RESTAURANT_CLOSED',
          openStatus.reason ?? `${restaurant.name} is currently closed.`,
          409
        )
      }
    }
    const violation = checkDishSafety(dish, profile)
    if (violation) {
      const alternatives = await findSafeAlternatives(
        db,
        profile,
        dish.restaurantId,
        dish.id,
        3
      )
      throw new ServiceError('GUARDRAIL_BLOCKED', violation.reason, 422, {
        violation,
        alternatives,
      })
    }
  }

  await db
    .update(schema.cartItems)
    .set({ quantity: input.quantity, updatedAt: now })
    .where(eq(schema.cartItems.id, existing.id))

  await db
    .update(schema.carts)
    .set({ updatedAt: now })
    .where(eq(schema.carts.id, cart.id))

  await invalidatePendingConfirmations(db, userId, now)
  return viewCart(db, userId, options)
}

export async function clearCart(
  db: DbClient,
  userId: string,
  options: CartServiceOptions = {}
): Promise<CartDto> {
  const now = options.now ?? new Date()
  const { cart } = await getUserCartRow(db, userId)

  await db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id))
  await db
    .update(schema.carts)
    .set({ restaurantId: null, updatedAt: now })
    .where(eq(schema.carts.id, cart.id))

  await invalidatePendingConfirmations(db, userId, now)
  return viewCart(db, userId, options)
}
