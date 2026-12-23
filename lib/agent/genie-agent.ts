import { generateText, stepCountIs, streamText, tool, type ModelMessage } from 'ai'
import { z } from 'zod'

import { getDb, type DbClient } from '@/db'
import { isRateLimitError } from '@/lib/eval/retry'
import {
  createGroqModelForKey,
  getGroqApiKeys,
  markGroqKeyRateLimited,
  parseRetryAfterMs,
  selectGroqApiKey,
} from './groq-keys'
import {
  callMcpTool,
  createInProcessMcpSession,
} from '@/lib/mcp/in-process-client'
import {
  addToCartInputShape,
  cancelOrderInputShape,
  getMenuInputShape,
  placeOrderInputShape,
  searchRestaurantsInputShape,
  trackOrderInputShape,
  updateCartItemInputShape,
} from '@/lib/mcp/schemas'
import { getProfile } from '@/lib/services/auth-service'
import { buildBill } from '@/lib/pricing'
import type { CartDto } from '@/lib/services/cart-service'
import type { OrderDto, OrderPreviewDto } from '@/lib/services/order-service'
import type {
  GetMenuResponse,
  SearchRestaurantsResponse,
} from '@/lib/services/catalog-service'

import { checkGeniePlaceOrderGate } from './confirmation-gate'
import { buildGenieSystemPrompt } from './system-prompt'

export interface GenieChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ToolTraceRecord {
  id: string
  name: string
  label: string
  status: 'success' | 'error'
  durationMs: number
  input: Record<string, unknown>
  output?: Record<string, unknown>
  error?: string
}

export type GenieStreamEvent =
  | {
      type: 'tool_start'
      id: string
      name: string
      label: string
      input: Record<string, unknown>
    }
  | {
      type: 'tool_end'
      id: string
      name: string
      status: 'success' | 'error'
      durationMs: number
      output?: Record<string, unknown>
      error?: string
    }
  | { type: 'text_delta'; delta: string }
  | { type: 'cart_updated'; cart: CartDto }
  | { type: 'search_results'; result: SearchRestaurantsResponse }
  | { type: 'menu_results'; result: GetMenuResponse }
  | { type: 'order_preview'; preview: OrderPreviewDto }
  | { type: 'order_placed'; order: OrderDto }
  | { type: 'blocked'; error: Record<string, unknown> }
  | { type: 'suggestions'; suggestions: string[] }
  | { type: 'error'; message: string }
  | { type: 'done' }

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: 'Searching restaurants',
  get_menu: 'Reading menu',
  add_to_cart: 'Adding to cart',
  update_cart_item: 'Updating cart item',
  view_cart: 'Checking cart',
  preview_order: 'Building order preview',
  place_order: 'Placing order',
  track_order: 'Tracking order',
  cancel_order: 'Cancelling order',
}

export function getGroqModel() {
  const picked = selectGroqApiKey()
  if (!picked) {
    return null
  }
  return {
    ...createGroqModelForKey(picked.apiKey),
    apiKey: picked.apiKey,
    keyIndex: picked.index,
    totalKeys: picked.total,
  }
}

export interface GenieTurnOptions {
  userId: string
  messages: GenieChatMessage[]
  db?: DbClient
  now?: Date
  onEvent?: (event: GenieStreamEvent) => void
  maxSteps?: number
  modelOverride?: Parameters<typeof streamText>[0]['model']
}

/**
 * Compacts verbose MCP payloads before sending them back to the LLM to stay
 * well within Groq TPM/TPD budgets while preserving full DTOs for the UI.
 */
function compactPayloadForLlm(
  toolName: string,
  payload: Record<string, unknown>
): Record<string, unknown> {
  if (toolName === 'search_restaurants') {
    const restaurants = Array.isArray(payload.restaurants)
      ? (payload.restaurants as Record<string, unknown>[])
      : []
    return {
      city: payload.city,
      count: payload.count,
      restaurants: restaurants.slice(0, 5).map((r) => {
        const sample = Array.isArray(r.sampleDishes)
          ? (r.sampleDishes as Record<string, unknown>[])
          : []
        return {
          id: r.id,
          name: r.name,
          cuisine: r.cuisine,
          rating: r.rating,
          isOpenNow: r.isOpenNow,
          etaMinutes: r.etaMinutes,
          minDishPrice: r.minDishPrice,
          dishes: sample.slice(0, 3).map((d) => {
            const price = typeof d.price === 'number' ? d.price : 0
            return {
              id: d.id,
              name: d.name,
              price,
              estTotalWithFees: buildBill([{ price, qty: 1 }]).total,
              veg: d.vegType,
              jain: d.jainFriendly,
              spice: d.spiceLevel,
              eta: d.etaMinutes,
            }
          }),
        }
      }),
      ...(payload.closeMatches ? { closeMatches: payload.closeMatches } : {}),
    }
  }

  if (toolName === 'get_menu') {
    const r = (payload.restaurant ?? {}) as Record<string, unknown>
    const dishes = Array.isArray(payload.dishes)
      ? (payload.dishes as Record<string, unknown>[])
      : []
    return {
      restaurant: {
        id: r.id,
        name: r.name,
        cuisine: r.cuisine,
        rating: r.rating,
        isOpenNow: r.isOpenNow,
        closedReason: r.closedReason,
      },
      dishes: dishes.slice(0, 12).map((d) => {
        const price = typeof d.price === 'number' ? d.price : 0
        return {
          id: d.id,
          name: d.name,
          price,
          estTotalWithFees: buildBill([{ price, qty: 1 }]).total,
          veg: d.vegType,
          jain: d.jainFriendly,
          spice: d.spiceLevel,
          eta: d.etaMinutes,
          safe: d.safeForUser,
          ...(d.blockedReason ? { blocked: d.blockedReason } : {}),
        }
      }),
    }
  }

  return payload
}
function latestUserMessageText(messages: GenieChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') return messages[i].content
  }
  return ''
}

function buildSuggestionsFromTrace(trace: ToolTraceRecord[]): string[] {
  const used = new Set(trace.map((t) => t.name))
  if (used.has('place_order')) {
    return ['Track my order', 'Show something spicy under ₹300', 'Show Jain dishes']
  }
  if (used.has('preview_order')) {
    return ['Yes, place my order', 'Make it two instead', 'Cancel preview']
  }
  if (used.has('add_to_cart') || used.has('update_cart_item')) {
    return ['Preview my cart', 'Make it two', 'Show something less spicy']
  }
  if (used.has('search_restaurants') || used.has('get_menu')) {
    return ['Add the top rated safe dish', 'Preview my cart', 'Show faster options']
  }
  return [
    'Spicy veg under ₹300 in 30 min',
    'Show Jain-friendly dishes',
    'Preview my cart',
  ]
}

async function buildMcpAiTools(params: {
  db: DbClient
  userId: string
  turnStartedAt: Date
  latestUserText: string
  mcpClient: Awaited<ReturnType<typeof createInProcessMcpSession>>['client']
  trace: ToolTraceRecord[]
  emit: (event: GenieStreamEvent) => void
}) {
  let callCounter = 0
  let previewedThisTurn = false

  async function invokeGatedTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    callCounter += 1
    const id = `call-${callCounter}`
    const label = TOOL_LABELS[name] ?? name
    const started = Date.now()

    params.emit({ type: 'tool_start', id, name, label, input: args })

    try {
      // HARD SERVER-SIDE CONFIRMATION GATE for place_order
      if (name === 'place_order') {
        const confirmationId =
          typeof args.confirmation_id === 'string' ? args.confirmation_id : ''
        const gate = await checkGeniePlaceOrderGate({
          db: params.db,
          userId: params.userId,
          confirmationId,
          latestUserText: params.latestUserText,
          turnStartedAt: params.turnStartedAt,
          previewedThisTurn,
        })
        if (!gate.allowed) {
          const durationMs = Date.now() - started
          const errPayload = {
            error: {
              code: 'CONFIRMATION_GATE_BLOCKED',
              message: gate.reason,
            },
          }
          params.trace.push({
            id,
            name,
            label,
            status: 'error',
            durationMs,
            input: args,
            error: gate.reason,
          })
          params.emit({
            type: 'tool_end',
            id,
            name,
            status: 'error',
            durationMs,
            error: gate.reason,
          })
          return errPayload
        }
      }

      const outcome = await callMcpTool(params.mcpClient, name, args)
      const durationMs = Date.now() - started

      if (outcome.isError) {
        const errObj = outcome.payload.error as
          | { code?: string; message?: string; details?: Record<string, unknown> }
          | undefined
        const errorMsg = errObj?.message ?? 'Tool call failed.'

        params.trace.push({
          id,
          name,
          label,
          status: 'error',
          durationMs,
          input: args,
          output: outcome.payload,
          error: errorMsg,
        })
        params.emit({
          type: 'tool_end',
          id,
          name,
          status: 'error',
          durationMs,
          output: outcome.payload,
          error: errorMsg,
        })
        if (errObj?.code === 'GUARDRAIL_BLOCKED') {
          params.emit({ type: 'blocked', error: outcome.payload })
        }
        return compactPayloadForLlm(name, outcome.payload)
      }

      params.trace.push({
        id,
        name,
        label,
        status: 'success',
        durationMs,
        input: args,
        output: outcome.payload,
      })
      params.emit({
        type: 'tool_end',
        id,
        name,
        status: 'success',
        durationMs,
        output: outcome.payload,
      })

      if (name === 'search_restaurants') {
        params.emit({
          type: 'search_results',
          result: outcome.payload as unknown as SearchRestaurantsResponse,
        })
      } else if (name === 'get_menu') {
        params.emit({
          type: 'menu_results',
          result: outcome.payload as unknown as GetMenuResponse,
        })
      } else if (
        name === 'add_to_cart' ||
        name === 'update_cart_item' ||
        name === 'view_cart'
      ) {
        params.emit({
          type: 'cart_updated',
          cart: outcome.payload as unknown as CartDto,
        })
      } else if (name === 'preview_order') {
        previewedThisTurn = true
        params.emit({
          type: 'order_preview',
          preview: outcome.payload as unknown as OrderPreviewDto,
        })
      } else if (name === 'place_order') {
        params.emit({
          type: 'order_placed',
          order: outcome.payload as unknown as OrderDto,
        })
      }

      return compactPayloadForLlm(name, outcome.payload)
    } catch (error) {
      const durationMs = Date.now() - started
      const message =
        error instanceof Error ? error.message : 'Unexpected tool error.'
      params.trace.push({
        id,
        name,
        label,
        status: 'error',
        durationMs,
        input: args,
        error: message,
      })
      params.emit({
        type: 'tool_end',
        id,
        name,
        status: 'error',
        durationMs,
        error: message,
      })
      return { error: { code: 'TOOL_ERROR', message } }
    }
  }

  return {
    search_restaurants: tool({
      description:
        'Search restaurants in the user’s city (or a specified city) with filters for cuisine (cuisine field, never name), diet, allergens, price, spice level, rating, ETA, and open status.',
      inputSchema: z.object(searchRestaurantsInputShape),
      execute: async (args) =>
        invokeGatedTool('search_restaurants', args as Record<string, unknown>),
    }),
    get_menu: tool({
      description:
        'Fetch menu dishes for a restaurant by ID (e.g. R001) or exact name. Returns safeForUser and blockedReason per dish, and closeMatches if not found.',
      inputSchema: z.object(getMenuInputShape),
      execute: async (args) =>
        invokeGatedTool('get_menu', args as Record<string, unknown>),
    }),
    add_to_cart: tool({
      description:
        'Add a dish to the user’s cart. Enforces open hours, diet, allergens (returns alternatives if blocked), and one restaurant per cart.',
      inputSchema: z.object(addToCartInputShape),
      execute: async (args) =>
        invokeGatedTool('add_to_cart', args as Record<string, unknown>),
    }),
    update_cart_item: tool({
      description:
        'Update quantity of a dish in the cart. Quantity 0 removes the dish.',
      inputSchema: z.object(updateCartItemInputShape),
      execute: async (args) =>
        invokeGatedTool('update_cart_item', args as Record<string, unknown>),
    }),
    view_cart: tool({
      description:
        'View the current cart, server-computed bill, ETA, budget status, and warnings.',
      inputSchema: z.object({}),
      execute: async () => invokeGatedTool('view_cart', {}),
    }),
    preview_order: tool({
      description:
        'Validate cart and issue a single-use confirmationId valid for 5 minutes. Always call this before ordering and wait for a new user message before calling place_order.',
      inputSchema: z.object({
        stated_budget: z
          .number()
          .int()
          .positive()
          .max(100_000)
          .nullish()
          .describe('Optional budget limit mentioned by the user in rupees'),
      }),
      execute: async (args) =>
        invokeGatedTool(
          'preview_order',
          args.stated_budget == null
            ? {}
            : { stated_budget: args.stated_budget }
        ),
    }),
    place_order: tool({
      description:
        'Place an order with a confirmation_id from an EARLIER turn’s preview_order after explicit user confirmation. Orders over ₹2,000 require acknowledge_high_value: true. Blocked in the same turn as preview_order.',
      inputSchema: z.object(placeOrderInputShape),
      execute: async (args) =>
        invokeGatedTool('place_order', args as Record<string, unknown>),
    }),
    track_order: tool({
      description: 'Track the live status and timeline of an order by UUID.',
      inputSchema: z.object(trackOrderInputShape),
      execute: async (args) =>
        invokeGatedTool('track_order', args as Record<string, unknown>),
    }),
    cancel_order: tool({
      description:
        'Cancel an order by UUID (allowed only before PREPARING).',
      inputSchema: z.object(cancelOrderInputShape),
      execute: async (args) =>
        invokeGatedTool('cancel_order', args as Record<string, unknown>),
    }),
  }
}

export async function streamGenieTurn(
  options: GenieTurnOptions
): Promise<{
  text: string
  trace: ToolTraceRecord[]
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number }
  modelId: string
}> {
  const db = options.db ?? getDb()
  const turnStartedAt = options.now ?? new Date()
  const emit = options.onEvent ?? (() => {})
  const trace: ToolTraceRecord[] = []

  const totalKeys = options.modelOverride ? 1 : getGroqApiKeys().length
  if (!options.modelOverride && totalKeys === 0) {
    throw new Error(
      'GROQ_API_KEY is not configured. Add GROQ_API_KEY (or GROQ_API_KEYS) to .env to chat with Twiggy Genie.'
    )
  }

  const profile = await getProfile(db, options.userId)
  const latestUserText = latestUserMessageText(options.messages)
  const session = await createInProcessMcpSession({
    userId: options.userId,
    dbProvider: () => db,
    nowProvider: () => turnStartedAt,
  })

  try {
    const tools = await buildMcpAiTools({
      db,
      userId: options.userId,
      turnStartedAt,
      latestUserText,
      mcpClient: session.client,
      trace,
      emit,
    })

    const modelMessages: ModelMessage[] = options.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }))

    const triedKeys = new Set<string>()
    let modelId = 'custom'
    let fullText = ''
    let streamErrorMessage: string | null = null
    let usage:
      | { inputTokens?: number; outputTokens?: number; totalTokens?: number }
      | undefined

    for (let attempt = 0; attempt < Math.max(1, totalKeys); attempt += 1) {
      const picked = options.modelOverride
        ? null
        : selectGroqApiKey(process.env, Date.now(), triedKeys)
      if (!options.modelOverride && !picked) break

      const keyModel = picked ? createGroqModelForKey(picked.apiKey) : null
      const model = options.modelOverride ?? keyModel!.model
      modelId = keyModel?.modelId ?? 'custom'
      if (picked) triedKeys.add(picked.apiKey)

      const result = streamText({
        model,
        system: buildGenieSystemPrompt(profile, turnStartedAt),
        messages: modelMessages,
        tools,
        stopWhen: stepCountIs(options.maxSteps ?? 8),
      })

      let attemptText = ''
      let attemptError: unknown = null
      streamErrorMessage = null

      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          const delta =
            (part as { text?: string; textDelta?: string }).text ??
            (part as { text?: string; textDelta?: string }).textDelta ??
            ''
          if (delta) {
            attemptText += delta
            fullText += delta
            emit({ type: 'text_delta', delta })
          }
        } else if (part.type === 'error') {
          attemptError = (part as { error?: unknown }).error
          const msg =
            attemptError instanceof Error
              ? attemptError.message
              : typeof attemptError === 'string'
                ? attemptError
                : 'The AI model returned an error while replying.'
          streamErrorMessage = msg
          console.error('[genie] stream error part:', msg)
        }
      }

      if (
        attemptError &&
        !attemptText &&
        picked &&
        isRateLimitError(attemptError) &&
        attempt + 1 < totalKeys
      ) {
        markGroqKeyRateLimited(picked.apiKey, parseRetryAfterMs(attemptError))
        console.warn(
          `[genie] Groq key #${picked.index + 1}/${picked.total} rate-limited — rotating to next key.`
        )
        continue
      }

      try {
        const resolved = await result.usage
        usage = {
          inputTokens: resolved.inputTokens,
          outputTokens: resolved.outputTokens,
          totalTokens: resolved.totalTokens,
        }
      } catch {
        usage = undefined
      }
      break
    }

    if (streamErrorMessage && !fullText) {
      emit({ type: 'error', message: streamErrorMessage })
    } else if (!fullText.trim() && trace.length === 0) {
      emit({
        type: 'error',
        message: 'Twiggy Genie returned an empty response. Please try again.',
      })
    }

    emit({
      type: 'suggestions',
      suggestions: buildSuggestionsFromTrace(trace),
    })
    emit({ type: 'done' })

    return {
      text: fullText,
      trace,
      modelId,
      usage,
    }
  } finally {
    await session.close()
  }
}

export async function runGenieTurn(
  options: Omit<GenieTurnOptions, 'onEvent'>
): Promise<{
  text: string
  trace: ToolTraceRecord[]
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number }
  modelId: string
}> {
  const db = options.db ?? getDb()
  const turnStartedAt = options.now ?? new Date()
  const trace: ToolTraceRecord[] = []

  const totalKeys = options.modelOverride ? 1 : getGroqApiKeys().length
  if (!options.modelOverride && totalKeys === 0) {
    throw new Error('GROQ_API_KEY is not configured.')
  }

  const profile = await getProfile(db, options.userId)
  const latestUserText = latestUserMessageText(options.messages)
  const session = await createInProcessMcpSession({
    userId: options.userId,
    dbProvider: () => db,
    nowProvider: () => turnStartedAt,
  })

  try {
    const tools = await buildMcpAiTools({
      db,
      userId: options.userId,
      turnStartedAt,
      latestUserText,
      mcpClient: session.client,
      trace,
      emit: () => {},
    })

    const modelMessages: ModelMessage[] = options.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }))

    const triedKeys = new Set<string>()
    let lastError: unknown = null

    for (let attempt = 0; attempt < Math.max(1, totalKeys); attempt += 1) {
      const picked = options.modelOverride
        ? null
        : selectGroqApiKey(process.env, Date.now(), triedKeys)
      if (!options.modelOverride && !picked) break

      const keyModel = picked ? createGroqModelForKey(picked.apiKey) : null
      const model = options.modelOverride ?? keyModel!.model
      const modelId = keyModel?.modelId ?? 'custom'
      if (picked) triedKeys.add(picked.apiKey)

      try {
        const result = await generateText({
          model,
          system: buildGenieSystemPrompt(profile, turnStartedAt),
          messages: modelMessages,
          tools,
          stopWhen: stepCountIs(options.maxSteps ?? 8),
        })

        return {
          text: result.text,
          trace,
          modelId,
          usage: result.usage
            ? {
                inputTokens: result.usage.inputTokens,
                outputTokens: result.usage.outputTokens,
                totalTokens: result.usage.totalTokens,
              }
            : undefined,
        }
      } catch (error) {
        lastError = error
        if (
          picked &&
          isRateLimitError(error) &&
          attempt + 1 < totalKeys
        ) {
          markGroqKeyRateLimited(picked.apiKey, parseRetryAfterMs(error))
          console.warn(
            `[genie] Groq key #${picked.index + 1}/${picked.total} rate-limited — rotating to next key.`
          )
          continue
        }
        throw error
      }
    }

    throw lastError ?? new Error('All configured Groq API keys failed.')
  } finally {
    await session.close()
  }
}
