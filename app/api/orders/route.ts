import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { toErrorResponse } from '@/lib/services/errors'
import { listOrders, placeOrder } from '@/lib/services/order-service'

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const orders = await listOrders(getDb(), user.id)
    return NextResponse.json({ orders }, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const body: unknown = await request.json()
    const order = await placeOrder(getDb(), user.id, body)
    return NextResponse.json(order, { status: 201 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
