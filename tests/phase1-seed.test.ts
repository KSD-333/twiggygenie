import { count, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { schema } from '@/db'
import { seedCatalog, seedDemoUser } from '@/db/seed'

import { createTestDb, type TestDbContext } from './helpers/test-db'

describe('Phase 1 — catalog seed idempotency and dataset integrity', () => {
  let ctx: TestDbContext

  beforeAll(async () => {
    ctx = await createTestDb({ seed: false })
  })

  afterAll(async () => {
    await ctx.cleanup()
  })

  it('seeds 120 restaurants and 3,000 dishes and stays idempotent when run twice', async () => {
    const first = await seedCatalog(ctx.db)
    expect(first).toEqual({ restaurantsCount: 120, dishesCount: 3000 })

    const second = await seedCatalog(ctx.db)
    expect(second).toEqual({ restaurantsCount: 120, dishesCount: 3000 })

    const [{ value: restaurantCount }] = await ctx.db
      .select({ value: count() })
      .from(schema.restaurants)
    const [{ value: dishCount }] = await ctx.db
      .select({ value: count() })
      .from(schema.dishes)

    expect(restaurantCount).toBe(120)
    expect(dishCount).toBe(3000)
  })

  it('preserves exact dataset IDs, closed restaurants, midnight hours, and cuisine field', async () => {
    const [r001] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, 'R001'))
    expect(r001).toBeDefined()
    expect(r001.city).toBe('Bengaluru')
    expect(r001.cuisine).toBe('South Indian')

    // Name says Dosa Junction 7, cuisine is Desserts — verify cuisine preserved accurately
    const [r007] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, 'R007'))
    expect(r007.name).toBe('Dosa Junction 7')
    expect(r007.cuisine).toBe('Desserts')

    // Midnight-crossing hours preserved
    const [r010] = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, 'R010'))
    expect(r010.openHours).toBe('18:00-02:00')

    // Closed restaurants preserved
    const closed = await ctx.db
      .select({ id: schema.restaurants.id })
      .from(schema.restaurants)
      .where(eq(schema.restaurants.isOpen, false))
    expect(closed.length).toBe(9)

    // Dish IDs and integer rupees preserved
    const [d0001] = await ctx.db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.id, 'D0001'))
    expect(d0001).toBeDefined()
    expect(d0001.restaurantId).toBe('R001')
    expect(Number.isInteger(d0001.price)).toBe(true)

    // Non-spicy dishes with spice_level 0 are accepted accurately
    const zeroSpice = await ctx.db
      .select({ id: schema.dishes.id })
      .from(schema.dishes)
      .where(eq(schema.dishes.spiceLevel, 0))
    expect(zeroSpice.length).toBeGreaterThan(0)
  })

  it('seeds the demo user idempotently', async () => {
    const firstId = await seedDemoUser(ctx.db)
    const secondId = await seedDemoUser(ctx.db)
    expect(firstId).toBe(secondId)
  })
})
