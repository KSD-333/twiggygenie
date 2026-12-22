import { and, desc, eq } from 'drizzle-orm'

import { schema, type DbClient } from '@/db'

import { ServiceError } from './errors'

/**
 * Strict user-scoped data accessors.
 * Every query filters explicitly by the authenticated user's id so user A
 * can never read user B's cart, confirmations, or orders.
 */
export async function getUserCartRow(db: DbClient, userId: string) {
  const [existing] = await db
    .select()
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1)

  if (existing) {
    const items = await db
      .select()
      .from(schema.cartItems)
      .where(eq(schema.cartItems.cartId, existing.id))
    return { cart: existing, items }
  }

  const [created] = await db
    .insert(schema.carts)
    .values({ userId })
    .onConflictDoNothing({ target: schema.carts.userId })
    .returning()

  if (created) {
    return { cart: created, items: [] }
  }

  const [retry] = await db
    .select()
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1)

  if (!retry) {
    throw new ServiceError('NOT_FOUND', 'Cart not found.', 404)
  }

  const items = await db
    .select()
    .from(schema.cartItems)
    .where(eq(schema.cartItems.cartId, retry.id))

  return { cart: retry, items }
}

export async function listOrdersForUser(db: DbClient, userId: string) {
  return db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.userId, userId))
    .orderBy(desc(schema.orders.placedAt))
}

export async function getOrderForUser(
  db: DbClient,
  userId: string,
  orderId: string
) {
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, userId)))
    .limit(1)

  if (!order) {
    throw new ServiceError('NOT_FOUND', 'Order not found.', 404)
  }

  const [items, events] = await Promise.all([
    db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id)),
    db
      .select()
      .from(schema.orderEvents)
      .where(eq(schema.orderEvents.orderId, order.id)),
  ])

  return { order, items, events }
}

export async function getConfirmationForUser(
  db: DbClient,
  userId: string,
  confirmationId: string
) {
  const [confirmation] = await db
    .select()
    .from(schema.confirmations)
    .where(
      and(
        eq(schema.confirmations.id, confirmationId),
        eq(schema.confirmations.userId, userId)
      )
    )
    .limit(1)

  if (!confirmation) {
    throw new ServiceError('NOT_FOUND', 'Confirmation not found.', 404)
  }

  return confirmation
}
