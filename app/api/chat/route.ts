import { NextResponse } from 'next/server'
import { z } from 'zod'

import { getDb } from '@/db'
import { streamGenieTurn, type GenieStreamEvent } from '@/lib/agent/genie-agent'
import { hasGroqApiKey } from '@/lib/agent/groq-keys'
import { requireAuthUser } from '@/lib/auth/session'
import { toErrorResponse } from '@/lib/services/errors'

export const runtime = 'nodejs'
export const maxDuration = 60

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .min(1)
    .max(40),
})

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser(request)
    const body = chatRequestSchema.parse(await request.json())

    if (!hasGroqApiKey()) {
      return NextResponse.json(
        {
          error: {
            code: 'LLM_NOT_CONFIGURED',
            message:
              'GROQ_API_KEY is not configured yet. Add it to .env.local to enable live Genie chat.',
          },
        },
        { status: 503 }
      )
    }

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: GenieStreamEvent) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        }

        try {
          await streamGenieTurn({
            userId: user.id,
            db: getDb(),
            messages: body.messages,
            onEvent: send,
          })
        } catch (error) {
          console.error('[chat] stream error:', error)
          send({
            type: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Genie ran into an error while replying.',
          })
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    })
  } catch (error) {
    return toErrorResponse(error)
  }
}
