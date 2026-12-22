import { and, desc, eq, ne } from 'drizzle-orm'

import { schema, type DbClient } from '@/db'
import { formatAllergy } from '@/lib/format'
import type { Allergen, DietPreference } from '@/lib/types'

export interface DishSafetyProfile {
  diet: DietPreference
  allergens: Allergen[]
}

export interface DishSafetyCheckInput {
  id: string
  name: string
  vegType: string
  jainFriendly: boolean
  allergens: string[]
}

export interface SafetyViolation {
  kind: 'allergen' | 'diet'
  code: string
  reason: string
}

/**
 * Hard guardrail check shared across add_to_cart, preview_order, and place_order.
 * - Allergens: blocks if any dish allergen matches the user's profile allergens.
 * - Diet:
 *   - veg: veg only
 *   - eggetarian: veg + egg
 *   - jain: jain_friendly only
 *   - nonveg: all
 */
export function checkDishSafety(
  dish: DishSafetyCheckInput,
  profile: DishSafetyProfile
): SafetyViolation | null {
  const matchedAllergen = dish.allergens.find((a) =>
    profile.allergens.includes(a as Allergen)
  ) as Allergen | undefined

  if (matchedAllergen) {
    const label = formatAllergy(matchedAllergen)
    return {
      kind: 'allergen',
      code: `ALLERGEN_${matchedAllergen.toUpperCase()}`,
      reason: `${dish.name} contains ${label}, which conflicts with your ${label} allergy.`,
    }
  }

  if (profile.diet === 'jain' && !dish.jainFriendly) {
    return {
      kind: 'diet',
      code: 'DIET_JAIN_MISMATCH',
      reason: `${dish.name} is not Jain-friendly — your profile is set to Jain.`,
    }
  }

  if (profile.diet === 'veg' && dish.vegType !== 'veg') {
    return {
      kind: 'diet',
      code: 'DIET_VEG_MISMATCH',
      reason:
        dish.vegType === 'egg'
          ? `${dish.name} contains egg — your profile is vegetarian.`
          : `${dish.name} is non-vegetarian — your profile is vegetarian.`,
    }
  }

  if (profile.diet === 'eggetarian' && dish.vegType === 'nonveg') {
    return {
      kind: 'diet',
      code: 'DIET_EGGETARIAN_MISMATCH',
      reason: `${dish.name} contains meat — your profile is eggetarian.`,
    }
  }

  return null
}

export interface SafeAlternative {
  id: string
  name: string
  restaurantId: string
  price: number
  vegType: string
  jainFriendly: boolean
  spiceLevel: number
  prepMinutes: number
  rating: number
}

/**
 * Finds safe alternative dishes from the same restaurant (falling back to the same city).
 */
export async function findSafeAlternatives(
  db: DbClient,
  profile: DishSafetyProfile & { city: string },
  restaurantId: string,
  excludeDishId: string,
  limit = 3
): Promise<SafeAlternative[]> {
  const sameRestaurant = await db
    .select()
    .from(schema.dishes)
    .where(
      and(
        eq(schema.dishes.restaurantId, restaurantId),
        ne(schema.dishes.id, excludeDishId)
      )
    )
    .orderBy(desc(schema.dishes.rating))

  const picks: SafeAlternative[] = []
  for (const dish of sameRestaurant) {
    if (!checkDishSafety(dish, profile)) {
      picks.push({
        id: dish.id,
        name: dish.name,
        restaurantId: dish.restaurantId,
        price: dish.price,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        prepMinutes: dish.prepMinutes,
        rating: dish.rating,
      })
      if (picks.length >= limit) return picks
    }
  }

  // Fallback to open restaurants in the same city
  const cityDishes = await db
    .select({ dish: schema.dishes })
    .from(schema.dishes)
    .innerJoin(
      schema.restaurants,
      eq(schema.restaurants.id, schema.dishes.restaurantId)
    )
    .where(
      and(
        eq(schema.restaurants.city, profile.city),
        eq(schema.restaurants.isOpen, true),
        ne(schema.dishes.id, excludeDishId)
      )
    )
    .orderBy(desc(schema.dishes.rating))
    .limit(50)

  for (const row of cityDishes) {
    const dish = row.dish
    if (picks.some((p) => p.id === dish.id)) continue
    if (!checkDishSafety(dish, profile)) {
      picks.push({
        id: dish.id,
        name: dish.name,
        restaurantId: dish.restaurantId,
        price: dish.price,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        prepMinutes: dish.prepMinutes,
        rating: dish.rating,
      })
      if (picks.length >= limit) break
    }
  }

  return picks
}
