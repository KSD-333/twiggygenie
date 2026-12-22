import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { checkRateLimit, getClientIp } from '@/lib/auth/rate-limit'
import { getEvalTokenRateLimitPerMin } from '@/lib/env'
import { createEvalUserWithToken } from '@/lib/services/auth-service'
import { toErrorResponse } from '@/lib/services/errors'

/**
 * Grader contract:
 * POST /api/eval/token { diet, allergens, city, budget }
 * Creates a fresh isolated user with a city-centre default address
 * and returns { token } usable as the MCP Bearer token.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request)
    const limit = getEvalTokenRateLimitPerMin()
    const rate = checkRateLimit(`eval-token:${ip}`, limit, 60_000)

    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: {
            code: 'RATE_LIMITED',
            message: 'Rate limit exceeded for /api/eval/token.',
          },
        },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': String(rate.limit),
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': String(Math.ceil(rate.resetAt / 1000)),
          },
        }
      )
    }

    const body: unknown = await request.json()
    const { token } = await createEvalUserWithToken(getDb(), body)

    return NextResponse.json(
      { token },
      {
        status: 201,
        headers: {
          'X-RateLimit-Limit': String(rate.limit),
          'X-RateLimit-Remaining': String(rate.remaining),
          'X-RateLimit-Reset': String(Math.ceil(rate.resetAt / 1000)),
        },
      }
    )
  } catch (error) {
    return toErrorResponse(error)
  }
}
