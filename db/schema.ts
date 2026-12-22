import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import type { Bill } from '@/lib/types'

export interface ConfirmationItemSnapshot {
  dishId: string
  name: string
  vegType: 'veg' | 'egg' | 'nonveg'
  jainFriendly: boolean
  spiceLevel: number
  allergens: string[]
  unitPrice: number
  quantity: number
  lineTotal: number
  prepMinutes: number
  rating: number
}

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex('users_email_unique_idx').on(table.email)]
)

export const profiles = pgTable(
  'profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    addressLine1: text('address_line1').notNull(),
    city: text('city').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    diet: text('diet').notNull().default('veg'),
    allergens: text('allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    defaultBudget: integer('default_budget').notNull().default(500),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'profiles_diet_check',
      sql`${table.diet} in ('veg', 'jain', 'eggetarian', 'nonveg')`
    ),
    check('profiles_budget_check', sql`${table.defaultBudget} > 0`),
    index('profiles_city_idx').on(table.city),
  ]
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_unique_idx').on(table.tokenHash),
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
  ]
)

export const tokens = pgTable(
  'tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    prefix: text('prefix').notNull(),
    lastFour: text('last_four').notNull(),
    scopes: text('scopes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    isEval: boolean('is_eval').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('tokens_token_hash_unique_idx').on(table.tokenHash),
    index('tokens_user_id_idx').on(table.userId),
  ]
)

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(), // e.g. R001
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    /** Untrusted catalog field — NEVER send to LLM or return from MCP tools. */
    description: text('description').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: doublePrecision('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull().default(true),
    priceBand: integer('price_band').notNull(),
  },
  (table) => [
    check('restaurants_price_band_check', sql`${table.priceBand} between 1 and 4`),
    index('restaurants_city_idx').on(table.city),
    index('restaurants_city_cuisine_idx').on(table.city, table.cuisine),
    index('restaurants_is_open_idx').on(table.isOpen),
  ]
)

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(), // e.g. D0001
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: text('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    spiceLevel: integer('spice_level').notNull(),
    allergens: text('allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: doublePrecision('rating').notNull(),
  },
  (table) => [
    check('dishes_veg_type_check', sql`${table.vegType} in ('veg', 'egg', 'nonveg')`),
    check('dishes_spice_level_check', sql`${table.spiceLevel} between 0 and 5`),
    check('dishes_price_check', sql`${table.price} >= 0`),
    check('dishes_prep_minutes_check', sql`${table.prepMinutes} >= 0`),
    index('dishes_restaurant_id_idx').on(table.restaurantId),
    index('dishes_veg_type_price_idx').on(table.vegType, table.price),
    index('dishes_jain_friendly_idx').on(table.jainFriendly),
  ]
)

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id').references(() => restaurants.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex('carts_user_id_unique_idx').on(table.userId)]
)

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check('cart_items_quantity_check', sql`${table.quantity} > 0`),
    uniqueIndex('cart_items_cart_dish_unique_idx').on(table.cartId, table.dishId),
    index('cart_items_cart_id_idx').on(table.cartId),
  ]
)

export const confirmations = pgTable(
  'confirmations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    cartHash: text('cart_hash').notNull(),
    itemsSnapshot: jsonb('items_snapshot')
      .$type<ConfirmationItemSnapshot[]>()
      .notNull(),
    billSnapshot: jsonb('bill_snapshot').$type<Bill>().notNull(),
    total: integer('total').notNull(),
    addressLine1: text('address_line1').notNull(),
    city: text('city').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    requiresExtraConfirmation: boolean('requires_extra_confirmation')
      .notNull()
      .default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    check('confirmations_total_check', sql`${table.total} >= 0`),
    index('confirmations_user_id_expires_idx').on(table.userId, table.expiresAt),
  ]
)

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    confirmationId: uuid('confirmation_id').references(() => confirmations.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('PLACED'),
    itemTotal: integer('item_total').notNull(),
    gst: integer('gst').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    platformFee: integer('platform_fee').notNull(),
    total: integer('total').notNull(),
    freeDelivery: boolean('free_delivery').notNull().default(false),
    addressLine1: text('address_line1').notNull(),
    city: text('city').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    largeOrderConfirmed: boolean('large_order_confirmed')
      .notNull()
      .default(false),
    note: text('note'),
    placedAt: timestamp('placed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    check(
      'orders_status_check',
      sql`${table.status} in ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
    ),
    uniqueIndex('orders_confirmation_id_unique_idx').on(table.confirmationId),
    index('orders_user_id_placed_at_idx').on(table.userId, table.placedAt),
  ]
)

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'restrict' }),
    dishName: text('dish_name').notNull(),
    vegType: text('veg_type').notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: text('allergens')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotal: integer('line_total').notNull(),
  },
  (table) => [
    check('order_items_quantity_check', sql`${table.quantity} > 0`),
    index('order_items_order_id_idx').on(table.orderId),
  ]
)

export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    note: text('note'),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'order_events_status_check',
      sql`${table.status} in ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
    ),
    index('order_events_order_id_occurred_idx').on(
      table.orderId,
      table.occurredAt
    ),
  ]
)
