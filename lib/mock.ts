import { getBlockedReason } from './compatibility'
import { formatINR } from './format'
import { buildBill, requiresLargeOrderConfirmation } from './pricing'
import type {
  AgentPlan,
  AgentTurnContext,
  AllergenOption,
  Bill,
  BlockedReason,
  CartItem,
  ChatMessage,
  City,
  DietOption,
  Dish,
  McpToken,
  MessagePart,
  Order,
  OrderEvent,
  OrderLineItem,
  OrderPreview,
  OrderStatus,
  PlannedToolCall,
  Restaurant,
  ToolCall,
  UserProfile,
} from './types'

/* -------------------------------------------------------------------------- */
/*  Options                                                                    */
/* -------------------------------------------------------------------------- */

export const CITIES: City[] = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
]

export const DIET_OPTIONS: DietOption[] = [
  {
    value: 'veg',
    label: 'Veg',
    description: 'No meat, fish or egg',
    mark: 'veg',
  },
  {
    value: 'jain',
    label: 'Jain',
    description: 'No onion, garlic or root veg',
    mark: 'veg',
  },
  {
    value: 'eggetarian',
    label: 'Eggetarian',
    description: 'Vegetarian, plus eggs',
    mark: 'egg',
  },
  {
    value: 'nonveg',
    label: 'Non-veg',
    description: 'Everything on the menu',
    mark: 'nonveg',
  },
]

export const ALLERGEN_OPTIONS: AllergenOption[] = [
  { value: 'peanut', label: 'Peanut' },
  { value: 'tree_nut', label: 'Tree nuts' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'soy', label: 'Soy' },
  { value: 'egg', label: 'Egg' },
  { value: 'shellfish', label: 'Shellfish' },
]

export const BUDGET_PRESETS = [300, 500, 800, 1200]

export const SUGGESTION_CHIPS = [
  'Spicy veg under ₹300 in 30 min',
  'Biryani feast for 6 under ₹2500',
  'Jain dinner in Bengaluru',
  'Preview my cart',
]

export const STATE_CHIPS = [
  { label: 'Kitchen closed', prompt: 'Is Dakshin Spice open right now?' },
  { label: 'Network error', prompt: 'Simulate a network error' },
]

/* -------------------------------------------------------------------------- */
/*  Order lifecycle copy                                                       */
/* -------------------------------------------------------------------------- */

export const ORDER_FLOW: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]

export const PREVIEW_TTL_MS = 90_000
export const SEED_PREVIEW_TTL_MS = 8 * 60_000
export const ACTIVE_ORDER_STEP_MS = 30_000

/* -------------------------------------------------------------------------- */
/*  Profile defaults                                                           */
/* -------------------------------------------------------------------------- */

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Ananya Sharma',
  email: 'ananya.sharma@example.in',
  address: 'Flat 402, Lotus Residency, 12th Main, Indiranagar',
  city: 'Bengaluru',
  diet: 'nonveg',
  allergens: ['peanut'],
  defaultBudget: 600,
}

export const INITIAL_MCP_TOKEN: McpToken = {
  id: 'tok_8c1f',
  prefix: 'twig_mcp_',
  lastFour: '8c1f',
  createdAt: '2026-11-12T10:30:00+05:30',
  lastUsedAt: '2026-12-22T19:38:00+05:30',
  scopes: ['profile:read', 'cart:write', 'orders:read'],
}

export const MCP_SCOPES = ['profile:read', 'cart:write', 'orders:read']

/* -------------------------------------------------------------------------- */
/*  Kitchens and dishes                                                        */
/* -------------------------------------------------------------------------- */

export const RESTAURANTS: Restaurant[] = [
  {
    id: 'dakshin-spice',
    name: 'Dakshin Spice',
    cuisine: 'South Indian · Home-style',
    rating: 4.5,
    distanceKm: 1.4,
    etaMinutes: 24,
    opensAt: '11:00 AM',
    closesAt: '11:30 PM',
    priceForTwo: 550,
  },
  {
    id: 'biryani-junction',
    name: 'Biryani Junction',
    cuisine: 'Hyderabadi · Dum biryani',
    rating: 4.6,
    distanceKm: 2.1,
    etaMinutes: 32,
    opensAt: '11:30 AM',
    closesAt: '11:00 PM',
    priceForTwo: 700,
  },
  {
    id: 'shree-thali-house',
    name: 'Shree Thali House',
    cuisine: 'Gujarati · Jain thali',
    rating: 4.6,
    distanceKm: 1.9,
    etaMinutes: 28,
    opensAt: '10:30 AM',
    closesAt: '10:30 PM',
    priceForTwo: 600,
  },
]

const RAW_DISHES: Omit<Dish, 'restaurantName'>[] = [
  {
    id: 'paneer-tikka-masala',
    name: 'Paneer Tikka Masala',
    description:
      'Charred paneer in a smoky tomato-butter gravy, finished with cream.',
    restaurantId: 'dakshin-spice',
    price: 289,
    imageUrl: '/dishes/paneer-tikka-masala.webp',
    diet: 'veg',
    jain: false,
    spiceLevel: 3,
    allergens: ['dairy'],
    etaMinutes: 24,
    rating: 4.5,
  },
  {
    id: 'dal-makhani',
    name: 'Dal Makhani',
    description:
      'Black lentils simmered overnight with butter and a touch of cream.',
    restaurantId: 'dakshin-spice',
    price: 229,
    imageUrl: '/dishes/dal-makhani.webp',
    diet: 'veg',
    jain: false,
    spiceLevel: 1,
    allergens: ['dairy'],
    etaMinutes: 22,
    rating: 4.4,
  },
  {
    id: 'butter-garlic-naan',
    name: 'Butter Garlic Naan',
    description:
      'Tandoor-blistered naan brushed with garlic butter and coriander.',
    restaurantId: 'dakshin-spice',
    price: 65,
    imageUrl: '/dishes/butter-garlic-naan.webp',
    diet: 'veg',
    jain: false,
    spiceLevel: 1,
    allergens: ['gluten', 'dairy'],
    etaMinutes: 18,
    rating: 4.3,
  },
  {
    id: 'chettinad-pepper-chicken',
    name: 'Chettinad Pepper Chicken',
    description: 'Chicken roasted with black pepper, fennel and curry leaves.',
    restaurantId: 'dakshin-spice',
    price: 329,
    imageUrl: '/dishes/chettinad-chicken.webp',
    diet: 'nonveg',
    jain: false,
    spiceLevel: 5,
    allergens: [],
    etaMinutes: 27,
    rating: 4.6,
  },
  {
    id: 'egg-bhurji',
    name: 'Masala Egg Bhurji',
    description: 'Soft scrambled eggs with tomato, chilli and buttered pav.',
    restaurantId: 'dakshin-spice',
    price: 189,
    imageUrl: '/dishes/egg-bhurji.webp',
    diet: 'egg',
    jain: false,
    spiceLevel: 3,
    allergens: ['egg', 'dairy', 'gluten'],
    etaMinutes: 20,
    rating: 4.4,
  },
  {
    id: 'hyderabadi-chicken-biryani',
    name: 'Hyderabadi Chicken Biryani',
    description:
      'Saffron basmati layered with spiced chicken, mint and fried onion.',
    restaurantId: 'biryani-junction',
    price: 349,
    imageUrl: '/dishes/hyderabadi-chicken-biryani.webp',
    diet: 'nonveg',
    jain: false,
    spiceLevel: 4,
    allergens: ['dairy'],
    etaMinutes: 32,
    rating: 4.7,
  },
  {
    id: 'veg-dum-biryani',
    name: 'Veg Dum Biryani',
    description:
      'Saffron basmati layered with seasonal vegetables, mint and fried onion.',
    restaurantId: 'biryani-junction',
    price: 259,
    imageUrl: '/dishes/veg-dum-biryani.webp',
    diet: 'veg',
    jain: false,
    spiceLevel: 3,
    allergens: ['dairy'],
    etaMinutes: 30,
    rating: 4.4,
  },
  {
    id: 'mirchi-ka-salan',
    name: 'Mirchi Ka Salan',
    description:
      'Green chillies in a creamy sesame-peanut gravy with curry leaves.',
    restaurantId: 'biryani-junction',
    price: 219,
    imageUrl: '/dishes/mirchi-ka-salan.webp',
    diet: 'veg',
    jain: false,
    spiceLevel: 4,
    allergens: ['peanut'],
    etaMinutes: 26,
    rating: 4.3,
  },
  {
    id: 'gulab-jamun',
    name: 'Gulab Jamun',
    description: 'Two warm khoya dumplings soaked in rose-cardamom syrup.',
    restaurantId: 'biryani-junction',
    price: 79,
    imageUrl: '/dishes/gulab-jamun.webp',
    diet: 'veg',
    jain: false,
    spiceLevel: 1,
    allergens: ['dairy', 'gluten'],
    etaMinutes: 18,
    rating: 4.5,
  },
  {
    id: 'jain-rajwadi-thali',
    name: 'Jain Rajwadi Thali',
    description:
      'No onion, no garlic: dal, sabzi, shrikhand, rotli, rice and salad.',
    restaurantId: 'shree-thali-house',
    price: 329,
    imageUrl: '/dishes/jain-thali.webp',
    diet: 'veg',
    jain: true,
    spiceLevel: 2,
    allergens: ['dairy', 'gluten'],
    etaMinutes: 28,
    rating: 4.6,
  },
]

export const DISHES: Dish[] = RAW_DISHES.map((dish) => ({
  ...dish,
  restaurantName:
    RESTAURANTS.find((item) => item.id === dish.restaurantId)?.name ?? '',
}))

const dishIndex = new Map(DISHES.map((dish) => [dish.id, dish]))
const restaurantIndex = new Map(RESTAURANTS.map((item) => [item.id, item]))

export function findDishById(dishId: string): Dish | undefined {
  return dishIndex.get(dishId)
}

export function getDish(dishId: string): Dish {
  const dish = dishIndex.get(dishId)
  if (!dish) throw new Error(`Unknown dish: ${dishId}`)
  return dish
}

export function getDishes(dishIds: string[]): Dish[] {
  return dishIds.map(getDish)
}

export function getRestaurant(restaurantId: string): Restaurant {
  const restaurant = restaurantIndex.get(restaurantId)
  if (!restaurant) throw new Error(`Unknown restaurant: ${restaurantId}`)
  return restaurant
}

export function getDishRestaurant(dish: Dish): Restaurant {
  return getRestaurant(dish.restaurantId)
}

export function splitDishesForProfile(
  dishIds: string[],
  profile: UserProfile
): { dishes: Dish[]; blocked: { dish: Dish; reason: BlockedReason }[] } {
  const dishes: Dish[] = []
  const blocked: { dish: Dish; reason: BlockedReason }[] = []

  for (const dishId of dishIds) {
    const dish = getDish(dishId)
    const reason = getBlockedReason(dish, profile)
    if (reason) blocked.push({ dish, reason })
    else dishes.push(dish)
  }

  return { dishes, blocked }
}

function findDishByName(query: string): Dish | undefined {
  const normalized = query
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!normalized) return undefined

  const nameOf = (dish: Dish) => dish.name.toLowerCase()

  return (
    DISHES.find((dish) => nameOf(dish) === normalized) ??
    DISHES.find((dish) => normalized.includes(nameOf(dish))) ??
    DISHES.find((dish) => {
      const words = nameOf(dish)
        .split(' ')
        .filter((word) => word.length > 2)
      return words.length > 0 && words.every((word) => normalized.includes(word))
    })
  )
}

/* -------------------------------------------------------------------------- */
/*  Orders                                                                     */
/* -------------------------------------------------------------------------- */

export function buildLineItems(
  items: { dishId: string; qty: number }[]
): OrderLineItem[] {
  return items.map(({ dishId, qty }) => {
    const dish = getDish(dishId)
    return { dish, qty, lineTotal: dish.price * qty }
  })
}

export function billForOrderItems(items: OrderLineItem[]): Bill {
  return buildBill(items.map((item) => ({ price: item.dish.price, qty: item.qty })))
}

export function buildOrderPreview(args: {
  id: string
  restaurantId: string
  items: { dishId: string; qty: number }[]
  profile: UserProfile
  ttlMs: number
  now?: number
}): OrderPreview {
  const restaurant = getRestaurant(args.restaurantId)
  const items = buildLineItems(args.items)
  const bill = billForOrderItems(items)
  const now = args.now ?? Date.now()

  return {
    id: args.id,
    restaurant,
    items,
    bill,
    address: { line1: args.profile.address, city: args.profile.city },
    etaMinutes: restaurant.etaMinutes,
    createdAt: now,
    expiresAt: now + args.ttlMs,
    ttlMs: args.ttlMs,
    status: 'pending',
    requiresLargeOrderConfirmation: requiresLargeOrderConfirmation(bill),
  }
}

interface SeedOrderArgs {
  id: string
  restaurantId: string
  items: { dishId: string; qty: number }[]
  placedAt: string
  completedSteps: number
  profile: UserProfile
  etaMinutes?: number
  cancelled?: boolean
  note?: string
}

function makeSeedOrder(args: SeedOrderArgs): Order {
  const restaurant = getRestaurant(args.restaurantId)
  const items = buildLineItems(args.items)
  const bill = billForOrderItems(items)
  const placedAtMs = new Date(args.placedAt).getTime()
  const timeline: OrderEvent[] = ORDER_FLOW.map((status, index) => ({
    status,
    at:
      index < args.completedSteps
        ? new Date(placedAtMs + index * 2 * 60_000).toISOString()
        : null,
  }))

  return {
    id: args.id,
    restaurant,
    items,
    bill,
    address: { line1: args.profile.address, city: args.profile.city },
    placedAt: args.placedAt,
    etaMinutes: args.etaMinutes ?? restaurant.etaMinutes,
    status: args.cancelled
      ? 'CANCELLED'
      : ORDER_FLOW[Math.max(0, args.completedSteps - 1)],
    timeline,
    note: args.note,
    largeOrderConfirmed: false,
  }
}

export function buildSeedOrders(profile: UserProfile): Order[] {
  const active = makeSeedOrder({
    id: 'TG-4821',
    restaurantId: 'dakshin-spice',
    items: [
      { dishId: 'chettinad-pepper-chicken', qty: 1 },
      { dishId: 'dal-makhani', qty: 1 },
      { dishId: 'butter-garlic-naan', qty: 2 },
    ],
    placedAt: '2026-12-22T19:42:00+05:30',
    completedSteps: 3,
    profile,
    etaMinutes: 18,
  })

  const past: Order[] = [
    makeSeedOrder({
      id: 'TG-4729',
      restaurantId: 'biryani-junction',
      items: [
        { dishId: 'hyderabadi-chicken-biryani', qty: 1 },
        { dishId: 'gulab-jamun', qty: 2 },
      ],
      placedAt: '2026-12-18T20:10:00+05:30',
      completedSteps: 5,
      profile,
    }),
    makeSeedOrder({
      id: 'TG-4610',
      restaurantId: 'shree-thali-house',
      items: [{ dishId: 'jain-rajwadi-thali', qty: 1 }],
      placedAt: '2026-12-09T13:05:00+05:30',
      completedSteps: 5,
      profile,
    }),
    makeSeedOrder({
      id: 'TG-4502',
      restaurantId: 'dakshin-spice',
      items: [
        { dishId: 'chettinad-pepper-chicken', qty: 1 },
        { dishId: 'dal-makhani', qty: 1 },
        { dishId: 'butter-garlic-naan', qty: 2 },
      ],
      placedAt: '2026-12-01T20:35:00+05:30',
      completedSteps: 5,
      profile,
    }),
    makeSeedOrder({
      id: 'TG-4491',
      restaurantId: 'biryani-junction',
      items: [{ dishId: 'veg-dum-biryani', qty: 1 }],
      placedAt: '2026-11-28T18:20:00+05:30',
      completedSteps: 1,
      profile,
      cancelled: true,
      note: 'Cancelled before the kitchen accepted it. The full refund is on its way.',
    }),
  ]

  return [active, ...past]
}

export function isActiveOrder(order: Order): boolean {
  return order.status !== 'DELIVERED' && order.status !== 'CANCELLED'
}

export function cancelNote(order: Order): string {
  return order.note ?? `Cancelled order · ${formatINR(order.bill.total)}`
}

/* -------------------------------------------------------------------------- */
/*  Seed conversation                                                          */
/* -------------------------------------------------------------------------- */

export interface SeedChat {
  messages: ChatMessage[]
  previews: Record<string, OrderPreview>
  cart: CartItem[]
  suggestions: string[]
}

export function buildSeedChat(profile: UserProfile): SeedChat {
  const now = Date.now()
  const preview = buildOrderPreview({
    id: 'seed-preview',
    restaurantId: 'dakshin-spice',
    items: [
      { dishId: 'paneer-tikka-masala', qty: 1 },
      { dishId: 'dal-makhani', qty: 1 },
      { dishId: 'butter-garlic-naan', qty: 2 },
    ],
    profile,
    ttlMs: SEED_PREVIEW_TTL_MS,
    now,
  })

  const discovery = splitDishesForProfile(
    ['paneer-tikka-masala', 'veg-dum-biryani', 'mirchi-ka-salan'],
    profile
  )
  const greetName = profile.name.trim().split(/\s+/)[0] ?? profile.name

  const seedCallsOne: ToolCall[] = [
    {
      id: 'seed-call-1',
      name: 'taste_profile.read',
      label: 'Read taste profile',
      status: 'success',
      durationMs: 180,
      input: { city: profile.city },
      output: {
        diet: profile.diet,
        allergens: profile.allergens,
        budget_inr: 300,
        max_eta_min: 30,
      },
    },
    {
      id: 'seed-call-2',
      name: 'menu.search',
      label: 'Search menus',
      status: 'success',
      durationMs: 640,
      input: {
        query: 'spicy veg',
        max_price_inr: 300,
        max_eta_min: 30,
        city: profile.city,
      },
      output: {
        matches: 3,
        blocked_by_profile: discovery.blocked.length,
      },
    },
  ]

  const seedCallsTwo: ToolCall[] = [
    {
      id: 'seed-call-3',
      name: 'cart.build_preview',
      label: 'Build order preview',
      status: 'success',
      durationMs: 720,
      input: {
        restaurant: 'dakshin-spice',
        items: [
          { dish_id: 'paneer-tikka-masala', qty: 1 },
          { dish_id: 'dal-makhani', qty: 1 },
          { dish_id: 'butter-garlic-naan', qty: 2 },
        ],
      },
      output: {
        total_inr: preview.bill.total,
        eta_min: preview.etaMinutes,
        expires_in_sec: Math.round(SEED_PREVIEW_TTL_MS / 1000),
      },
    },
    {
      id: 'seed-call-4',
      name: 'offers.apply',
      label: 'Apply best offer',
      status: 'success',
      durationMs: 240,
      input: {
        restaurant: 'dakshin-spice',
        item_total_inr: preview.bill.itemTotal,
      },
      output: preview.bill.freeDelivery
        ? { applied: 'FREE_DELIVERY', saved_inr: 39 }
        : { applied: null },
    },
  ]

  const discoveryText =
    discovery.blocked.length > 0
      ? 'Here are the spicy veg plates that reach you within 30 minutes for under ₹300. One more caught my eye, but your profile blocked it — details below.'
      : 'Here are three spicy veg plates that reach you within 30 minutes for under ₹300.'

  const messages: ChatMessage[] = [
    {
      id: 'seed-message-1',
      role: 'assistant',
      status: 'complete',
      parts: [
        {
          type: 'text',
          text: `Namaste, ${greetName}. I'm Twiggy — tell me what you're craving, your budget and how soon you're hungry, and I'll find the right plate near you.`,
        },
      ],
    },
    {
      id: 'seed-message-2',
      role: 'user',
      status: 'complete',
      parts: [{ type: 'text', text: 'Spicy veg under ₹300 in 30 min' }],
    },
    {
      id: 'seed-message-3',
      role: 'assistant',
      status: 'complete',
      parts: [
        { type: 'tool_calls', calls: seedCallsOne },
        { type: 'text', text: discoveryText },
        { type: 'dishes', dishes: discovery.dishes },
        ...discovery.blocked.map(
          (item): MessagePart =>
            ({ type: 'blocked', dish: item.dish, reason: item.reason })
        ),
      ],
    },
    {
      id: 'seed-message-4',
      role: 'user',
      status: 'complete',
      parts: [
        {
          type: 'text',
          text: 'Paneer tikka masala, dal makhani and 2 garlic naan — order it',
        },
      ],
    },
    {
      id: 'seed-message-5',
      role: 'assistant',
      status: 'complete',
      parts: [
        { type: 'tool_calls', calls: seedCallsTwo },
        {
          type: 'text',
          text: "Done — that's a preview from Dakshin Spice for you. Prices are held for 8 minutes. Confirm it and the kitchen starts cooking.",
        },
        { type: 'order_preview', previewId: preview.id },
      ],
    },
  ]

  return {
    messages,
    previews: { [preview.id]: preview },
    cart: preview.items.map((item) => ({ dishId: item.dish.id, qty: item.qty })),
    suggestions: [
      'Biryani feast for 6 under ₹2500',
      'Add Chettinad Pepper Chicken to my cart',
      'Is Dakshin Spice open right now?',
      'Preview my cart',
    ],
  }
}

/* -------------------------------------------------------------------------- */
/*  Mock agent planner                                                         */
/* -------------------------------------------------------------------------- */

function planned(
  name: string,
  label: string,
  durationMs: number,
  input: Record<string, unknown>,
  output?: Record<string, unknown>
): PlannedToolCall {
  return { name, label, durationMs, input, output }
}

const FALLBACK_TEXT =
  "I'm best with cravings, budgets and time limits — try “spicy veg under ₹300” and I'll take it from there."

export function planAgentTurn(
  rawInput: string,
  ctx: AgentTurnContext
): AgentPlan {
  const prompt = rawInput.trim()
  const text = prompt.toLowerCase()
  const { profile, cart } = ctx
  const city = profile.city

  /* Connection failure ---------------------------------------------------- */
  if (
    !ctx.recovered &&
    /(error|fail|timeout|timed out|offline|network|broke)/.test(text)
  ) {
    return {
      thinkingMs: 520,
      tools: [
        {
          name: 'menu.search',
          label: 'Search menus',
          durationMs: 900,
          input: { query: prompt.slice(0, 64), city, max_eta_min: 30 },
          error:
            'kitchen_network_timeout: no response from the menu service after 8s',
        },
      ],
      text: '',
      error: {
        message:
          "I couldn't reach the kitchens just now. Nothing was ordered and your cart is untouched.",
        retryPrompt: prompt,
      },
      suggestions: [...SUGGESTION_CHIPS],
    }
  }

  /* Other open kitchens --------------------------------------------------- */
  if (/(open kitchen|open kitchens|other kitchens|somewhere else)/.test(text)) {
    const dishIds = [
      'chettinad-pepper-chicken',
      'veg-dum-biryani',
      'jain-rajwadi-thali',
    ]
    const { blocked } = splitDishesForProfile(dishIds, profile)
    return {
      thinkingMs: 480,
      tools: [
        planned(
          'taste_profile.read',
          'Read taste profile',
          170,
          { city },
          { diet: profile.diet, allergens: profile.allergens }
        ),
        planned(
          'menu.search',
          'Search open kitchens',
          560,
          { open_now: true, city },
          {
            open_kitchens: 2,
            matches: dishIds.length,
            blocked_by_profile: blocked.length,
          }
        ),
      ],
      text: "Two other kitchens near you are still taking orders. Here's what I'd pick from each — anything that clashes with your profile is flagged below.",
      dishIds,
      suggestions: [
        'Biryani feast for 6 under ₹2500',
        'Preview my cart',
        'Jain dinner in Bengaluru',
      ],
    }
  }

  /* Closed kitchen -------------------------------------------------------- */
  if (
    /(closed|open now|open right now|are you open|opening|closing|hours|midnight|late night|shut)/.test(
      text
    )
  ) {
    return {
      thinkingMs: 520,
      tools: [
        planned(
          'restaurant.check_hours',
          'Check kitchen hours',
          420,
          { restaurant: 'dakshin-spice', city },
          { is_open: false, opens_at: '11:00 AM', closes_at: '11:30 PM' }
        ),
        planned(
          'menu.search',
          'Find open alternatives',
          540,
          { open_now: true, city, max_eta_min: 35 },
          { open_kitchens: 2, names: ['Biryani Junction', 'Shree Thali House'] }
        ),
      ],
      text: 'Dakshin Spice is closed right now — it opens at 11:00 AM. Two other kitchens near you are still taking orders in the meantime.',
      closed: {
        restaurantId: 'dakshin-spice',
        opensAt: '11:00 AM',
        message: 'The menu stays browsable. Ordering resumes when the kitchen does.',
      },
      suggestions: [
        'Show open kitchens',
        'Preview my cart',
        'Spicy veg under ₹300 in 30 min',
      ],
    }
  }

  /* Add a dish to the cart ------------------------------------------------ */
  const addMatch = prompt.match(
    /^(?:please\s+)?add\s+(.+?)\s+to\s+(?:my\s+|the\s+)?cart\b/i
  )
  if (addMatch) {
    const query = addMatch[1]
    const dish = findDishByName(query)

    if (!dish) {
      return {
        thinkingMs: 460,
        tools: [
          planned(
            'menu.search',
            'Search menus',
            480,
            { query, city },
            { matches: 0 }
          ),
        ],
        text: `I couldn't find “${query}” on the menus near you. Try the exact dish name, or ask me for ideas.`,
        suggestions: [...SUGGESTION_CHIPS],
      }
    }

    const restaurant = getRestaurant(dish.restaurantId)
    const reason = getBlockedReason(dish, profile)

    if (reason) {
      return {
        thinkingMs: 460,
        tools: [
          planned(
            'profile.check_dish',
            'Check dish against profile',
            240,
            { dish_id: dish.id, city },
            { allowed: false, rule: reason.kind }
          ),
        ],
        text: `I can't add ${dish.name} — ${reason.reason}`,
        dishIds: [dish.id],
        suggestions: [
          'Spicy veg under ₹300 in 30 min',
          'Preview my cart',
          'Biryani feast for 6 under ₹2500',
        ],
      }
    }

    const currentRestaurantId =
      cart.length > 0 ? getDish(cart[0].dishId).restaurantId : null
    const totalAfter =
      currentRestaurantId === dish.restaurantId
        ? cart.reduce((sum, item) => sum + item.qty, 0) + 1
        : 1

    return {
      thinkingMs: 460,
      tools: [
        planned(
          'cart.add_item',
          'Add to cart',
          460,
          { dish_id: dish.id, qty: 1, restaurant: restaurant.name },
          { added: dish.name, cart_items: totalAfter, total_inr: dish.price }
        ),
      ],
      text: `Added ${dish.name} from ${restaurant.name} to your cart.`,
      addToCart: { dishId: dish.id, qty: 1 },
      suggestions: [
        'Preview my cart',
        'Spicy veg under ₹300 in 30 min',
        'Biryani feast for 6 under ₹2500',
      ],
    }
  }

  /* Preview from the live cart -------------------------------------------- */
  if (
    /(preview|checkout|check out|review (my|the) cart|my cart|place (the |my )?order|order (it|this|that|my cart|what)|proceed|ready to order)/.test(
      text
    )
  ) {
    if (cart.length === 0) {
      return {
        thinkingMs: 440,
        tools: [
          planned(
            'cart.read',
            'Read cart',
            280,
            { city },
            { items: 0, restaurants: [] }
          ),
        ],
        text: "Your cart is empty right now. Tell me what you're craving — or start with one of the ideas below.",
        suggestions: [...SUGGESTION_CHIPS],
      }
    }

    const firstDish = getDish(cart[0].dishId)
    const restaurant = getRestaurant(firstDish.restaurantId)
    const singleRestaurant = cart.filter(
      (item) => getDish(item.dishId).restaurantId === restaurant.id
    )
    const lines = buildLineItems(singleRestaurant)
    const bill = billForOrderItems(lines)
    const itemCount = singleRestaurant.reduce((sum, item) => sum + item.qty, 0)

    return {
      thinkingMs: 500,
      tools: [
        planned(
          'cart.read',
          'Read cart',
          250,
          { city },
          { items: itemCount, restaurant: restaurant.name }
        ),
        planned(
          'cart.build_preview',
          'Build order preview',
          640,
          {
            restaurant: restaurant.name,
            lines: singleRestaurant.map((item) => ({
              dish_id: item.dishId,
              qty: item.qty,
            })),
          },
          {
            total_inr: bill.total,
            eta_min: restaurant.etaMinutes,
            expires_in_sec: Math.round(PREVIEW_TTL_MS / 1000),
          }
        ),
      ],
      text: `Here's your preview from ${restaurant.name}. Prices are locked for ${Math.round(PREVIEW_TTL_MS / 1000)} seconds — confirm it and I'll send it to the kitchen.`,
      previewFromCart: true,
      suggestions: [
        'Spicy veg under ₹300 in 30 min',
        'Biryani feast for 6 under ₹2500',
        'Jain dinner in Bengaluru',
      ],
    }
  }

  /* Feast for six --------------------------------------------------------- */
  if (
    /(feast|party|for 6\b|for six|2500|large order|big order|family|group)/.test(
      text
    )
  ) {
    let restaurantId = 'biryani-junction'
    let rawItems: { dishId: string; qty: number }[]
    let feastText: string

    if (profile.diet === 'nonveg') {
      restaurantId = 'biryani-junction'
      rawItems = [
        { dishId: 'hyderabadi-chicken-biryani', qty: 3 },
        { dishId: 'veg-dum-biryani', qty: 2 },
        { dishId: 'gulab-jamun', qty: 6 },
      ]
      feastText =
        'Feast built: three Hyderabadi chicken biryanis, two veg dum biryanis and six gulab jamuns from Biryani Junction — comfortably enough for six.'
    } else if (profile.diet === 'jain') {
      restaurantId = 'shree-thali-house'
      rawItems = [{ dishId: 'jain-rajwadi-thali', qty: 7 }]
      feastText =
        'Feast built: seven Jain Rajwadi thalis from Shree Thali House — plenty for six people, with no onion or garlic anywhere.'
    } else {
      restaurantId = 'biryani-junction'
      rawItems = [
        { dishId: 'veg-dum-biryani', qty: 6 },
        { dishId: 'gulab-jamun', qty: 6 },
      ]
      feastText =
        'Feast built: six veg dum biryanis and six gulab jamuns from Biryani Junction — enough for six without a drop of meat.'
    }

    const restaurant = getRestaurant(restaurantId)
    const valid = rawItems.filter(
      (item) => getBlockedReason(getDish(item.dishId), profile) === null
    )
    const skipped = rawItems.length - valid.length

    if (valid.length === 0) {
      return {
        thinkingMs: 560,
        tools: [
          planned(
            'taste_profile.read',
            'Read taste profile',
            170,
            { city },
            { diet: profile.diet, allergens: profile.allergens, party_size: 6 }
          ),
          planned(
            'menu.compose_feast',
            'Compose feast',
            680,
            { serves: 6, diet: profile.diet, city },
            { matches: 0, reason: 'every option clashes with the profile' }
          ),
        ],
        text: "I couldn't build a feast that fits your profile — every dish in the usual spread clashes with it. Try a smaller order, or update your profile if something has changed.",
        suggestions: [...SUGGESTION_CHIPS],
      }
    }

    const validItems = buildLineItems(valid)
    const validBill = billForOrderItems(validItems)

    return {
      thinkingMs: 600,
      tools: [
        planned(
          'taste_profile.read',
          'Read taste profile',
          170,
          { city },
          { diet: profile.diet, allergens: profile.allergens, party_size: 6 }
        ),
        planned(
          'menu.compose_feast',
          'Compose feast',
          700,
          { restaurant: restaurant.name, serves: 6, diet: profile.diet },
          {
            restaurant: restaurant.name,
            lines: valid.length,
            skipped_for_profile: skipped,
          }
        ),
        planned(
          'cart.build_preview',
          'Build order preview',
          560,
          {
            restaurant: restaurant.name,
            lines: valid.map((item) => ({ dish_id: item.dishId, qty: item.qty })),
          },
          {
            estimated_total_inr: validBill.total,
            eta_min: restaurant.etaMinutes,
            expires_in_sec: Math.round(PREVIEW_TTL_MS / 1000),
          }
        ),
      ],
      text:
        feastText +
        (skipped > 0
          ? ' I left out a dish that clashes with your profile.'
          : ''),
      previewItems: valid,
      suggestions: [
        'Preview my cart',
        'Jain dinner in Bengaluru',
        'Spicy veg under ₹300 in 30 min',
      ],
    }
  }

  /* Jain picks ------------------------------------------------------------ */
  if (text.includes('jain')) {
    const dishIds = ['jain-rajwadi-thali', 'mirchi-ka-salan']
    const { blocked } = splitDishesForProfile(dishIds, profile)
    return {
      thinkingMs: 500,
      tools: [
        planned(
          'taste_profile.read',
          'Read taste profile',
          170,
          { city },
          { diet: profile.diet, allergens: profile.allergens }
        ),
        planned(
          'menu.search',
          'Search Jain menus',
          600,
          { query: 'jain', jain_only: true, city },
          {
            matches: 1,
            blocked_by_profile: blocked.length,
            note: 'no onion, garlic or root vegetables',
          }
        ),
      ],
      text: 'Shree Thali House makes a proper Jain thali — no onion, no garlic, no root vegetables. I also checked the spicier plates; anything that clashes with your profile is flagged below.',
      dishIds,
      suggestions: [
        'Add Jain Rajwadi Thali to my cart',
        'Preview my cart',
        'Spicy veg under ₹300 in 30 min',
      ],
    }
  }

  /* Spicy veg under ₹300 -------------------------------------------------- */
  if (/(spicy|under ₹?\s?\d+|30 min|quick|fast|budget)/.test(text)) {
    const dishIds = [
      'paneer-tikka-masala',
      'veg-dum-biryani',
      'mirchi-ka-salan',
    ]
    const { blocked } = splitDishesForProfile(dishIds, profile)
    return {
      thinkingMs: 520,
      tools: [
        planned(
          'taste_profile.read',
          'Read taste profile',
          180,
          { city },
          {
            diet: profile.diet,
            allergens: profile.allergens,
            budget_inr: 300,
            max_eta_min: 30,
          }
        ),
        planned(
          'menu.search',
          'Search menus',
          640,
          {
            query: 'spicy veg',
            max_price_inr: 300,
            max_eta_min: 30,
            city,
          },
          {
            matches: dishIds.length,
            blocked_by_profile: blocked.length,
          }
        ),
      ],
      text: 'Here are the spicy veg plates under ₹300 that can reach you within 30 minutes. Anything that clashes with your profile is flagged below.',
      dishIds,
      suggestions: [
        'Add Paneer Tikka Masala to my cart',
        'Jain dinner in Bengaluru',
        'Preview my cart',
      ],
    }
  }

  /* Biryani --------------------------------------------------------------- */
  if (text.includes('biryani')) {
    const dishIds = [
      'hyderabadi-chicken-biryani',
      'veg-dum-biryani',
      'mirchi-ka-salan',
    ]
    const { blocked } = splitDishesForProfile(dishIds, profile)
    return {
      thinkingMs: 520,
      tools: [
        planned(
          'taste_profile.read',
          'Read taste profile',
          180,
          { city },
          { diet: profile.diet, allergens: profile.allergens }
        ),
        planned(
          'menu.search',
          'Search biryani menus',
          620,
          { query: 'biryani', city },
          { matches: dishIds.length, blocked_by_profile: blocked.length }
        ),
      ],
      text: "Biryani Junction does a proper dum biryani. Here's what I'd order tonight — anything that clashes with your profile is flagged below.",
      dishIds,
      suggestions: [
        'Biryani feast for 6 under ₹2500',
        'Add Hyderabadi Chicken Biryani to my cart',
        'Preview my cart',
      ],
    }
  }

  /* Fallback -------------------------------------------------------------- */
  return {
    thinkingMs: 480,
    tools: [
      planned(
        'menu.search',
        'Search menus',
        480,
        { query: prompt.slice(0, 80), city },
        { matches: 0, hint: 'ask for a craving, a budget or an ETA' }
      ),
    ],
    text: FALLBACK_TEXT,
    suggestions: [...SUGGESTION_CHIPS],
  }
}
