import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { toErrorResponse } from '@/lib/services/errors'
import { previewOrder } from '@/lib/services/order-service'

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const text = await request.text()
    const body: unknown = text.trim() ? JSON.parse(text) : {}
    const preview = await previewOrder(getDb(), user.id, body)
    return NextResponse.json(preview, { status: 201 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
