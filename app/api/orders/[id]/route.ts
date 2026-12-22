import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { toErrorResponse } from '@/lib/services/errors'
import { trackOrder } from '@/lib/services/order-service'

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthUser(request)
    const { id } = await context.params
    const order = await trackOrder(getDb(), user.id, id)
    return NextResponse.json(order, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
