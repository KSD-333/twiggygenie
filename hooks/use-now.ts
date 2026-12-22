'use client'

import { useEffect, useState } from 'react'

/**
 * Returns null until after mount so countdowns can render a stable
 * server-safe value first and avoid hydration mismatches.
 */
export function useNow(intervalMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])

  return now
}
