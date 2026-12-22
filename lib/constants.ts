import type { Allergen, City, DietPreference } from '@/lib/types'

export const CITIES: readonly City[] = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const

export const DIET_PREFERENCES: readonly DietPreference[] = [
  'veg',
  'jain',
  'eggetarian',
  'nonveg',
] as const

export const ALLERGENS: readonly Allergen[] = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const
export type VegType = (typeof VEG_TYPES)[number]

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const
export type DbOrderStatus = (typeof ORDER_STATUSES)[number]

export interface CityCentre {
  label: string
  addressLine1: string
  lat: number
  lng: number
}

/**
 * Default delivery address (city centre) used for eval tokens and fallback geocoding.
 */
export const CITY_CENTRES: Record<City, CityCentre> = {
  Bengaluru: {
    label: 'MG Road, Bengaluru',
    addressLine1: 'MG Road, City Centre',
    lat: 12.9716,
    lng: 77.5946,
  },
  Mumbai: {
    label: 'Dadar, Mumbai',
    addressLine1: 'Dadar TT Circle, City Centre',
    lat: 19.0596,
    lng: 72.8656,
  },
  Delhi: {
    label: 'Connaught Place, Delhi',
    addressLine1: 'Connaught Place, City Centre',
    lat: 28.6225,
    lng: 77.2146,
  },
  Hyderabad: {
    label: 'Banjara Hills, Hyderabad',
    addressLine1: 'Punjagutta Circle, City Centre',
    lat: 17.3892,
    lng: 78.4804,
  },
  Pune: {
    label: 'Shivajinagar, Pune',
    addressLine1: 'FC Road, City Centre',
    lat: 18.5116,
    lng: 73.8745,
  },
  Chennai: {
    label: 'T. Nagar, Chennai',
    addressLine1: 'Anna Salai, City Centre',
    lat: 13.0689,
    lng: 80.2747,
  },
}

export const DEFAULT_BUDGET_INR = 500
export const DEFAULT_MCP_SCOPES = [
  'restaurants:read',
  'cart:write',
  'orders:read',
  'orders:write',
] as const

export const SESSION_COOKIE_NAME = 'twiggy_session'
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000 // 14 days
export const TOKEN_PREFIX = 'twig_mcp_'
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000 // 5 minutes
export const HIGH_VALUE_THRESHOLD_INR = 2000
export const DEFAULT_EVAL_RATE_LIMIT_PER_MIN = 30
