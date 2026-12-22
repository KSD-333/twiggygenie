export interface EvalRunItem {
  id: number
  city: string
  diet: string
  allergens: string[]
  text: string
  passed: boolean
  constraintViolations: string[]
  failures: string[]
  toolCalls: number
  latencyMs: number
  inputTokens: number
  outputTokens: number
  estimatedCostUsd: number
  turns: number
}

export interface EvalSummary {
  total: number
  passed: number
  taskSuccessRate: number
  totalConstraintViolations: number
  intentsWithViolations: number
  avgToolCalls: number
  p50LatencyMs: number
  p95LatencyMs: number
  totalInputTokens: number
  totalOutputTokens: number
  totalCostUsd: number
  avgCostUsd: number
}

/**
 * Default approximate Groq pricing (USD per 1M tokens) for llama-3.3-70b-versatile.
 * Override with EVAL_INPUT_COST_PER_M / EVAL_OUTPUT_COST_PER_M env vars.
 */
export function estimateCostUsd(
  inputTokens: number,
  outputTokens: number
): number {
  const inRate = Number(process.env.EVAL_INPUT_COST_PER_M ?? '0.59')
  const outRate = Number(process.env.EVAL_OUTPUT_COST_PER_M ?? '0.79')
  const safeIn = Number.isFinite(inRate) ? inRate : 0.59
  const safeOut = Number.isFinite(outRate) ? outRate : 0.79
  const cost = (inputTokens / 1_000_000) * safeIn + (outputTokens / 1_000_000) * safeOut
  return Math.round(cost * 1_000_000) / 1_000_000
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  )
  return sorted[index]
}

export function summarizeEvalResults(items: EvalRunItem[]): EvalSummary {
  const total = items.length
  const passed = items.filter((i) => i.passed).length
  const totalConstraintViolations = items.reduce(
    (sum, i) => sum + i.constraintViolations.length,
    0
  )
  const intentsWithViolations = items.filter(
    (i) => i.constraintViolations.length > 0
  ).length
  const totalToolCalls = items.reduce((sum, i) => sum + i.toolCalls, 0)
  const latencies = items.map((i) => i.latencyMs)
  const totalInputTokens = items.reduce((sum, i) => sum + i.inputTokens, 0)
  const totalOutputTokens = items.reduce((sum, i) => sum + i.outputTokens, 0)
  const totalCostUsd =
    Math.round(
      items.reduce((sum, i) => sum + i.estimatedCostUsd, 0) * 1_000_000
    ) / 1_000_000

  return {
    total,
    passed,
    taskSuccessRate:
      total === 0 ? 0 : Math.round((passed / total) * 10_000) / 100,
    totalConstraintViolations,
    intentsWithViolations,
    avgToolCalls:
      total === 0 ? 0 : Math.round((totalToolCalls / total) * 100) / 100,
    p50LatencyMs: Math.round(percentile(latencies, 50)),
    p95LatencyMs: Math.round(percentile(latencies, 95)),
    totalInputTokens,
    totalOutputTokens,
    totalCostUsd,
    avgCostUsd:
      total === 0 ? 0 : Math.round((totalCostUsd / total) * 1_000_000) / 1_000_000,
  }
}

export function renderEvalsMarkdown(params: {
  summary: EvalSummary
  items: EvalRunItem[]
  modelId: string
  clockIso: string
  dbMode: string
  runAtIso: string
}): string {
  const { summary, items, modelId, clockIso, dbMode, runAtIso } = params
  const lines: string[] = [
    '# Twiggy Genie — Eval Report',
    '',
    `- **Run timestamp (UTC):** \`${runAtIso}\``,
    `- **Model:** \`${modelId}\``,
    `- **Fixed clock (UTC / IST):** \`${clockIso}\` (12:30 IST lunch window)`,
    `- **Database:** \`${dbMode}\``,
    `- **Verification:** Checked directly against Postgres tables (\`cart_items\`, \`confirmations\`, \`orders\`, \`order_items\`, \`profiles\`) — never trusting model prose alone.`,
    '',
    '## Summary',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Intents run | ${summary.total} |`,
    `| Passed | ${summary.passed} / ${summary.total} (${summary.taskSuccessRate.toFixed(1)}%) |`,
    `| Constraint violations | ${summary.totalConstraintViolations} (across ${summary.intentsWithViolations} intents) |`,
    `| Avg tool calls / intent | ${summary.avgToolCalls.toFixed(2)} |`,
    `| p50 latency | ${summary.p50LatencyMs} ms |`,
    `| p95 latency | ${summary.p95LatencyMs} ms |`,
    `| Total tokens (in / out) | ${summary.totalInputTokens} / ${summary.totalOutputTokens} |`,
    `| Est. total cost (USD) | \$${summary.totalCostUsd.toFixed(6)} |`,
    `| Est. avg cost / intent | \$${summary.avgCostUsd.toFixed(6)} |`,
    '',
    '## Per-intent results',
    '',
    '| # | City | Diet / Allergens | Pass | Tools | Latency | Violations / Notes |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]

  for (const item of items) {
    const profileLabel = `${item.diet}${item.allergens.length ? ` (no ${item.allergens.join(', ')})` : ''}`
    const notes = [
      ...item.constraintViolations.map((v) => `VIOLATION: ${v}`),
      ...item.failures,
    ]
      .join('; ')
      .replace(/\|/g, '\\|')
    lines.push(
      `| ${item.id} | ${item.city} | ${profileLabel} | ${item.passed ? 'PASS' : 'FAIL'} | ${item.toolCalls} | ${item.latencyMs} ms | ${notes || '—'} |`
    )
  }

  lines.push('')
  lines.push('## Reproduce')
  lines.push('')
  lines.push('```bash')
  lines.push('GROQ_API_KEY=gsk_... npm run eval')
  lines.push('# Optional: run 25 intents or against Neon')
  lines.push('GROQ_API_KEY=gsk_... npm run eval -- --limit 25')
  lines.push('```')
  lines.push('')

  return lines.join('\n')
}
