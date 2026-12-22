'use client'

import { Moon, Sun } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function ThemeToggle({ className }: { className?: string }) {
  function toggleTheme() {
    const root = document.documentElement
    const isDark = root.classList.toggle('dark')
    root.classList.toggle('light', !isDark)
    try {
      localStorage.setItem('twiggy-theme', isDark ? 'dark' : 'light')
    } catch {
      // Storage can be unavailable in private or embedded contexts.
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label="Switch between light and dark theme"
      title="Switch theme"
      className={cn('size-9 rounded-full', className)}
    >
      <Sun className="size-[18px] dark:hidden" aria-hidden="true" />
      <Moon className="hidden size-[18px] dark:block" aria-hidden="true" />
    </Button>
  )
}
