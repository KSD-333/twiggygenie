import { createGroq } from '@ai-sdk/groq'

export interface GroqKeyPoolState {
  cooldowns: Map<string, number>
  cursor: number
}

const globalForKeys = globalThis as typeof globalThis & {
  __twiggyGroqKeyPool?: GroqKeyPoolState
}

function getPoolState(): GroqKeyPoolState {
  if (!globalForKeys.__twiggyGroqKeyPool) {
    globalForKeys.__twiggyGroqKeyPool = {
      cooldowns: new Map(),
      cursor: 0,
    }
  }
  return globalForKeys.__twiggyGroqKeyPool
}

export function resetGroqKeyPool(): void {
  const state = getPoolState()
  state.cooldowns.clear()
  state.cursor = 0
}

/**
 * Loads deduplicated Groq API keys from:
 * - GROQ_API_KEYS (comma-separated)
 * - GROQ_API_KEY
 * - GROQ_API_KEY_1 .. GROQ_API_KEY_10
 */
export function getGroqApiKeys(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  const collected: string[] = []

  const csv = env.GROQ_API_KEYS?.trim()
  if (csv) {
    for (const part of csv.split(',')) {
      const cleaned = part.trim()
      if (cleaned) collected.push(cleaned)
    }
  }

  const primary = env.GROQ_API_KEY?.trim()
  if (primary) collected.push(primary)

  for (let i = 1; i <= 10; i += 1) {
    const k = env[`GROQ_API_KEY_${i}`]?.trim()
    if (k) collected.push(k)
  }

  return [...new Set(collected)]
}

export function hasGroqApiKey(env: NodeJS.ProcessEnv = process.env): boolean {
  return getGroqApiKeys(env).length > 0
}

export function parseRetryAfterMs(error: unknown): number {
  if (!error || typeof error !== 'object') return 60_000
  const message = String((error as { message?: unknown }).message ?? '')

  // Daily quota (TPD) -> cool down for 15 minutes
  if (/tokens per day|\(tpd\)/i.test(message)) {
    return 15 * 60_000
  }

  const minSec = message.match(/try again in\s+(\d+)m([\d.]+)s/i)
  if (minSec) {
    return Math.ceil((Number(minSec[1]) * 60 + Number(minSec[2])) * 1000)
  }

  const secOnly = message.match(/try again in\s+([\d.]+)s/i)
  if (secOnly) {
    return Math.ceil(Number(secOnly[1]) * 1000)
  }

  return 60_000
}

export function markGroqKeyRateLimited(
  apiKey: string,
  cooldownMs = 60_000,
  nowMs = Date.now()
): void {
  const state = getPoolState()
  state.cooldowns.set(apiKey, nowMs + Math.max(1000, cooldownMs))
}

/**
 * Picks the next healthy Groq API key using round-robin rotation.
 * If all keys are currently cooling down, returns the one expiring soonest.
 */
export function selectGroqApiKey(
  env: NodeJS.ProcessEnv = process.env,
  nowMs = Date.now(),
  exclude: Set<string> = new Set()
): { apiKey: string; index: number; total: number } | null {
  const keys = getGroqApiKeys(env)
  if (keys.length === 0) return null

  const state = getPoolState()
  const candidates = keys
    .map((apiKey, index) => ({ apiKey, index }))
    .filter((entry) => !exclude.has(entry.apiKey))

  if (candidates.length === 0) return null

  for (let offset = 0; offset < candidates.length; offset += 1) {
    const pick = candidates[(state.cursor + offset) % candidates.length]
    const until = state.cooldowns.get(pick.apiKey) ?? 0
    if (until <= nowMs) {
      state.cursor = (state.cursor + offset + 1) % candidates.length
      return { apiKey: pick.apiKey, index: pick.index, total: keys.length }
    }
  }

  // All remaining keys are in cooldown — choose the one closest to recovery
  let best = candidates[0]
  let bestUntil = state.cooldowns.get(best.apiKey) ?? Number.MAX_SAFE_INTEGER
  for (const entry of candidates.slice(1)) {
    const until = state.cooldowns.get(entry.apiKey) ?? Number.MAX_SAFE_INTEGER
    if (until < bestUntil) {
      best = entry
      bestUntil = until
    }
  }

  return { apiKey: best.apiKey, index: best.index, total: keys.length }
}

export function createGroqModelForKey(apiKey: string, env: NodeJS.ProcessEnv = process.env) {
  const groq = createGroq({ apiKey })
  const modelId = env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b'
  return {
    model: groq(modelId),
    modelId,
  }
}
