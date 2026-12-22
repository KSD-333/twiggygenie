'use client'

import { useState } from 'react'
import { Check, ChevronDown, LoaderCircle, Wrench, X } from 'lucide-react'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { formatMs } from '@/lib/format'
import type { ToolCall } from '@/lib/types'
import { cn } from '@/lib/utils'

function StatusMark({ status }: { status: ToolCall['status'] }) {
  if (status === 'running') {
    return (
      <LoaderCircle
        className="size-3.5 shrink-0 animate-spin text-accent-strong"
        aria-hidden="true"
      />
    )
  }
  if (status === 'success') {
    return (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-veg/15 text-veg">
        <Check className="size-3" strokeWidth={3} aria-hidden="true" />
      </span>
    )
  }
  if (status === 'error') {
    return (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
        <X className="size-3" strokeWidth={3} aria-hidden="true" />
      </span>
    )
  }
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      <span className="size-2 rounded-full bg-muted-foreground/40" />
    </span>
  )
}

function statusText(call: ToolCall): string {
  if (call.status === 'running') return 'running'
  if (call.status === 'pending') return 'queued'
  if (call.status === 'error') {
    return call.durationMs != null ? `failed · ${formatMs(call.durationMs)}` : 'failed'
  }
  return call.durationMs != null ? formatMs(call.durationMs) : 'done'
}

export function ToolTrace({ calls }: { calls: ToolCall[] }) {
  const hasRunning = calls.some((call) => call.status === 'running')
  const [open, setOpen] = useState(hasRunning)

  const totalMs = calls.reduce((sum, call) => sum + (call.durationMs ?? 0), 0)
  const running = calls.find((call) => call.status === 'running')
  const failed = calls.filter((call) => call.status === 'error').length

  const summary = hasRunning
    ? `Running ${running?.name ?? 'tool'}…`
    : `${calls.length} tool call${calls.length === 1 ? '' : 's'} · ${formatMs(totalMs)}${failed ? ` · ${failed} failed` : ''}`

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="w-full max-w-[560px] overflow-hidden rounded-xl border bg-card/70"
    >
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset">
        {hasRunning ? (
          <LoaderCircle
            className="size-3.5 shrink-0 animate-spin text-accent-strong"
            aria-hidden="true"
          />
        ) : (
          <Wrench className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">{summary}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'ml-auto size-4 shrink-0 transition-transform duration-200',
            open && 'rotate-180'
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t">
        <ol className="divide-y">
          {calls.map((call) => (
            <li key={call.id} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <StatusMark status={call.status} />
                <span className="truncate text-[13px] font-semibold tracking-tight text-foreground">
                  {call.name}
                </span>
                <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                  · {call.label}
                </span>
                <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                  {statusText(call)}
                </span>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Input
                  </p>
                  <pre className="mt-1 overflow-x-auto rounded-lg bg-muted/70 p-2 font-sans text-xs leading-relaxed text-foreground/85">
                    {JSON.stringify(call.input, null, 2)}
                  </pre>
                </div>
                {call.error ? (
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-destructive">
                      Error
                    </p>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-destructive/10 p-2 font-sans text-xs leading-relaxed text-destructive">
                      {call.error}
                    </pre>
                  </div>
                ) : call.output !== undefined ? (
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Output
                    </p>
                    <pre className="mt-1 overflow-x-auto rounded-lg bg-muted/70 p-2 font-sans text-xs leading-relaxed text-foreground/85">
                      {JSON.stringify(call.output, null, 2)}
                    </pre>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  )
}
