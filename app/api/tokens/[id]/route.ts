import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { revokeMcpToken } from '@/lib/services/auth-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthUser(request)
    const { id } = await context.params
    const result = await revokeMcpToken(getDb(), user.id, id)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
