'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  Check,
  LoaderCircle,
  LogOut,
  MapPin,
  UserRound,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { DietMark } from '@/components/chat/diet-mark'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatINR, initials } from '@/lib/format'
import type { Allergen, City, DietPreference } from '@/lib/types'
import { cn } from '@/lib/utils'

import { McpTokenCard } from './mcp-token-card'

type SaveState = 'idle' | 'saving' | 'saved'

interface FormErrors {
  address?: string
  budget?: string
}

function FormSection({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="border-t p-5 first:border-t-0 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-strong">
          {icon}
        </span>
        <div>
          <h2 className="font-display text-base leading-tight font-semibold tracking-tight">
            {title}
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

export function ProfileView() {
  const router = useRouter()
  const {
    profile,
    updateProfile,
    logout,
    cities,
    dietOptions,
    allergenOptions,
    budgetPresets,
  } = useApp()

  const [address, setAddress] = useState(profile.address)
  const [city, setCity] = useState<City>(profile.city)
  const [diet, setDiet] = useState<DietPreference>(profile.diet)
  const [allergens, setAllergens] = useState<Allergen[]>(profile.allergens)
  const [budget, setBudget] = useState(String(profile.defaultBudget))
  const [errors, setErrors] = useState<FormErrors>({})
  const [saveState, setSaveState] = useState<SaveState>('idle')

  const saving = saveState === 'saving'
  const parsedBudget = Number(budget)

  const dirty =
    address.trim() !== profile.address ||
    city !== profile.city ||
    diet !== profile.diet ||
    budget !== String(profile.defaultBudget) ||
    allergens.length !== profile.allergens.length ||
    allergens.some((item) => !profile.allergens.includes(item))

  function markEdited() {
    if (saveState === 'saved') setSaveState('idle')
  }

  function toggleAllergen(value: Allergen) {
    markEdited()
    setAllergens((previous) =>
      previous.includes(value)
        ? previous.filter((item) => item !== value)
        : [...previous, value]
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return

    const nextErrors: FormErrors = {}
    if (address.trim().length < 8) {
      nextErrors.address = 'Add a full address so the rider can find you.'
    }
    if (!budget.trim() || !Number.isFinite(parsedBudget)) {
      nextErrors.budget = 'Enter a default budget in rupees.'
    } else if (parsedBudget < 100 || parsedBudget > 5000) {
      nextErrors.budget = 'Choose a budget between ₹100 and ₹5,000.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaveState('saving')
    await new Promise((resolve) => setTimeout(resolve, 750))

    updateProfile({
      ...profile,
      address: address.trim(),
      city,
      diet,
      allergens,
      defaultBudget: Math.round(parsedBudget),
    })
    setSaveState('saved')
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 lg:px-8 lg:py-10">
        <header>
          <p className="text-xs font-semibold tracking-[0.16em] text-accent-strong uppercase">
            Taste profile
          </p>
          <h1 className="mt-2 max-w-[16ch] font-display text-3xl leading-[1.08] font-bold tracking-tight text-balance sm:text-4xl">
            Tell Twiggy how you eat.
          </h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground text-pretty">
            One profile powers every check — diet, allergens, budget and where
            dinner lands.
          </p>
        </header>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="rounded-2xl border bg-card text-card-foreground shadow-sm"
          >
            <FormSection
              icon={<MapPin className="size-[18px]" aria-hidden="true" />}
              title="Delivery address"
              description="Every order goes here. Change it whenever you move."
            >
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="address">Address</Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(event) => {
                      setAddress(event.target.value)
                      markEdited()
                      if (errors.address) {
                        setErrors((previous) => ({
                          ...previous,
                          address: undefined,
                        }))
                      }
                    }}
                    placeholder="Flat, building, street, area"
                    autoComplete="street-address"
                    aria-invalid={Boolean(errors.address)}
                    aria-describedby={
                      errors.address ? 'address-error' : 'address-hint'
                    }
                    disabled={saving}
                    className="h-11 rounded-xl bg-background text-[15px]"
                  />
                  {errors.address ? (
                    <p
                      id="address-error"
                      role="alert"
                      className="text-[13px] text-destructive"
                    >
                      {errors.address}
                    </p>
                  ) : (
                    <p
                      id="address-hint"
                      className="text-[13px] text-muted-foreground"
                    >
                      Include a flat or door number so the rider doesn&apos;t
                      have to call.
                    </p>
                  )}
                </div>

                <div className="grid gap-2 sm:max-w-xs">
                  <Label htmlFor="city">City</Label>
                  <Select
                    items={cities.map((item) => ({ value: item, label: item }))}
                    value={city}
                    onValueChange={(value) => {
                      if (!value) return
                      setCity(value)
                      markEdited()
                    }}
                    disabled={saving}
                  >
                    <SelectTrigger
                      id="city"
                      className="h-11 w-full rounded-xl bg-background text-[15px]"
                    >
                      <SelectValue placeholder="Choose a city" />
                    </SelectTrigger>
                    <SelectContent>
                      {cities.map((item) => (
                        <SelectItem key={item} value={item}>
                          {item}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </FormSection>

            <FormSection
              icon={
                <UtensilsCrossed className="size-[18px]" aria-hidden="true" />
              }
              title="How you eat"
              description="Dishes outside this are blocked before you see them."
            >
              <div
                id="diet-label"
                className="text-sm font-medium text-foreground"
              >
                Diet
              </div>
              <div
                role="radiogroup"
                aria-labelledby="diet-label"
                className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
              >
                {dietOptions.map((option) => {
                  const selected = diet === option.value
                  return (
                    <label key={option.value} className="relative">
                      <input
                        type="radio"
                        name="diet"
                        value={option.value}
                        checked={selected}
                        onChange={() => {
                          setDiet(option.value)
                          markEdited()
                        }}
                        disabled={saving}
                        className="peer sr-only"
                      />
                      <span className="flex h-full flex-col gap-1.5 rounded-xl border bg-card p-3 transition-[border-color,background-color,box-shadow] hover:border-accent-strong/40 peer-checked:border-accent-strong peer-checked:bg-accent peer-checked:ring-1 peer-checked:ring-accent-strong peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40 peer-disabled:opacity-60">
                        <span className="flex items-center justify-between gap-2">
                          <DietMark diet={option.mark} label={false} />
                          {selected && (
                            <span className="flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                              <Check
                                className="size-2.5"
                                strokeWidth={3}
                                aria-hidden="true"
                              />
                            </span>
                          )}
                        </span>
                        <span className="font-display text-sm leading-tight font-semibold">
                          {option.label}
                        </span>
                        <span className="text-xs leading-relaxed text-muted-foreground">
                          {option.description}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </FormSection>

            <FormSection
              icon={<UserRound className="size-[18px]" aria-hidden="true" />}
              title="Allergens"
              description="Twiggy blocks any dish that contains these — even if you ask for it by name."
            >
              <div
                role="group"
                aria-label="Allergens to avoid"
                className="flex flex-wrap gap-2"
              >
                {allergenOptions.map((option) => {
                  const selected = allergens.includes(option.value)
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleAllergen(option.value)}
                      disabled={saving}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-50',
                        selected
                          ? 'border-accent-strong/60 bg-accent text-accent-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted/70'
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-4 items-center justify-center rounded-[4px] border transition-colors',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input bg-card'
                        )}
                      >
                        {selected && (
                          <Check
                            className="size-3"
                            strokeWidth={3}
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      {option.label}
                    </button>
                  )
                })}
              </div>
              <p className="mt-3 text-[13px] text-muted-foreground">
                {allergens.length === 0
                  ? 'No allergens selected. Twiggy will show every dish.'
                  : `${allergens.length} allergen${allergens.length === 1 ? '' : 's'} blocked across every kitchen.`}
              </p>
            </FormSection>

            <FormSection
              icon={<Wallet className="size-[18px]" aria-hidden="true" />}
              title="Default budget"
              description="Twiggy won't suggest plates above this unless you ask for a splurge."
            >
              <div className="flex flex-col gap-3">
                <div className="grid gap-2 sm:max-w-[220px]">
                  <Label htmlFor="budget">Budget per order</Label>
                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-muted-foreground"
                    >
                      ₹
                    </span>
                    <Input
                      id="budget"
                      inputMode="numeric"
                      value={budget}
                      onChange={(event) => {
                        setBudget(event.target.value.replace(/[^\d]/g, ''))
                        markEdited()
                        if (errors.budget) {
                          setErrors((previous) => ({
                            ...previous,
                            budget: undefined,
                          }))
                        }
                      }}
                      placeholder="600"
                      aria-invalid={Boolean(errors.budget)}
                      aria-describedby={
                        errors.budget ? 'budget-error' : 'budget-hint'
                      }
                      disabled={saving}
                      className="h-11 rounded-xl bg-background pl-7 text-[15px] tabular-nums"
                    />
                  </div>
                  {errors.budget ? (
                    <p
                      id="budget-error"
                      role="alert"
                      className="text-[13px] text-destructive"
                    >
                      {errors.budget}
                    </p>
                  ) : (
                    <p
                      id="budget-hint"
                      className="text-[13px] text-muted-foreground"
                    >
                      {parsedBudget > 0
                        ? `Currently ${formatINR(parsedBudget)} per order.`
                        : 'Set an amount between ₹100 and ₹5,000.'}
                    </p>
                  )}
                </div>

                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Quick budget presets"
                >
                  {budgetPresets.map((preset) => {
                    const selected = budget === String(preset)
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setBudget(String(preset))
                          markEdited()
                          if (errors.budget) {
                            setErrors((previous) => ({
                              ...previous,
                              budget: undefined,
                            }))
                          }
                        }}
                        disabled={saving}
                        className={cn(
                          'rounded-full border px-3.5 py-1.5 text-[13px] font-medium tabular-nums transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-50',
                          selected
                            ? 'border-accent-strong/60 bg-accent text-accent-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted/70'
                        )}
                      >
                        {formatINR(preset)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </FormSection>

            <div className="flex flex-col-reverse gap-3 border-t p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <p
                aria-live="polite"
                className="flex items-center gap-1.5 text-[13px] text-muted-foreground"
              >
                {saveState === 'saved' ? (
                  <>
                    <Check
                      className="size-4 text-veg"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-foreground">
                      Profile saved.
                    </span>{' '}
                    Your next chat message will use it.
                  </>
                ) : dirty ? (
                  'Unsaved changes'
                ) : (
                  'Everything is up to date.'
                )}
              </p>
              <Button
                type="submit"
                disabled={saving || !dirty}
                className="h-11 rounded-xl px-5 text-[15px] font-semibold"
              >
                {saving ? (
                  <>
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                    Saving…
                  </>
                ) : (
                  'Save profile'
                )}
              </Button>
            </div>
          </form>

          <div className="flex flex-col gap-5">
            <McpTokenCard />

            <section className="rounded-2xl border bg-card p-5 text-card-foreground shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background">
                  {initials(profile.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-semibold">
                    {profile.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {profile.email}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                Signed in on this device. Twiggy only uses your profile to
                filter dishes and prefill delivery details.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4 h-9 w-full rounded-full font-semibold"
                onClick={async () => {
                  await logout()
                  router.push('/login')
                }}
              >
                <LogOut aria-hidden="true" />
                Sign out
              </Button>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
