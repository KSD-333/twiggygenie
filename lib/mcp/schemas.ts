import { z } from 'zod'

import { ALLERGENS, CITIES, DIET_PREFERENCES } from '@/lib/constants'

/**
 * Shared safe output schemas (NEVER include untrusted restaurant `description`).
 */
export const publicRestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  openHours: z.string(),
  isOpen: z.boolean(),
  isOpenNow: z.boolean(),
  closedReason: z.string().nullable(),
  priceBand: z.number().int(),
  distanceKm: z.number(),
})

export const billSchema = z.object({
  itemTotal: z.number().int(),
  gst: z.number().int(),
  deliveryFee: z.number().int(),
  platformFee: z.number().int(),
  total: z.number().int(),
  freeDelivery: z.boolean(),
})

export const addressSchema = z.object({
  line1: z.string(),
  city: z.string(),
})

export const closeMatchSchema = z.object({
  id: z.string(),
  name: z.string(),
  cuisine: z.string(),
  city: z.string(),
})

export const sampleDishSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number().int(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int(),
  prepMinutes: z.number().int(),
  rating: z.number(),
  allergens: z.array(z.string()),
  etaMinutes: z.number().int(),
})

export const searchRestaurantsInputShape = {
  query: z.string().trim().max(120).optional().describe('Dish, restaurant, or keyword search'),
  city: z.enum(CITIES).optional().describe('City to search (defaults to user profile city)'),
  cuisine: z.string().trim().max(80).optional().describe('Exact cuisine field filter (e.g. "South Indian", "Desserts", "Biryani")'),
  veg_only: z.boolean().optional().describe('Filter to vegetarian dishes only'),
  diet: z.enum(DIET_PREFERENCES).optional().describe('Optional stricter diet filter (never loosens user profile diet)'),
  max_price: z.number().int().positive().max(10_000).optional().describe('Maximum dish price in integer rupees'),
  min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
  max_eta_minutes: z.number().int().positive().max(240).optional().describe('Maximum delivery ETA in minutes'),
  min_spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
  max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
  exclude_allergens: z.array(z.enum(ALLERGENS)).optional().describe('Additional allergens to exclude beyond user profile'),
  open_only: z.boolean().optional().describe('Return only restaurants currently open (IST)'),
  sort_by: z.enum(['rating', 'eta', 'price']).optional().describe('Sort order: rating, eta, or price'),
  limit: z.number().int().min(1).max(30).optional().describe('Maximum results to return (default 10)'),
}

export const searchRestaurantsOutputShape = {
  city: z.string(),
  count: z.number().int(),
  restaurants: z.array(
    publicRestaurantSchema.extend({
      etaMinutes: z.number().int(),
      minDishPrice: z.number().int().nullable(),
      matchingDishCount: z.number().int(),
      sampleDishes: z.array(sampleDishSchema),
    })
  ),
  closeMatches: z.array(closeMatchSchema).optional(),
}

export const getMenuInputShape = {
  restaurant_id: z.string().trim().min(1).max(80).describe('Restaurant ID (e.g. "R001") or exact name'),
  query: z.string().trim().max(120).optional().describe('Filter dishes by name keyword'),
  veg_only: z.boolean().optional().describe('Only show vegetarian dishes'),
  jain_only: z.boolean().optional().describe('Only show Jain-friendly dishes'),
  safe_only: z.boolean().optional().describe('Hide dishes blocked by user diet or allergens'),
  max_price: z.number().int().positive().max(10_000).optional().describe('Maximum dish price in integer rupees'),
  min_spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
  max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
  exclude_allergens: z.array(z.enum(ALLERGENS)).optional().describe('Additional allergens to exclude'),
}

export const getMenuOutputShape = {
  restaurant: publicRestaurantSchema,
  dishes: z.array(
    z.object({
      id: z.string(),
      restaurantId: z.string(),
      name: z.string(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      spiceLevel: z.number().int(),
      allergens: z.array(z.string()),
      price: z.number().int(),
      prepMinutes: z.number().int(),
      etaMinutes: z.number().int(),
      rating: z.number(),
      safeForUser: z.boolean(),
      blockedReason: z.string().nullable(),
    })
  ),
  filteredOutCount: z.number().int(),
}

export const cartItemOutputSchema = z.object({
  dishId: z.string(),
  name: z.string(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int(),
  allergens: z.array(z.string()),
  unitPrice: z.number().int(),
  quantity: z.number().int(),
  lineTotal: z.number().int(),
  prepMinutes: z.number().int(),
  rating: z.number(),
  safeForUser: z.boolean(),
  blockedReason: z.string().nullable(),
})

export const cartOutputShape = {
  cartId: z.string(),
  restaurant: publicRestaurantSchema.nullable(),
  items: z.array(cartItemOutputSchema),
  itemCount: z.number().int(),
  bill: billSchema,
  etaMinutes: z.number().int().nullable(),
  profileBudget: z.number().int(),
  exceedsProfileBudget: z.boolean(),
  warnings: z.array(z.string()),
}

export const addToCartInputShape = {
  dish_id: z.string().trim().min(1).max(40).describe('Dish ID (e.g. "D0001")'),
  quantity: z.number().int().min(1).max(20).optional().describe('Quantity to add (1-20, default 1)'),
  replace_cart: z.boolean().optional().describe('Set true to clear an existing cart from another restaurant first'),
}

export const updateCartItemInputShape = {
  dish_id: z.string().trim().min(1).max(40).describe('Dish ID currently in cart'),
  quantity: z.number().int().min(0).max(20).describe('New quantity (0 removes the item from cart)'),
}

export const previewOrderInputShape = {
  stated_budget: z.number().int().positive().max(100_000).optional().describe('Optional budget limit mentioned by the user in rupees'),
}

export const previewOrderOutputShape = {
  confirmationId: z.string(),
  restaurant: publicRestaurantSchema,
  items: z.array(
    z.object({
      dishId: z.string(),
      name: z.string(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      spiceLevel: z.number().int(),
      allergens: z.array(z.string()),
      unitPrice: z.number().int(),
      quantity: z.number().int(),
      lineTotal: z.number().int(),
      prepMinutes: z.number().int(),
      rating: z.number(),
    })
  ),
  bill: billSchema,
  total: z.number().int(),
  address: addressSchema,
  etaMinutes: z.number().int(),
  expiresAt: z.string(),
  ttlSeconds: z.number().int(),
  requiresExtraConfirmation: z.boolean(),
  profileBudget: z.number().int(),
  exceedsProfileBudget: z.boolean(),
  statedBudget: z.number().int().nullable(),
  exceedsStatedBudget: z.boolean(),
  warnings: z.array(z.string()),
}

export const placeOrderInputShape = {
  confirmation_id: z.string().uuid().describe('Single-use confirmation UUID returned by preview_order (valid for 5 minutes)'),
  acknowledge_high_value: z.boolean().optional().describe('Must be true when order total exceeds ₹2,000'),
  note: z.string().trim().max(250).optional().describe('Optional delivery note for the kitchen/rider'),
}

export const orderOutputShape = {
  id: z.string(),
  restaurant: publicRestaurantSchema,
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      spiceLevel: z.number().int(),
      allergens: z.array(z.string()),
      unitPrice: z.number().int(),
      quantity: z.number().int(),
      lineTotal: z.number().int(),
    })
  ),
  bill: billSchema,
  total: z.number().int(),
  address: addressSchema,
  placedAt: z.string(),
  cancelledAt: z.string().nullable(),
  etaMinutes: z.number().int(),
  status: z.enum([
    'PLACED',
    'ACCEPTED',
    'PREPARING',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
  canCancel: z.boolean(),
  timeline: z.array(
    z.object({
      status: z.enum([
        'PLACED',
        'ACCEPTED',
        'PREPARING',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
      ]),
      at: z.string().nullable(),
    })
  ),
  largeOrderConfirmed: z.boolean(),
  note: z.string().nullable(),
}

export const trackOrderInputShape = {
  order_id: z.string().uuid().describe('Order UUID returned by place_order'),
}

export const cancelOrderInputShape = {
  order_id: z.string().uuid().describe('Order UUID to cancel (allowed only before PREPARING)'),
  reason: z.string().trim().max(250).optional().describe('Optional cancellation reason'),
}
