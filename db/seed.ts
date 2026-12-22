import fs from 'node:fs/promises'
import path from 'node:path'

import 'dotenv/config'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'

import { hashPassword } from '@/lib/auth/password'
import {
  ALLERGENS,
  CITIES,
  CITY_CENTRES,
  DEFAULT_BUDGET_INR,
  VEG_TYPES,
} from '@/lib/constants'

import { getDb, schema, type DbClient } from './index'

const restaurantJsonSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.enum(CITIES),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
})

const dishJsonSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().int().nonnegative(),
  prep_minutes: z.number().int().nonnegative(),
  rating: z.number(),
})

const restaurantsFileSchema = z.array(restaurantJsonSchema)
const dishesFileSchema = z.array(dishJsonSchema)

export interface SeedResult {
  restaurantsCount: number
  dishesCount: number
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

/**
 * Idempotently upserts restaurants and dishes from data/*.json.
 * Keeps dataset IDs (R001..R120, D0001..D3000) intact.
 */
export async function seedCatalog(
  db: DbClient,
  dataDir = path.join(process.cwd(), 'data')
): Promise<SeedResult> {
  const [rawRestaurants, rawDishes] = await Promise.all([
    fs.readFile(path.join(dataDir, 'restaurants.json'), 'utf8'),
    fs.readFile(path.join(dataDir, 'dishes.json'), 'utf8'),
  ])

  const parsedRestaurants = restaurantsFileSchema.parse(
    JSON.parse(rawRestaurants)
  )
  const parsedDishes = dishesFileSchema.parse(JSON.parse(rawDishes))

  for (const batch of chunk(parsedRestaurants, 50)) {
    await db
      .insert(schema.restaurants)
      .values(
        batch.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        }))
      )
      .onConflictDoUpdate({
        target: schema.restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      })
  }

  for (const batch of chunk(parsedDishes, 200)) {
    await db
      .insert(schema.dishes)
      .values(
        batch.map((d) => ({
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prep_minutes,
          rating: d.rating,
        }))
      )
      .onConflictDoUpdate({
        target: schema.dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      })
  }

  return {
    restaurantsCount: parsedRestaurants.length,
    dishesCount: parsedDishes.length,
  }
}

/**
 * Idempotently seeds the demo account shown on the login screen.
 */
export async function seedDemoUser(db: DbClient): Promise<string> {
  const email = 'ananya@twiggygenie.in'
  const existing = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1)

  if (existing[0]) {
    return existing[0].id
  }

  const passwordHash = await hashPassword('twiggy123')
  const centre = CITY_CENTRES.Bengaluru

  const [created] = await db
    .insert(schema.users)
    .values({
      email,
      name: 'Ananya Sharma',
      passwordHash,
    })
    .returning({ id: schema.users.id })

  await db
    .insert(schema.profiles)
    .values({
      userId: created.id,
      addressLine1: centre.addressLine1,
      city: 'Bengaluru',
      lat: centre.lat,
      lng: centre.lng,
      diet: 'veg',
      allergens: ['peanut'],
      defaultBudget: DEFAULT_BUDGET_INR,
    })
    .onConflictDoNothing()

  await db
    .insert(schema.carts)
    .values({ userId: created.id })
    .onConflictDoNothing()

  return created.id
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('db/seed.ts')

if (isDirectExecution) {
  const db = getDb()
  seedCatalog(db)
    .then(async (result) => {
      const demoUserId = await seedDemoUser(db)
      console.log(
        `Seeded ${result.restaurantsCount} restaurants, ${result.dishesCount} dishes, and demo user (${demoUserId}).`
      )
      process.exit(0)
    })
    .catch((error) => {
      console.error('Seed failed:', error)
      process.exit(1)
    })
}
