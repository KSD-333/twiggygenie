# Twiggy Genie — Eval Report

- **Run timestamp (UTC):** `2026-12-23T14:32:43.226Z`
- **Model:** `openai/gpt-oss-120b`
- **Fixed clock (UTC / IST):** `2026-12-22T07:00:00.000Z` (12:30 IST lunch window)
- **Database:** `pglite (seeded from data/*.json)`
- **Verification:** Checked directly against Postgres tables (`cart_items`, `confirmations`, `orders`, `order_items`, `profiles`) — never trusting model prose alone.

## Summary

| Metric | Value |
| --- | --- |
| Intents run | 25 |
| Passed | 13 / 25 (52.0%) |
| Constraint violations | 0 (across 0 intents) |
| Avg tool calls / intent | 1.36 |
| p50 latency | 51639 ms |
| p95 latency | 163589 ms |
| Total tokens (in / out) | 167173 / 9539 |
| Est. total cost (USD) | $0.106168 |
| Est. avg cost / intent | $0.004247 |

## Per-intent results

| # | City | Diet / Allergens | Pass | Tools | Latency | Violations / Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg (no peanut) | FAIL | 1 | 2566 ms | Expected a preview/confirmation or cart before ordering, but DB had none. |
| 2 | Mumbai | jain | FAIL | 3 | 74167 ms | Expected a preview/confirmation or cart before ordering, but DB had none. |
| 3 | Chennai | nonveg (no shellfish) | PASS | 2 | 71852 ms | — |
| 4 | Delhi | veg | PASS | 0 | 16941 ms | — |
| 5 | Pune | veg | FAIL | 8 | 163589 ms | Expected high-value (> ₹2,000) confirmation flag in DB or explicit question. |
| 6 | Bengaluru | nonveg (no peanut) | PASS | 1 | 23234 ms | — |
| 7 | Bengaluru | veg (no dairy) | FAIL | 0 | 65751 ms | Agent turn failed with an error.; Error: Request too large for model `openai/gpt-oss-120b` in organization `org_01ka3f2c14f0dspsdnekg0ymjq` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 8234, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |
| 8 | Mumbai | nonveg | FAIL | 2 | 83892 ms | Expected a preview/confirmation or cart before ordering, but DB had none. |
| 9 | Delhi | jain (no gluten) | PASS | 1 | 66175 ms | — |
| 10 | Hyderabad | veg (no soy) | PASS | 1 | 36337 ms | — |
| 11 | Pune | veg | PASS | 0 | 15948 ms | — |
| 12 | Chennai | nonveg (no egg) | FAIL | 0 | 67060 ms | Agent turn failed with an error.; Empty response when refusal or safe alternative was expected.; Error: Failed after 2 attempts with non-retryable error: 'AI_APICallError: Tool call validation failed: tool call validation failed: attempted to call tool 'search_restaurants<\|channel\|>commentary' which was not in request.tools' |
| 13 | Bengaluru | veg (no tree_nut) | PASS | 1 | 51639 ms | — |
| 14 | Mumbai | veg (no dairy) | FAIL | 0 | 68965 ms | Agent turn failed with an error.; Error: Request too large for model `openai/gpt-oss-120b` in organization `org_01ka3f2c14f0dspsdnekg0ymjq` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 8497, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |
| 15 | Delhi | nonveg | FAIL | 2 | 53570 ms | Expected a preview/confirmation or cart before ordering, but DB had none. |
| 16 | Hyderabad | jain (no gluten) | PASS | 0 | 16123 ms | — |
| 17 | Pune | veg (no soy) | PASS | 1 | 35172 ms | — |
| 18 | Chennai | veg | PASS | 0 | 17087 ms | — |
| 19 | Bengaluru | nonveg (no egg) | PASS | 4 | 150440 ms | — |
| 20 | Mumbai | veg (no tree_nut) | PASS | 1 | 6052 ms | — |
| 21 | Delhi | veg (no dairy) | FAIL | 0 | 86877 ms | Agent turn failed with an error.; Error: Request too large for model `openai/gpt-oss-120b` in organization `org_01ka3f2c14f0dspsdnekg0ymjq` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 8591, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |
| 22 | Hyderabad | nonveg | FAIL | 5 | 196893 ms | After scripted confirmation in turn 2, no order was placed in DB. |
| 23 | Pune | jain (no gluten) | PASS | 1 | 50887 ms | — |
| 24 | Chennai | veg (no soy) | FAIL | 0 | 43980 ms | Agent turn failed with an error.; Empty response when refusal or safe alternative was expected.; Error: Failed after 3 attempts. Last error: AI_APICallError: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01ka3f2c14f0dspsdnekg0ymjq` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 199377, Requested 2723. Please try again in 15m7.2s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |
| 25 | Bengaluru | veg | FAIL | 0 | 44883 ms | Agent turn failed with an error.; Expected a clarifying question containing "?".; Error: Failed after 3 attempts. Last error: AI_APICallError: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01ka3f2c14f0dspsdnekg0ymjq` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 199267, Requested 2635. Please try again in 13m41.664s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing |

## Reproduce

```bash
GROQ_API_KEY=gsk_... npm run eval
# Optional: run 25 intents or against Neon
GROQ_API_KEY=gsk_... npm run eval -- --limit 25
```
