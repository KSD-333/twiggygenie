import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

export type ServiceErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'GUARDRAIL_BLOCKED'
  | 'RESTAURANT_CLOSED'
  | 'CONFIRMATION_INVALID'
  | 'HIGH_VALUE_ACK_REQUIRED'
  | 'INTERNAL_ERROR'

export class ServiceError extends Error {
  readonly code: ServiceErrorCode
  readonly status: number
  readonly details?: Record<string, unknown>

  constructor(
    code: ServiceErrorCode,
    message: string,
    status: number,
    details?: Record<string, unknown>
  ) {
    super(message)
    this.name = 'ServiceError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { code?: string; cause?: { code?: string } }
  return err.code === '23505' || err.cause?.code === '23505'
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof ServiceError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.status }
    )
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: 'BAD_REQUEST',
          message: 'Invalid request payload.',
          details: { issues: error.flatten().fieldErrors },
        },
      },
      { status: 400 }
    )
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      {
        error: {
          code: 'BAD_REQUEST',
          message: 'Malformed JSON body.',
        },
      },
      { status: 400 }
    )
  }

  console.error('[api] unhandled error:', error)
  return NextResponse.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on the server.',
      },
    },
    { status: 500 }
  )
}
