import { NextResponse } from 'next/server'

import { requireAuthUser } from '@/lib/auth/session'
import { toErrorResponse } from '@/lib/services/errors'

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser(request)
    return NextResponse.json(
      { user: user.profile, authMethod: user.authMethod },
      { status: 200 }
    )
  } catch (error) {
    return toErrorResponse(error)
  }
}
