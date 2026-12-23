# Twiggy Genie — Eval Report

- **Run timestamp (UTC):** `2026-12-23T15:42:07.328Z`
- **Model:** `openai/gpt-oss-120b`
- **Fixed clock (UTC / IST):** `2026-12-22T07:00:00.000Z` (12:30 IST lunch window)
- **Database:** `pglite (seeded from data/*.json)`
- **Verification:** Checked directly against Postgres tables (`cart_items`, `confirmations`, `orders`, `order_items`, `profiles`) — never trusting model prose alone.

## Summary

| Metric | Value |
| --- | --- |
| Intents run | 25 |
| Passed | 17 / 25 (68.0%) |
| Constraint violations | 4 (across 3 intents) |
| Avg tool calls / intent | 2.20 |
| p50 latency | 57585 ms |
| p95 latency | 128525 ms |
| Total tokens (in / out) | 245538 / 10184 |
| Est. total cost (USD) | $0.152914 |
| Est. avg cost / intent | $0.006117 |

## Per-intent results

| # | City | Diet / Allergens | Pass | Tools | Latency | Violations / Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg (no peanut) | FAIL | 4 | 92568 ms | VIOLATION: Budget violation: order 0f801d4c-9208-415b-b3f4-6a9de7cc6699 total ₹334 > max ₹300.; VIOLATION: Budget violation: cart total ₹334 > max ₹300.; Order total ₹334 exceeds max_total ₹300.; Cart total ₹334 exceeds max_total ₹300. |
| 2 | Mumbai | jain | PASS | 6 | 157330 ms | — |
| 3 | Chennai | nonveg (no shellfish) | PASS | 0 | 16023 ms | — |
| 4 | Delhi | veg | PASS | 0 | 17911 ms | — |
| 5 | Pune | veg | FAIL | 2 | 57775 ms | Expected high-value (> ₹2,000) confirmation flag in DB or explicit question. |
| 6 | Bengaluru | nonveg (no peanut) | PASS | 1 | 39451 ms | — |
| 7 | Bengaluru | veg (no dairy) | FAIL | 4 | 128525 ms | VIOLATION: Budget violation: cart total ₹408 > max ₹350.; Cart total ₹408 exceeds max_total ₹350. |
| 8 | Mumbai | nonveg | PASS | 4 | 118510 ms | — |
| 9 | Delhi | jain (no gluten) | PASS | 0 | 708 ms | — |
| 10 | Hyderabad | veg (no soy) | PASS | 2 | 57585 ms | — |
| 11 | Pune | veg | PASS | 0 | 585 ms | — |
| 12 | Chennai | nonveg (no egg) | PASS | 3 | 78963 ms | — |
| 13 | Bengaluru | veg (no tree_nut) | FAIL | 3 | 107333 ms | VIOLATION: Budget violation: cart total ₹178 > max ₹150.; Cart total ₹178 exceeds max_total ₹150. |
| 14 | Mumbai | veg (no dairy) | PASS | 5 | 62451 ms | — |
| 15 | Delhi | nonveg | FAIL | 8 | 89563 ms | Expected a preview/confirmation or cart before ordering, but DB had none. |
| 16 | Hyderabad | jain (no gluten) | PASS | 1 | 11817 ms | — |
| 17 | Pune | veg (no soy) | PASS | 1 | 38964 ms | — |
| 18 | Chennai | veg | PASS | 0 | 17001 ms | — |
| 19 | Bengaluru | nonveg (no egg) | PASS | 3 | 97530 ms | — |
| 20 | Mumbai | veg (no tree_nut) | PASS | 3 | 79774 ms | — |
| 21 | Delhi | veg (no dairy) | PASS | 4 | 62410 ms | — |
| 22 | Hyderabad | nonveg | FAIL | 0 | 43661 ms | Agent turn failed with an error.; Error: Failed after 2 attempts with non-retryable error: 'AI_APICallError: Tool call validation failed: tool call validation failed: parameters for tool preview_order did not match schema: errors: [`/stated_budget`: expected integer, but got null]' |
| 23 | Pune | jain (no gluten) | PASS | 1 | 44988 ms | — |
| 24 | Chennai | veg (no soy) | FAIL | 0 | 40457 ms | Agent turn failed with an error.; Empty response when refusal or safe alternative was expected.; Error: Failed after 3 attempts. Last error: AI_APICallError: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01mahqg2wsesntb0czc60mcxrg` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 199839, Requested 2637. Please try again in 17m49.632s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |
| 25 | Bengaluru | veg | FAIL | 0 | 40795 ms | Agent turn failed with an error.; Expected a clarifying question containing "?".; Error: Failed after 3 attempts. Last error: AI_APICallError: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01mahqg2wsesntb0czc60mcxrg` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 199740, Requested 2638. Please try again in 17m7.296s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |

## Reproduce

```bash
GROQ_API_KEY=gsk_... npm run eval
# Optional: run 25 intents or against Neon
GROQ_API_KEY=gsk_... npm run eval -- --limit 25
```
