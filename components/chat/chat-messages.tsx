'use client'

import { useApp } from '@/components/app-provider'
import { LogoMark } from '@/components/logo'
import type { ChatMessage, Dish, MessagePart } from '@/lib/types'
import { cn } from '@/lib/utils'

import { BlockedDishCard } from './blocked-card'
import { DishCard } from './dish-card'
import { ErrorCard } from './error-card'
import { OrderPreviewCard } from './order-preview-card'
import { RestaurantClosedCard } from './restaurant-closed-card'
import { ToolTrace } from './tool-trace'

function TypingIndicator() {
  return (
    <div
      role="status"
      className="inline-flex w-fit items-center gap-2.5 rounded-full border bg-card px-3.5 py-2 text-[13px] text-muted-foreground shadow-sm"
    >
      <span className="flex items-center gap-1" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="twiggy-dot size-1.5 rounded-full bg-accent-strong"
            style={{ animationDelay: `${dot * 0.16}s` }}
          />
        ))}
      </span>
      Twiggy is checking menus
    </div>
  )
}

function DishesPart({ dishes, busy }: { dishes: Dish[]; busy: boolean }) {
  const { cart, addToCart, setQty, removeFromCart } = useApp()

  return (
    <div
      role="list"
      aria-label="Suggested dishes"
      className="scrollbar-none -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pt-0.5 pb-2"
    >
      {dishes.map((dish) => {
        const quantity =
          cart.find((line) => line.dish.id === dish.id)?.qty ?? 0
        return (
          <div role="listitem" key={dish.id} className="snap-start">
            <DishCard
              dish={dish}
              quantity={quantity}
              busy={busy}
              onAdd={(item) => addToCart(item)}
              onRemove={(item) => {
                if (quantity <= 1) removeFromCart(item.id)
                else setQty(item.id, quantity - 1)
              }}
            />
          </div>
        )
      })}
    </div>
  )
}

function PartRenderer({
  part,
  busy,
}: {
  part: MessagePart
  busy: boolean
}) {
  const {
    previews,
    cart,
    confirmPreview,
    cancelPreview,
    expirePreview,
    sendMessage,
  } = useApp()

  switch (part.type) {
    case 'text':
      return (
        <p
          className={cn(
            'max-w-[62ch] text-[15px] leading-relaxed text-pretty whitespace-pre-wrap text-foreground',
            part.streaming && 'twiggy-caret'
          )}
        >
          {part.text}
        </p>
      )
    case 'tool_calls':
      return <ToolTrace calls={part.calls} />
    case 'dishes':
      return <DishesPart dishes={part.dishes} busy={busy} />
    case 'blocked':
      return <BlockedDishCard dish={part.dish} reason={part.reason} />
    case 'order_preview': {
      const preview = previews[part.previewId]
      if (!preview) return null
      return (
        <OrderPreviewCard
          preview={preview}
          busy={busy}
          canRebuild={cart.length > 0}
          onConfirm={confirmPreview}
          onCancel={cancelPreview}
          onExpire={expirePreview}
          onRebuild={() => sendMessage('Preview my cart')}
        />
      )
    }
    case 'restaurant_closed':
      return (
        <RestaurantClosedCard
          restaurant={part.restaurant}
          opensAt={part.opensAt}
          message={part.message}
          busy={busy}
          onShowOpen={() => sendMessage('Show open kitchens')}
        />
      )
    case 'error':
      return (
        <ErrorCard
          message={part.message}
          retryPrompt={part.retryPrompt}
          busy={busy}
          onRetry={sendMessage}
        />
      )
    default:
      return null
  }
}

export function ChatMessageItem({ message }: { message: ChatMessage }) {
  const { isStreaming } = useApp()

  if (message.role === 'user') {
    const text = message.parts
      .filter((part): part is Extract<MessagePart, { type: 'text' }> =>
        part.type === 'text'
      )
      .map((part) => part.text)
      .join('')

    return (
      <div className="twiggy-rise flex justify-end">
        <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-primary px-4 py-2.5 text-[15px] leading-relaxed text-primary-foreground shadow-sm">
          {text}
        </div>
      </div>
    )
  }

  return (
    <div
      className="twiggy-rise flex gap-3"
      aria-busy={message.status !== 'complete'}
    >
      <span className="mt-0.5 hidden size-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground sm:flex">
        <LogoMark className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {message.status === 'pending' && <TypingIndicator />}
        {message.parts.map((part, index) => (
          <PartRenderer
            key={`${message.id}-${index}`}
            part={part}
            busy={isStreaming}
          />
        ))}
      </div>
    </div>
  )
}
