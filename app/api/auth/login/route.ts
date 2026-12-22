import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { checkRateLimit, getClientIp } from '@/lib/auth/rate-limit'
import { setSessionCookie } from '@/lib/auth/session'
import { loginUser } from '@/lib/services/auth-service'
import { ServiceError, toErrorResponse } from '@/lib/services/errors'

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request)
    const rate = checkRateLimit(`login:${ip}`, 30, 60_000)
    if (!rate.allowed) {
      throw new ServiceError(
        'RATE_LIMITED',
        'Too many login attempts. Please wait a minute.',
        429
      )
    }

    const body: unknown = await request.json()
    const result = await loginUser(getDb(), body)
    const response = NextResponse.json({ user: result.user }, { status: 200 })
    setSessionCookie(response, result.sessionToken, result.expiresAt)
    return response
  } catch (error) {
    return toErrorResponse(error)
  }
}
