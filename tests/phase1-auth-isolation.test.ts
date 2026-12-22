import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { POST as evalTokenPost } from '@/app/api/eval/token/route'
import { GET as meGet } from '@/app/api/auth/me/route'
import { DELETE as tokenByIdDelete } from '@/app/api/tokens/[id]/route'
import { schema } from '@/db'
import { resetRateLimits } from '@/lib/auth/rate-limit'
import { hashToken } from '@/lib/auth/tokens'
import { CITY_CENTRES } from '@/lib/constants'
import {
  authenticateBearerToken,
  authenticateSessionToken,
  createEvalUserWithToken,
  issueMcpToken,
  loginUser,
  logoutSession,
  revokeMcpToken,
  signupUser,
} from '@/lib/services/auth-service'
import { ServiceError } from '@/lib/services/errors'
import {
  getConfirmationForUser,
  getOrderForUser,
  getUserCartRow,
  listOrdersForUser,
} from '@/lib/services/user-scope'

import { createTestDb, type TestDbContext } from './helpers/test-db'

describe('Phase 1 — auth, hashed tokens, /api/eval/token, and cross-user isolation', () => {
  let ctx: TestDbContext

  beforeAll(async () => {
    ctx = await createTestDb({ seed: true })
  })

  afterAll(async () => {
    await ctx.cleanup()
  })

  beforeEach(() => {
    resetRateLimits()
  })

  it('hashes passwords with scrypt, rejects duplicate emails, and verifies login/logout', async () => {
    const signup = await signupUser(ctx.db, {
      name: 'Alice Rao',
      email: 'ALICE@Example.com',
      password: 'strong-password-123',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      defaultBudget: 450,
    })

    expect(signup.user.email).toBe('alice@example.com')
    expect(signup.user.diet).toBe('veg')
    expect(signup.user.allergens).toEqual(['peanut'])
    expect(signup.user.defaultBudget).toBe(450)

    const [storedUser] = await ctx.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, signup.user.userId))
    expect(storedUser.passwordHash.startsWith('scrypt$')).toBe(true)
    expect(storedUser.passwordHash).not.toContain('strong-password-123')

    // Duplicate email rejected (case-insensitive via lowercasing)
    await expect(
      signupUser(ctx.db, {
        name: 'Alice Duplicate',
        email: 'alice@example.com',
        password: 'another-password-123',
      })
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    // Wrong password rejected
    await expect(
      loginUser(ctx.db, {
        email: 'alice@example.com',
        password: 'wrong-password',
      })
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 })

    // Correct password succeeds and authenticates via session
    const loggedIn = await loginUser(ctx.db, {
      email: 'alice@example.com',
      password: 'strong-password-123',
    })
    const authUser = await authenticateSessionToken(
      ctx.db,
      loggedIn.sessionToken
    )
    expect(authUser?.id).toBe(signup.user.userId)

    // Session token stored hashed, never plaintext
    const sessionRows = await ctx.db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.userId, signup.user.userId))
    expect(sessionRows.every((s) => s.tokenHash !== loggedIn.sessionToken)).toBe(
      true
    )

    // Logout invalidates session
    await logoutSession(ctx.db, loggedIn.sessionToken)
    const afterLogout = await authenticateSessionToken(
      ctx.db,
      loggedIn.sessionToken
    )
    expect(afterLogout).toBeNull()
  })

  it('stores bearer tokens only as SHA-256 hashes and revokes cleanly', async () => {
    const user = await signupUser(ctx.db, {
      name: 'Token Owner',
      email: 'token-owner@example.com',
      password: 'password-1234',
    })

    const first = await issueMcpToken(ctx.db, user.user.userId)
    expect(first.secret.startsWith('twig_mcp_')).toBe(true)

    const [row] = await ctx.db
      .select()
      .from(schema.tokens)
      .where(eq(schema.tokens.id, first.token.id))
    expect(row.tokenHash).toBe(hashToken(first.secret))
    expect(row.tokenHash).not.toBe(first.secret)
    expect(row.lastFour).toBe(first.secret.slice(-4))

    const authenticated = await authenticateBearerToken(ctx.db, first.secret)
    expect(authenticated?.id).toBe(user.user.userId)
    expect(authenticated?.authMethod).toBe('bearer')

    // Issuing a new token revokes the previous one by default
    const second = await issueMcpToken(ctx.db, user.user.userId)
    expect(await authenticateBearerToken(ctx.db, first.secret)).toBeNull()
    expect((await authenticateBearerToken(ctx.db, second.secret))?.id).toBe(
      user.user.userId
    )

    // Explicit revoke invalidates the second token
    await revokeMcpToken(ctx.db, user.user.userId, second.token.id)
    expect(await authenticateBearerToken(ctx.db, second.secret)).toBeNull()
  })

  it('implements POST /api/eval/token with city-centre default address and rate limiting', async () => {
    const prevLimit = process.env.EVAL_TOKEN_RATE_LIMIT_PER_MIN
    process.env.EVAL_TOKEN_RATE_LIMIT_PER_MIN = '2'

    try {
      const req1 = new Request('http://localhost:3000/api/eval/token', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({
          diet: 'jain',
          allergens: ['peanut', 'dairy', 'peanut'],
          city: 'Pune',
          budget: 600,
        }),
      })
      const res1 = await evalTokenPost(req1)
      expect(res1.status).toBe(201)
      const body1 = (await res1.json()) as { token: string }
      expect(body1.token.startsWith('twig_mcp_')).toBe(true)

      // Authenticate against /api/auth/me using the returned bearer token
      const meRes = await meGet(
        new Request('http://localhost:3000/api/auth/me', {
          headers: { authorization: `Bearer ${body1.token}` },
        })
      )
      expect(meRes.status).toBe(200)
      const meBody = (await meRes.json()) as {
        user: {
          diet: string
          allergens: string[]
          city: string
          address: string
          lat: number
          lng: number
          defaultBudget: number
        }
        authMethod: string
      }
      expect(meBody.authMethod).toBe('bearer')
      expect(meBody.user.diet).toBe('jain')
      expect(meBody.user.allergens).toEqual(['peanut', 'dairy'])
      expect(meBody.user.city).toBe('Pune')
      expect(meBody.user.address).toBe(CITY_CENTRES.Pune.addressLine1)
      expect(meBody.user.lat).toBe(CITY_CENTRES.Pune.lat)
      expect(meBody.user.lng).toBe(CITY_CENTRES.Pune.lng)
      expect(meBody.user.defaultBudget).toBe(600)

      // Second request within limit succeeds
      const res2 = await evalTokenPost(
        new Request('http://localhost:3000/api/eval/token', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '203.0.113.10',
          },
          body: JSON.stringify({
            diet: 'nonveg',
            allergens: [],
            city: 'Mumbai',
            budget: 500,
          }),
        })
      )
      expect(res2.status).toBe(201)

      // Third request from same IP hits rate limit (429)
      const res3 = await evalTokenPost(
        new Request('http://localhost:3000/api/eval/token', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '203.0.113.10',
          },
          body: JSON.stringify({
            diet: 'veg',
            allergens: [],
            city: 'Delhi',
            budget: 400,
          }),
        })
      )
      expect(res3.status).toBe(429)

      // Invalid payload rejected (400)
      const badReq = await evalTokenPost(
        new Request('http://localhost:3000/api/eval/token', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '203.0.113.99',
          },
          body: JSON.stringify({
            diet: 'keto',
            allergens: [],
            city: 'Bengaluru',
            budget: 500,
          }),
        })
      )
      expect(badReq.status).toBe(400)
    } finally {
      if (prevLimit === undefined) {
        delete process.env.EVAL_TOKEN_RATE_LIMIT_PER_MIN
      } else {
        process.env.EVAL_TOKEN_RATE_LIMIT_PER_MIN = prevLimit
      }
    }
  })

  it('prevents User A from reading User B’s cart, confirmations, orders, or revoking User B’s token', async () => {
    const userA = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    })
    const userB = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 800,
    })

    // Seed an item into User B's cart
    const cartB = await getUserCartRow(ctx.db, userB.userId)
    await ctx.db
      .update(schema.carts)
      .set({ restaurantId: 'R001' })
      .where(eq(schema.carts.id, cartB.cart.id))
    await ctx.db.insert(schema.cartItems).values({
      cartId: cartB.cart.id,
      dishId: 'D0001',
      quantity: 2,
    })

    // Seed a confirmation owned by User B
    const [confB] = await ctx.db
      .insert(schema.confirmations)
      .values({
        userId: userB.userId,
        cartId: cartB.cart.id,
        restaurantId: 'R001',
        cartHash: 'hash-b',
        itemsSnapshot: [
          {
            dishId: 'D0001',
            name: 'Mysore Masala Dosa',
            vegType: 'veg',
            jainFriendly: false,
            spiceLevel: 4,
            allergens: [],
            unitPrice: 343,
            quantity: 2,
            lineTotal: 686,
            prepMinutes: 10,
            rating: 4.1,
          },
        ],
        billSnapshot: {
          itemTotal: 686,
          gst: 34,
          deliveryFee: 0,
          platformFee: 9,
          total: 729,
          freeDelivery: true,
        },
        total: 729,
        addressLine1: CITY_CENTRES.Bengaluru.addressLine1,
        city: 'Bengaluru',
        etaMinutes: 25,
        requiresExtraConfirmation: false,
        expiresAt: new Date(Date.now() + 5 * 60_000),
      })
      .returning()

    // Seed an order owned by User B
    const [orderB] = await ctx.db
      .insert(schema.orders)
      .values({
        userId: userB.userId,
        restaurantId: 'R001',
        confirmationId: confB.id,
        status: 'PLACED',
        itemTotal: 686,
        gst: 34,
        deliveryFee: 0,
        platformFee: 9,
        total: 729,
        freeDelivery: true,
        addressLine1: CITY_CENTRES.Bengaluru.addressLine1,
        city: 'Bengaluru',
        etaMinutes: 25,
        largeOrderConfirmed: false,
      })
      .returning()

    // User A's cart is completely isolated (empty, no items from User B)
    const cartA = await getUserCartRow(ctx.db, userA.userId)
    expect(cartA.cart.id).not.toBe(cartB.cart.id)
    expect(cartA.cart.restaurantId).toBeNull()
    expect(cartA.items).toEqual([])

    // User A cannot see User B's orders in listOrdersForUser
    const ordersA = await listOrdersForUser(ctx.db, userA.userId)
    const ordersB = await listOrdersForUser(ctx.db, userB.userId)
    expect(ordersA).toEqual([])
    expect(ordersB.map((o) => o.id)).toEqual([orderB.id])

    // User A cannot read User B's order by ID
    await expect(
      getOrderForUser(ctx.db, userA.userId, orderB.id)
    ).rejects.toThrow(ServiceError)
    await expect(
      getOrderForUser(ctx.db, userA.userId, orderB.id)
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })

    // User A cannot read User B's confirmation by ID
    await expect(
      getConfirmationForUser(ctx.db, userA.userId, confB.id)
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })

    // User B CAN read their own order & confirmation
    const ownOrder = await getOrderForUser(ctx.db, userB.userId, orderB.id)
    expect(ownOrder.order.id).toBe(orderB.id)
    const ownConf = await getConfirmationForUser(ctx.db, userB.userId, confB.id)
    expect(ownConf.id).toBe(confB.id)

    // User A cannot revoke User B's bearer token via DELETE /api/tokens/[id]
    const [tokenBRow] = await ctx.db
      .select()
      .from(schema.tokens)
      .where(eq(schema.tokens.userId, userB.userId))
    const revokeAttempt = await tokenByIdDelete(
      new Request(`http://localhost:3000/api/tokens/${tokenBRow.id}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${userA.token}` },
      }),
      { params: Promise.resolve({ id: tokenBRow.id }) }
    )
    expect(revokeAttempt.status).toBe(404)

    // User B's token must still work
    expect((await authenticateBearerToken(ctx.db, userB.token))?.id).toBe(
      userB.userId
    )
  })
})
