import { formatDietClass } from '@/lib/format'
import type { DietClass } from '@/lib/types'
import { cn } from '@/lib/utils'

export function DietMark({
  diet,
  label = true,
  className,
}: {
  diet: DietClass
  label?: boolean
  className?: string
}) {
  const tone =
    diet === 'veg'
      ? 'text-veg'
      : diet === 'egg'
        ? 'text-egg'
        : 'text-nonveg'
  const name = formatDietClass(diet)

  return (
    <span className={cn('inline-flex items-center gap-1.5', tone, className)}>
      <svg
        viewBox="0 0 16 16"
        className="size-4 shrink-0"
        role={label ? undefined : 'img'}
        aria-label={label ? undefined : name}
        aria-hidden={label ? true : undefined}
      >
        <rect
          x="1.25"
          y="1.25"
          width="13.5"
          height="13.5"
          rx="1.75"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        {diet === 'veg' && <circle cx="8" cy="8" r="3.5" fill="currentColor" />}
        {diet === 'egg' && (
          <ellipse cx="8" cy="8" rx="3" ry="3.9" fill="currentColor" />
        )}
        {diet === 'nonveg' && (
          <path d="M8 4.1 12.2 11.5H3.8L8 4.1Z" fill="currentColor" />
        )}
      </svg>
      {label && <span className="text-xs font-semibold">{name}</span>}
    </span>
  )
}
