import { createHash, randomBytes } from 'node:crypto'

import { TOKEN_PREFIX } from '@/lib/constants'

export interface GeneratedBearerToken {
  secret: string
  tokenHash: string
  prefix: string
  lastFour: string
}

const TOKEN_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

function randomAlphabetString(length: number): string {
  const bytes = randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length]
  }
  return out
}

export function hashToken(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex')
}

export function generateBearerToken(prefix = TOKEN_PREFIX): GeneratedBearerToken {
  const raw = randomAlphabetString(36)
  const secret = `${prefix}${raw}`
  return {
    secret,
    tokenHash: hashToken(secret),
    prefix,
    lastFour: secret.slice(-4),
  }
}

export function generateSessionToken(): { secret: string; tokenHash: string } {
  const secret = randomBytes(32).toString('base64url')
  return {
    secret,
    tokenHash: hashToken(secret),
  }
}

export function extractBearerToken(
  authorizationHeader: string | null | undefined
): string | null {
  if (!authorizationHeader) return null
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i)
  if (!match) return null
  const token = match[1]?.trim()
  return token ? token : null
}
