import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import {
  issueMcpToken,
  listMcpTokens,
  revokeMcpToken,
} from '@/lib/services/auth-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const tokens = await listMcpTokens(getDb(), user.id)
    return NextResponse.json({ tokens }, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const issued = await issueMcpToken(getDb(), user.id, {
      revokeExisting: true,
    })
    return NextResponse.json(issued, { status: 201 })
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const result = await revokeMcpToken(getDb(), user.id)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
