import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { clearCart, viewCart } from '@/lib/services/cart-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const cart = await viewCart(getDb(), user.id)
    return NextResponse.json(cart, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const cart = await clearCart(getDb(), user.id)
    return NextResponse.json(cart, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
