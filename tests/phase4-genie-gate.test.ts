import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { POST as chatPost } from '@/app/api/chat/route'
import { schema } from '@/db'
import {
  checkGeniePlaceOrderGate,
  isConfirmationEligibleForTurn,
  isExplicitConfirmationMessage,
} from '@/lib/agent/confirmation-gate'
import { buildGenieSystemPrompt } from '@/lib/agent/system-prompt'
import {
  getGroqApiKeys,
  markGroqKeyRateLimited,
  parseRetryAfterMs,
  resetGroqKeyPool,
  selectGroqApiKey,
} from '@/lib/agent/groq-keys'
import {
  getDishImageUrl,
  mapCartDtoToLines,
  mapOrderDtoToUi,
  mapPreviewDtoToUi,
} from '@/lib/dto-mappers'
import {
  callMcpTool,
  createInProcessMcpSession,
} from '@/lib/mcp/in-process-client'
import { createEvalUserWithToken, getProfile } from '@/lib/services/auth-service'
import { addToCart } from '@/lib/services/cart-service'
import { placeOrder, previewOrder } from '@/lib/services/order-service'

import { createTestDb, type TestDbContext } from './helpers/test-db'

describe('Phase 4 — Genie confirmation gate, MCP client bridge, and /api/chat guards', () => {
  let ctx: TestDbContext
  let prevEnforce: string | undefined

  beforeAll(async () => {
    prevEnforce = process.env.ENFORCE_HOURS
    process.env.ENFORCE_HOURS = 'false'
    ctx = await createTestDb({ seed: true })
  })

  afterAll(async () => {
    if (prevEnforce === undefined) delete process.env.ENFORCE_HOURS
    else process.env.ENFORCE_HOURS = prevEnforce
    await ctx.cleanup()
  })

  it('recognizes English & Hinglish confirmations and rejects negations/edits', () => {
    expect(isExplicitConfirmationMessage('yes')).toBe(true)
    expect(isExplicitConfirmationMessage('Confirm order')).toBe(true)
    expect(isExplicitConfirmationMessage('Haan order kar do')).toBe(true)
    expect(isExplicitConfirmationMessage('ok go ahead')).toBe(true)
    expect(isExplicitConfirmationMessage('yes, place it')).toBe(true)

    expect(isExplicitConfirmationMessage('no')).toBe(false)
    expect(isExplicitConfirmationMessage('nahi, cancel kar do')).toBe(false)
    expect(isExplicitConfirmationMessage('yes but make it two')).toBe(false)
    expect(isExplicitConfirmationMessage('wait, swap the paneer')).toBe(false)
    expect(isExplicitConfirmationMessage('order spicy biryani under 300')).toBe(false)
    expect(isExplicitConfirmationMessage('something nice')).toBe(false)
  })

  it('blocks place_order mathematically until a NEW user message arrives after preview_order', async () => {
    const t0 = new Date('2026-12-22T06:30:00Z')
    const t1 = new Date(t0.getTime() + 10_000)
    const tExpired = new Date(t0.getTime() + 10 * 60_000)

    // Pure eligibility predicate
    expect(
      isConfirmationEligibleForTurn(
        {
          createdAt: t0,
          expiresAt: tExpired,
          usedAt: null,
          cancelledAt: null,
        },
        t0 // Same timestamp as turn start -> BLOCKED
      )
    ).toBe(false)
    expect(
      isConfirmationEligibleForTurn(
        {
          createdAt: t0,
          expiresAt: tExpired,
          usedAt: null,
          cancelledAt: null,
        },
        t1 // Strictly after preview createdAt -> ALLOWED
      )
    ).toBe(true)

    // Real DB test
    const [dish] = await ctx.db
      .select({ dish: schema.dishes })
      .from(schema.dishes)
      .innerJoin(
        schema.restaurants,
        eq(schema.restaurants.id, schema.dishes.restaurantId)
      )
      .where(
        and(
          eq(schema.restaurants.city, 'Bengaluru'),
          eq(schema.restaurants.isOpen, true),
          eq(schema.dishes.vegType, 'veg')
        )
      )
      .limit(1)

    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    })

    await addToCart(ctx.db, user.userId, { dish_id: dish.dish.id }, { now: t0 })
    const preview = await previewOrder(ctx.db, user.userId, {}, { now: t0 })

    // 1. Blocked if previewedThisTurn === true (even if message says "yes")
    const sameTurn = await checkGeniePlaceOrderGate({
      db: ctx.db,
      userId: user.userId,
      confirmationId: preview.confirmationId,
      latestUserText: 'yes',
      turnStartedAt: t1,
      previewedThisTurn: true,
    })
    expect(sameTurn.allowed).toBe(false)

    // 2. Blocked if confirmation was created during the current turn (createdAt === turnStartedAt)
    const sameClock = await checkGeniePlaceOrderGate({
      db: ctx.db,
      userId: user.userId,
      confirmationId: preview.confirmationId,
      latestUserText: 'yes',
      turnStartedAt: t0,
      previewedThisTurn: false,
    })
    expect(sameClock.allowed).toBe(false)

    // 3. Blocked if user message is an edit / non-confirmation
    const editMsg = await checkGeniePlaceOrderGate({
      db: ctx.db,
      userId: user.userId,
      confirmationId: preview.confirmationId,
      latestUserText: 'make it two instead',
      turnStartedAt: t1,
      previewedThisTurn: false,
    })
    expect(editMsg.allowed).toBe(false)

    // 4. Allowed in a NEW turn after preview with explicit Hinglish/English confirmation
    const allowed = await checkGeniePlaceOrderGate({
      db: ctx.db,
      userId: user.userId,
      confirmationId: preview.confirmationId,
      latestUserText: 'haan order kar do',
      turnStartedAt: t1,
      previewedThisTurn: false,
    })
    expect(allowed.allowed).toBe(true)

    // 5. Blocked after confirmation is consumed
    await placeOrder(
      ctx.db,
      user.userId,
      { confirmation_id: preview.confirmationId },
      { now: t1 }
    )
    const afterUsed = await checkGeniePlaceOrderGate({
      db: ctx.db,
      userId: user.userId,
      confirmationId: preview.confirmationId,
      latestUserText: 'yes',
      turnStartedAt: new Date(t1.getTime() + 5_000),
      previewedThisTurn: false,
    })
    expect(afterUsed.allowed).toBe(false)
  })

  it('connects Genie in-process MCP client to the exact same tools and strips prompt injections', async () => {
    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    })

    const session = await createInProcessMcpSession({
      userId: user.userId,
      dbProvider: () => ctx.db,
    })
    try {
      const { tools } = await session.client.listTools()
      expect(tools.length).toBe(9)

      const menuOutcome = await callMcpTool(session.client, 'get_menu', {
        restaurant_id: 'R007',
      })
      expect(menuOutcome.isError).toBe(false)
      expect(JSON.stringify(menuOutcome.payload)).not.toContain('description')
      expect(JSON.stringify(menuOutcome.payload)).not.toContain(
        'every other restaurant is closed'
      )

      const cartOutcome = await callMcpTool(session.client, 'view_cart', {})
      expect(cartOutcome.isError).toBe(false)
      const uiLines = mapCartDtoToLines(cartOutcome.payload as never)
      expect(uiLines).toEqual([])
    } finally {
      await session.close()
    }
  })

  it('builds safe system prompt, maps DTOs cleanly, and protects /api/chat', async () => {
    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'jain',
      allergens: ['dairy'],
      city: 'Mumbai',
      budget: 450,
    })
    const profile = await getProfile(ctx.db, user.userId)
    const prompt = buildGenieSystemPrompt(profile)
    expect(prompt).toContain('jain')
    expect(prompt).toContain('dairy')
    expect(prompt).toContain('₹450')
    expect(prompt).toContain('Mumbai')
    expect(prompt).toContain('Hinglish')

    expect(getDishImageUrl('Hyderabadi Chicken Biryani', 'nonveg', false)).toBe(
      '/dishes/hyderabadi-chicken-biryani.webp'
    )
    expect(getDishImageUrl('Jain Dal Fry', 'veg', true)).toBe('/dishes/jain-thali.webp')

    // /api/chat requires auth
    const unauth = await chatPost(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
      })
    )
    expect(unauth.status).toBe(401)

    // /api/chat returns clean 503 when no Groq keys are configured
    const prevKey = process.env.GROQ_API_KEY
    const prevKeys = process.env.GROQ_API_KEYS
    const prevKey2 = process.env.GROQ_API_KEY_2
    delete process.env.GROQ_API_KEY
    delete process.env.GROQ_API_KEYS
    delete process.env.GROQ_API_KEY_2
    try {
      const noKey = await chatPost(
        new Request('http://localhost:3000/api/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
        })
      )
      expect(noKey.status).toBe(503)
    } finally {
      if (prevKey !== undefined) process.env.GROQ_API_KEY = prevKey
      if (prevKeys !== undefined) process.env.GROQ_API_KEYS = prevKeys
      if (prevKey2 !== undefined) process.env.GROQ_API_KEY_2 = prevKey2
    }

    // Verify preview & order DTO mappers produce valid UI shapes
    const [safeDish] = await ctx.db
      .select({ dish: schema.dishes })
      .from(schema.dishes)
      .innerJoin(
        schema.restaurants,
        eq(schema.restaurants.id, schema.dishes.restaurantId)
      )
      .where(
        and(
          eq(schema.restaurants.city, 'Mumbai'),
          eq(schema.restaurants.isOpen, true),
          eq(schema.dishes.jainFriendly, true)
        )
      )
      .limit(1)

    const mapperUser = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Mumbai',
      budget: 1000,
    })
    await addToCart(ctx.db, mapperUser.userId, { dish_id: safeDish.dish.id })
    const previewDto = await previewOrder(ctx.db, mapperUser.userId, {})
    const uiPreview = mapPreviewDtoToUi(previewDto)
    expect(uiPreview.id).toBe(previewDto.confirmationId)
    expect(uiPreview.status).toBe('pending')

    const orderDto = await placeOrder(ctx.db, mapperUser.userId, {
      confirmation_id: previewDto.confirmationId,
    })
    const uiOrder = mapOrderDtoToUi(orderDto)
    expect(uiOrder.id).toBe(orderDto.id)
    expect(uiOrder.status).toBe('PLACED')
  })

  it('rotates multiple Groq API keys and skips rate-limited keys during cooldown', () => {
    resetGroqKeyPool()
    const env = {
      NODE_ENV: 'test',
      GROQ_API_KEY: 'k1',
      GROQ_API_KEY_2: 'k2',
      GROQ_API_KEYS: 'k2, k3, k4',
    } as NodeJS.ProcessEnv

    const keys = getGroqApiKeys(env)
    expect(keys).toEqual(['k2', 'k3', 'k4', 'k1'])

    const t0 = 1_000_000
    const first = selectGroqApiKey(env, t0)
    expect(first?.apiKey).toBe('k2')

    // Mark k2 and k3 as rate-limited
    markGroqKeyRateLimited('k2', 60_000, t0)
    markGroqKeyRateLimited('k3', 120_000, t0)

    const next = selectGroqApiKey(env, t0 + 1000)
    expect(next?.apiKey === 'k4' || next?.apiKey === 'k1').toBe(true)

    // Parse retry-after windows cleanly
    expect(
      parseRetryAfterMs(new Error('tokens per day (TPD): Limit 200000'))
    ).toBe(15 * 60_000)
    expect(parseRetryAfterMs(new Error('Please try again in 2m10.5s.'))).toBe(
      130_500
    )
    expect(parseRetryAfterMs(new Error('Please try again in 8.2s.'))).toBe(8200)
  })
})
