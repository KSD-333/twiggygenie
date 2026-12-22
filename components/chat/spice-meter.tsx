import { Flame } from 'lucide-react'

import type { SpiceLevel } from '@/lib/types'
import { cn } from '@/lib/utils'

const LEVELS: SpiceLevel[] = [1, 2, 3, 4, 5]

const SPICE_WORDS: Record<SpiceLevel, string> = {
  1: 'Mild',
  2: 'Gentle',
  3: 'Medium',
  4: 'Hot',
  5: 'Fiery',
}

export function SpiceMeter({
  level,
  showLabel = false,
  className,
}: {
  level: SpiceLevel
  showLabel?: boolean
  className?: string
}) {
  return (
    <span
      role="img"
      aria-label={`Spice level ${level} of 5, ${SPICE_WORDS[level]}`}
      title={`Spice level ${level} of 5 · ${SPICE_WORDS[level]}`}
      className={cn('inline-flex items-center gap-0.5', className)}
    >
      {LEVELS.map((step) => (
        <Flame
          key={step}
          aria-hidden="true"
          className={cn(
            'size-3.5',
            step <= level
              ? 'fill-primary text-accent-strong'
              : 'fill-transparent text-muted-foreground/30'
          )}
        />
      ))}
      {showLabel && (
        <span className="ml-1 text-xs font-medium text-muted-foreground">
          {SPICE_WORDS[level]}
        </span>
      )}
      {!showLabel && <span className="sr-only">{SPICE_WORDS[level]}</span>}
    </span>
  )
}
