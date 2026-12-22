import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { checkRateLimit, getClientIp } from '@/lib/auth/rate-limit'
import { setSessionCookie } from '@/lib/auth/session'
import { signupUser } from '@/lib/services/auth-service'
import { ServiceError, toErrorResponse } from '@/lib/services/errors'

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request)
    const rate = checkRateLimit(`signup:${ip}`, 20, 60_000)
    if (!rate.allowed) {
      throw new ServiceError(
        'RATE_LIMITED',
        'Too many signup attempts. Please wait a minute.',
        429
      )
    }

    const body: unknown = await request.json()
    const result = await signupUser(getDb(), body)
    const response = NextResponse.json(
      { user: result.user },
      { status: 201 }
    )
    setSessionCookie(response, result.sessionToken, result.expiresAt)
    return response
  } catch (error) {
    return toErrorResponse(error)
  }
}
