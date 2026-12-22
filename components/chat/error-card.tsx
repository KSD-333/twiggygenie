'use client'

import { RotateCw, WifiOff } from 'lucide-react'

import { Button } from '@/components/ui/button'

export function ErrorCard({
  message,
  retryPrompt,
  busy,
  onRetry,
}: {
  message: string
  retryPrompt: string
  busy: boolean
  onRetry: (prompt: string) => void
}) {
  return (
    <div
      role="alert"
      className="w-full max-w-[460px] rounded-2xl border border-destructive/35 bg-destructive/[0.05] p-3.5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <WifiOff className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[15px] font-semibold">
            That didn&apos;t go through
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            {message}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3 h-9 rounded-full px-4 font-semibold"
        onClick={() => onRetry(retryPrompt)}
        disabled={busy}
      >
        <RotateCw aria-hidden="true" />
        Try again
      </Button>
    </div>
  )
}
