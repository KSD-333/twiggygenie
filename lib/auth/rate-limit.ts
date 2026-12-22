export interface RateLimitResult {
  allowed: boolean
  limit: number
  remaining: number
  resetAt: number
}

interface Bucket {
  timestamps: number[]
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __twiggyRateLimitBuckets?: Map<string, Bucket>
}

function getBuckets(): Map<string, Bucket> {
  if (!globalForRateLimit.__twiggyRateLimitBuckets) {
    globalForRateLimit.__twiggyRateLimitBuckets = new Map()
  }
  return globalForRateLimit.__twiggyRateLimitBuckets
}

/**
 * In-memory sliding-window rate limiter keyed by caller identity (e.g. IP + route).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs = 60_000,
  nowMs = Date.now()
): RateLimitResult {
  const buckets = getBuckets()
  const cutoff = nowMs - windowMs
  const existing = buckets.get(key)
  const timestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : []

  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? nowMs
    buckets.set(key, { timestamps })
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAt: oldest + windowMs,
    }
  }

  timestamps.push(nowMs)
  buckets.set(key, { timestamps })

  // Opportunistic cleanup to keep memory bounded
  if (buckets.size > 2000) {
    for (const [bucketKey, bucket] of buckets.entries()) {
      const latest = bucket.timestamps[bucket.timestamps.length - 1] ?? 0
      if (latest <= cutoff) buckets.delete(bucketKey)
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - timestamps.length),
    resetAt: (timestamps[0] ?? nowMs) + windowMs,
  }
}

export function resetRateLimits(): void {
  getBuckets().clear()
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  return 'unknown'
}
