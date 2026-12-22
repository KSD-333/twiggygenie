'use client'

import { useEffect, useRef, useState, type UIEvent } from 'react'
import { ChevronUp, ShoppingBag, SquarePen } from 'lucide-react'

import { useApp } from '@/components/app-provider'
import { LogoMark } from '@/components/logo'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { formatINR } from '@/lib/format'

import { CartConflictDialog } from './cart-conflict-dialog'
import { CartPanel } from './cart-panel'
import { ChatEmptyState } from './chat-empty'
import { ChatMessageItem } from './chat-messages'
import { Composer } from './composer'
import { LiveOrderCard } from './order-status-card'

export function ChatView() {
  const {
    profile,
    messages,
    suggestions,
    cart,
    cartCount,
    cartBill,
    activeOrder,
    isStreaming,
    sendMessage,
    startNewChat,
  } = useApp()

  const [cartOpen, setCartOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const nearBottomRef = useRef(true)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (messages.length === 0) {
      element.scrollTop = 0
      return
    }
    if (!nearBottomRef.current) return
    element.scrollTop = element.scrollHeight
  }, [messages])

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const element = event.currentTarget
    nearBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 140
  }

  function handleSend(text: string) {
    nearBottomRef.current = true
    sendMessage(text)
  }

  function handleNewChat() {
    nearBottomRef.current = true
    startNewChat()
  }

  const suggestionsVisible = messages.length > 0 && suggestions.length > 0

  return (
    <div className="flex min-h-0 flex-1">
      <section
        aria-label="Chat with Twiggy"
        className="flex min-w-0 flex-1 flex-col"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <LogoMark className="size-5" />
              <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-veg ring-2 ring-background" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-base leading-tight font-bold tracking-tight">
                Twiggy Genie
              </h1>
              <p className="truncate text-xs text-muted-foreground">
                Food agent · {profile.city} · Online
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleNewChat}
            disabled={isStreaming}
            className="h-9 shrink-0 rounded-full px-3 text-[13px] font-medium"
          >
            <SquarePen aria-hidden="true" />
            <span className="hidden sm:inline">New chat</span>
            <span className="sm:hidden">New</span>
          </Button>
        </header>

        {activeOrder && <LiveOrderCard order={activeOrder} />}

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col">
              <ChatEmptyState />
            </div>
          ) : (
            <div
              role="log"
              aria-live="polite"
              aria-label="Conversation with Twiggy"
              className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 lg:px-6"
            >
              {messages.map((message) => (
                <ChatMessageItem key={message.id} message={message} />
              ))}
            </div>
          )}
        </div>

        {cartCount > 0 && (
          <div className="shrink-0 px-4 pt-3 lg:hidden">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`View live cart, ${cartCount} items, total ${formatINR(cartBill.total)}`}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border bg-card px-3.5 py-2.5 text-left shadow-sm transition-colors hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <ShoppingBag className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] leading-tight font-semibold">
                    View live cart
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {cart[0]?.restaurant.name} · {cartCount} item
                    {cartCount === 1 ? '' : 's'}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="font-display text-base font-bold tabular-nums">
                  {formatINR(cartBill.total)}
                </span>
                <ChevronUp
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              </span>
            </button>
          </div>
        )}

        <div className="shrink-0 px-4 pt-3 pb-3 lg:px-6">
          <div className="mx-auto w-full max-w-3xl">
            {suggestionsVisible && (
              <div
                role="group"
                aria-label="Suggested prompts"
                className="scrollbar-none -mx-1 mb-2.5 flex gap-2 overflow-x-auto px-1 pb-1"
              >
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => handleSend(suggestion)}
                    disabled={isStreaming}
                    className="shrink-0 rounded-full border bg-card px-3.5 py-1.5 text-[13px] font-medium text-foreground/85 shadow-sm transition-colors hover:border-accent-strong/40 hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            <Composer busy={isStreaming} onSend={handleSend} />
            <p className="mt-2 hidden text-center text-xs text-muted-foreground sm:block">
              Twiggy checks your profile, allergens and kitchen hours before
              suggesting a dish.
            </p>
          </div>
        </div>
      </section>

      <aside
        aria-label="Live cart"
        className="hidden w-[360px] shrink-0 border-l bg-card/40 lg:flex lg:flex-col xl:w-[400px]"
      >
        <CartPanel />
      </aside>

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="gap-0 rounded-t-3xl p-0 data-[side=bottom]:h-[86dvh] data-[side=bottom]:max-h-[720px]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Live cart</SheetTitle>
            <SheetDescription>
              Items in your current order and the bill total.
            </SheetDescription>
          </SheetHeader>
          <div
            className="flex shrink-0 justify-center pt-2.5 pb-1"
            aria-hidden="true"
          >
            <span className="h-1.5 w-10 rounded-full bg-border" />
          </div>
          <CartPanel
            className="min-h-0 flex-1"
            onClose={() => setCartOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <CartConflictDialog />
    </div>
  )
}
