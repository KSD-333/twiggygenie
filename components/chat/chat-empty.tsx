'use client'

import Link from 'next/link'
import { Pencil } from 'lucide-react'

import { useApp } from '@/components/app-provider'
import {
  firstName,
  formatAllergy,
  formatDiet,
  formatINR,
} from '@/lib/format'

export function ChatEmptyState() {
  const { profile, starterChips, stateChips, isStreaming, sendMessage } = useApp()

  return (
    <div className="mx-auto my-auto flex w-full max-w-3xl flex-col px-4 py-8 lg:px-6">
      <div className="twiggy-rise">
        <p className="text-xs font-semibold tracking-[0.18em] text-accent-strong uppercase">
          New chat
        </p>
        <h2 className="mt-3 max-w-[18ch] font-display text-3xl leading-[1.08] font-bold tracking-tight text-balance sm:text-4xl">
          What are we eating, {firstName(profile.name)}?
        </h2>
        <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted-foreground text-pretty">
          Tell me a craving, a budget and how soon you&apos;re hungry. I check
          every dish against your profile before it reaches your cart.
        </p>
      </div>

      <div
        className="twiggy-rise mt-6"
        style={{ animationDelay: '60ms' }}
      >
        <h3 className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
          Try asking
        </h3>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {starterChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => sendMessage(chip)}
              disabled={isStreaming}
              className="rounded-full border bg-card px-3.5 py-2 text-left text-[13px] font-medium text-foreground shadow-sm transition-colors hover:border-accent-strong/40 hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div
        className="twiggy-rise mt-8 rounded-2xl border bg-card p-4 shadow-sm"
        style={{ animationDelay: '120ms' }}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold">
            What Twiggy remembers
          </h3>
          <Link
            href="/profile"
            className="inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-accent-strong underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Pencil className="size-3" aria-hidden="true" />
            Edit profile
          </Link>
        </div>
        <dl className="mt-3 grid gap-3 text-[13px] sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Diet</dt>
            <dd className="mt-0.5 leading-snug font-medium">
              {formatDiet(profile.diet)}
              {profile.allergens.length > 0
                ? ` · no ${profile.allergens
                    .map((allergen) => formatAllergy(allergen))
                    .join(', ')}`
                : ''}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Default budget</dt>
            <dd className="mt-0.5 font-medium tabular-nums">
              {formatINR(profile.defaultBudget)} per order
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Deliver to</dt>
            <dd className="mt-0.5 font-medium">{profile.city}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Preview a state:</span>
        {stateChips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => sendMessage(chip.prompt)}
            disabled={isStreaming}
            className="rounded-full border border-dashed px-2.5 py-1 font-medium text-muted-foreground transition-colors hover:border-accent-strong/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  )
}
