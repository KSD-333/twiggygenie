export interface RetryOptions {
  maxAttempts?: number
  baseDelayMs?: number
  maxDelayMs?: number
  sleep?: (ms: number) => Promise<void>
  shouldRetry?: (error: unknown) => boolean
}

export function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as {
    status?: number
    statusCode?: number
    message?: string
    cause?: { status?: number; statusCode?: number; message?: string }
  }
  const status =
    err.status ?? err.statusCode ?? err.cause?.status ?? err.cause?.statusCode
  if (status === 429 || status === 503 || status === 502) return true

  const message = `${err.message ?? ''} ${err.cause?.message ?? ''}`.toLowerCase()
  return (
    message.includes('rate limit') ||
    message.includes('too many requests') ||
    message.includes('429') ||
    message.includes('overloaded') ||
    message.includes('quota')
  )
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Retries transient / rate-limit errors with exponential backoff and capped delay.
 */
export async function withRateLimitRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 4
  const baseDelayMs = options.baseDelayMs ?? 1500
  const maxDelayMs = options.maxDelayMs ?? 20_000
  const sleep = options.sleep ?? defaultSleep
  const shouldRetry = options.shouldRetry ?? isRateLimitError

  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (attempt >= maxAttempts || !shouldRetry(error)) {
        throw error
      }
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1))
      await sleep(delay)
    }
  }
  throw lastError
}
