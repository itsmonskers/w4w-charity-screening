// Seat pricing, same rule as reserve_seats in supabase/migrations/009_bundle_up_to_30.sql:
// every seat costs pricePerSeat; while the Corporate Bundle is on, every FULL group of
// groupSize seats gets (pricePerSeat - groupPricePerSeat) x groupSize off (₱500 off every
// 10 seats with 1000 / 10 / 950). The bundle is off while either field is null.
// A booking without the discount has at most MAX_SEATS (10) seats, the same as
// v_regular_max in 009, so with the bundle off the limit is 10 whatever maxSeats says.
import type { Settings } from './booking-store'
import { MAX_SEATS } from './event-config'

type Prices = Pick<Settings, 'pricePerSeat' | 'maxSeats' | 'groupSize' | 'groupPricePerSeat'> | null

export type Bundle = { groupSize: number; maxSeats: number; groupDiscount: number }
export type Quote = { total: number | null; regular: number | null; bundle: boolean; discount: number }

export function bundleOffer(settings: Prices): Bundle | null {
  if (!settings) return null
  const { pricePerSeat, maxSeats, groupSize, groupPricePerSeat } = settings
  if (pricePerSeat === null || groupSize === null || groupPricePerSeat === null) return null
  return { groupSize, maxSeats, groupDiscount: (pricePerSeat - groupPricePerSeat) * groupSize }
}

// "10 to 30", or just "10" while maxSeats is still 10
export const bundleRange = ({ groupSize, maxSeats }: Bundle) => maxSeats > groupSize ? `${groupSize} to ${maxSeats}` : `${groupSize}`

// Most seats one booking can have: maxSeats with the bundle on, otherwise at most MAX_SEATS
export function seatLimit(settings: Prices): number {
  if (!settings) return 0
  return bundleOffer(settings) ? settings.maxSeats : Math.min(settings.maxSeats, MAX_SEATS)
}

export function quote(settings: Prices, count: number): Quote {
  const price = settings?.pricePerSeat ?? null
  const regular = price === null ? null : price * count
  const bundle = bundleOffer(settings)
  const discount = bundle && regular !== null && count >= bundle.groupSize ? bundle.groupDiscount * Math.floor(count / bundle.groupSize) : 0
  return { total: regular === null ? null : regular - discount, regular, bundle: discount > 0, discount }
}
