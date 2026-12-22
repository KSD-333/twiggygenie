import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { updateCartItem } from '@/lib/services/cart-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ dishId: string }> }
) {
  try {
    const user = await requireAuthUser(request)
    const { dishId } = await context.params
    const body = (await request.json()) as { quantity?: unknown }
    const cart = await updateCartItem(getDb(), user.id, {
      dish_id: decodeURIComponent(dishId),
      quantity: body?.quantity,
    })
    return NextResponse.json(cart, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ dishId: string }> }
) {
  try {
    const user = await requireAuthUser(request)
    const { dishId } = await context.params
    const cart = await updateCartItem(getDb(), user.id, {
      dish_id: decodeURIComponent(dishId),
      quantity: 0,
    })
    return NextResponse.json(cart, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
