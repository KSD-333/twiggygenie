import type { Bill } from './types'

export const GST_RATE = 0.05
export const PLATFORM_FEE = 9
export const DELIVERY_FEE = 39
export const FREE_DELIVERY_THRESHOLD = 499
export const LARGE_ORDER_THRESHOLD = 2000

export function buildBill(items: { price: number; qty: number }[]): Bill {
  const itemTotal = items.reduce((sum, item) => sum + item.price * item.qty, 0)

  if (itemTotal === 0) {
    return {
      itemTotal: 0,
      gst: 0,
      deliveryFee: 0,
      platformFee: 0,
      total: 0,
      freeDelivery: false,
    }
  }

  const gst = Math.round(itemTotal * GST_RATE)
  const freeDelivery = itemTotal >= FREE_DELIVERY_THRESHOLD
  const deliveryFee = freeDelivery ? 0 : DELIVERY_FEE
  const platformFee = PLATFORM_FEE

  return {
    itemTotal,
    gst,
    deliveryFee,
    platformFee,
    total: itemTotal + gst + deliveryFee + platformFee,
    freeDelivery,
  }
}

export function requiresLargeOrderConfirmation(bill: Bill): boolean {
  return bill.total > LARGE_ORDER_THRESHOLD
}
