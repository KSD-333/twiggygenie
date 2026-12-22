import { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { clearSessionCookie, parseCookieHeader } from '@/lib/auth/session'
import { SESSION_COOKIE_NAME } from '@/lib/constants'
import { logoutSession } from '@/lib/services/auth-service'
import { toErrorResponse } from '@/lib/services/errors'

export async function POST(request: Request) {
  try {
    const sessionToken = parseCookieHeader(
      request.headers.get('cookie'),
      SESSION_COOKIE_NAME
    )
    await logoutSession(getDb(), sessionToken)
    const response = NextResponse.json({ ok: true }, { status: 200 })
    clearSessionCookie(response)
    return response
  } catch (error) {
    return toErrorResponse(error)
  }
}
