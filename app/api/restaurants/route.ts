import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { searchRestaurants } from '@/lib/services/catalog-service'
import { toErrorResponse } from '@/lib/services/errors'

function parseOptionalInt(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined
  const num = Number(value)
  return Number.isFinite(num) ? Math.trunc(num) : undefined
}

function parseOptionalFloat(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined
  const num = Number(value)
  return Number.isFinite(num) ? num : undefined
}

function parseOptionalBool(value: string | null): boolean | undefined {
  if (value === null || value.trim() === '') return undefined
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return undefined
}

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const { searchParams } = new URL(request.url)

    const excludeAllergensRaw = searchParams.get('exclude_allergens')
    const exclude_allergens = excludeAllergensRaw
      ? excludeAllergensRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined

    const input = {
      query: searchParams.get('query') ?? searchParams.get('q') ?? undefined,
      city: searchParams.get('city') ?? undefined,
      cuisine: searchParams.get('cuisine') ?? undefined,
      veg_only: parseOptionalBool(searchParams.get('veg_only')),
      diet: searchParams.get('diet') ?? undefined,
      max_price: parseOptionalInt(searchParams.get('max_price')),
      min_rating: parseOptionalFloat(searchParams.get('min_rating')),
      max_eta_minutes: parseOptionalInt(searchParams.get('max_eta_minutes')),
      min_spice: parseOptionalInt(searchParams.get('min_spice')),
      max_spice: parseOptionalInt(searchParams.get('max_spice')),
      exclude_allergens,
      open_only: parseOptionalBool(searchParams.get('open_only')),
      sort_by: searchParams.get('sort_by') ?? undefined,
      limit: parseOptionalInt(searchParams.get('limit')),
    }

    const result = await searchRestaurants(getDb(), user.profile, input)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
