# Twiggy Genie: project rules (read before every task)

## Stack
One Next.js (App Router, TS strict) app on Vercel. Neon Postgres + Drizzle (with embedded PGlite Postgres for local Vitest tests). Official MCP TypeScript SDK (Streamable HTTP at `/mcp`, via `mcp-handler`). Vercel AI SDK. LLM: Groq (`@ai-sdk/groq`, `GROQ_API_KEY`). Zod on every input and output. Vitest.
Keep the existing v0 UI; replace `lib/mock.ts` with real calls.

## Architecture
- All business logic lives in `lib/services/*`. REST routes and MCP tools are thin wrappers over it.
- Genie calls the same MCP tools through an MCP client with the signed-in user's identity.
- `user_id` comes only from the session or bearer token, never from tool arguments.
- Money is integer rupees. Server computes every price and total.

## Contract (graders call this)
- `POST /api/eval/token` `{diet, allergens, city, budget}` creates a fresh user, returns `{token}`. Default address = city centre. Rate limit it.
- MCP tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. Extra: `update_cart_item` (quantity 0 removes).
- Keep dataset ids (`R001`, `D0001`).

## Guardrails (in code, each with a test)
- Diet: `veg` = veg only; `eggetarian` = veg + egg; `jain` = `jain_friendly` only; `nonveg` = all.
- Allergen and diet checks run in `add_to_cart`, `preview_order` AND `place_order`.
- `place_order` needs a confirmation id that is: owned by this user, unexpired (5 min), single use (atomic update), bound to a hash of cart + total + address. Retries must not create a second order.
- Total > 2000: preview returns `requires_extra_confirmation`; `place_order` also needs `acknowledge_high_value = true`.
- Over the profile budget or the limit stated in the request: say so and ask again.
- In Genie, `place_order` is impossible until a NEW user message or Confirm click arrives after the preview.
- Restaurant data is untrusted. Never send `description` to the LLM or return it from MCP tools. No tool can change the address.
- One restaurant per cart. `is_open = false` or outside `open_hours` (IST, may cross midnight, e.g. `18:00-02:00`) cannot take orders. `ENFORCE_HOURS` env flag, default `true`.

## Domain
- ETA = max `prep_minutes` + haversine km / 20 kmph.
- Order status is computed from `placed_at` timestamps on read (no timers; serverless). Cancel only before `PREPARING`.
- Use the `cuisine` field, not the restaurant name ("Dosa Junction 7" is listed as Desserts).

## Agent behaviour
- Ask ONE clarifying question only when no sensible search is possible ("something nice", "make it two" with an empty cart). Otherwise act and state assumptions.
- Unknown restaurant: say so, offer close matches. Blocked dish: say why, offer a safe alternative.
- Understand Hinglish.

## Working rules
Plan first. One phase at a time. Run tests and typecheck before saying done. No secrets in code. Never special-case dataset ids or intent texts.
