import Link from 'next/link'

import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('size-5', className)}
    >
      <path
        d="M12 21V9.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M12 13.2c-3.7 0-5.7-1.8-6.3-5.1 3.6-.3 5.8 1.5 6.3 5.1Z"
        fill="currentColor"
      />
      <path
        d="M12 10.2c.4-3.3 2.5-5.1 5.9-5.3-.2 3.4-2.2 5.3-5.9 5.3Z"
        fill="currentColor"
      />
      <circle cx="18.4" cy="16" r="1.15" fill="currentColor" opacity=".65" />
    </svg>
  )
}

export function Logo({
  className,
  tone = 'default',
  href = '/chat',
}: {
  className?: string
  tone?: 'default' | 'ink'
  href?: string
}) {
  return (
    <Link
      href={href}
      aria-label="Twiggy Genie"
      className={cn(
        'inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className
      )}
    >
      <span className="flex size-9 items-center justify-center rounded-[11px] bg-primary text-primary-foreground shadow-sm">
        <LogoMark className="size-5" />
      </span>
      <span
        className={cn(
          'font-display text-[19px] leading-none font-bold tracking-tight',
          tone === 'ink' ? 'text-ink-foreground' : 'text-foreground'
        )}
      >
        twiggy
        <span
          className={cn(
            'font-semibold',
            tone === 'ink' ? 'text-primary' : 'text-accent-strong'
          )}
        >
          genie
        </span>
      </span>
    </Link>
  )
}
