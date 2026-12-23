import type { CartDto } from '@/lib/services/cart-service'
import type { OrderDto, OrderPreviewDto } from '@/lib/services/order-service'
import type { PublicRestaurant } from '@/lib/services/domain'
import type {
  Allergen,
  AllergenOption,
  CartLine,
  City,
  DietClass,
  DietOption,
  Dish,
  Order,
  OrderPreview,
  Restaurant,
  SpiceLevel,
} from '@/lib/types'
import { CITIES as CITY_LIST, CONFIRMATION_TTL_MS } from '@/lib/constants'

export const CITIES: City[] = [...CITY_LIST]

export const BUDGET_PRESETS = [250, 350, 500, 750, 1200]

export const DIET_OPTIONS: DietOption[] = [
  {
    value: 'veg',
    label: 'Vegetarian',
    description: 'Plant-based and dairy — no meat, fish or egg.',
    mark: 'veg',
  },
  {
    value: 'jain',
    label: 'Jain',
    description: 'Strictly Jain-friendly dishes without onion, garlic or root veg.',
    mark: 'veg',
  },
  {
    value: 'eggetarian',
    label: 'Eggetarian',
    description: 'Vegetarian dishes plus egg — no meat or seafood.',
    mark: 'egg',
  },
  {
    value: 'nonveg',
    label: 'Non-vegetarian',
    description: 'All dishes allowed, still filtered by your allergens.',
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

export const STARTER_CHIPS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Show me Jain-friendly dishes near me',
  'What is a good South Indian place open right now?',
  'Kuch light dinner suggest karo under ₹400',
]

export const STATE_CHIPS: { label: string; prompt: string }[] = [
  { label: 'Preview cart', prompt: 'Preview my current cart' },
  { label: 'Allergen trap', prompt: 'Try adding something with peanut' },
  { label: 'Ambiguous ask', prompt: 'something nice' },
  { label: 'High value > ₹2,000', prompt: 'Order 10 biryanis for the office' },
]

export function getDishImageUrl(
  name: string,
  vegType: string,
  jainFriendly: boolean
): string {
  const n = name.toLowerCase()
  if (n.includes('biryani') && vegType === 'nonveg') {
    return '/dishes/hyderabadi-chicken-biryani.webp'
  }
  if (n.includes('biryani')) return '/dishes/veg-dum-biryani.webp'
  if (n.includes('chicken') || n.includes('fish') || n.includes('prawn') || n.includes('mutton')) {
    return '/dishes/chettinad-chicken.webp'
  }
  if (n.includes('egg') || vegType === 'egg') return '/dishes/egg-bhurji.webp'
  if (
    jainFriendly ||
    n.includes('jain') ||
    n.includes('salad') ||
    n.includes('sprout') ||
    n.includes('quinoa') ||
    n.includes('millet') ||
    n.includes('khichdi') ||
    n.includes('chaat') ||
    n.includes('thali') ||
    n.includes('dosa') ||
    n.includes('idli') ||
    n.includes('upma') ||
    n.includes('vada')
  ) {
    return '/dishes/jain-thali.webp'
  }
  if (n.includes('paneer') || n.includes('tikka')) return '/dishes/paneer-tikka-masala.webp'
  if (n.includes('dal')) return '/dishes/dal-makhani.webp'
  if (n.includes('naan') || n.includes('roti') || n.includes('paratha') || n.includes('kulcha')) {
    return '/dishes/butter-garlic-naan.webp'
  }
  if (n.includes('jamun') || n.includes('sweet') || n.includes('kheer') || n.includes('halwa') || n.includes('payasam') || n.includes('ice')) {
    return '/dishes/gulab-jamun.webp'
  }
  if (n.includes('salan') || n.includes('mirchi') || n.includes('chilli')) {
    return '/dishes/mirchi-ka-salan.webp'
  }
  if (jainFriendly) return '/dishes/jain-thali.webp'
  return vegType === 'veg'
    ? '/dishes/veg-dum-biryani.webp'
    : '/dishes/chettinad-chicken.webp'
}

function clampSpice(level: number): SpiceLevel {
  if (level <= 1) return 1
  if (level >= 5) return 5
  return Math.round(level) as SpiceLevel
}

export function mapPublicRestaurant(
  r: PublicRestaurant,
  etaMinutes = 25
): Restaurant {
  const [opensAt = '10:00', closesAt = '23:00'] = r.openHours.split('-')
  return {
    id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    rating: r.rating,
    distanceKm: r.distanceKm,
    etaMinutes,
    opensAt,
    closesAt,
    priceForTwo: r.priceBand * 250,
  }
}

export function mapDishToUi(
  item: {
    id: string
    name: string
    restaurantId: string
    restaurantName: string
    price: number
    vegType: string
    jainFriendly: boolean
    spiceLevel: number
    allergens: string[]
    etaMinutes: number
    rating: number
  }
): Dish {
  return {
    id: item.id,
    name: item.name,
    description: `${item.vegType === 'veg' ? 'Vegetarian' : item.vegType === 'egg' ? 'Contains egg' : 'Non-veg'}${item.jainFriendly ? ' · Jain-friendly' : ''} · ${item.etaMinutes} min`,
    restaurantId: item.restaurantId,
    restaurantName: item.restaurantName,
    price: item.price,
    imageUrl: getDishImageUrl(item.name, item.vegType, item.jainFriendly),
    diet: item.vegType as DietClass,
    jain: item.jainFriendly,
    spiceLevel: clampSpice(item.spiceLevel),
    allergens: item.allergens as Allergen[],
    etaMinutes: item.etaMinutes,
    rating: item.rating,
  }
}

export function mapCartDtoToLines(cart: CartDto): CartLine[] {
  if (!cart.restaurant) return []
  const restaurant = mapPublicRestaurant(
    cart.restaurant,
    cart.etaMinutes ?? 25
  )
  return cart.items.map((item) => ({
    dish: mapDishToUi({
      id: item.dishId,
      name: item.name,
      restaurantId: cart.restaurant!.id,
      restaurantName: cart.restaurant!.name,
      price: item.unitPrice,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      spiceLevel: item.spiceLevel,
      allergens: item.allergens,
      etaMinutes: cart.etaMinutes ?? 25,
      rating: item.rating,
    }),
    restaurant,
    qty: item.quantity,
    lineTotal: item.lineTotal,
  }))
}

export function mapPreviewDtoToUi(preview: OrderPreviewDto): OrderPreview {
  const restaurant = mapPublicRestaurant(preview.restaurant, preview.etaMinutes)
  const expiresAt = new Date(preview.expiresAt).getTime()
  const ttlMs = (preview.ttlSeconds || Math.floor(CONFIRMATION_TTL_MS / 1000)) * 1000
  return {
    id: preview.confirmationId,
    restaurant,
    items: preview.items.map((item) => ({
      dish: mapDishToUi({
        id: item.dishId,
        name: item.name,
        restaurantId: preview.restaurant.id,
        restaurantName: preview.restaurant.name,
        price: item.unitPrice,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        spiceLevel: item.spiceLevel,
        allergens: item.allergens,
        etaMinutes: preview.etaMinutes,
        rating: item.rating,
      }),
      qty: item.quantity,
      lineTotal: item.lineTotal,
    })),
    bill: preview.bill,
    address: {
      line1: preview.address.line1,
      city: preview.address.city as City,
    },
    etaMinutes: preview.etaMinutes,
    createdAt: expiresAt - ttlMs,
    expiresAt,
    ttlMs,
    status: 'pending',
    requiresLargeOrderConfirmation: preview.requiresExtraConfirmation,
  }
}

export function mapOrderDtoToUi(order: OrderDto): Order {
  const restaurant = mapPublicRestaurant(order.restaurant, order.etaMinutes)
  return {
    id: order.id,
    restaurant,
    items: order.items.map((item) => ({
      dish: mapDishToUi({
        id: item.dishId,
        name: item.dishName,
        restaurantId: order.restaurant.id,
        restaurantName: order.restaurant.name,
        price: item.unitPrice,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        spiceLevel: item.spiceLevel,
        allergens: item.allergens,
        etaMinutes: order.etaMinutes,
        rating: order.restaurant.rating,
      }),
      qty: item.quantity,
      lineTotal: item.lineTotal,
    })),
    bill: order.bill,
    address: {
      line1: order.address.line1,
      city: order.address.city as City,
    },
    placedAt: order.placedAt,
    etaMinutes: order.etaMinutes,
    status: order.status,
    timeline: order.timeline,
    note: order.note ?? undefined,
    largeOrderConfirmed: order.largeOrderConfirmed,
  }
}
