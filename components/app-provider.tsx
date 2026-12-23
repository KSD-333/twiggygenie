'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { DEFAULT_MCP_SCOPES } from '@/lib/constants'
import {
  ALLERGEN_OPTIONS,
  BUDGET_PRESETS,
  CITIES,
  DIET_OPTIONS,
  mapCartDtoToLines,
  mapDishToUi,
  mapOrderDtoToUi,
  mapPreviewDtoToUi,
  STARTER_CHIPS,
  STATE_CHIPS,
} from '@/lib/dto-mappers'
import { buildBill } from '@/lib/pricing'
import type { CartDto } from '@/lib/services/cart-service'
import type { SearchRestaurantsResponse } from '@/lib/services/catalog-service'
import type { OrderDto, OrderPreviewDto } from '@/lib/services/order-service'
import type {
  AllergenOption,
  Bill,
  CartConflict,
  CartItem,
  CartLine,
  ChatMessage,
  City,
  DietOption,
  Dish,
  McpToken,
  MessagePart,
  Order,
  OrderPreview,
  ToolCall,
  UserProfile,
} from '@/lib/types'
import type { GenieStreamEvent } from '@/lib/agent/genie-agent'

type TokenBusy = 'idle' | 'generating' | 'revoking'
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface StateChip {
  label: string
  prompt: string
}

const EMPTY_PROFILE: UserProfile = {
  name: 'Guest',
  email: '',
  address: '',
  city: 'Bengaluru',
  diet: 'veg',
  allergens: [],
  defaultBudget: 500,
}

export interface AppContextValue {
  authStatus: AuthStatus
  refreshSession: () => Promise<void>
  logout: () => Promise<void>

  cities: City[]
  dietOptions: DietOption[]
  allergenOptions: AllergenOption[]
  budgetPresets: number[]
  starterChips: string[]
  stateChips: StateChip[]

  profile: UserProfile
  updateProfile: (next: UserProfile) => void

  token: McpToken | null
  tokenSecret: string | null
  tokenBusy: TokenBusy
  tokenScopes: string[]
  generateToken: () => Promise<void>
  revokeToken: () => Promise<void>
  dismissTokenSecret: () => void

  cart: CartLine[]
  cartCount: number
  cartBill: Bill
  cartConflict: CartConflict | null
  addToCart: (dish: Dish, qty?: number) => void
  setQty: (dishId: string, qty: number) => void
  removeFromCart: (dishId: string) => void
  clearCart: () => void
  replaceCart: (items: CartItem[]) => void
  resolveCartConflict: (accept: boolean) => void

  orders: Order[]
  activeOrders: Order[]
  activeOrder: Order | null
  confirmPreview: (preview: OrderPreview, acknowledged?: boolean) => Promise<void>
  cancelPreview: (previewId: string) => void
  expirePreview: (previewId: string) => void
  cancelOrder: (orderId: string, reason?: string) => Promise<void>
  reorder: (order: Order) => void

  messages: ChatMessage[]
  previews: Record<string, OrderPreview>
  suggestions: string[]
  isStreaming: boolean
  sendMessage: (text: string) => void
  startNewChat: () => void
}

const AppContext = createContext<AppContextValue | undefined>(undefined)

const CHAT_STORAGE_KEY = 'twiggy_genie_chat_state'
const CHAT_IDLE_TTL_MS = 30 * 60 * 1000 // 30 minutes idle -> fresh chat

interface PersistedChatState {
  email: string
  messages: ChatMessage[]
  previews: Record<string, OrderPreview>
  suggestions: string[]
  updatedAt: number
}

function readPersistedChat(email: string): PersistedChatState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistedChatState
    if (
      parsed.email !== email ||
      !Array.isArray(parsed.messages) ||
      parsed.messages.length === 0 ||
      typeof parsed.updatedAt !== 'number' ||
      Date.now() - parsed.updatedAt > CHAT_IDLE_TTL_MS
    ) {
      window.sessionStorage.removeItem(CHAT_STORAGE_KEY)
      return null
    }
    return {
      ...parsed,
      messages: parsed.messages.map((m) => ({
        ...m,
        status: 'complete',
        parts: m.parts.map((p) =>
          p.type === 'text' && p.streaming ? { ...p, streaming: false } : p
        ),
      })),
    }
  } catch {
    return null
  }
}

function writePersistedChat(state: PersistedChatState): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota errors
  }
}

function clearPersistedChat(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(CHAT_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}

let idCounter = 0
function nextId(prefix: string): string {
  idCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`
}

function buildGreetingMessage(name: string): ChatMessage {
  const first = name.trim().split(/\s+/)[0] || 'there'
  return {
    id: nextId('assistant'),
    role: 'assistant',
    status: 'complete',
    parts: [
      {
        type: 'text',
        text: `Namaste, ${first}. I'm Twiggy Genie — tell me what you're craving, your budget and how soon you're hungry, and I'll check live menus against your diet and allergens.`,
      },
    ],
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading')
  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE)

  const [token, setToken] = useState<McpToken | null>(null)
  const [tokenSecret, setTokenSecret] = useState<string | null>(null)
  const [tokenBusy, setTokenBusy] = useState<TokenBusy>('idle')

  const [cartLines, setCartLines] = useState<CartLine[]>([])
  const [cartBill, setCartBill] = useState<Bill>(buildBill([]))
  const [cartConflict, setCartConflict] = useState<CartConflict | null>(null)

  const [orders, setOrders] = useState<Order[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [previews, setPreviews] = useState<Record<string, OrderPreview>>({})
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [isStreaming, setIsStreaming] = useState(false)

  const messagesRef = useRef(messages)
  const streamingRef = useRef(false)
  const runRef = useRef(0)
  const confirmingRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  const applyCartDto = useCallback((dto: CartDto) => {
    setCartLines(mapCartDtoToLines(dto))
    setCartBill(dto.bill)
  }, [])

  const supersedePendingPreviews = useCallback(() => {
    setPreviews((previous) => {
      let changed = false
      const next: Record<string, OrderPreview> = {}
      for (const [id, preview] of Object.entries(previous)) {
        if (preview.status === 'pending') {
          changed = true
          next[id] = { ...preview, status: 'superseded' }
        } else {
          next[id] = preview
        }
      }
      return changed ? next : previous
    })
  }, [])

  const refreshCartAndOrders = useCallback(async () => {
    const [cartRes, ordersRes] = await Promise.all([
      fetch('/api/cart', { cache: 'no-store' }),
      fetch('/api/orders', { cache: 'no-store' }),
    ])
    if (cartRes.ok) {
      const cartData = (await cartRes.json()) as CartDto
      applyCartDto(cartData)
    }
    if (ordersRes.ok) {
      const ordersData = (await ordersRes.json()) as { orders: OrderDto[] }
      setOrders(ordersData.orders.map(mapOrderDtoToUi))
    }
  }, [applyCartDto])

  const refreshSession = useCallback(async () => {
    try {
      const meRes = await fetch('/api/auth/me', { cache: 'no-store' })
      if (!meRes.ok) {
        setAuthStatus('unauthenticated')
        setProfile(EMPTY_PROFILE)
        setToken(null)
        setCartLines([])
        setCartBill(buildBill([]))
        setOrders([])
        return
      }

      const meData = (await meRes.json()) as {
        user: {
          name: string
          email: string
          address: string
          city: City
          diet: UserProfile['diet']
          allergens: UserProfile['allergens']
          defaultBudget: number
        }
      }

      const loadedProfile: UserProfile = {
        name: meData.user.name,
        email: meData.user.email,
        address: meData.user.address,
        city: meData.user.city,
        diet: meData.user.diet,
        allergens: meData.user.allergens,
        defaultBudget: meData.user.defaultBudget,
      }

      setProfile(loadedProfile)
      setAuthStatus('authenticated')
      setMessages((prev) => {
        if (prev.length > 0) return prev
        const restored = readPersistedChat(loadedProfile.email)
        if (restored) {
          setPreviews(restored.previews ?? {})
          setSuggestions(
            restored.suggestions?.length > 0
              ? restored.suggestions
              : STARTER_CHIPS.slice(0, 3)
          )
          return restored.messages
        }
        setSuggestions(STARTER_CHIPS.slice(0, 3))
        return [buildGreetingMessage(loadedProfile.name)]
      })

      const [cartRes, ordersRes, tokensRes] = await Promise.all([
        fetch('/api/cart', { cache: 'no-store' }),
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/tokens', { cache: 'no-store' }),
      ])

      if (cartRes.ok) {
        applyCartDto((await cartRes.json()) as CartDto)
      }
      if (ordersRes.ok) {
        const ordersData = (await ordersRes.json()) as { orders: OrderDto[] }
        setOrders(ordersData.orders.map(mapOrderDtoToUi))
      }
      if (tokensRes.ok) {
        const tokenData = (await tokensRes.json()) as { tokens: McpToken[] }
        setToken(tokenData.tokens[0] ?? null)
      }
    } catch {
      setAuthStatus('unauthenticated')
    }
  }, [applyCartDto])

  useEffect(() => {
    void refreshSession()
  }, [refreshSession])

  // Persist active chat in sessionStorage so navigating /chat <-> /orders <-> /profile
  // (or refreshing) keeps the conversation intact, while closing the tab/window or
  // leaving it idle for 30 minutes automatically starts a fresh chat.
  useEffect(() => {
    if (authStatus !== 'authenticated' || !profile.email) return
    if (messages.length === 0) return
    writePersistedChat({
      email: profile.email,
      messages,
      previews,
      suggestions,
      updatedAt: Date.now(),
    })
  }, [authStatus, profile.email, messages, previews, suggestions])

  // Poll live order status every 15s while there are active orders (serverless timestamp-derived status).
  const activeOrders = useMemo(
    () =>
      orders.filter(
        (order) => order.status !== 'DELIVERED' && order.status !== 'CANCELLED'
      ),
    [orders]
  )
  const activeOrder = activeOrders[0] ?? null
  const hasActiveOrders = activeOrders.length > 0

  useEffect(() => {
    if (authStatus !== 'authenticated' || !hasActiveOrders) return
    const timer = setInterval(() => {
      void fetch('/api/orders', { cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) return
          const data = (await res.json()) as { orders: OrderDto[] }
          setOrders(data.orders.map(mapOrderDtoToUi))
        })
        .catch(() => {})
    }, 15_000)
    return () => clearInterval(timer)
  }, [authStatus, hasActiveOrders])

  const cartCount = useMemo(
    () => cartLines.reduce((sum, line) => sum + line.qty, 0),
    [cartLines]
  )

  /* ---------------------------------------------------------------------- */
  /*  Auth & profile actions                                                 */
  /* ---------------------------------------------------------------------- */

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    clearPersistedChat()
    setAuthStatus('unauthenticated')
    setProfile(EMPTY_PROFILE)
    setToken(null)
    setTokenSecret(null)
    setCartLines([])
    setCartBill(buildBill([]))
    setOrders([])
    setMessages([])
    setPreviews({})
    setSuggestions([])
  }

  function updateProfile(next: UserProfile) {
    setProfile(next)
    void fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: next.name,
        address: next.address,
        city: next.city,
        diet: next.diet,
        allergens: next.allergens,
        defaultBudget: next.defaultBudget,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as {
          profile: {
            name: string
            email: string
            address: string
            city: City
            diet: UserProfile['diet']
            allergens: UserProfile['allergens']
            defaultBudget: number
          }
        }
        setProfile({
          name: data.profile.name,
          email: data.profile.email,
          address: data.profile.address,
          city: data.profile.city,
          diet: data.profile.diet,
          allergens: data.profile.allergens,
          defaultBudget: data.profile.defaultBudget,
        })
        supersedePendingPreviews()
        void refreshCartAndOrders()
      })
      .catch(() => {})
  }

  /* ---------------------------------------------------------------------- */
  /*  MCP token actions                                                      */
  /* ---------------------------------------------------------------------- */

  async function generateToken() {
    if (tokenBusy !== 'idle') return
    setTokenBusy('generating')
    try {
      const res = await fetch('/api/tokens', { method: 'POST' })
      if (!res.ok) return
      const data = (await res.json()) as { token: McpToken; secret: string }
      setToken(data.token)
      setTokenSecret(data.secret)
    } finally {
      setTokenBusy('idle')
    }
  }

  async function revokeToken() {
    if (tokenBusy !== 'idle') return
    setTokenBusy('revoking')
    try {
      const res = await fetch('/api/tokens', { method: 'DELETE' })
      if (res.ok) {
        setToken(null)
        setTokenSecret(null)
      }
    } finally {
      setTokenBusy('idle')
    }
  }

  function dismissTokenSecret() {
    setTokenSecret(null)
  }

  /* ---------------------------------------------------------------------- */
  /*  Cart actions                                                           */
  /* ---------------------------------------------------------------------- */

  function addToCart(dish: Dish, qty = 1) {
    if (streamingRef.current) return
    void fetch('/api/cart/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dish_id: dish.id, quantity: qty }),
    })
      .then(async (res) => {
        const data = (await res.json()) as CartDto & {
          error?: {
            code?: string
            message?: string
            details?: { currentRestaurantName?: string }
          }
        }
        if (res.status === 409 && data.error?.code === 'CONFLICT') {
          setCartConflict({
            dish,
            otherRestaurantName:
              data.error.details?.currentRestaurantName ?? 'another kitchen',
          })
          return
        }
        if (!res.ok) {
          setMessages((prev) => [
            ...prev,
            {
              id: nextId('assistant'),
              role: 'assistant',
              status: 'complete',
              parts: [
                {
                  type: 'text',
                  text:
                    data.error?.message ??
                    `Could not add ${dish.name} to your cart.`,
                },
              ],
            },
          ])
          return
        }
        applyCartDto(data)
        supersedePendingPreviews()
      })
      .catch(() => {})
  }

  function setQty(dishId: string, qty: number) {
    void fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quantity: Math.max(0, qty) }),
    })
      .then(async (res) => {
        if (!res.ok) return
        applyCartDto((await res.json()) as CartDto)
        supersedePendingPreviews()
      })
      .catch(() => {})
  }

  function removeFromCart(dishId: string) {
    setQty(dishId, 0)
  }

  function clearCart() {
    void fetch('/api/cart', { method: 'DELETE' })
      .then(async (res) => {
        if (!res.ok) return
        applyCartDto((await res.json()) as CartDto)
        supersedePendingPreviews()
      })
      .catch(() => {})
  }

  function replaceCart(items: CartItem[]) {
    void (async () => {
      await fetch('/api/cart', { method: 'DELETE' })
      for (const item of items) {
        const res = await fetch('/api/cart/items', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            dish_id: item.dishId,
            quantity: item.qty,
          }),
        })
        if (res.ok) {
          applyCartDto((await res.json()) as CartDto)
        }
      }
      supersedePendingPreviews()
    })()
  }

  function resolveCartConflict(accept: boolean) {
    const conflict = cartConflict
    setCartConflict(null)
    if (!accept || !conflict) return
    void fetch('/api/cart/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dish_id: conflict.dish.id,
        quantity: 1,
        replace_cart: true,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return
        applyCartDto((await res.json()) as CartDto)
        supersedePendingPreviews()
      })
      .catch(() => {})
  }

  /* ---------------------------------------------------------------------- */
  /*  Preview & order actions                                                */
  /* ---------------------------------------------------------------------- */

  function expirePreview(previewId: string) {
    setPreviews((previous) => {
      const preview = previous[previewId]
      if (!preview || preview.status !== 'pending') return previous
      return { ...previous, [previewId]: { ...preview, status: 'expired' } }
    })
  }

  function cancelPreview(previewId: string) {
    setPreviews((previous) => {
      const preview = previous[previewId]
      if (!preview || preview.status !== 'pending') return previous
      return { ...previous, [previewId]: { ...preview, status: 'cancelled' } }
    })
  }

  async function confirmPreview(target: OrderPreview, acknowledged = false) {
    if (target.status !== 'pending') return
    if (confirmingRef.current.has(target.id)) return

    if (Date.now() >= target.expiresAt) {
      expirePreview(target.id)
      return
    }

    confirmingRef.current.add(target.id)
    setPreviews((previous) => {
      const preview = previous[target.id]
      if (!preview) return previous
      return { ...previous, [target.id]: { ...preview, status: 'confirming' } }
    })

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          confirmation_id: target.id,
          acknowledge_high_value: acknowledged,
        }),
      })
      const data = (await res.json()) as OrderDto & {
        error?: { message?: string }
      }

      if (!res.ok) {
        setPreviews((previous) => {
          const preview = previous[target.id]
          if (!preview) return previous
          return {
            ...previous,
            [target.id]: { ...preview, status: 'pending' },
          }
        })
        setMessages((prev) => [
          ...prev,
          {
            id: nextId('assistant'),
            role: 'assistant',
            status: 'complete',
            parts: [
              {
                type: 'text',
                text:
                  data.error?.message ??
                  'Could not place your order. Please rebuild the preview and try again.',
              },
            ],
          },
        ])
        return
      }

      const placedOrder = mapOrderDtoToUi(data)
      setOrders((prev) => [placedOrder, ...prev])
      setPreviews((previous) => {
        const preview = previous[target.id]
        if (!preview) return previous
        return {
          ...previous,
          [target.id]: {
            ...preview,
            status: 'confirmed',
            orderId: placedOrder.id,
          },
        }
      })
      await refreshCartAndOrders()

      setMessages((prev) => [
        ...prev,
        {
          id: nextId('assistant'),
          role: 'assistant',
          status: 'complete',
          parts: [
            {
              type: 'text',
              text: `Order ${placedOrder.id} is placed with ${placedOrder.restaurant.name}. Live progress is pinned above and saved in Orders.`,
            },
          ],
        },
      ])
    } finally {
      confirmingRef.current.delete(target.id)
    }
  }

  async function cancelOrder(orderId: string, reason?: string) {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason }),
    })
    const data = (await res.json()) as OrderDto & {
      error?: { message?: string }
    }
    if (!res.ok) {
      throw new Error(data.error?.message ?? 'Could not cancel this order.')
    }
    const updated = mapOrderDtoToUi(data)
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
  }

  function reorder(order: Order) {
    replaceCart(
      order.items.map((item) => ({ dishId: item.dish.id, qty: item.qty }))
    )
    setCartConflict(null)
  }

  /* ---------------------------------------------------------------------- */
  /*  Streaming chat wired to /api/chat (MCP-backed Genie agent)             */
  /* ---------------------------------------------------------------------- */

  function patchMessage(
    messageId: string,
    updater: (message: ChatMessage) => ChatMessage
  ) {
    setMessages((previous) =>
      previous.map((message) =>
        message.id === messageId ? updater(message) : message
      )
    )
  }

  async function sendMessage(raw: string) {
    const trimmed = raw.trim()
    if (!trimmed || streamingRef.current) return

    streamingRef.current = true
    setIsStreaming(true)
    runRef.current += 1
    const runId = runRef.current
    const isStale = () => runRef.current !== runId

    const history = messagesRef.current
      .map((m) => ({
        role: m.role,
        content: m.parts
          .filter((p): p is Extract<MessagePart, { type: 'text' }> => p.type === 'text')
          .map((p) => p.text)
          .join('')
          .trim(),
      }))
      .filter((m) => m.content.length > 0)
    history.push({ role: 'user', content: trimmed })

    const userMessageId = nextId('user')
    const assistantMessageId = nextId('assistant')

    setSuggestions([])
    setMessages((previous) => [
      ...previous,
      {
        id: userMessageId,
        role: 'user',
        status: 'complete',
        parts: [{ type: 'text', text: trimmed }],
      },
      {
        id: assistantMessageId,
        role: 'assistant',
        status: 'pending',
        parts: [],
      },
    ])

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-24) }),
      })

      if (!response.ok || !response.body) {
        let errorMessage = 'Twiggy Genie could not reply right now.'
        try {
          const errJson = (await response.json()) as {
            error?: { message?: string }
          }
          if (errJson.error?.message) errorMessage = errJson.error.message
        } catch {
          // ignore
        }
        patchMessage(assistantMessageId, (m) => ({
          ...m,
          status: 'complete',
          parts: [
            {
              type: 'error',
              message: errorMessage,
              retryPrompt: trimmed,
            },
          ],
        }))
        return
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done || isStale()) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          const trimmedLine = line.trim()
          if (!trimmedLine) continue
          let event: GenieStreamEvent
          try {
            event = JSON.parse(trimmedLine) as GenieStreamEvent
          } catch {
            continue
          }

          if (event.type === 'tool_start') {
            patchMessage(assistantMessageId, (m) => {
              const newCall: ToolCall = {
                id: event.id,
                name: event.name,
                label: event.label,
                status: 'running',
                durationMs: null,
                input: event.input,
              }
              const parts = [...m.parts]
              const tcIdx = parts.findIndex((p) => p.type === 'tool_calls')
              if (tcIdx === -1) {
                parts.push({ type: 'tool_calls', calls: [newCall] })
              } else {
                const existing = parts[tcIdx] as Extract<
                  MessagePart,
                  { type: 'tool_calls' }
                >
                parts[tcIdx] = {
                  ...existing,
                  calls: [...existing.calls, newCall],
                }
              }
              return { ...m, status: 'streaming', parts }
            })
          } else if (event.type === 'tool_end') {
            patchMessage(assistantMessageId, (m) => ({
              ...m,
              status: 'streaming',
              parts: m.parts.map((p) =>
                p.type === 'tool_calls'
                  ? {
                      ...p,
                      calls: p.calls.map((c) =>
                        c.id === event.id
                          ? {
                              ...c,
                              status: event.status,
                              durationMs: event.durationMs,
                              output: event.output,
                              error: event.error,
                            }
                          : c
                      ),
                    }
                  : p
              ),
            }))
          } else if (event.type === 'text_delta') {
            patchMessage(assistantMessageId, (m) => {
              const parts = [...m.parts]
              const last = parts[parts.length - 1]
              if (last && last.type === 'text') {
                parts[parts.length - 1] = {
                  ...last,
                  text: last.text + event.delta,
                  streaming: true,
                }
              } else {
                parts.push({ type: 'text', text: event.delta, streaming: true })
              }
              return { ...m, status: 'streaming', parts }
            })
          } else if (event.type === 'cart_updated') {
            applyCartDto(event.cart)
          } else if (event.type === 'search_results') {
            const dishes: Dish[] = event.result.restaurants
              .flatMap((r) =>
                r.sampleDishes.slice(0, 1).map((d) =>
                  mapDishToUi({
                    id: d.id,
                    name: d.name,
                    restaurantId: r.id,
                    restaurantName: r.name,
                    price: d.price,
                    vegType: d.vegType,
                    jainFriendly: d.jainFriendly,
                    spiceLevel: d.spiceLevel,
                    allergens: d.allergens,
                    etaMinutes: d.etaMinutes,
                    rating: d.rating,
                  })
                )
              )
              .slice(0, 6)

            if (dishes.length > 0) {
              patchMessage(assistantMessageId, (m) => {
                const withoutOld = m.parts.filter((p) => p.type !== 'dishes')
                return {
                  ...m,
                  parts: [...withoutOld, { type: 'dishes', dishes }],
                }
              })
            }
          } else if (event.type === 'menu_results') {
            const safeMenuDishes = event.result.dishes.filter(
              (d) => d.safeForUser
            )
            const source =
              safeMenuDishes.length > 0 ? safeMenuDishes : event.result.dishes
            const dishes: Dish[] = source.slice(0, 6).map((d) =>
              mapDishToUi({
                id: d.id,
                name: d.name,
                restaurantId: event.result.restaurant.id,
                restaurantName: event.result.restaurant.name,
                price: d.price,
                vegType: d.vegType,
                jainFriendly: d.jainFriendly,
                spiceLevel: d.spiceLevel,
                allergens: d.allergens,
                etaMinutes: d.etaMinutes,
                rating: d.rating,
              })
            )

            if (dishes.length > 0) {
              patchMessage(assistantMessageId, (m) => {
                // Replace any earlier search_results cards so the user always sees
                // the exact filtered menu dishes the assistant is describing.
                const withoutOld = m.parts.filter((p) => p.type !== 'dishes')
                return {
                  ...m,
                  parts: [...withoutOld, { type: 'dishes', dishes }],
                }
              })
            }
          } else if (event.type === 'order_preview') {
            const uiPreview = mapPreviewDtoToUi(event.preview)
            setPreviews((prev) => {
              const next: Record<string, OrderPreview> = {}
              for (const [id, existing] of Object.entries(prev)) {
                next[id] =
                  existing.status === 'pending'
                    ? { ...existing, status: 'superseded' }
                    : existing
              }
              next[uiPreview.id] = uiPreview
              return next
            })
            patchMessage(assistantMessageId, (m) => ({
              ...m,
              parts: [
                ...m.parts,
                { type: 'order_preview', previewId: uiPreview.id },
              ],
            }))
          } else if (event.type === 'order_placed') {
            const placedOrder = mapOrderDtoToUi(event.order)
            setOrders((prev) => [
              placedOrder,
              ...prev.filter((o) => o.id !== placedOrder.id),
            ])
            supersedePendingPreviews()
            void refreshCartAndOrders()
          } else if (event.type === 'suggestions') {
            setSuggestions(event.suggestions)
          } else if (event.type === 'error') {
            patchMessage(assistantMessageId, (m) => ({
              ...m,
              parts: [
                ...m.parts,
                { type: 'error', message: event.message, retryPrompt: trimmed },
              ],
            }))
          }
        }
      }

      if (!isStale()) {
        patchMessage(assistantMessageId, (m) => ({
          ...m,
          status: 'complete',
          parts: m.parts.map((p) =>
            p.type === 'text' ? { ...p, streaming: false } : p
          ),
        }))
      }
    } catch {
      if (!isStale()) {
        patchMessage(assistantMessageId, (m) => ({
          ...m,
          status: 'complete',
          parts: [
            ...m.parts,
            {
              type: 'error',
              message: 'Connection interrupted. Please try again.',
              retryPrompt: trimmed,
            },
          ],
        }))
      }
    } finally {
      if (!isStale()) {
        streamingRef.current = false
        setIsStreaming(false)
      }
    }
  }

  function startNewChat() {
    runRef.current += 1
    streamingRef.current = false
    setIsStreaming(false)
    confirmingRef.current.clear()
    clearPersistedChat()
    setPreviews({})
    setMessages([])
    setSuggestions([])
  }

  const value: AppContextValue = {
    authStatus,
    refreshSession,
    logout,

    cities: CITIES,
    dietOptions: DIET_OPTIONS,
    allergenOptions: ALLERGEN_OPTIONS,
    budgetPresets: BUDGET_PRESETS,
    starterChips: STARTER_CHIPS,
    stateChips: STATE_CHIPS,

    profile,
    updateProfile,

    token,
    tokenSecret,
    tokenBusy,
    tokenScopes: [...DEFAULT_MCP_SCOPES],
    generateToken,
    revokeToken,
    dismissTokenSecret,

    cart: cartLines,
    cartCount,
    cartBill,
    cartConflict,
    addToCart,
    setQty,
    removeFromCart,
    clearCart,
    replaceCart,
    resolveCartConflict,

    orders,
    activeOrders,
    activeOrder,
    confirmPreview,
    cancelPreview,
    expirePreview,
    cancelOrder,
    reorder,

    messages,
    previews,
    suggestions,
    isStreaming,
    sendMessage,
    startNewChat,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useApp must be used inside AppProvider')
  }
  return context
}
