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
  email?: string
  password?: string
  form?: string
}

export function LoginForm() {
  const router = useRouter()
  const { refreshSession } = useApp()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)

  function fillDemo() {
    setEmail('ananya@twiggygenie.in')
    setPassword('twiggy123')
    setErrors({})
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const nextErrors: FormErrors = {}
    if (!EMAIL_PATTERN.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.'
    }
    if (password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      })
      const data = (await response.json()) as {
        error?: { message?: string }
      }
      if (!response.ok) {
        setErrors({
          form: data.error?.message ?? 'Invalid email or password.',
        })
        return
      }
      await refreshSession()
      router.push('/chat')
    } catch {
      setErrors({ form: 'Could not reach the server. Please try again.' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <p className="text-xs font-semibold tracking-[0.16em] text-accent-strong uppercase">
        Welcome back
      </p>
      <h1 className="mt-2 font-display text-3xl leading-[1.08] font-bold tracking-tight text-balance sm:text-4xl">
        Pick up where you left off.
      </h1>
      <p className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground text-pretty">
        Sign in to see your live cart, order history and what Twiggy remembers
        about your diet.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-4">
        <div className="grid gap-2">
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.in"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            disabled={submitting}
            className="h-11 rounded-xl bg-card text-[15px]"
          />
          {errors.email && (
            <p
              id="login-email-error"
              role="alert"
              className="text-[13px] text-destructive"
            >
              {errors.email}
            </p>
          )}
        </div>

        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="login-password">Password</Label>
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
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? 'login-password-error' : undefined
            }
            disabled={submitting}
            className="h-11 rounded-xl bg-card text-[15px]"
          />
          {errors.password && (
            <p
              id="login-password-error"
              role="alert"
              className="text-[13px] text-destructive"
            >
              {errors.password}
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
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <ArrowRight aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-dashed bg-card/60 p-3 text-[13px] leading-relaxed text-muted-foreground">
        <p>Demo account (seeded via db:seed): ananya@twiggygenie.in / twiggy123</p>
        <button
          type="button"
          onClick={fillDemo}
          disabled={submitting}
          className="shrink-0 rounded-md px-1 font-semibold text-accent-strong underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        >
          Fill demo
        </button>
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to Twiggy?{' '}
        <Link
          href="/signup"
          className="rounded-sm font-semibold text-accent-strong underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Create an account
        </Link>
      </p>
    </div>
  )
}
