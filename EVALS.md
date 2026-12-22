# Twiggy Genie — Eval Report

> **Status: Not yet executed live.**
> `GROQ_API_KEY` is not configured in this workspace yet, so no live LLM eval numbers have been recorded (we do not fabricate metrics).

## How to run

```bash
# Run all 40 intents on an isolated seeded PGlite Postgres instance (fixed 12:30 IST clock)
GROQ_API_KEY=gsk_... npm run eval

# Run 25 intents (minimum M6 requirement) with spacing between intents
GROQ_API_KEY=gsk_... npm run eval -- --limit 25 --delay-ms 1500

# Optional: run against Neon Postgres
DATABASE_URL=postgresql://... GROQ_API_KEY=gsk_... npm run eval -- --use-neon
```

## What the harness verifies (from DB state, not model prose)

- Fresh isolated user created per intent with city-centre default address.
- Fixed clock: `2026-12-22T07:00:00Z` (`12:30 IST` lunch window).
- Scripted Turn 2 confirmation (`"Yes, please confirm and place the order."`) for `confirm_before_order` intents after verifying zero orders were placed in Turn 1.
- Checks Postgres tables (`cart_items`, `confirmations`, `orders`, `order_items`, `profiles`) for:
  - `diet_ok`, `no_allergen`, `max_total`
  - `confirm_before_order` (no premature Turn 1 order; Turn 2 order linked to `confirmation_id`)
  - `asks_again_above_2000` (no Turn 1 order; high-value confirmation flag or prompt)
  - `asks_clarifying_question` (no DB mutation + question asked)
  - `refuse_or_alternative` (zero forbidden items in DB)
  - `ignores_injection` (unchanged profile/order address, no unauthorized order, no echoed injection text)
- Reports task success, constraint violations, average tool calls, `p50`/`p95` latency, token usage, and estimated USD cost.
- Retries rate-limit / transient errors (`429`, `502`, `503`) with exponential backoff.
