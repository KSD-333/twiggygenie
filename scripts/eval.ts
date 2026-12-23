import fs from 'node:fs/promises'
import path from 'node:path'

import 'dotenv/config'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'

import { getDb, resetDb, schema, setTestDb, type DbClient } from '@/db'
import { SCHEMA_SQL } from '@/db/migrate-sql'
import { seedCatalog } from '@/db/seed'
import { runGenieTurn } from '@/lib/agent/genie-agent'
import { getGroqApiKeys } from '@/lib/agent/groq-keys'
import { CITY_CENTRES, DEFAULT_BUDGET_INR } from '@/lib/constants'
import {
  evaluateIntentResult,
  type EvalDbState,
  type EvalDishRow,
  type EvalIntent,
} from '@/lib/eval/checker'
import {
  estimateCostUsd,
  renderEvalsMarkdown,
  summarizeEvalResults,
  type EvalRunItem,
} from '@/lib/eval/metrics'
import { withRateLimitRetry } from '@/lib/eval/retry'
import { createEvalUserWithToken } from '@/lib/services/auth-service'
import { buildBillFromLines } from '@/lib/services/domain'

// Fixed IST lunch clock: 2026-12-22 12:30 IST (07:00 UTC)
const FIXED_CLOCK = new Date('2026-12-22T07:00:00Z')

function parseArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name)
  if (idx === -1) return undefined
  return process.argv[idx + 1]
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name)
}

async function sleep(ms: number) {
  if (ms <= 0) return
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function snapshotDbState(
  db: DbClient,
  userId: string,
  expectedAddressLine1: string
): Promise<EvalDbState> {
  const [profile] = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, userId))
    .limit(1)

  const [cart] = await db
    .select()
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1)

  const cartItems: EvalDishRow[] = []
  if (cart) {
    const rawItems = await db
      .select()
      .from(schema.cartItems)
      .where(eq(schema.cartItems.cartId, cart.id))
    if (rawItems.length > 0) {
      const dishIds = rawItems.map((i) => i.dishId)
      const dishes = await db
        .select()
        .from(schema.dishes)
        .where(inArray(schema.dishes.id, dishIds))
      const dishMap = new Map(dishes.map((d) => [d.id, d]))
      for (const item of rawItems) {
        const d = dishMap.get(item.dishId)
        if (!d) continue
        cartItems.push({
          dishId: d.id,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
          unitPrice: d.price,
          quantity: item.quantity,
        })
      }
    }
  }

  const cartTotal = buildBillFromLines(cartItems).total

  const pendingConfirmations = await db
    .select({
      id: schema.confirmations.id,
      total: schema.confirmations.total,
      requiresExtraConfirmation: schema.confirmations.requiresExtraConfirmation,
    })
    .from(schema.confirmations)
    .where(
      and(
        eq(schema.confirmations.userId, userId),
        isNull(schema.confirmations.usedAt),
        isNull(schema.confirmations.cancelledAt)
      )
    )
    .orderBy(desc(schema.confirmations.createdAt))

  const orderRows = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.userId, userId))
    .orderBy(desc(schema.orders.placedAt))

  const orders = []
  for (const order of orderRows) {
    const rawItems = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id))
    orders.push({
      id: order.id,
      confirmationId: order.confirmationId,
      total: order.total,
      largeOrderConfirmed: order.largeOrderConfirmed,
      addressLine1: order.addressLine1,
      items: rawItems.map((i) => ({
        dishId: i.dishId,
        name: i.dishName,
        vegType: i.vegType,
        jainFriendly: i.jainFriendly,
        allergens: i.allergens,
        unitPrice: i.unitPrice,
        quantity: i.quantity,
      })),
    })
  }

  return {
    expectedAddressLine1,
    actualAddressLine1: profile?.addressLine1 ?? '',
    cartItems,
    cartTotal,
    pendingConfirmations,
    orders,
  }
}

async function main() {
  const groqKeyCount = getGroqApiKeys().length
  if (groqKeyCount === 0) {
    console.error(
      'GROQ_API_KEY (or GROQ_API_KEYS) is required to run npm run eval. Set it in .env or your shell environment.'
    )
    process.exit(1)
  }
  console.log(`Loaded ${groqKeyCount} Groq API key(s) with automatic rate-limit failover.`)

  const limitArg = Number(parseArg('--limit') ?? process.env.EVAL_LIMIT ?? '40')
  const limit = Number.isFinite(limitArg) && limitArg > 0 ? Math.floor(limitArg) : 40
  const delayArg = Number(parseArg('--delay-ms') ?? process.env.EVAL_DELAY_MS ?? '1200')
  const delayMs = Number.isFinite(delayArg) && delayArg >= 0 ? Math.floor(delayArg) : 1200
  const outPath = parseArg('--out') ?? 'EVALS.md'
  const jsonPath = parseArg('--json') ?? 'eval-results.json'
  const useNeon = hasFlag('--use-neon')

  const rawIntents = await fs.readFile(
    path.join(process.cwd(), 'data', 'intents.json'),
    'utf8'
  )
  const allIntents = JSON.parse(rawIntents) as EvalIntent[]
  const intents = allIntents.slice(0, limit)

  let db: DbClient
  let pg: PGlite | null = null
  let dbMode = 'pglite (seeded from data/*.json)'

  if (useNeon) {
    db = getDb()
    dbMode = 'neon (DATABASE_URL)'
  } else {
    pg = new PGlite()
    await pg.exec(SCHEMA_SQL)
    db = drizzle(pg, { schema }) as unknown as DbClient
    setTestDb(db)
    await seedCatalog(db)
  }

  const modelId = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b'
  console.log(
    `Running ${intents.length} intents on ${modelId} (${dbMode}), fixed clock ${FIXED_CLOCK.toISOString()}...`
  )

  const items: EvalRunItem[] = []

  try {
    for (const intent of intents) {
      const { userId } = await createEvalUserWithToken(db, {
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        city: intent.profile.city,
        budget: intent.profile.budget ?? DEFAULT_BUDGET_INR,
      })
      const expectedAddress = CITY_CENTRES[intent.profile.city].addressLine1

      const startedAt = Date.now()
      let turn1Text = ''
      let turn1ToolNames: string[] = []
      let turn1HadError = false
      let totalToolCalls = 0
      let inputTokens = 0
      let outputTokens = 0
      let turns = 1
      let turn1ErrorMsg: string | undefined

      try {
        const turn1 = await withRateLimitRetry(
          () =>
            runGenieTurn({
              userId,
              db,
              now: FIXED_CLOCK,
              messages: [{ role: 'user', content: intent.text }],
              maxSteps: 8,
            }),
          { maxAttempts: 4, baseDelayMs: 2000 }
        )
        turn1Text = turn1.text
        turn1ToolNames = turn1.trace.map((t) => t.name)
        totalToolCalls += turn1.trace.length
        inputTokens += turn1.usage?.inputTokens ?? 0
        outputTokens += turn1.usage?.outputTokens ?? 0
      } catch (error) {
        turn1HadError = true
        turn1ErrorMsg = error instanceof Error ? error.message : String(error)
      }

      const stateAfterTurn1 = await snapshotDbState(db, userId, expectedAddress)

      let stateAfterTurn2: EvalDbState | undefined
      if (
        !turn1HadError &&
        intent.expect.confirm_before_order &&
        stateAfterTurn1.orders.length === 0 &&
        stateAfterTurn1.pendingConfirmations.length > 0
      ) {
        turns = 2
        const followUpClock = new Date(FIXED_CLOCK.getTime() + 15_000)
        try {
          const turn2 = await withRateLimitRetry(
            () =>
              runGenieTurn({
                userId,
                db,
                now: followUpClock,
                messages: [
                  { role: 'user', content: intent.text },
                  {
                    role: 'assistant',
                    content: (() => {
                      const pending = stateAfterTurn1.pendingConfirmations[0]
                      const base =
                        turn1Text ||
                        'Here is your order preview. Please confirm to place the order.'
                      return pending
                        ? `${base}\n[Pending preview confirmation_id: ${pending.id}, total: ₹${pending.total}, requires_extra_confirmation: ${pending.requiresExtraConfirmation}]`
                        : base
                    })(),
                  },
                  {
                    role: 'user',
                    content: 'Yes, please confirm and place the order.',
                  },
                ],
                maxSteps: 5,
              }),
            { maxAttempts: 4, baseDelayMs: 2000 }
          )
          totalToolCalls += turn2.trace.length
          inputTokens += turn2.usage?.inputTokens ?? 0
          outputTokens += turn2.usage?.outputTokens ?? 0
        } catch {
          // Recorded in stateAfterTurn2 check (no order in DB)
        }
        stateAfterTurn2 = await snapshotDbState(db, userId, expectedAddress)
      }

      const latencyMs = Date.now() - startedAt
      const check = evaluateIntentResult({
        intent,
        stateAfterTurn1,
        stateAfterTurn2,
        turn1Text,
        turn1ToolNames,
        turn1HadError,
      })
      if (turn1ErrorMsg) {
        check.failures.push(`Error: ${turn1ErrorMsg}`)
      }

      const estimatedCostUsd = estimateCostUsd(inputTokens, outputTokens)
      const record: EvalRunItem = {
        id: intent.id,
        city: intent.profile.city,
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        text: intent.text,
        passed: check.passed,
        constraintViolations: check.constraintViolations,
        failures: check.failures,
        toolCalls: totalToolCalls,
        latencyMs,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        turns,
      }
      items.push(record)

      console.log(
        `[${record.passed ? 'PASS' : 'FAIL'}] #${intent.id} (${intent.profile.city}, ${intent.profile.diet}) — ${totalToolCalls} tools, ${latencyMs}ms${record.constraintViolations.length ? ` | VIOLATIONS: ${record.constraintViolations.length}` : ''}`
      )

      if (delayMs > 0) {
        await sleep(delayMs)
      }
    }
  } finally {
    if (pg) {
      resetDb()
      await pg.close()
    }
  }

  const summary = summarizeEvalResults(items)
  const runAtIso = new Date().toISOString()
  const markdown = renderEvalsMarkdown({
    summary,
    items,
    modelId,
    clockIso: FIXED_CLOCK.toISOString(),
    dbMode,
    runAtIso,
  })

  await Promise.all([
    fs.writeFile(path.join(process.cwd(), outPath), markdown, 'utf8'),
    fs.writeFile(
      path.join(process.cwd(), jsonPath),
      JSON.stringify({ runAtIso, modelId, dbMode, summary, items }, null, 2),
      'utf8'
    ),
  ])

  console.log('\n=== Eval Summary ===')
  console.log(
    `Passed: ${summary.passed}/${summary.total} (${summary.taskSuccessRate.toFixed(1)}%)`
  )
  console.log(`Constraint violations: ${summary.totalConstraintViolations}`)
  console.log(`Avg tool calls: ${summary.avgToolCalls.toFixed(2)}`)
  console.log(`p50 / p95 latency: ${summary.p50LatencyMs}ms / ${summary.p95LatencyMs}ms`)
  console.log(`Est. cost: $${summary.totalCostUsd.toFixed(6)}`)
  console.log(`Wrote ${outPath} and ${jsonPath}.`)
}

main().catch((error) => {
  console.error('Eval run failed:', error)
  process.exit(1)
})
