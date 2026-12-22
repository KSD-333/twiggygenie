export type City =
  | 'Bengaluru'
  | 'Mumbai'
  | 'Delhi'
  | 'Hyderabad'
  | 'Chennai'
  | 'Pune'

export type DietPreference = 'veg' | 'jain' | 'eggetarian' | 'nonveg'

export type Allergen =
  | 'peanut'
  | 'tree_nut'
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'egg'
  | 'shellfish'

export type DietClass = 'veg' | 'egg' | 'nonveg'

export type SpiceLevel = 1 | 2 | 3 | 4 | 5

export interface DeliveryAddress {
  line1: string
  city: City
}

export interface UserProfile {
  name: string
  email: string
  address: string
  city: City
  diet: DietPreference
  allergens: Allergen[]
  defaultBudget: number
}

export interface DietOption {
  value: DietPreference
  label: string
  description: string
  mark: DietClass
}

export interface AllergenOption {
  value: Allergen
  label: string
}

export interface McpToken {
  id: string
  prefix: string
  lastFour: string
  createdAt: string
  lastUsedAt: string | null
  scopes: string[]
}

export interface Restaurant {
  id: string
  name: string
  cuisine: string
  rating: number
  distanceKm: number
  etaMinutes: number
  opensAt: string
  closesAt: string
  priceForTwo: number
}

export interface Dish {
  id: string
  name: string
  description: string
  restaurantId: string
  restaurantName: string
  price: number
  imageUrl: string
  diet: DietClass
  jain: boolean
  spiceLevel: SpiceLevel
  allergens: Allergen[]
  etaMinutes: number
  rating: number
}

export interface CartItem {
  dishId: string
  qty: number
}

export interface CartLine {
  dish: Dish
  restaurant: Restaurant
  qty: number
  lineTotal: number
}

export interface Bill {
  itemTotal: number
  gst: number
  deliveryFee: number
  platformFee: number
  total: number
  freeDelivery: boolean
}

export interface OrderLineItem {
  dish: Dish
  qty: number
  lineTotal: number
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'

export type OrderState = OrderStatus | 'CANCELLED'

export interface OrderEvent {
  status: OrderStatus
  at: string | null
}

export interface Order {
  id: string
  restaurant: Restaurant
  items: OrderLineItem[]
  bill: Bill
  address: DeliveryAddress
  placedAt: string
  etaMinutes: number
  status: OrderState
  timeline: OrderEvent[]
  note?: string
  largeOrderConfirmed: boolean
}

export type PreviewStatus =
  | 'pending'
  | 'confirming'
  | 'confirmed'
  | 'cancelled'
  | 'expired'
  | 'superseded'

export interface OrderPreview {
  id: string
  restaurant: Restaurant
  items: OrderLineItem[]
  bill: Bill
  address: DeliveryAddress
  etaMinutes: number
  createdAt: number
  expiresAt: number
  ttlMs: number
  status: PreviewStatus
  requiresLargeOrderConfirmation: boolean
  orderId?: string
}

export type ToolCallStatus = 'pending' | 'running' | 'success' | 'error'

export interface ToolCall {
  id: string
  name: string
  label: string
  status: ToolCallStatus
  durationMs: number | null
  input: Record<string, unknown>
  output?: Record<string, unknown>
  error?: string
}

export type BlockedReason =
  | { kind: 'allergen'; allergen: Allergen; reason: string }
  | { kind: 'diet'; diet: DietPreference; reason: string }

export type MessagePart =
  | { type: 'text'; text: string; streaming?: boolean }
  | { type: 'tool_calls'; calls: ToolCall[] }
  | { type: 'dishes'; dishes: Dish[] }
  | { type: 'blocked'; dish: Dish; reason: BlockedReason }
  | { type: 'order_preview'; previewId: string }
  | { type: 'restaurant_closed'; restaurant: Restaurant; opensAt: string; message: string }
  | { type: 'error'; message: string; retryPrompt: string }

export type ChatRole = 'user' | 'assistant'

export type ChatMessageStatus = 'pending' | 'streaming' | 'complete'

export interface ChatMessage {
  id: string
  role: ChatRole
  parts: MessagePart[]
  status: ChatMessageStatus
}

export interface PlannedToolCall {
  name: string
  label: string
  durationMs: number
  input: Record<string, unknown>
  output?: Record<string, unknown>
  error?: string
}

export interface AgentTurnContext {
  profile: UserProfile
  cart: CartItem[]
  /** True when this exact prompt already failed once and is being retried. */
  recovered?: boolean
}

export interface AgentPlan {
  thinkingMs?: number
  tools: PlannedToolCall[]
  text: string
  dishIds?: string[]
  closed?: { restaurantId: string; opensAt: string; message: string }
  addToCart?: { dishId: string; qty: number }
  previewItems?: { dishId: string; qty: number }[]
  previewFromCart?: boolean
  error?: { message: string; retryPrompt: string }
  suggestions: string[]
}

export interface CartConflict {
  dish: Dish
  otherRestaurantName: string
}
