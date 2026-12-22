import type { NextResponse } from 'next/server'

import { getDb } from '@/db'
import { extractBearerToken } from '@/lib/auth/tokens'
import { SESSION_COOKIE_NAME } from '@/lib/constants'
import { isProduction } from '@/lib/env'
import {
  authenticateBearerToken,
  authenticateSessionToken,
  type AuthenticatedUser,
} from '@/lib/services/auth-service'
import { ServiceError } from '@/lib/services/errors'

export function parseCookieHeader(
  cookieHeader: string | null | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null
  const pairs = cookieHeader.split(';')
  for (const pair of pairs) {
    const idx = pair.indexOf('=')
    if (idx === -1) continue
    const key = pair.slice(0, idx).trim()
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim())
    }
  }
  return null
}

export function setSessionCookie(
  response: NextResponse,
  sessionToken: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    path: '/',
    expires: expiresAt,
  })
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    path: '/',
    maxAge: 0,
  })
}

/**
 * Resolves the authenticated user strictly from Authorization: Bearer <token>
 * or the httpOnly session cookie — NEVER from request body or query params.
 */
export async function getOptionalAuthUser(
  request: Request
): Promise<AuthenticatedUser | null> {
  const db = getDb()

  const bearer = extractBearerToken(request.headers.get('authorization'))
  if (bearer) {
    return authenticateBearerToken(db, bearer)
  }

  const sessionToken = parseCookieHeader(
    request.headers.get('cookie'),
    SESSION_COOKIE_NAME
  )
  if (sessionToken) {
    return authenticateSessionToken(db, sessionToken)
  }

  return null
}

export async function requireAuthUser(
  request: Request
): Promise<AuthenticatedUser> {
  const user = await getOptionalAuthUser(request)
  if (!user) {
    throw new ServiceError(
      'UNAUTHORIZED',
      'Authentication required. Provide a valid session cookie or Bearer token.',
      401
    )
  }
  return user
}
