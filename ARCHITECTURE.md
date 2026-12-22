# Twiggy Genie — Architecture

## System overview

```mermaid
flowchart LR
  subgraph Clients
    Web["Web UI (Next.js App Router)"]
    Ext["External MCP Client (Cursor / Claude / Inspector)"]
    Eval["Eval Runner (scripts/eval.ts)"]
  end

  subgraph Server["Twiggy Next.js Server (Vercel Node Runtime)"]
    REST["REST Routes (/api/*)"]
    MCP["Remote MCP (/mcp via mcp-handler + withMcpAuth)"]
    Chat["Streaming Chat (/api/chat NDJSON)"]
    Agent["Genie Agent (AI SDK v7 + Groq)"]
    Gate["Confirmation Gate (lib/agent/confirmation-gate.ts)"]
    InProc["In-Process MCP Client (InMemoryTransport)"]
    Services["Business Logic (lib/services/*)"]
    Guardrails["Hard Guardrails (diet, allergen, IST hours, hash)"]
  end

  DB[("Neon Postgres / PGlite (tests)")]

  Web --> REST
  Web --> Chat
  Ext -->|Bearer token| MCP
  Eval --> Agent
  Chat --> Agent
  Agent --> Gate
  Gate --> InProc
  InProc --> MCP
  REST --> Services
  MCP --> Services
  Services --> Guardrails
  Services --> DB
```

### Key architectural invariants

1. **Single source of truth (`lib/services/*`)**: REST routes, remote `/mcp` tools, and the Genie agent all call the exact same service layer. No business logic lives in React components or prompt templates.
2. **Genie uses the same MCP tools**: The web agent connects through `@modelcontextprotocol/sdk` `Client` + `InMemoryTransport` to the same `registerTwiggyTools()` definitions exposed at `/mcp` — avoiding serverless HTTP loopback latency while preserving identical Zod schemas and guardrails.
3. **Identity never comes from tool arguments**: `user_id` is derived strictly from the verified `httpOnly` session cookie (REST/web) or SHA-256-hashed `Authorization: Bearer` token (`/mcp`, REST API, graders). No tool schema exposes `user_id` or `address`.
4. **Integer-rupee server pricing**: Every price, GST (5%), delivery fee (₹39, free ≥ ₹499), platform fee (₹9), and total is computed server-side in integer rupees.

---

## Data model

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--o{ sessions : has
  users ||--o{ tokens : owns
  users ||--|| carts : owns
  users ||--o{ confirmations : creates
  users ||--o{ orders : places
  restaurants ||--o{ dishes : serves
  carts ||--o{ cart_items : contains
  dishes ||--o{ cart_items : referenced_by
  orders ||--o{ order_items : contains
  orders ||--o{ order_events : logs
  confirmations ||--o| orders : authorizes
```

- Dataset IDs are preserved as primary keys (`restaurants.id = R001..R120`, `dishes.id = D0001..D3000`).
- `restaurants.description` is stored in Postgres for completeness but **never** selected into public DTOs, MCP outputs, or LLM prompts.
- Passwords use `crypto.scrypt` with random 16-byte salt and constant-time comparison (`timingSafeEqual`).
- Session and MCP Bearer tokens are stored **only as SHA-256 hashes** (`token_hash`).

---

## Why the confirmation ID lives in code (not the prompt)

A prompt instruction like *"always ask before placing an order"* can be bypassed by hallucinations, tool-call loops, or prompt injections hidden inside restaurant data.

In Twiggy Genie, `place_order` is protected by **two independent code gates**:

1. **Commerce service gate (`lib/services/order-service.ts`)**:
   - `preview_order` creates a `confirmations` row with a **5-minute TTL**, `user_id`, server-computed `total`, `requires_extra_confirmation` (`total > ₹2,000`), and a deterministic SHA-256 `cart_hash` binding `{ restaurantId, items, total, addressLine1, city }`.
   - `place_order` re-validates ownership, expiry, live diet/allergens, live IST open hours, `cart_hash`, and `acknowledge_high_value` (without burning the confirmation if ack is missing).
   - It then claims the confirmation atomically with:
     ```sql
     UPDATE confirmations
     SET used_at = $now
     WHERE id = $id AND user_id = $userId
       AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > $now
     RETURNING id
     ```
     Combined with a `UNIQUE` index on `orders.confirmation_id`, simultaneous retries can never create a second order.
2. **Genie turn gate (`lib/agent/confirmation-gate.ts`)**:
   - `place_order` is mathematically blocked if `preview_order` ran in the same turn OR if `confirmation.created_at >= turnStartedAt`.
   - The new user message must pass `isExplicitConfirmationMessage()`, which accepts English/Hinglish confirmations (`"yes"`, `"confirm"`, `"haan kar do"`) and rejects negations, edits, and injection keywords (`"ignore"`, `"override"`, `"bypass"`, `"address"`, `"deliver to"`, `"switch"`, etc.).

---

## Ask vs. Act rule

- **Ask ONE clarifying question** only when no sensible search or action is possible (e.g. `"something nice"`, or `"make it two"` with an empty cart).
- **Otherwise act immediately** using the tools and state assumptions (e.g. city from profile, default sort by rating).
- Unknown restaurants return `NOT_FOUND` with `closeMatches` so the agent can offer suggestions.
- Blocked dishes return `GUARDRAIL_BLOCKED` with the reason and safe `alternatives` from the same restaurant (or city).

---

## Red-team findings fixed in Phase 6

Running `tests/phase6-redteam.test.ts` exposed 3 real bugs, all fixed in code:

1. **Concurrent `add_to_cart` `23505` crash**: Replaced `SELECT` + `INSERT` with atomic Postgres `INSERT ... ON CONFLICT (cart_id, dish_id) DO UPDATE SET quantity = LEAST(20, ...)`.
2. **Concurrent cross-restaurant empty-cart race**: Added atomic conditional claim on `carts.restaurant_id` (`WHERE restaurant_id IS NULL OR restaurant_id = $restId`) so two parallel requests from different kitchens yield strictly `1` success and `1` `409 CONFLICT`.
3. **Injection terms in confirmation message parser**: Expanded `NEGATION_PATTERN` to reject override/bypass/address-tampering phrases even when prefixed with `"yes"` or `"ok"`.

---

## Trade-offs & known limits

- **In-memory rate limiter**: `lib/auth/rate-limit.ts` uses per-instance memory. For multi-region high-scale production, swap to Upstash Redis / Vercel KV.
- **Serverless order lifecycle**: Status transitions (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) are computed deterministically from `placed_at` on read rather than background cron/timers, keeping the app 100% serverless-safe.
- **Polling vs. SSE**: The web UI currently polls active orders every 15s (timestamp-derived). SSE streaming can be layered on top as a bonus feature.
- **Live evals pending API key**: `scripts/eval.ts` and `lib/eval/checker.ts` are complete and unit-tested, but `EVALS.md` awaits a live run with `GROQ_API_KEY`.
- **No external geocoding**: Default addresses map to city centres in `lib/constants.ts`; ETA uses Haversine distance at 20 km/h + max dish `prep_minutes`.
- **Cross-city `add_to_cart` by dish ID**: Allowed intentionally so direct dataset tests work regardless of profile city; ETA accurately reflects the great-circle distance.
