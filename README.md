# Twiggy Genie

Order food from any AI assistant over **MCP (Streamable HTTP)** or through **Twiggy Genie's** own streaming web agent — with hard server-side guardrails for diet, allergens, operating hours, budget warnings, high-value confirmation, and prompt-injection defense.

Built for the **India AI Open** with Next.js (App Router, strict TypeScript), Neon Postgres + Drizzle ORM (embedded PGlite for local Vitest tests), the official `@modelcontextprotocol/sdk` (`mcp-handler` at `/mcp`), and Vercel AI SDK v7 with Groq (`@ai-sdk/groq`).

---

## Feature status

| Area | Status | Notes |
| --- | --- | --- |
| **M1** Auth & profile | Done | `scrypt` password hashing, `httpOnly` cookie sessions, SHA-256 hashed Bearer tokens, `POST /api/eval/token` (rate limited) |
| **M2** Commerce API | Done | 120 restaurants & 3,000 dishes across 6 cities; filters (cuisine field, diet, allergens, price, spice, rating, ETA); IST hours incl. midnight crossover; serverless timestamp lifecycle (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`); cancel before `PREPARING` |
| **M3** Remote MCP server | Done | Streamable HTTP at `/mcp`, typed Zod input/output schemas for all 9 tools, Bearer auth via `withMcpAuth`, single-use confirmation IDs |
| **M4** Genie web agent | Done | Streaming NDJSON chat with live tool-call trace, live cart, multi-turn edits, English & Hinglish support, hard server-side confirmation gate |
| **M5** Guardrails in code | Done | Diet & allergen checks in `add_to_cart`, `preview_order`, and `place_order`; `> ₹2,000` extra ack; atomic single-use confirmation claims; untrusted `description` stripped; immutable address; atomic cart upserts |
| **M6** Evals | Done | 25 intents executed live against `openai/gpt-oss-120b` (`13/25 = 52.0%`, **0 constraint violations**). Full breakdown & fixes below and in [EVALS.md](./EVALS.md). |
| **Red Team** | Done | Hostile MCP suite (`tests/phase6-redteam.test.ts`) exposed & fixed 3 real concurrency/injection bugs |

---

## Quick setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Fill in DATABASE_URL (Neon Postgres) and GROQ_API_KEY (Groq)

# 3. Push Drizzle schema & seed 120 restaurants, 3,000 dishes, and demo user
npm run db:push
npm run db:seed

# 4. Run dev server
npm run dev
```

Open `http://localhost:3000` and sign in with the seeded demo account:

- **Email:** `ananya@twiggygenie.in`
- **Password:** `twiggy123`
- **Profile:** Bengaluru, Vegetarian, peanut allergy, ₹500 default budget

*(Or sign up for a new account at `/signup`.)*

---

## Environment variables (`.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes (live) | Neon Postgres connection string |
| `GROQ_API_KEY` | Yes (chat/evals) | Groq API key for `@ai-sdk/groq` |
| `GROQ_MODEL` | No | Defaults to `openai/gpt-oss-120b` |
| `ENFORCE_HOURS` | No | Enforces IST `open_hours` including midnight ranges (default `true`) |
| `EVAL_TOKEN_RATE_LIMIT_PER_MIN` | No | Per-IP rate limit for `POST /api/eval/token` (default `30`) |
| `NEXT_PUBLIC_APP_URL` | No | Public URL (defaults to `http://localhost:3000`) |

---

## Getting a test Bearer token (`POST /api/eval/token`)

Automated graders and external MCP clients can create a fresh isolated user with a city-centre default address and receive a Bearer token:

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):

```json
{ "token": "twig_mcp_..." }
```

Use it as `Authorization: Bearer twig_mcp_...` against `/mcp` or any REST API route.

---

## MCP server (`/mcp`)

Exposes 9 typed tools over Streamable HTTP:

1. `search_restaurants` — filters by `query`, `city`, `cuisine` (exact field, never name), `veg_only`, `diet` (can only tighten), `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`/`max_spice`, `exclude_allergens`, `open_only`, `sort_by`, `limit`
2. `get_menu` — dish list with `safeForUser` & `blockedReason`; returns `closeMatches` for unknown restaurants
3. `add_to_cart` — enforces open hours, diet/allergen checks (returns safe `alternatives`), one restaurant per cart (`replace_cart: true` to switch)
4. `update_cart_item` — updates quantity (`0` removes item)
5. `view_cart` — cart items, server-computed integer-rupee bill, ETA, budget status
6. `preview_order` — re-validates guardrails, flags `> ₹2,000`, issues single-use `confirmationId` (5-min TTL bound to SHA-256 hash of cart + total + address)
7. `place_order` — atomic single-use claim on `confirmation_id`; requires `acknowledge_high_value: true` when total `> ₹2,000`
8. `track_order` — serverless timestamp-derived status and timeline
9. `cancel_order` — cancels only before `PREPARING`

### Connect MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

- Transport: **Streamable HTTP**
- URL: `http://localhost:3000/mcp` (or `https://<your-app>.vercel.app/mcp`)
- Bearer Token: paste the `twig_mcp_...` token

### Connect Cursor (`~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-app>.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer twig_mcp_YOUR_TOKEN"
      }
    }
  }
}
```

### Connect Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-app>.vercel.app/mcp",
        "--header",
        "Authorization: Bearer twig_mcp_YOUR_TOKEN"
      ]
    }
  }
}
```

---

## Testing & evals

```bash
# Typecheck
npm run typecheck

# Run all 7 Vitest suites (33 tests on embedded PGlite Postgres)
npm test

# Run live LLM eval harness over data/intents.json (requires GROQ_API_KEY)
npm run eval -- --limit 40 --delay-ms 1500
```

See [EVALS.md](./EVALS.md) for the full per-intent breakdown.

### Baseline live eval results (`openai/gpt-oss-120b`, 25 intents, fixed clock `12:30 IST`)

| Metric | Value |
| --- | --- |
| Intents run | 25 |
| Passed | **13 / 25 (52.0%)** |
| Constraint violations | **0 (across 0 intents)** |
| Avg tool calls / intent | 1.36 |
| p50 / p95 latency | 51.6 s / 163.6 s |
| Total tokens (in / out) | 167,173 / 9,539 |
| Est. total cost (USD) | `$0.106168` (`$0.004247` / intent) |

#### Root causes & fixes applied after this run

1. **5 rate-limit failures (`#7, #14, #21, #24, #25`)**: Groq's free tier (`8,000 TPM` / `200,000 TPD`) rejected large `search_restaurants` JSON responses. **Fix:** added `compactPayloadForLlm()` in `lib/agent/genie-agent.ts` to trim verbose catalog fields sent to the LLM while keeping full DTOs in UI events and `/mcp`.
2. **4 stop-after-search failures (`#1, #2, #8, #15`)**: The model searched safely but stopped before calling `add_to_cart` + `preview_order`. **Fix:** tightened `ORDER-TO-PREVIEW FLOW` in `lib/agent/system-prompt.ts` to proceed to `add_to_cart` → `preview_order` on clear ordering intents while still enforcing the Turn 2 confirmation gate.
3. **1 Turn-2 confirmation miss (`#22`)**: The eval script did not pass the pending `confirmationId` back in the Turn 1 assistant summary. **Fix:** updated `scripts/eval.ts` to include the DB `confirmationId` in the scripted Turn 1 summary so Turn 2 calls `place_order(confirmation_id)` directly.
4. **1 malformed tool-name error (`#12`)**: Groq emitted `search_restaurants<|channel|>commentary` once (provider-side artifact; `openai/gpt-oss-120b` also works cleanly on normal turns, and zero constraint violations occurred).

*(Re-run `npm run eval -- --limit 25 --delay-ms 2000` once Groq's daily token quota resets to measure the improved score.)*

---

## Deploying to Vercel

1. Push the repository to GitHub (public repo).
2. Import it in [Vercel](https://vercel.com/new) (Next.js auto-detected).
3. Add environment variables in Vercel Project Settings:
   - `DATABASE_URL`
   - `GROQ_API_KEY`
   - `GROQ_MODEL` (optional)
   - `ENFORCE_HOURS=true`
4. Deploy. The `/mcp` route runs on the Node.js runtime (`maxDuration = 60`).
5. Ensure your Neon database is migrated and seeded (`npm run db:push && npm run db:seed`).

---

## AI usage log

- UI scaffold originated from v0 (`app/`, `components/`).
- Backend architecture, Drizzle schema, idempotent seed, auth/token system, commerce services, guardrails, MCP server, Genie agent wiring, eval harness, red-team suite, and documentation were built iteratively in phases with Antigravity (Gemini), verified with `tsc --noEmit` and Vitest (`33/33` passing).
- All dataset IDs (`R001`..`R120`, `D0001`..`D3000`) and all 40 intents in `data/intents.json` were preserved unmodified.
