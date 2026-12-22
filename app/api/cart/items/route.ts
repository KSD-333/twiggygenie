import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { addToCart } from '@/lib/services/cart-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const body: unknown = await request.json()
    const cart = await addToCart(getDb(), user.id, body)
    return NextResponse.json(cart, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
