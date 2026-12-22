import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { toErrorResponse } from '@/lib/services/errors'
import { cancelOrder } from '@/lib/services/order-service'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthUser(request)
    const { id } = await context.params
    const text = await request.text()
    const body = (text.trim() ? JSON.parse(text) : {}) as { reason?: unknown }
    const order = await cancelOrder(getDb(), user.id, {
      order_id: id,
      reason: body?.reason,
    })
    return NextResponse.json(order, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
