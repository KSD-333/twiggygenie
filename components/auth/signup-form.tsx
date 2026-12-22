'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, LoaderCircle } from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FormErrors {
  name?: string
  email?: string
  password?: string
  form?: string
}

export function SignupForm() {
  const router = useRouter()
  const { refreshSession } = useApp()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const nextErrors: FormErrors = {}
    if (name.trim().length < 2) {
      nextErrors.name = 'Tell Twiggy what to call you.'
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.'
    }
    if (password.length < 8) {
      nextErrors.password = 'Use at least 8 characters.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
        }),
      })
      const data = (await response.json()) as {
        error?: { message?: string }
      }
      if (!response.ok) {
        setErrors({
          form: data.error?.message ?? 'Could not create your account.',
        })
        return
      }
      await refreshSession()
      router.push('/profile')
    } catch {
      setErrors({ form: 'Could not reach the server. Please try again.' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <p className="text-xs font-semibold tracking-[0.16em] text-accent-strong uppercase">
        Create account
      </p>
      <h1 className="mt-2 font-display text-3xl leading-[1.08] font-bold tracking-tight text-balance sm:text-4xl">
        Meet your food genie.
      </h1>
      <p className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground text-pretty">
        Two minutes to set up, then dinner is one sentence away. Next
        you&apos;ll add your address, diet and allergens.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-4">
        <div className="grid gap-2">
          <Label htmlFor="signup-name">Name</Label>
          <Input
            id="signup-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ananya Sharma"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'signup-name-error' : undefined}
            disabled={submitting}
            className="h-11 rounded-xl bg-card text-[15px]"
          />
          {errors.name && (
            <p
              id="signup-name-error"
              role="alert"
              className="text-[13px] text-destructive"
            >
              {errors.name}
            </p>
          )}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="signup-email">Email</Label>
          <Input
            id="signup-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.in"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'signup-email-error' : undefined}
            disabled={submitting}
            className="h-11 rounded-xl bg-card text-[15px]"
          />
          {errors.email && (
            <p
              id="signup-email-error"
              role="alert"
              className="text-[13px] text-destructive"
            >
              {errors.email}
            </p>
          )}
        </div>

        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="signup-password">Password</Label>
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="rounded-sm px-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <Input
            id="signup-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? 'signup-password-error' : 'signup-password-hint'
            }
            disabled={submitting}
            className="h-11 rounded-xl bg-card text-[15px]"
          />
          {errors.password ? (
            <p
              id="signup-password-error"
              role="alert"
              className="text-[13px] text-destructive"
            >
              {errors.password}
            </p>
          ) : (
            <p
              id="signup-password-hint"
              className="text-[13px] text-muted-foreground"
            >
              At least 8 characters. Saved securely with scrypt hashing.
            </p>
          )}
        </div>

        {errors.form && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
          >
            {errors.form}
          </p>
        )}

        <Button
          type="submit"
          disabled={submitting}
          className="h-11 w-full rounded-xl text-[15px] font-semibold"
        >
          {submitting ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden="true" />
              Creating account…
            </>
          ) : (
            <>
              Create account
              <ArrowRight aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground">
        We&apos;ll only use your details to personalise what Twiggy suggests.
      </p>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          href="/login"
          className="rounded-sm font-semibold text-accent-strong underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Sign in
        </Link>
      </p>
    </div>
  )
}
