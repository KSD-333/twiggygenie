import Image from 'next/image'
import { MapPin } from 'lucide-react'

import { Logo, LogoMark } from '@/components/logo'
import { ThemeToggle } from '@/components/theme-toggle'

const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
]

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-ink p-10 text-ink-foreground lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -bottom-24 text-primary/10"
        >
          <LogoMark className="size-[420px]" />
        </div>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <Logo tone="ink" href="/login" />
          <span className="rounded-full border border-ink-foreground/20 px-3 py-1 text-xs font-medium text-ink-muted">
            Now serving 6 cities
          </span>
        </div>

        <div className="relative z-10 my-10">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
            Your food-ordering genie
          </p>
          <h2 className="mt-4 font-display text-4xl leading-[1.04] font-bold tracking-tight text-balance text-ink-foreground xl:text-5xl">
            Hungry? Just say it.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-muted">
            Twiggy reads the menu, checks your allergies and diet, watches your
            budget, and builds an order you confirm in one tap.
          </p>

          <div
            aria-hidden="true"
            className="relative mt-10 h-60 w-full max-w-md"
          >
            <div className="absolute top-6 left-0 w-40 rotate-[-7deg] overflow-hidden rounded-3xl border-4 border-ink bg-ink shadow-2xl xl:w-44">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/dishes/hyderabadi-chicken-biryani.webp"
                  alt=""
                  fill
                  loading="eager"
                  sizes="200px"
                  className="object-cover"
                />
              </div>
            </div>
            <div className="absolute top-0 left-1/2 z-10 w-44 -translate-x-1/2 rotate-[3deg] overflow-hidden rounded-3xl border-4 border-ink bg-ink shadow-2xl xl:w-48">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/dishes/paneer-tikka-masala.webp"
                  alt=""
                  fill
                  loading="eager"
                  sizes="220px"
                  className="object-cover"
                />
              </div>
            </div>
            <div className="absolute top-10 right-0 w-36 rotate-[8deg] overflow-hidden rounded-3xl border-4 border-ink bg-ink shadow-2xl xl:w-40">
              <div className="relative aspect-[4/3]">
                <Image
                  src="/dishes/gulab-jamun.webp"
                  alt=""
                  fill
                  loading="eager"
                  sizes="180px"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-muted">
          <MapPin className="size-4 text-primary" aria-hidden="true" />
          <span>{CITIES.join(' · ')}</span>
        </div>
      </aside>

      <main className="flex min-h-dvh flex-col">
        <div className="flex items-center justify-between p-4 lg:justify-end lg:px-8 lg:pt-6">
          <Logo className="lg:hidden" href="/" />
          <ThemeToggle />
        </div>

        <div className="flex flex-1 items-center justify-center px-4 pt-2 pb-10 sm:px-8">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>

        <p className="px-4 pb-6 text-center text-xs text-muted-foreground">
          Twiggy Genie · Food ordering for India
        </p>
      </main>
    </div>
  )
}
