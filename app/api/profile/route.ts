import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { requireAuthUser } from '@/lib/auth/session'
import { getProfile, updateProfile } from '@/lib/services/auth-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const profile = await getProfile(getDb(), user.id)
    return NextResponse.json({ profile }, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const body: unknown = await request.json()
    const profile = await updateProfile(getDb(), user.id, body)
    return NextResponse.json({ profile }, { status: 200 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
