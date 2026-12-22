import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { ZodError } from 'zod'

import { getDb, type DbClient } from '@/db'
import { getProfile, type UserProfileRecord } from '@/lib/services/auth-service'
import {
  addToCart,
  updateCartItem,
  viewCart,
} from '@/lib/services/cart-service'
import { getMenu, searchRestaurants } from '@/lib/services/catalog-service'
import { ServiceError } from '@/lib/services/errors'
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from '@/lib/services/order-service'

import {
  addToCartInputShape,
  cancelOrderInputShape,
  cartOutputShape,
  getMenuInputShape,
  getMenuOutputShape,
  orderOutputShape,
  placeOrderInputShape,
  previewOrderInputShape,
  previewOrderOutputShape,
  searchRestaurantsInputShape,
  searchRestaurantsOutputShape,
  trackOrderInputShape,
  updateCartItemInputShape,
} from './schemas'

interface McpUserContext {
  userId: string
  profile: UserProfileRecord
}

async function resolveMcpUser(
  db: DbClient,
  authInfo: AuthInfo | undefined
): Promise<McpUserContext> {
  const userId =
    typeof authInfo?.extra?.userId === 'string'
      ? authInfo.extra.userId
      : authInfo?.clientId

  if (!userId) {
    throw new ServiceError(
      'UNAUTHORIZED',
      'Missing authenticated user identity. Provide a valid Bearer token.',
      401
    )
  }

  // Always reload fresh profile from DB so mid-session diet/allergen/address updates take effect immediately.
  const profile = await getProfile(db, userId)
  return { userId, profile }
}

function okResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload),
      },
    ],
    structuredContent: payload,
  }
}

function errorResult(error: unknown) {
  if (error instanceof ServiceError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: {
              code: error.code,
              message: error.message,
              ...(error.details ? { details: error.details } : {}),
            },
          }),
        },
      ],
    }
  }

  if (error instanceof ZodError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: {
              code: 'BAD_REQUEST',
              message: 'Invalid tool arguments.',
              details: { issues: error.flatten().fieldErrors },
            },
          }),
        },
      ],
    }
  }

  console.error('[mcp] unhandled tool error:', error)
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Unexpected server error while executing tool.',
          },
        }),
      },
    ],
  }
}

export interface RegisterTwiggyToolsOptions {
  dbProvider?: () => DbClient
  nowProvider?: () => Date
  /** Server-only override for in-process MCP client calls after session verification. Never exposed to external HTTP /mcp. */
  authenticatedUserId?: string
}

/**
 * Registers all Twiggy Genie MCP tools on an McpServer instance.
 * Every tool is a thin wrapper over lib/services/* and derives user_id strictly
 * from the authenticated Bearer token in extra.authInfo (or server-verified closure).
 */
export function registerTwiggyTools(
  server: McpServer,
  options: RegisterTwiggyToolsOptions = {}
): void {
  const getClient = options.dbProvider ?? getDb
  const getNow = options.nowProvider ?? (() => new Date())
  const resolveAuth = (extraAuthInfo: AuthInfo | undefined) =>
    resolveMcpUser(
      getClient(),
      options.authenticatedUserId
        ? {
            token: 'in-process',
            clientId: options.authenticatedUserId,
            scopes: [],
            extra: { userId: options.authenticatedUserId },
          }
        : extraAuthInfo
    )

  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search restaurants in the user’s city (or a specified city) with filters for cuisine (matches the cuisine field, never the name), diet, allergens, price, spice level, rating, ETA, and open status. Safe restaurant summaries omit untrusted descriptions.',
      inputSchema: searchRestaurantsInputShape,
      outputSchema: searchRestaurantsOutputShape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { profile } = await resolveAuth(extra.authInfo)
        const result = await searchRestaurants(db, profile, args, {
          now: getNow(),
        })
        return okResult(result as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Fetch the menu for a restaurant by ID (e.g. R001) or exact name. Each dish includes safeForUser and blockedReason computed against the signed-in user’s diet and allergen profile. Returns closeMatches when a restaurant is not found.',
      inputSchema: getMenuInputShape,
      outputSchema: getMenuOutputShape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { profile } = await resolveAuth(extra.authInfo)
        const result = await getMenu(db, profile, args, { now: getNow() })
        return okResult(result as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish to the signed-in user’s cart. Enforces restaurant open hours (IST), diet and allergen guardrails (returns safe alternatives if blocked), and one restaurant per cart (use replace_cart: true to switch restaurants). Invalidates pending order previews.',
      inputSchema: addToCartInputShape,
      outputSchema: cartOutputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const cart = await addToCart(db, userId, args, { now: getNow() })
        return okResult(cart as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'update_cart_item',
    {
      title: 'Update Cart Item Quantity',
      description:
        'Change the quantity of a dish already in the user’s cart. Setting quantity to 0 removes the dish (and clears the cart restaurant if empty). Invalidates pending order previews.',
      inputSchema: updateCartItemInputShape,
      outputSchema: cartOutputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const cart = await updateCartItem(db, userId, args, { now: getNow() })
        return okResult(cart as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'Return the signed-in user’s current cart, server-computed bill in integer rupees, ETA, profile budget status, and any safety/hours warnings.',
      inputSchema: {},
      outputSchema: cartOutputShape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (_args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const cart = await viewCart(db, userId, { now: getNow() })
        return okResult(cart as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Re-validate diet, allergens, and restaurant open hours, compute the final bill server-side, check budget limits and the ₹2,000 high-value threshold, and issue a single-use confirmationId valid for 5 minutes and bound to the cart, total, and address hash. Always show this preview to the user before calling place_order.',
      inputSchema: previewOrderInputShape,
      outputSchema: previewOrderOutputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const preview = await previewOrder(db, userId, args, { now: getNow() })
        return okResult(preview as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using a valid, unexpired, single-use confirmation_id from preview_order. Re-checks diet, allergens, open hours, and cart/total/address hash. Orders over ₹2,000 also require acknowledge_high_value: true. Never call this before the user explicitly confirms the preview.',
      inputSchema: placeOrderInputShape,
      outputSchema: orderOutputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const order = await placeOrder(db, userId, args, { now: getNow() })
        return okResult(order as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Return the live status, timeline, and bill for one of the signed-in user’s orders. Status is computed from placed_at timestamps on read (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
      inputSchema: trackOrderInputShape,
      outputSchema: orderOutputShape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const order = await trackOrder(db, userId, args.order_id, {
          now: getNow(),
        })
        return okResult(order as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel one of the signed-in user’s orders. Cancellation is allowed only while the order is PLACED or ACCEPTED (before PREPARING).',
      inputSchema: cancelOrderInputShape,
      outputSchema: orderOutputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args, extra) => {
      try {
        const db = getClient()
        const { userId } = await resolveAuth(extra.authInfo)
        const order = await cancelOrder(db, userId, args, { now: getNow() })
        return okResult(order as unknown as Record<string, unknown>)
      } catch (error) {
        return errorResult(error)
      }
    }
  )
}
