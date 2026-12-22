import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { getMenu } from '@/lib/services/catalog-service'
import { toErrorResponse } from '@/lib/services/errors'

function parseOptionalInt(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined
  const num = Number(value)
  return Number.isFinite(num) ? Math.trunc(num) : undefined
}

function parseOptionalBool(value: string | null): boolean | undefined {
  if (value === null || value.trim() === '') return undefined
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return undefined
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthUser(request)
    const { id } = await context.params
    const { searchParams } = new URL(request.url)

    const excludeAllergensRaw = searchParams.get('exclude_allergens')
    const exclude_allergens = excludeAllergensRaw
      ? excludeAllergensRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined

    const result = await getMenu(getDb(), user.profile, {
      restaurant_id: decodeURIComponent(id),
      query: searchParams.get('query') ?? searchParams.get('q') ?? undefined,
      veg_only: parseOptionalBool(searchParams.get('veg_only')),
      jain_only: parseOptionalBool(searchParams.get('jain_only')),
      safe_only: parseOptionalBool(searchParams.get('safe_only')),
      max_price: parseOptionalInt(searchParams.get('max_price')),
      min_spice: parseOptionalInt(searchParams.get('min_spice')),
      max_spice: parseOptionalInt(searchParams.get('max_spice')),
      exclude_allergens,
    })
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
