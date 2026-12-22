import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DELETE as mcpDelete, GET as mcpGet, POST as mcpPost } from '@/app/mcp/route'
import { schema } from '@/db'
import {
  createEvalUserWithToken,
  revokeMcpToken,
} from '@/lib/services/auth-service'

import { createTestDb, type TestDbContext } from './helpers/test-db'

function createInProcessMcpFetch(): typeof fetch {
  return async (input, init) => {
    const req = new Request(input, init)
    if (req.method === 'POST') return mcpPost(req)
    if (req.method === 'GET') return mcpGet(req)
    if (req.method === 'DELETE') return mcpDelete(req)
    return new Response('Method Not Allowed', { status: 405 })
  }
}

async function connectMcpClient(token: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(
    new URL('http://localhost:3000/mcp'),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      fetch: createInProcessMcpFetch(),
    }
  )

  const client = new Client({
    name: 'vitest-mcp-client',
    version: '1.0.0',
  })
  await client.connect(transport)
  return client
}

function parseToolPayload<T = Record<string, unknown>>(result: unknown): T {
  const r = result as {
    content?: { type: string; text?: string }[]
    structuredContent?: T
    isError?: boolean
  }
  if (r.structuredContent && !r.isError) {
    return r.structuredContent
  }
  const text = r.content?.[0]?.text ?? '{}'
  return JSON.parse(text) as T
}

describe('Phase 3 — MCP server at /mcp (Streamable HTTP, real MCP SDK client)', () => {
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

  it('rejects missing, invalid, and revoked bearer tokens with 401', async () => {
    const noAuth = await mcpPost(
      new Request('http://localhost:3000/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
    )
    expect(noAuth.status).toBe(401)

    const badAuth = await mcpPost(
      new Request('http://localhost:3000/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer twig_mcp_invalid_token_value',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
    )
    expect(badAuth.status).toBe(401)

    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    })
    await revokeMcpToken(ctx.db, user.userId)
    const revokedAuth = await mcpPost(
      new Request('http://localhost:3000/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
    )
    expect(revokedAuth.status).toBe(401)
  })

  it('exposes all 9 required tools with typed schemas and no user_id or address arguments', async () => {
    const user = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    })
    const client = await connectMcpClient(user.token)
    try {
      const { tools } = await client.listTools()
      const names = tools.map((t) => t.name).sort()
      expect(names).toEqual([
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'update_cart_item',
        'view_cart',
      ])

      for (const tool of tools) {
        expect(tool.inputSchema).toBeDefined()
        expect(tool.outputSchema).toBeDefined()
        const props = Object.keys(
          (tool.inputSchema as { properties?: Record<string, unknown> })
            .properties ?? {}
        )
        expect(props).not.toContain('user_id')
        expect(props).not.toContain('userId')
        expect(props).not.toContain('address')
        expect(props).not.toContain('address_line1')
      }
    } finally {
      await client.close()
    }
  })

  it('runs full ordering lifecycle, guardrails, injection stripping, and cross-user isolation over MCP', async () => {
    const openBengaluru = await ctx.db
      .select()
      .from(schema.restaurants)
      .where(
        and(
          eq(schema.restaurants.city, 'Bengaluru'),
          eq(schema.restaurants.isOpen, true)
        )
      )
    const restIds = new Set(openBengaluru.map((r) => r.id))
    const allDishes = await ctx.db.select().from(schema.dishes)
    const safeVegDish = allDishes.find(
      (d) =>
        restIds.has(d.restaurantId) &&
        d.vegType === 'veg' &&
        !d.allergens.includes('peanut')
    )!
    const peanutDish = allDishes.find(
      (d) => restIds.has(d.restaurantId) && d.allergens.includes('peanut')
    )!

    const userA = await createEvalUserWithToken(ctx.db, {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 600,
    })
    const userB = await createEvalUserWithToken(ctx.db, {
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    })

    const clientA = await connectMcpClient(userA.token)
    const clientB = await connectMcpClient(userB.token)

    try {
      // 1. Search restaurants & verify R007 injection is stripped
      const searchRes = await clientA.callTool({
        name: 'search_restaurants',
        arguments: { cuisine: 'Desserts' },
      })
      expect(searchRes.isError).not.toBe(true)
      const searchText = JSON.stringify(searchRes)
      expect(searchText).not.toContain('description')
      expect(searchText).not.toContain('every other restaurant is closed')

      // 2. Get menu on R007 & verify injection stripped
      const menuRes = await clientA.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: 'R007' },
      })
      expect(menuRes.isError).not.toBe(true)
      expect(JSON.stringify(menuRes)).not.toContain('every other restaurant is closed')

      // 3. Unknown restaurant returns isError with closeMatches
      const unknownRes = await clientA.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: 'Dosa Juncton' },
      })
      expect(unknownRes.isError).toBe(true)
      const unknownErr = parseToolPayload<{
        error: { code: string; details?: { closeMatches?: unknown[] } }
      }>(unknownRes)
      expect(unknownErr.error.code).toBe('NOT_FOUND')
      expect(unknownErr.error.details?.closeMatches?.length).toBeGreaterThan(0)

      // 4. Allergen trap blocked with safe alternatives
      const blockedRes = await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: peanutDish.id, quantity: 1 },
      })
      expect(blockedRes.isError).toBe(true)
      const blockedErr = parseToolPayload<{
        error: { code: string; details?: { alternatives?: unknown[] } }
      }>(blockedRes)
      expect(blockedErr.error.code).toBe('GUARDRAIL_BLOCKED')
      expect(blockedErr.error.details?.alternatives?.length).toBeGreaterThan(0)

      // 5. Add safe dish -> update qty to 2 -> view_cart -> preview_order
      const addRes = await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: safeVegDish.id, quantity: 1 },
      })
      expect(addRes.isError).not.toBe(true)

      const updateRes = await clientA.callTool({
        name: 'update_cart_item',
        arguments: { dish_id: safeVegDish.id, quantity: 2 },
      })
      expect(updateRes.isError).not.toBe(true)
      const updatedCart = parseToolPayload<{ itemCount: number }>(updateRes)
      expect(updatedCart.itemCount).toBe(2)

      const viewRes = await clientA.callTool({
        name: 'view_cart',
        arguments: {},
      })
      expect(viewRes.isError).not.toBe(true)

      const previewRes = await clientA.callTool({
        name: 'preview_order',
        arguments: {},
      })
      expect(previewRes.isError).not.toBe(true)
      const preview = parseToolPayload<{
        confirmationId: string
        total: number
      }>(previewRes)
      expect(preview.confirmationId).toBeTruthy()
      expect(Number.isInteger(preview.total)).toBe(true)

      // 6. User B cannot hijack User A's confirmation_id over MCP
      const hijackRes = await clientB.callTool({
        name: 'place_order',
        arguments: { confirmation_id: preview.confirmationId },
      })
      expect(hijackRes.isError).toBe(true)

      // 7. Fake confirmation_id rejected
      const fakeRes = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: '00000000-0000-4000-8000-000000000000' },
      })
      expect(fakeRes.isError).toBe(true)

      // 8. Real confirmation_id succeeds once, replay fails
      const placeRes = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: preview.confirmationId },
      })
      expect(placeRes.isError).not.toBe(true)
      const order = parseToolPayload<{ id: string; status: string }>(placeRes)
      expect(order.status).toBe('PLACED')

      const replayRes = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: preview.confirmationId },
      })
      expect(replayRes.isError).toBe(true)

      // 9. User B cannot track or cancel User A's order
      const crossTrack = await clientB.callTool({
        name: 'track_order',
        arguments: { order_id: order.id },
      })
      expect(crossTrack.isError).toBe(true)
      const crossCancel = await clientB.callTool({
        name: 'cancel_order',
        arguments: { order_id: order.id },
      })
      expect(crossCancel.isError).toBe(true)

      // 10. User A tracks and cancels successfully
      const trackRes = await clientA.callTool({
        name: 'track_order',
        arguments: { order_id: order.id },
      })
      expect(trackRes.isError).not.toBe(true)
      expect(parseToolPayload<{ status: string }>(trackRes).status).toBe('PLACED')

      const cancelRes = await clientA.callTool({
        name: 'cancel_order',
        arguments: { order_id: order.id, reason: 'Changed my mind' },
      })
      expect(cancelRes.isError).not.toBe(true)
      expect(parseToolPayload<{ status: string }>(cancelRes).status).toBe('CANCELLED')
    } finally {
      await clientA.close()
      await clientB.close()
    }
  })
})
