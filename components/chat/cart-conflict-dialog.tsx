'use client'

import { useApp } from '@/components/app-provider'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function CartConflictDialog() {
  const { cartConflict, resolveCartConflict } = useApp()

  return (
    <Dialog
      open={Boolean(cartConflict)}
      onOpenChange={(open) => {
        if (!open) resolveCartConflict(false)
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        {cartConflict && (
          <>
            <DialogHeader>
              <p className="text-xs font-semibold tracking-[0.14em] text-accent-strong uppercase">
                One kitchen per order
              </p>
              <DialogTitle className="mt-1 font-display text-xl leading-tight font-bold tracking-tight">
                Start a new cart for {cartConflict.dish.name}?
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm leading-relaxed">
                Your cart has items from {cartConflict.otherRestaurantName}.
                Adding {cartConflict.dish.name} from{' '}
                {cartConflict.dish.restaurantName} will clear those items so
                one kitchen can cook and deliver everything together.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 px-4 py-4 sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-xl"
                onClick={() => resolveCartConflict(false)}
              >
                Keep current cart
              </Button>
              <Button
                type="button"
                className="h-10 rounded-xl font-semibold"
                onClick={() => resolveCartConflict(true)}
              >
                Start new cart
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
