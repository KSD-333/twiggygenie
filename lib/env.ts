import { DEFAULT_EVAL_RATE_LIMIT_PER_MIN } from '@/lib/constants'

export function getDatabaseUrl(): string | undefined {
  const value = process.env.DATABASE_URL?.trim()
  return value ? value : undefined
}

export function getEnforceHours(): boolean {
  const raw = process.env.ENFORCE_HOURS?.trim().toLowerCase()
  if (raw === 'false' || raw === '0' || raw === 'no') return false
  return true
}

export function getEvalTokenRateLimitPerMin(): number {
  const raw = Number(process.env.EVAL_TOKEN_RATE_LIMIT_PER_MIN)
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw)
  return DEFAULT_EVAL_RATE_LIMIT_PER_MIN
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production'
}
