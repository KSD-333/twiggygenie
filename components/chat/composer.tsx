'use client'

import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { ArrowUp, LoaderCircle, Mic } from 'lucide-react'

import { Button } from '@/components/ui/button'

export function Composer({
  busy,
  onSend,
}: {
  busy: boolean
  onSend: (text: string) => void
}) {
  const [value, setValue] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const canSend = value.trim().length > 0 && !busy

  function submit() {
    if (!canSend) return
    const text = value.trim()
    onSend(text)
    setValue('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return
    // Enter confirms IME composition for CJK input; keyCode 229 covers Safari.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    submit()
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    setValue(event.target.value)
    const element = event.currentTarget
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 128)}px`
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-end gap-1.5 rounded-[26px] border bg-card p-1.5 pl-4 shadow-sm transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/25"
    >
      <label htmlFor="twiggy-prompt" className="sr-only">
        Message Twiggy Genie
      </label>
      <textarea
        id="twiggy-prompt"
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder="What are you craving?"
        autoComplete="off"
        enterKeyHint="send"
        className="max-h-32 min-h-10 flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-6 outline-none placeholder:text-muted-foreground"
      />
      <span
        title="Voice ordering — coming soon"
        className="inline-flex self-end"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled
          aria-label="Voice ordering — coming soon"
          className="size-10 shrink-0 rounded-full text-muted-foreground"
        >
          <Mic className="size-5" aria-hidden="true" />
        </Button>
      </span>
      <Button
        type="submit"
        size="icon"
        disabled={!canSend}
        aria-label={busy ? 'Twiggy is replying' : 'Send message'}
        className="size-10 shrink-0 self-end rounded-full"
      >
        {busy ? (
          <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
        ) : (
          <ArrowUp className="size-5" aria-hidden="true" />
        )}
      </Button>
    </form>
  )
}
