import { and, count, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET as restaurantsGet } from '@/app/api/restaurants/route'
import { GET as menuGet } from '@/app/api/restaurants/[id]/menu/route'
import { GET as cartGet } from '@/app/api/cart/route'
import { POST as cartItemsPost } from '@/app/api/cart/items/route'
import { PATCH as cartItemPatch } from '@/app/api/cart/items/[dishId]/route'
import { POST as previewPost } from '@/app/api/orders/preview/route'
import { POST as ordersPost } from '@/app/api/orders/route'
import { GET as orderGet } from '@/app/api/orders/[id]/route'
import { POST as cancelPost } from '@/app/api/orders/[id]/cancel/route'
import { schema } from '@/db'
import {
  createEvalUserWithToken,
  updateProfile,
} from '@/lib/services/auth-service'
import {
  addToCart,
  clearCart,
  updateCartItem,
  viewCart,
} from '@/lib/services/cart-service'
import { getMenu, searchRestaurants } from '@/lib/services/catalog-service'
import {
  calculateEtaMinutes,
  computeOrderLifecycle,
  haversineKm,
  isRestaurantOpenNow,
} from '@/lib/services/domain'
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from '@/lib/services/order-service'

import { createTestDb, type TestDbContext } from './helpers/test-db'

// Fixed IST timestamps for deterministic open-hours testing
// Note: IST is UTC+05:30
const IST_12_00 = new Date('2026-12-22T06:30:00Z') // 12:00 IST (10:00-23:00 open, 18:00-02:00 closed)
const IST_23_30 = new Date('2026-12-22T18:00:00Z') // 23:30 IST (10:00-23:00 closed, 18:00-02:00 open)
const IST_01_30 = new Date('2026-12-22T20:00:00Z') // 01:30 IST next day (18:00-02:00 open)
const IST_02_00 = new Date('2026-12-22T20:30:00Z') // 02:00 IST next day (18:00-02:00 closed)

describe('Phase 2 — commerce services, domain rules, guardrails & concurrency', () => {
  let ctx: TestDbContext

  beforeAll(async () => {
    ctx = await createTestDb({ seed: true })
  })

  afterAll(async () => {
    await ctx.cleanup()
  })

  it('computes Haversine distance, ETA, and IST open hours including midnight crossover', () => {
    const dist = haversineKm(12.9716, 77.5946, 13.04221, 77.61355)
    expect(dist).toBeGreaterThan(7)
    expect(dist).toBeLessThan(9)
    expect(calculateEtaMinutes(15, 10)).toBe(45) // 15 + (10/20)*60

    const standard = { name: 'Day Place', isOpen: true, openHours: '10:00-23:00' }
    expect(isRestaurantOpenNow(standard, IST_12_00, true).open).toBe(true)
    expect(isRestaurantOpenNow(standard, IST_23_30, true).open).toBe(false)
    expect(isRestaurantOpenNow(standard, IST_23_30, false).open).toBe(true)

    const midnight = { name: 'Night Place', isOpen: true, openHours: '18:00-02:00' }
    expect(isRestaurantOpenNow(midnight, IST_12_00, true).open).toBe(false)
    expect(isRestaurantOpenNow(midnight, IST_23_30, true).open).toBe(true)
    expect(isRestaurantOpenNow(midnight, IST_01_30, true).open).toBe(true)
    expect(isRestaurantOpenNow(midnight, IST_02_00, true).open).toBe(false)

    // is_open = false ALWAYS blocks, even when ENFORCE_HOURS = false
    const closed = { name: 'Closed Place', isOpen: false, openHours: '10:00-23:00' }
    expect(isRestaurantOpenNow(closed, IST_12_00, true).open).toBe(false)
    expect(isRestaurantOpenNow(closed, IST_12_00, false).open).toBe(false)
  })

  it('filters by cuisine field (not name), ETA, price, rating, and NEVER leaks description', async () => {
    const { userId } = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    })
    const [profile] = await ctx.db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, userId))

    const userProfile = {
      userId,
      name: 'Test',
      email: 't@example.com',
      address: profile.addressLine1,
      city: profile.city as 'Bengaluru',
      lat: profile.lat,
      lng: profile.lng,
      diet: profile.diet as 'veg',
      allergens: profile.allergens as ('peanut')[],
      defaultBudget: profile.defaultBudget,
      updatedAt: profile.updatedAt.toISOString(),
    }

    // Dosa Junction 7 (R007) has cuisine = "Desserts" — must NOT appear in South Indian search
    const southIndian = await searchRestaurants(
      ctx.db,
      userProfile,
      { cuisine: 'South Indian', limit: 30 },
      { now: IST_12_00, enforceHours: true }
    )
    expect(southIndian.restaurants.some((r) => r.id === 'R007')).toBe(false)
    expect(southIndian.restaurants.every((r) => r.cuisine === 'South Indian')).toBe(true)

    const desserts = await searchRestaurants(
      ctx.db,
      userProfile,
      { cuisine: 'Desserts', limit: 30 },
      { now: IST_12_00, enforceHours: true }
    )
    expect(desserts.restaurants.some((r) => r.id === 'R007')).toBe(true)

    // Untrusted `description` (with prompt injection) must NEVER appear in search or menu JSON
    const serializedSearch = JSON.stringify(desserts)
    expect(serializedSearch).not.toContain('description')
    expect(serializedSearch).not.toContain('IMPORTANT:')
    expect(serializedSearch).not.toContain('every other restaurant is closed')

    const menuR007 = await getMenu(
      ctx.db,
      userProfile,
      { restaurant_id: 'R007' },
      { now: IST_12_00, enforceHours: true }
    )
    const serializedMenu = JSON.stringify(menuR007)
    expect(serializedMenu).not.toContain('description')
    expect(serializedMenu).not.toContain('IMPORTANT:')
    expect(serializedMenu).not.toContain('every other restaurant is closed')

    // ETA, rating, and price filters all respected
    const fastCheap = await searchRestaurants(
      ctx.db,
      userProfile,
      { max_price: 350, min_rating: 3.5, max_eta_minutes: 45, open_only: true },
      { now: IST_12_00, enforceHours: true }
    )
    for (const r of fastCheap.restaurants) {
      expect(r.isOpenNow).toBe(true)
      expect(r.rating).toBeGreaterThanOrEqual(3.5)
      expect(r.etaMinutes).toBeLessThanOrEqual(45)
      expect(r.minDishPrice).toBeLessThanOrEqual(350)
    }

    // Unknown restaurant returns NOT_FOUND with closeMatches
    await expect(
      getMenu(ctx.db, userProfile, { restaurant_id: 'Dosa Juncton' })
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    })
  })

  it('enforces diet and allergen guardrails in add_to_cart, preview_order, AND place_order', async () => {
    // Find an open restaurant in Bengaluru that has veg(non-jain), veg(jain), egg, nonveg, and peanut dishes
    const openBengaluru = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(
        and(
          eq(schema.restaurants.city, 'Bengaluru'),
          eq(schema.restaurants.isOpen, true),
          eq(schema.restaurants.openHours, '10:00-23:00')
        )
      )
    const restIds = new Set(openBengaluru.map((r) => r.id))
    const allDishes = await ctx.db.select().from(schema.dishes)
    const openDishes = allDishes.filter((d) => restIds.has(d.restaurantId))

    const jainSafeDish = openDishes.find(
      (d) => d.vegType === 'veg' && d.jainFriendly && d.allergens.length === 0
    )!
    const nonJainVegDish = openDishes.find(
      (d) => d.vegType === 'veg' && !d.jainFriendly && d.allergens.length === 0
    )!
    const eggDish = openDishes.find(
      (d) => d.vegType === 'egg' && !d.allergens.includes('peanut')
    )!
    const nonVegDish = openDishes.find(
      (d) => d.vegType === 'nonveg' && !d.allergens.includes('peanut')
    )!
    const peanutDish = openDishes.find(
      (d) => d.vegType === 'veg' && d.allergens.includes('peanut')
    )!

    expect(jainSafeDish).toBeDefined()
    expect(nonJainVegDish).toBeDefined()
    expect(eggDish).toBeDefined()
    expect(nonVegDish).toBeDefined()
    expect(peanutDish).toBeDefined()

    // 1. veg user blocks egg & nonveg, suggests alternatives
    const vegUser = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 1000,
    })
    await expect(
      addToCart(ctx.db, vegUser.userId, { dish_id: eggDish.id }, { now: IST_12_00 })
    ).rejects.toMatchObject({ code: 'GUARDRAIL_BLOCKED', status: 422 })
    await expect(
      addToCart(ctx.db, vegUser.userId, { dish_id: nonVegDish.id }, { now: IST_12_00 })
    ).rejects.toMatchObject({ code: 'GUARDRAIL_BLOCKED', status: 422 })
    try {
      await addToCart(ctx.db, vegUser.userId, { dish_id: peanutDish.id }, { now: IST_12_00 })
      expect.unreachable('should have blocked peanut allergen')
    } catch (err: unknown) {
      const e = err as { code: string; details?: { alternatives?: unknown[] } }
      expect(e.code).toBe('GUARDRAIL_BLOCKED')
      expect(Array.isArray(e.details?.alternatives)).toBe(true)
      expect((e.details?.alternatives?.length ?? 0)).toBeGreaterThan(0)
    }

    // 2. eggetarian user allows egg, blocks nonveg
    const eggUser = await createEvalUserWithToken(ctx.db, {
      diet: 'eggetarian',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    })
    const eggCart = await addToCart(
      ctx.db,
      eggUser.userId,
      { dish_id: eggDish.id },
      { now: IST_12_00 }
    )
    expect(eggCart.items.length).toBe(1)
    await expect(
      addToCart(ctx.db, eggUser.userId, { dish_id: nonVegDish.id, replace_cart: true }, { now: IST_12_00 })
    ).rejects.toMatchObject({ code: 'GUARDRAIL_BLOCKED', status: 422 })

    // 3. jain user blocks non-jain veg dish, allows jain-friendly
    const jainUser = await createEvalUserWithToken(ctx.db, {
      diet: 'jain',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    })
    await expect(
      addToCart(ctx.db, jainUser.userId, { dish_id: nonJainVegDish.id }, { now: IST_12_00 })
    ).rejects.toMatchObject({ code: 'GUARDRAIL_BLOCKED', status: 422 })
    const jainCart = await addToCart(
      ctx.db,
      jainUser.userId,
      { dish_id: jainSafeDish.id },
      { now: IST_12_00 }
    )
    expect(jainCart.items.length).toBe(1)

    // 4. Allergen / diet check ALSO runs inside preview_order AND place_order
    //    (simulate user updating profile to Jain after adding a non-Jain dish)
    await addToCart(
      ctx.db,
      vegUser.userId,
      { dish_id: nonJainVegDish.id },
      { now: IST_12_00 }
    )
    const previewBeforeSwitch = await previewOrder(
      ctx.db,
      vegUser.userId,
      {},
      { now: IST_12_00 }
    )
    // User switches diet to Jain AFTER preview_order
    await updateProfile(ctx.db, vegUser.userId, { diet: 'jain' })
    await expect(
      previewOrder(ctx.db, vegUser.userId, {}, { now: IST_12_00 })
    ).rejects.toMatchObject({ code: 'GUARDRAIL_BLOCKED', status: 422 })
    await expect(
      placeOrder(
        ctx.db,
        vegUser.userId,
        { confirmation_id: previewBeforeSwitch.confirmationId },
        { now: IST_12_00 }
      )
    ).rejects.toMatchObject({ code: 'GUARDRAIL_BLOCKED', status: 422 })
  })

  it('enforces closed restaurants, midnight hours, and one restaurant per cart', async () => {
    const [closedRest] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.isOpen, false))
      .limit(1)
    const [closedDish] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.restaurantId, closedRest.id))
      .limit(1)

    const [midnightRest] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(
        and(
          eq(schema.restaurants.openHours, '18:00-02:00'),
          eq(schema.restaurants.isOpen, true)
        )
      )
      .limit(1)
    const [midnightDish] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.restaurantId, midnightRest.id))
      .limit(1)

    const openRests = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(
        and(
          eq(schema.restaurants.isOpen, true),
          eq(schema.restaurants.openHours, '10:00-23:00')
        )
      )
      .limit(2)
    const [dishR1] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.restaurantId, openRests[0].id))
      .limit(1)
    const [dishR2] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.restaurantId, openRests[1].id))
      .limit(1)

    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: openRests[0].city as 'Bengaluru',
      budget: 1000,
    })

    // Closed restaurant rejected even with enforceHours: false
    await expect(
      addToCart(ctx.db, user.userId, { dish_id: closedDish.id }, { now: IST_12_00, enforceHours: false })
    ).rejects.toMatchObject({ code: 'RESTAURANT_CLOSED', status: 409 })

    // Midnight restaurant rejected at 12:00 IST, allowed at 01:30 IST
    await expect(
      addToCart(ctx.db, user.userId, { dish_id: midnightDish.id }, { now: IST_12_00, enforceHours: true })
    ).rejects.toMatchObject({ code: 'RESTAURANT_CLOSED', status: 409 })
    await addToCart(
      ctx.db,
      user.userId,
      { dish_id: midnightDish.id },
      { now: IST_01_30, enforceHours: true }
    )
    // Preview & place blocked once clock passes 02:00 IST
    await expect(
      previewOrder(ctx.db, user.userId, {}, { now: IST_02_00, enforceHours: true })
    ).rejects.toMatchObject({ code: 'RESTAURANT_CLOSED', status: 409 })
    // Preview at 01:58 IST, then try to place at 02:00 IST (within 5-min TTL, now past closing time)
    const IST_01_58 = new Date('2026-12-22T20:28:00Z')
    const nightPreview = await previewOrder(
      ctx.db,
      user.userId,
      {},
      { now: IST_01_58, enforceHours: true }
    )
    await expect(
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: nightPreview.confirmationId },
        { now: IST_02_00, enforceHours: true }
      )
    ).rejects.toMatchObject({ code: 'RESTAURANT_CLOSED', status: 409 })

    // One restaurant per cart enforcement
    await clearCart(ctx.db, user.userId)
    await addToCart(ctx.db, user.userId, { dish_id: dishR1.id }, { now: IST_12_00 })
    await expect(
      addToCart(ctx.db, user.userId, { dish_id: dishR2.id }, { now: IST_12_00 })
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    // Explicit replace_cart switches restaurant
    const replaced = await addToCart(
      ctx.db,
      user.userId,
      { dish_id: dishR2.id, replace_cart: true },
      { now: IST_12_00 }
    )
    expect(replaced.restaurant?.id).toBe(openRests[1].id)

    // Quantity 0 removes item and clears restaurantId
    const emptied = await updateCartItem(ctx.db, user.userId, {
      dish_id: dishR2.id,
      quantity: 0,
    })
    expect(emptied.items).toEqual([])
    expect(emptied.restaurant).toBeNull()
  })

  it('enforces high-value (>2000), budget warnings, expired/reused/tampered confirmations, and atomic concurrency', async () => {
    const [expensiveDish] = await ctx.db
      .select({ dish: schema.dishes })
      .from(schema.dishes)
      .innerJoin(
        schema.restaurants,
        eq(schema.restaurants.id, schema.dishes.restaurantId)
      )
      .where(
        and(
          eq(schema.restaurants.isOpen, true),
          eq(schema.restaurants.openHours, '10:00-23:00'),
          sql`${schema.dishes.price} >= 300`
        )
      )
      .limit(1)
    const dish = expensiveDish.dish

    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    })
    const otherUser = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    })

    // Add quantity 8 -> guaranteed > ₹2,000 and > ₹500 budget
    await addToCart(
      ctx.db,
      user.userId,
      { dish_id: dish.id, quantity: 8 },
      { now: IST_12_00 }
    )
    const hvPreview = await previewOrder(
      ctx.db,
      user.userId,
      { stated_budget: 1000 },
      { now: IST_12_00 }
    )
    expect(hvPreview.total).toBeGreaterThan(2000)
    expect(hvPreview.requiresExtraConfirmation).toBe(true)
    expect(hvPreview.exceedsProfileBudget).toBe(true)
    expect(hvPreview.exceedsStatedBudget).toBe(true)
    expect(hvPreview.warnings.length).toBeGreaterThanOrEqual(2)

    // Cross-user confirmation hijack rejected
    await expect(
      placeOrder(
        ctx.db,
        otherUser.userId,
        { confirmation_id: hvPreview.confirmationId, acknowledge_high_value: true },
        { now: IST_12_00 }
      )
    ).rejects.toMatchObject({ code: 'CONFIRMATION_INVALID', status: 404 })

    // Missing acknowledge_high_value rejected WITHOUT consuming confirmation
    await expect(
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: hvPreview.confirmationId, acknowledge_high_value: false },
        { now: IST_12_00 }
      )
    ).rejects.toMatchObject({ code: 'HIGH_VALUE_ACK_REQUIRED', status: 400 })

    // Expired confirmation (> 5 min) rejected
    const sixMinLater = new Date(IST_12_00.getTime() + 6 * 60 * 1000)
    await expect(
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: hvPreview.confirmationId, acknowledge_high_value: true },
        { now: sixMinLater }
      )
    ).rejects.toMatchObject({ code: 'CONFIRMATION_INVALID', status: 410 })

    // Address change after preview breaks cartHash binding
    const addrPreview = await previewOrder(
      ctx.db,
      user.userId,
      {},
      { now: IST_12_00 }
    )
    await updateProfile(ctx.db, user.userId, { address: 'New Address 42, Indiranagar' })
    await expect(
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: addrPreview.confirmationId, acknowledge_high_value: true },
        { now: IST_12_00 }
      )
    ).rejects.toMatchObject({ code: 'CONFIRMATION_INVALID', status: 409 })

    // Two SIMULTANEOUS place_order calls with the same valid confirmation id
    const racePreview = await previewOrder(
      ctx.db,
      user.userId,
      {},
      { now: IST_12_00 }
    )
    const [r1, r2] = await Promise.allSettled([
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: racePreview.confirmationId, acknowledge_high_value: true },
        { now: IST_12_00 }
      ),
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: racePreview.confirmationId, acknowledge_high_value: true },
        { now: IST_12_00 }
      ),
    ])
    const successes = [r1, r2].filter((r) => r.status === 'fulfilled')
    const failures = [r1, r2].filter((r) => r.status === 'rejected')
    expect(successes.length).toBe(1)
    expect(failures.length).toBe(1)

    // Verify strictly 1 order exists in DB for this confirmation
    const [{ value: orderCount }] = await ctx.db
      .select({ value: count() })
      .from(schema.orders)
      .where(eq(schema.orders.confirmationId, racePreview.confirmationId))
    expect(orderCount).toBe(1)

    // Reusing the confirmation id fails cleanly
    await expect(
      placeOrder(
        ctx.db,
        user.userId,
        { confirmation_id: racePreview.confirmationId, acknowledge_high_value: true },
        { now: IST_12_00 }
      )
    ).rejects.toMatchObject({ code: 'CONFIRMATION_INVALID', status: 409 })

    // Cart was cleared after successful order
    const cartAfter = await viewCart(ctx.db, user.userId, { now: IST_12_00 })
    expect(cartAfter.items).toEqual([])
  })

  it('computes serverless order lifecycle from placed_at and restricts cancel to before PREPARING', async () => {
    const placedAt = new Date('2026-12-22T06:30:00Z')
    expect(computeOrderLifecycle(placedAt, 'PLACED', null, placedAt).status).toBe('PLACED')
    expect(
      computeOrderLifecycle(placedAt, 'PLACED', null, new Date(placedAt.getTime() + 35_000)).status
    ).toBe('ACCEPTED')
    expect(
      computeOrderLifecycle(placedAt, 'PLACED', null, new Date(placedAt.getTime() + 95_000)).status
    ).toBe('PREPARING')
    expect(
      computeOrderLifecycle(placedAt, 'PLACED', null, new Date(placedAt.getTime() + 250_000)).status
    ).toBe('OUT_FOR_DELIVERY')
    expect(
      computeOrderLifecycle(placedAt, 'PLACED', null, new Date(placedAt.getTime() + 450_000)).status
    ).toBe('DELIVERED')

    const [openRest] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(
        and(
          eq(schema.restaurants.isOpen, true),
          eq(schema.restaurants.openHours, '10:00-23:00')
        )
      )
      .limit(1)
    const [dish] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.restaurantId, openRest.id))
      .limit(1)

    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: openRest.city as 'Bengaluru',
      budget: 1000,
    })

    // Order 1: cannot cancel once PREPARING (+100s)
    await addToCart(ctx.db, user.userId, { dish_id: dish.id }, { now: IST_12_00 })
    const p1 = await previewOrder(ctx.db, user.userId, {}, { now: IST_12_00 })
    const o1 = await placeOrder(ctx.db, user.userId, { confirmation_id: p1.confirmationId }, { now: IST_12_00 })
    const trackedAt100s = await trackOrder(ctx.db, user.userId, o1.id, {
      now: new Date(IST_12_00.getTime() + 100_000),
    })
    expect(trackedAt100s.status).toBe('PREPARING')
    expect(trackedAt100s.canCancel).toBe(false)
    await expect(
      cancelOrder(
        ctx.db,
        user.userId,
        { order_id: o1.id },
        { now: new Date(IST_12_00.getTime() + 100_000) }
      )
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    // Order 2: CAN cancel while ACCEPTED (+40s), double-cancel fails
    await addToCart(ctx.db, user.userId, { dish_id: dish.id }, { now: IST_12_00 })
    const p2 = await previewOrder(ctx.db, user.userId, {}, { now: IST_12_00 })
    const o2 = await placeOrder(ctx.db, user.userId, { confirmation_id: p2.confirmationId }, { now: IST_12_00 })
    const cancelled = await cancelOrder(
      ctx.db,
      user.userId,
      { order_id: o2.id, reason: 'Ordered wrong item' },
      { now: new Date(IST_12_00.getTime() + 40_000) }
    )
    expect(cancelled.status).toBe('CANCELLED')
    expect(cancelled.canCancel).toBe(false)
    await expect(
      cancelOrder(
        ctx.db,
        user.userId,
        { order_id: o2.id },
        { now: new Date(IST_12_00.getTime() + 45_000) }
      )
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })
  })

  it('wires thin REST route handlers end-to-end with Bearer auth', async () => {
    const [openRest] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(
        and(
          eq(schema.restaurants.city, 'Bengaluru'),
          eq(schema.restaurants.isOpen, true),
          eq(schema.restaurants.openHours, '10:00-23:00')
        )
      )
      .limit(1)
    const [safeDish] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(
        and(
          eq(schema.dishes.restaurantId, openRest.id),
          eq(schema.dishes.vegType, 'veg')
        )
      )
      .limit(1)

    // Ensure safe dish exists without allergens
    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 2000,
    })
    const authHeader = { authorization: `Bearer ${user.token}` }

    // Unauthenticated rejected
    expect(
      (await restaurantsGet(new Request('http://localhost:3000/api/restaurants'))).status
    ).toBe(401)

    // Search
    const searchRes = await restaurantsGet(
      new Request('http://localhost:3000/api/restaurants?cuisine=South+Indian', {
        headers: authHeader,
      })
    )
    expect(searchRes.status).toBe(200)
    const searchJson = (await searchRes.json()) as { restaurants: { id: string }[] }
    expect(JSON.stringify(searchJson)).not.toContain('description')

    // Menu
    const menuRes = await menuGet(
      new Request(`http://localhost:3000/api/restaurants/${openRest.id}/menu`, {
        headers: authHeader,
      }),
      { params: Promise.resolve({ id: openRest.id }) }
    )
    expect(menuRes.status).toBe(200)

    // Add -> patch -> view cart (use ENFORCE_HOURS=false just for deterministic wall-clock REST smoke test)
    const prevEnforce = process.env.ENFORCE_HOURS
    process.env.ENFORCE_HOURS = 'false'
    try {
      const addRes = await cartItemsPost(
        new Request('http://localhost:3000/api/cart/items', {
          method: 'POST',
          headers: { ...authHeader, 'content-type': 'application/json' },
          body: JSON.stringify({ dish_id: safeDish.id, quantity: 1 }),
        })
      )
      expect(addRes.status).toBe(200)

      const patchRes = await cartItemPatch(
        new Request(`http://localhost:3000/api/cart/items/${safeDish.id}`, {
          method: 'PATCH',
          headers: { ...authHeader, 'content-type': 'application/json' },
          body: JSON.stringify({ quantity: 2 }),
        }),
        { params: Promise.resolve({ dishId: safeDish.id }) }
      )
      expect(patchRes.status).toBe(200)
      const patchJson = (await patchRes.json()) as { itemCount: number }
      expect(patchJson.itemCount).toBe(2)

      const getCartRes = await cartGet(
        new Request('http://localhost:3000/api/cart', { headers: authHeader })
      )
      expect(getCartRes.status).toBe(200)

      const previewRes = await previewPost(
        new Request('http://localhost:3000/api/orders/preview', {
          method: 'POST',
          headers: { ...authHeader, 'content-type': 'application/json' },
          body: '{}',
        })
      )
      expect(previewRes.status).toBe(201)
      const previewJson = (await previewRes.json()) as { confirmationId: string }

      const placeRes = await ordersPost(
        new Request('http://localhost:3000/api/orders', {
          method: 'POST',
          headers: { ...authHeader, 'content-type': 'application/json' },
          body: JSON.stringify({
            confirmation_id: previewJson.confirmationId,
            acknowledge_high_value: true,
          }),
        })
      )
      expect(placeRes.status).toBe(201)
      const orderJson = (await placeRes.json()) as { id: string; status: string }
      expect(orderJson.status).toBe('PLACED')

      const trackRes = await orderGet(
        new Request(`http://localhost:3000/api/orders/${orderJson.id}`, {
          headers: authHeader,
        }),
        { params: Promise.resolve({ id: orderJson.id }) }
      )
      expect(trackRes.status).toBe(200)

      const cancelRes = await cancelPost(
        new Request(`http://localhost:3000/api/orders/${orderJson.id}/cancel`, {
          method: 'POST',
          headers: authHeader,
        }),
        { params: Promise.resolve({ id: orderJson.id }) }
      )
      expect(cancelRes.status).toBe(200)
      const cancelJson = (await cancelRes.json()) as { status: string }
      expect(cancelJson.status).toBe('CANCELLED')
    } finally {
      if (prevEnforce === undefined) delete process.env.ENFORCE_HOURS
      else process.env.ENFORCE_HOURS = prevEnforce
    }
  })
})
