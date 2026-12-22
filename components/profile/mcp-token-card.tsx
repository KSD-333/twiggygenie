'use client'

import { useState } from 'react'
import {
  Copy,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  Trash2,
} from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { Button } from '@/components/ui/button'
import { formatIstDate } from '@/lib/format'

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers and embedded webviews can block the async clipboard.
  }

  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(area)
    return copied
  } catch {
    return false
  }
}

export function McpTokenCard() {
  const {
    token,
    tokenSecret,
    tokenBusy,
    generateToken,
    revokeToken,
    dismissTokenSecret,
  } = useApp()

  const [confirmingRevoke, setConfirmingRevoke] = useState(false)
  const [copiedNotice, setCopiedNotice] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const busy = tokenBusy !== 'idle'

  async function handleGenerate() {
    setCopiedNotice(false)
    setCopyError(null)
    setConfirmingRevoke(false)
    await generateToken()
  }

  async function handleRevoke() {
    setConfirmingRevoke(false)
    setCopiedNotice(false)
    setCopyError(null)
    await revokeToken()
  }

  async function handleCopy() {
    if (!tokenSecret) return
    const copied = await copyToClipboard(tokenSecret)
    if (copied) {
      setCopyError(null)
      dismissTokenSecret()
      setCopiedNotice(true)
    } else {
      setCopyError(
        'Your browser blocked the clipboard. Select the token above and copy it manually.'
      )
    }
  }

  function handleDismissSecret() {
    setCopyError(null)
    dismissTokenSecret()
  }

  return (
    <section
      aria-labelledby="mcp-heading"
      className="rounded-2xl border bg-card p-5 text-card-foreground shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-strong">
          <KeyRound className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2
            id="mcp-heading"
            className="font-display text-lg leading-tight font-bold tracking-tight"
          >
            MCP access
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            Connect your own agent or editor to Twiggy&apos;s MCP server. Treat
            this token like a password.
          </p>
        </div>
      </div>

      <div className="mt-4" aria-live="polite">
        {tokenSecret ? (
          <div className="rounded-xl border border-accent-strong/35 bg-accent/60 p-3.5">
            <p className="text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
              Copy it now
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              This is the only time the full token is shown. Once copied,
              it&apos;s hidden for good.
            </p>
            <p className="mt-3 rounded-lg border bg-card px-3 py-2.5 text-[13px] font-semibold break-all tabular-nums select-all">
              {tokenSecret}
            </p>
            {copyError && (
              <p role="alert" className="mt-2 text-[13px] text-destructive">
                {copyError}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                className="h-9 rounded-full px-4 font-semibold"
                onClick={handleCopy}
                disabled={busy}
              >
                <Copy aria-hidden="true" />
                Copy token
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 rounded-full px-3"
                onClick={handleDismissSecret}
                disabled={busy}
              >
                I&apos;ve saved it
              </Button>
            </div>
          </div>
        ) : token ? (
          <>
            <dl className="space-y-2.5 text-[13px]">
              <div>
                <dt className="text-xs text-muted-foreground">Token</dt>
                <dd className="mt-1 rounded-lg border bg-muted/60 px-3 py-2 font-medium tracking-wide tabular-nums">
                  {token.prefix}
                  {'•'.repeat(16)}
                  {token.lastFour}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-muted-foreground">
                <div>
                  <dt className="inline text-xs">Created </dt>
                  <dd className="inline font-medium text-foreground">
                    {formatIstDate(token.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-xs">Last used </dt>
                  <dd className="inline font-medium text-foreground">
                    {token.lastUsedAt
                      ? formatIstDate(token.lastUsedAt)
                      : 'Never'}
                  </dd>
                </div>
              </div>
            </dl>

            <ul
              aria-label="Token scopes"
              className="mt-3.5 flex flex-wrap gap-1.5"
            >
              {token.scopes.map((scope) => (
                <li
                  key={scope}
                  className="rounded-md border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
                >
                  {scope}
                </li>
              ))}
            </ul>

            {copiedNotice && (
              <p
                role="status"
                className="mt-3 flex items-start gap-2 rounded-lg border border-veg/30 bg-veg/10 px-3 py-2 text-[13px] leading-relaxed text-foreground"
              >
                <ShieldCheck
                  className="mt-0.5 size-4 shrink-0 text-veg"
                  aria-hidden="true"
                />
                Token copied. It won&apos;t be shown again.
              </p>
            )}

            {confirmingRevoke ? (
              <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/[0.05] p-3.5">
                <p className="text-sm font-semibold">Revoke this token?</p>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                  Any agent using it loses access immediately. You can generate
                  a new one any time.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-9 rounded-full px-4 font-semibold"
                    onClick={handleRevoke}
                    disabled={busy}
                  >
                    {tokenBusy === 'revoking' ? (
                      <>
                        <LoaderCircle
                          className="animate-spin"
                          aria-hidden="true"
                        />
                        Revoking…
                      </>
                    ) : (
                      'Yes, revoke token'
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 rounded-full px-3"
                    onClick={() => setConfirmingRevoke(false)}
                    disabled={busy}
                  >
                    Keep token
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 rounded-full px-4 font-semibold"
                    onClick={handleGenerate}
                    disabled={busy}
                  >
                    {tokenBusy === 'generating' ? (
                      <>
                        <LoaderCircle
                          className="animate-spin"
                          aria-hidden="true"
                        />
                        Generating…
                      </>
                    ) : (
                      <>
                        <KeyRound aria-hidden="true" />
                        Generate new token
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 rounded-full px-4 font-semibold text-destructive hover:text-destructive"
                    onClick={() => setConfirmingRevoke(true)}
                    disabled={busy}
                  >
                    <Trash2 aria-hidden="true" />
                    Revoke
                  </Button>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                  Generating a new token revokes the current one straight away.
                </p>
              </>
            )}
          </>
        ) : (
          <div className="rounded-xl border border-dashed p-4">
            <p className="text-sm font-semibold">No token yet</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              Generate a token when you&apos;re ready to connect an agent.
              You&apos;ll see the full token exactly once.
            </p>
            <Button
              type="button"
              size="sm"
              className="mt-3 h-9 rounded-full px-4 font-semibold"
              onClick={handleGenerate}
              disabled={busy}
            >
              {tokenBusy === 'generating' ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Generating…
                </>
              ) : (
                <>
                  <KeyRound aria-hidden="true" />
                  Generate token
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
