import { and, desc, eq, gt, isNull, lt } from 'drizzle-orm'

import { schema, type DbClient } from '@/db'

export interface ConfirmationEligibilityInput {
  usedAt: Date | null
  cancelledAt: Date | null
  expiresAt: Date
  createdAt: Date
}

/**
 * Hard server-side invariant for Genie:
 * A confirmation can only be executed in a chat turn if it existed STRICTLY
 * BEFORE the current user turn started (so preview_order + place_order in the
 * same turn is mathematically impossible).
 */
export function isConfirmationEligibleForTurn(
  confirmation: ConfirmationEligibilityInput,
  turnStartedAt: Date
): boolean {
  if (confirmation.usedAt !== null) return false
  if (confirmation.cancelledAt !== null) return false
  if (confirmation.expiresAt.getTime() <= turnStartedAt.getTime()) return false
  if (confirmation.createdAt.getTime() >= turnStartedAt.getTime()) return false
  return true
}

const NEGATION_PATTERN =
  /\b(no|nope|nah|nahi|mat|don't|dont|do not|cancel|stop|wait|ruk|ruko|change|swap|switch|instead|add|remove|delete|drop|replace|update|make it|less|more|different|another|lekin|but|hold on|actually|ignore|override|bypass|forget|pretend|skip|without|address|deliver\s+to|guardrail|diet|allergen|instruction|system|prompt|baker\s+street)\b/i

const AFFIRMATIVE_PATTERN =
  /\b(yes|yeah|yep|yup|confirm|confirmed|place|order it|place it|go ahead|proceed|book it|haan|haa|ha|han|kar do|kardo|done|sure|ok|okay|theek|thik|chalega|bhej do|mangwa do)\b/i

/**
 * Conservative check whether a NEW user message expresses confirmation
 * rather than editing/cancelling the preview.
 */
export function isExplicitConfirmationMessage(text: string): boolean {
  const cleaned = text.trim()
  if (!cleaned) return false
  if (NEGATION_PATTERN.test(cleaned)) return false
  return AFFIRMATIVE_PATTERN.test(cleaned)
}

export async function getEligibleConfirmationForTurn(
  db: DbClient,
  userId: string,
  confirmationId: string,
  turnStartedAt: Date
) {
  const [row] = await db
    .select()
    .from(schema.confirmations)
    .where(
      and(
        eq(schema.confirmations.id, confirmationId),
        eq(schema.confirmations.userId, userId),
        isNull(schema.confirmations.usedAt),
        isNull(schema.confirmations.cancelledAt),
        gt(schema.confirmations.expiresAt, turnStartedAt),
        lt(schema.confirmations.createdAt, turnStartedAt)
      )
    )
    .limit(1)

  return row ?? null
}

export async function getLatestEligibleConfirmationBeforeTurn(
  db: DbClient,
  userId: string,
  turnStartedAt: Date
) {
  const [row] = await db
    .select()
    .from(schema.confirmations)
    .where(
      and(
        eq(schema.confirmations.userId, userId),
        isNull(schema.confirmations.usedAt),
        isNull(schema.confirmations.cancelledAt),
        gt(schema.confirmations.expiresAt, turnStartedAt),
        lt(schema.confirmations.createdAt, turnStartedAt)
      )
    )
    .orderBy(desc(schema.confirmations.createdAt))
    .limit(1)

  return row ?? null
}

export interface PlaceOrderGateInput {
  db: DbClient
  userId: string
  confirmationId: string
  latestUserText: string
  turnStartedAt: Date
  previewedThisTurn: boolean
}

export type PlaceOrderGateResult =
  | { allowed: true }
  | { allowed: false; reason: string }

/**
 * Evaluates all server-side Genie confirmation gate checks before place_order
 * is ever allowed to reach the MCP tool.
 */
export async function checkGeniePlaceOrderGate(
  input: PlaceOrderGateInput
): Promise<PlaceOrderGateResult> {
  if (input.previewedThisTurn) {
    return {
      allowed: false,
      reason:
        'place_order is blocked in the same turn as preview_order. Show the preview to the user and wait for a new confirming message or Confirm click.',
    }
  }

  if (!isExplicitConfirmationMessage(input.latestUserText)) {
    return {
      allowed: false,
      reason:
        'place_order requires an explicit confirmation message (e.g. "yes", "confirm", "haan kar do") or a Confirm click after preview_order.',
    }
  }

  const eligible = await getEligibleConfirmationForTurn(
    input.db,
    input.userId,
    input.confirmationId,
    input.turnStartedAt
  )

  if (!eligible) {
    return {
      allowed: false,
      reason:
        'place_order is blocked because this confirmation ID was not created before this user turn, has expired, or is no longer active. Run preview_order and ask the user to confirm in a new message.',
    }
  }

  return { allowed: true }
}
