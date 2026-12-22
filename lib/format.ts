import type {
  Allergen,
  DietClass,
  DietPreference,
  OrderState,
  OrderStatus,
} from './types'

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
})

const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
})

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
})

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
})

export function formatINR(amount: number): string {
  return `₹${inrFormatter.format(Math.round(amount))}`
}

const ALLERGEN_LABELS: Record<Allergen, string> = {
  peanut: 'Peanut',
  tree_nut: 'Tree nuts',
  dairy: 'Dairy',
  gluten: 'Gluten',
  soy: 'Soy',
  egg: 'Egg',
  shellfish: 'Shellfish',
}

export function formatAllergen(allergen: Allergen): string {
  return ALLERGEN_LABELS[allergen]
}

/** Lowercase label used inside sentences, e.g. "a tree-nut allergy". */
export function formatAllergy(allergen: Allergen): string {
  if (allergen === 'tree_nut') return 'tree-nut'
  return ALLERGEN_LABELS[allergen].toLowerCase()
}

export function formatAllergens(allergens: Allergen[]): string {
  if (allergens.length === 0) return 'No common allergens'
  return `Contains ${allergens.map((a) => formatAllergy(a)).join(', ')}`
}

const DIET_LABELS: Record<DietPreference, string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-vegetarian',
}

export function formatDiet(diet: DietPreference): string {
  return DIET_LABELS[diet]
}

const DIET_CLASS_LABELS: Record<DietClass, string> = {
  veg: 'Veg',
  egg: 'Egg',
  nonveg: 'Non-veg',
}

export function formatDietClass(diet: DietClass): string {
  return DIET_CLASS_LABELS[diet]
}

const ORDER_STATUS_LABELS: Record<OrderState, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Accepted by kitchen',
  PREPARING: 'Being prepared',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

const ORDER_STATUS_HINTS: Record<OrderStatus, string> = {
  PLACED: 'Sending your order to the kitchen',
  ACCEPTED: 'The kitchen has confirmed your order',
  PREPARING: 'Fresh off the stove — almost ready',
  OUT_FOR_DELIVERY: 'Your rider is on the way',
  DELIVERED: 'Enjoy your meal',
}

export function formatOrderStatus(status: OrderState): string {
  return ORDER_STATUS_LABELS[status]
}

export function formatOrderStatusHint(status: OrderStatus): string {
  return ORDER_STATUS_HINTS[status]
}

export function formatMs(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.round(ms)} ms`
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function formatIstTime(iso: string): string {
  return timeFormatter.format(new Date(iso)).toUpperCase()
}

export function formatIstDate(iso: string): string {
  return dateFormatter.format(new Date(iso))
}

export function formatIstShortDate(iso: string): string {
  return shortDateFormatter.format(new Date(iso))
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
