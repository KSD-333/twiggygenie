import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import { schema, type DbClient } from '@/db'
import { ALLERGENS, CITIES, DIET_PREFERENCES } from '@/lib/constants'
import { getEnforceHours } from '@/lib/env'
import type { Allergen, DietPreference } from '@/lib/types'

import type { UserProfileRecord } from './auth-service'
import {
  calculateEtaMinutes,
  toPublicRestaurant,
  type PublicRestaurant,
} from './domain'
import { ServiceError } from './errors'
import { checkDishSafety } from './guardrails'

export const searchRestaurantsInputSchema = z.object({
  query: z.string().trim().max(120).optional(),
  city: z.enum(CITIES).optional(),
  cuisine: z.string().trim().max(80).optional(),
  veg_only: z.boolean().optional(),
  diet: z.enum(DIET_PREFERENCES).optional(),
  max_price: z.number().int().positive().max(10_000).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().positive().max(240).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.enum(ALLERGENS)).optional(),
  open_only: z.boolean().optional(),
  sort_by: z.enum(['rating', 'eta', 'price']).optional(),
  limit: z.number().int().min(1).max(30).default(10),
})

export const getMenuInputSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(80),
  query: z.string().trim().max(120).optional(),
  veg_only: z.boolean().optional(),
  jain_only: z.boolean().optional(),
  safe_only: z.boolean().optional(),
  max_price: z.number().int().positive().max(10_000).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.enum(ALLERGENS)).optional(),
})

export interface SearchRestaurantResult extends PublicRestaurant {
  etaMinutes: number
  minDishPrice: number | null
  matchingDishCount: number
  sampleDishes: {
    id: string
    name: string
    price: number
    vegType: string
    jainFriendly: boolean
    spiceLevel: number
    prepMinutes: number
    rating: number
    allergens: string[]
    etaMinutes: number
  }[]
}

export interface SearchRestaurantsResponse {
  city: string
  count: number
  restaurants: SearchRestaurantResult[]
  closeMatches?: { id: string; name: string; cuisine: string; city: string }[]
}

export interface MenuDishDto {
  id: string
  restaurantId: string
  name: string
  vegType: string
  jainFriendly: boolean
  spiceLevel: number
  allergens: string[]
  price: number
  prepMinutes: number
  etaMinutes: number
  rating: number
  safeForUser: boolean
  blockedReason: string | null
}

export interface GetMenuResponse {
  restaurant: PublicRestaurant
  dishes: MenuDishDto[]
  filteredOutCount: number
}

export interface CatalogServiceOptions {
  now?: Date
  enforceHours?: boolean
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function computeCloseMatches(
  allRestaurants: (typeof schema.restaurants.$inferSelect)[],
  query: string,
  limit = 5
): { id: string; name: string; cuisine: string; city: string }[] {
  const qNorm = normalizeToken(query)
  const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 2)
  if (qTokens.length === 0) return []

  const scored = allRestaurants
    .map((r) => {
      const nameNorm = normalizeToken(r.name)
      const cuisineNorm = normalizeToken(r.cuisine)
      let score = 0
      if (nameNorm.includes(qNorm) || qNorm.includes(nameNorm)) score += 10
      for (const token of qTokens) {
        if (nameNorm.includes(token)) score += 3
        if (cuisineNorm.includes(token)) score += 2
        // Simple prefix overlap for typo resilience (e.g. "Spcie" vs "Spice")
        const prefix = token.slice(0, 3)
        if (prefix.length === 3 && nameNorm.includes(prefix)) score += 1
      }
      return { r, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.r.rating - a.r.rating)
    .slice(0, limit)

  return scored.map(({ r }) => ({
    id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    city: r.city,
  }))
}

function effectiveDiet(
  profileDiet: DietPreference,
  requestedDiet?: DietPreference,
  vegOnly?: boolean
): DietPreference {
  // Never loosen the user's diet guardrail — only allow tightening it.
  let diet: DietPreference = profileDiet
  if (vegOnly) {
    if (diet === 'nonveg' || diet === 'eggetarian') diet = 'veg'
  }
  if (requestedDiet) {
    const strictness: Record<DietPreference, number> = {
      nonveg: 0,
      eggetarian: 1,
      veg: 2,
      jain: 3,
    }
    if (strictness[requestedDiet] > strictness[diet]) {
      diet = requestedDiet
    }
  }
  return diet
}

function mergeAllergens(
  profileAllergens: Allergen[],
  extra?: Allergen[]
): Allergen[] {
  return [...new Set([...profileAllergens, ...(extra ?? [])])]
}

export async function searchRestaurants(
  db: DbClient,
  profile: UserProfileRecord,
  rawInput: unknown = {},
  options: CatalogServiceOptions = {}
): Promise<SearchRestaurantsResponse> {
  const input = searchRestaurantsInputSchema.parse(rawInput)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()
  const city = input.city ?? profile.city

  const cityRestaurants = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.city, city))

  // Extract dietary intent words from free-text query (e.g. query: "Jain" or "spicy veg")
  // so searches match dish metadata (jain_friendly / veg_type) instead of returning 0 rows.
  let inferredDiet: DietPreference | undefined = input.diet
  let inferredVegOnly: boolean | undefined = input.veg_only
  let cleanedQuery = input.query ?? ''
  if (cleanedQuery) {
    if (/\bjain\b/i.test(cleanedQuery)) {
      inferredDiet = 'jain'
      cleanedQuery = cleanedQuery.replace(/\bjain(?:\s+friendly|\s+food)?\b/gi, ' ')
    } else if (/\b(veg|vegetarian)\b/i.test(cleanedQuery)) {
      inferredVegOnly = true
      cleanedQuery = cleanedQuery.replace(/\b(veg|vegetarian)(?:\s+food)?\b/gi, ' ')
    }
    cleanedQuery = cleanedQuery.replace(/\s+/g, ' ').trim()
  }

  const filterDiet = effectiveDiet(profile.diet, inferredDiet, inferredVegOnly)
  const filterAllergens = mergeAllergens(
    profile.allergens,
    input.exclude_allergens
  )
  const safetyProfile = { diet: filterDiet, allergens: filterAllergens }

  const candidateRestaurants = cityRestaurants.filter((r) => {
    if (input.cuisine) {
      // Strictly filter by `cuisine` field, NEVER by restaurant name.
      if (r.cuisine.toLowerCase() !== input.cuisine.toLowerCase()) return false
    }
    if (input.min_rating !== undefined && r.rating < input.min_rating) {
      return false
    }
    return true
  })

  if (candidateRestaurants.length === 0) {
    return {
      city,
      count: 0,
      restaurants: [],
      closeMatches: input.query
        ? computeCloseMatches(cityRestaurants, input.query)
        : undefined,
    }
  }

  const candidateIds = candidateRestaurants.map((r) => r.id)
  const allCandidateDishes = await db
    .select()
    .from(schema.dishes)
    .where(inArray(schema.dishes.restaurantId, candidateIds))

  const dishesByRestaurant = new Map<
    string,
    (typeof schema.dishes.$inferSelect)[]
  >()
  for (const dish of allCandidateDishes) {
    const bucket = dishesByRestaurant.get(dish.restaurantId)
    if (bucket) bucket.push(dish)
    else dishesByRestaurant.set(dish.restaurantId, [dish])
  }

  const qNorm = cleanedQuery ? normalizeToken(cleanedQuery) : ''

  const results: SearchRestaurantResult[] = []

  for (const r of candidateRestaurants) {
    const pub = toPublicRestaurant(
      r,
      profile.lat,
      profile.lng,
      now,
      enforceHours
    )
    if (input.open_only && !pub.isOpenNow) continue

    const rDishes = dishesByRestaurant.get(r.id) ?? []
    const restaurantMatchesQuery =
      !qNorm ||
      normalizeToken(r.name).includes(qNorm) ||
      normalizeToken(r.cuisine).includes(qNorm)

    const matchingDishes = rDishes
      .filter((d) => {
        if (checkDishSafety(d, safetyProfile)) return false
        if (input.max_price !== undefined && d.price > input.max_price) {
          return false
        }
        if (input.min_spice !== undefined && d.spiceLevel < input.min_spice) {
          return false
        }
        if (input.max_spice !== undefined && d.spiceLevel > input.max_spice) {
          return false
        }
        const eta = calculateEtaMinutes(d.prepMinutes, pub.distanceKm)
        if (
          input.max_eta_minutes !== undefined &&
          eta > input.max_eta_minutes
        ) {
          return false
        }
        if (qNorm && !restaurantMatchesQuery) {
          return normalizeToken(d.name).includes(qNorm)
        }
        return true
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price)

    if (matchingDishes.length === 0) continue

    const minPrep = Math.min(...matchingDishes.map((d) => d.prepMinutes))
    const etaMinutes = calculateEtaMinutes(minPrep, pub.distanceKm)
    const minDishPrice = Math.min(...matchingDishes.map((d) => d.price))

    results.push({
      ...pub,
      etaMinutes,
      minDishPrice,
      matchingDishCount: matchingDishes.length,
      sampleDishes: matchingDishes.slice(0, 5).map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        prepMinutes: d.prepMinutes,
        rating: d.rating,
        allergens: d.allergens,
        etaMinutes: calculateEtaMinutes(d.prepMinutes, pub.distanceKm),
      })),
    })
  }

  const sortBy = input.sort_by ?? 'rating'
  results.sort((a, b) => {
    // Open restaurants always rank above closed ones when sorting
    if (a.isOpenNow !== b.isOpenNow) return a.isOpenNow ? -1 : 1
    if (sortBy === 'eta') return a.etaMinutes - b.etaMinutes || b.rating - a.rating
    if (sortBy === 'price') {
      return (a.minDishPrice ?? 0) - (b.minDishPrice ?? 0) || b.rating - a.rating
    }
    return b.rating - a.rating || a.etaMinutes - b.etaMinutes
  })

  const sliced = results.slice(0, input.limit)

  return {
    city,
    count: sliced.length,
    restaurants: sliced,
    ...(sliced.length === 0 && input.query
      ? { closeMatches: computeCloseMatches(cityRestaurants, input.query) }
      : {}),
  }
}

export async function getMenu(
  db: DbClient,
  profile: UserProfileRecord,
  rawInput: unknown,
  options: CatalogServiceOptions = {}
): Promise<GetMenuResponse> {
  const input = getMenuInputSchema.parse(rawInput)
  const now = options.now ?? new Date()
  const enforceHours = options.enforceHours ?? getEnforceHours()

  // Exact ID lookup first
  const exactRows = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, input.restaurant_id))
    .limit(1)
  let restaurant: typeof schema.restaurants.$inferSelect | undefined =
    exactRows[0]

  if (!restaurant) {
    // Case-insensitive exact name lookup as convenience
    const cityRestaurants = await db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.city, profile.city))
    const qLower = input.restaurant_id.toLowerCase()
    restaurant = cityRestaurants.find((r) => r.name.toLowerCase() === qLower)

    if (!restaurant) {
      const allRestaurants = await db.select().from(schema.restaurants)
      const closeMatches = computeCloseMatches(
        allRestaurants.filter((r) => r.city === profile.city),
        input.restaurant_id
      )
      throw new ServiceError(
        'NOT_FOUND',
        `Restaurant "${input.restaurant_id}" was not found.`,
        404,
        {
          closeMatches:
            closeMatches.length > 0
              ? closeMatches
              : computeCloseMatches(allRestaurants, input.restaurant_id),
        }
      )
    }
  }

  const pub = toPublicRestaurant(
    restaurant,
    profile.lat,
    profile.lng,
    now,
    enforceHours
  )

  const rawDishes = await db
    .select()
    .from(schema.dishes)
    .where(eq(schema.dishes.restaurantId, restaurant.id))

  const filterAllergens = mergeAllergens(
    profile.allergens,
    input.exclude_allergens
  )
  const qNorm = input.query ? normalizeToken(input.query) : ''

  const dishes: MenuDishDto[] = []
  let filteredOutCount = 0

  for (const dish of rawDishes) {
    const safety = checkDishSafety(dish, {
      diet: profile.diet,
      allergens: filterAllergens,
    })

    if (input.safe_only && safety) {
      filteredOutCount += 1
      continue
    }
    if (input.veg_only && dish.vegType !== 'veg') {
      filteredOutCount += 1
      continue
    }
    if (input.jain_only && !dish.jainFriendly) {
      filteredOutCount += 1
      continue
    }
    if (input.max_price !== undefined && dish.price > input.max_price) {
      filteredOutCount += 1
      continue
    }
    if (input.min_spice !== undefined && dish.spiceLevel < input.min_spice) {
      filteredOutCount += 1
      continue
    }
    if (input.max_spice !== undefined && dish.spiceLevel > input.max_spice) {
      filteredOutCount += 1
      continue
    }
    if (qNorm && !normalizeToken(dish.name).includes(qNorm)) {
      filteredOutCount += 1
      continue
    }

    dishes.push({
      id: dish.id,
      restaurantId: dish.restaurantId,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      price: dish.price,
      prepMinutes: dish.prepMinutes,
      etaMinutes: calculateEtaMinutes(dish.prepMinutes, pub.distanceKm),
      rating: dish.rating,
      safeForUser: safety === null,
      blockedReason: safety?.reason ?? null,
    })
  }

  dishes.sort((a, b) => {
    if (a.safeForUser !== b.safeForUser) return a.safeForUser ? -1 : 1
    return b.rating - a.rating || a.price - b.price
  })

  return {
    restaurant: pub,
    dishes,
    filteredOutCount,
  }
}
