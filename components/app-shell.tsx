'use client'

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { MapPin, MessageCircle, ReceiptText, UserRound } from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { Logo } from '@/components/logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/chat', label: 'Chat', icon: MessageCircle },
  { href: '/orders', label: 'Orders', icon: ReceiptText },
  { href: '/profile', label: 'Profile', icon: UserRound },
]

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { profile, activeOrders, authStatus } = useApp()
  const liveOrders = activeOrders.length

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      router.replace('/login')
    }
  }, [authStatus, router])

  if (authStatus === 'loading' || authStatus === 'unauthenticated') {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
        Loading Twiggy Genie…
      </div>
    )
  }

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-[70] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b bg-background/90 px-4 backdrop-blur-sm lg:px-6">
        <div className="flex items-center gap-6">
          <Logo />

          <nav aria-label="Primary" className="hidden lg:block">
            <ul className="flex items-center gap-1 rounded-full border bg-card p-1 shadow-sm">
              {NAV.map((item) => {
                const active = isActive(item.href)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                        active
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <item.icon className="size-4" aria-hidden="true" />
                      {item.label}
                      {item.href === '/orders' && liveOrders > 0 && (
                        <>
                          <span
                            className="ml-0.5 size-1.5 rounded-full bg-veg"
                            aria-hidden="true"
                          />
                          <span className="sr-only">
                            , {liveOrders} live
                          </span>
                        </>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-[13px] font-medium text-muted-foreground sm:inline-flex">
            <MapPin
              className="size-3.5 text-accent-strong"
              aria-hidden="true"
            />
            {profile.city}
          </span>
          <ThemeToggle />
          <Link
            href="/profile"
            aria-label={`Open ${profile.name}'s profile`}
            className="ml-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {initials(profile.name)}
          </Link>
        </div>
      </header>

      <main
        id="main"
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {children}
      </main>

      <nav
        aria-label="Primary mobile"
        className="shrink-0 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-3">
          {NAV.map((item) => {
            const active = isActive(item.href)
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-medium transition-colors focus-visible:bg-accent focus-visible:outline-none',
                    active
                      ? 'text-accent-strong'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'relative flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                      active && 'bg-accent'
                    )}
                  >
                    <item.icon className="size-[18px]" aria-hidden="true" />
                    {item.href === '/orders' && liveOrders > 0 && (
                      <span
                        className="absolute top-0.5 right-2.5 size-1.5 rounded-full bg-veg ring-2 ring-background"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  {item.label}
                  {item.href === '/orders' && liveOrders > 0 && (
                    <span className="sr-only">, {liveOrders} live</span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
