// "All 315 seats" ledger for /admin Home. Pure calculation, no data access: works on the seats,
// bookings, booking types and prices the dashboard already loads.
// Every seat lands in exactly ONE count, so the counts always add up to the cinema. Money is
// separate and never double counted: actual (confirmed Paid bookings' stored amounts, so bundle
// discounts are exact) + pending (waiting Paid bookings' stored amounts) + potential (unsold
// seats × the regular price) = forecasted. Sponsored seats are ₱0; not-approved bookings and
// "other" seats are not money.
// The Home card and "Copy today's report" show the same lines (seatLines / revenueLines), with
// Jenna's line names in the order of her costing sheet.
import type { AdminBooking, AdminPrices, BookingTypes, SeatStatus } from '@/lib/admin-api'
import { formatPrice } from '@/lib/event-config'
import { seatLayout } from '@/lib/seat-layout'
import { bundleCount } from './format'

// 315: the Cinema 7 layout (lib/seat-layout.ts, read only)
export const CINEMA_SEATS = Object.values(seatLayout).reduce((total, segments) => total + segments.reduce((n, [, seats]) => n + seats.length, 0), 0)

// amount: known pesos; tbdBookings / tbdSeats: bookings or seats without a price yet ([PRICE TBD])
export type Money = { amount: number; tbdBookings: number; tbdSeats: number }
export type SeatKey = 'paid' | 'sponsored_partner' | 'sponsored_other' | 'pending' | 'sponsored_waiting' | 'unsold' | 'other'
export type Ledger = {
  seats: Record<SeatKey, number> // every seat in exactly one
  otherNote: string // what's off with the "other" seats ('' with none)
  seatsCounted: number // sum of the seat counts
  seatsLoaded: number // seats read from the database
  addsUp: boolean // seat counts = seats read = the cinema's 315
  actual: Money // Actual gross revenue
  pending: Money // Pending revenue
  potential: Money // Potential revenue
  forecast: Money // Forecasted revenue = actual + pending + potential
  sponsoredValue: Money // sponsored seats (confirmed and waiting) × the regular price; given away, outside every total
  bundles: { confirmed: number; reserved: number; groupSize: number | null } // Corporate Bundles, Paid bookings (bundleCount)
  regularPrice: number | null // the price the potential revenue used
}
// One line of the card and the report: "Remaining Seats: 140"
export type LedgerLine = { key: string; label: string; value: string; note?: string; total?: boolean }

const money = (amount = 0, tbdBookings = 0, tbdSeats = 0): Money => ({ amount, tbdBookings, tbdSeats })
const add = (...list: Money[]) => list.reduce((sum, m) => money(sum.amount + m.amount, sum.tbdBookings + m.tbdBookings, sum.tbdSeats + m.tbdSeats), money())
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// "₱176,500", "₱27,500 + 1 booking at [PRICE TBD]"
export function moneyText(m: Money) {
  if (!m.amount && (m.tbdBookings || m.tbdSeats)) {
    const parts = [m.tbdBookings && plural(m.tbdBookings, 'booking', 'bookings'), m.tbdSeats && plural(m.tbdSeats, 'seat', 'seats')].filter(Boolean)
    return `${parts.join(' + ')} at [PRICE TBD]`
  }
  return [formatPrice(m.amount), m.tbdBookings && `${plural(m.tbdBookings, 'booking', 'bookings')} at [PRICE TBD]`, m.tbdSeats && `${plural(m.tbdSeats, 'seat', 'seats')} at [PRICE TBD]`].filter(Boolean).join(' + ')
}

// Stored amounts of these bookings (bookings booked before the price was set are counted apart)
const amounts = (list: AdminBooking[]) => list.reduce((sum, b) => add(sum, b.amount === null ? money(0, 1) : money(b.amount)), money())

// null while the booking types can't be read (not loaded, or migration 010 not run): without them
// sponsored seats would count as paid, so the ledger isn't shown at all
export function buildLedger(seats: SeatStatus[], bookings: AdminBooking[], types: BookingTypes | null, prices: AdminPrices | null): Ledger | null {
  if (!types?.ok) return null
  const typeOf = (b: AdminBooking) => types.types[b.id]?.type ?? 'paid'
  const regularPrice = prices?.regular ?? null

  // Seat → its waiting or confirmed booking (a seat is in at most one; the first one wins)
  const active = new Map<string, AdminBooking>()
  for (const b of bookings) if (b.status !== 'rejected') for (const id of b.seatIds) if (!active.has(id)) active.set(id, b)

  const count: Record<SeatKey, number> = { paid: 0, sponsored_partner: 0, sponsored_other: 0, pending: 0, sponsored_waiting: 0, unsold: 0, other: 0 }
  // Other seat states, by what's off
  const other = { takenNoBooking: 0, heldNoBooking: 0, freeInBooking: 0 }
  for (const seat of seats) {
    const b = active.get(seat.id)
    if (b?.status === 'approved' && seat.status === 'taken') count[typeOf(b) === 'paid' ? 'paid' : typeOf(b) as 'sponsored_partner' | 'sponsored_other']++
    else if (b?.status === 'pending' && seat.status === 'reserved') count[typeOf(b) === 'paid' ? 'pending' : 'sponsored_waiting']++
    else if (!b && seat.status === 'available') count.unsold++
    else {
      count.other++
      if (seat.status === 'taken') other.takenNoBooking++
      else if (seat.status === 'reserved') other.heldNoBooking++
      else other.freeInBooking++
    }
  }

  const paid = (status: AdminBooking['status']) => bookings.filter(b => b.status === status && typeOf(b) === 'paid')
  const actual = amounts(paid('approved'))
  const pending = amounts(paid('pending'))
  const potential = regularPrice === null ? money(0, 0, count.unsold) : money(count.unsold * regularPrice)
  const sponsoredSeats = count.sponsored_partner + count.sponsored_other + count.sponsored_waiting
  const bundlesOf = (status: AdminBooking['status']) => paid(status).reduce((sum, b) => sum + bundleCount(b, prices, types), 0)
  const seatsCounted = Object.values(count).reduce((sum, n) => sum + n, 0)
  return {
    seats: count,
    otherNote: [
      other.takenNoBooking && `${other.takenNoBooking} taken without a confirmed booking`,
      other.heldNoBooking && `${other.heldNoBooking} on hold without a waiting booking`,
      other.freeInBooking && `${other.freeInBooking} marked free but in a booking`,
    ].filter(Boolean).join(' · '),
    seatsCounted,
    seatsLoaded: seats.length,
    addsUp: seatsCounted === seats.length && seats.length === CINEMA_SEATS,
    actual,
    pending,
    potential,
    forecast: add(actual, pending, potential),
    sponsoredValue: regularPrice === null ? money(0, 0, sponsoredSeats) : money(sponsoredSeats * regularPrice),
    bundles: { confirmed: bundlesOf('approved'), reserved: bundlesOf('pending'), groupSize: prices?.groupSize ?? null },
    regularPrice,
  }
}

// TICKET SALES & SEAT ALLOCATION. Confirmed = paid + sponsored, confirmed; W4W / Partner is the
// part of Sponsored that is Partner/VIP. Lines for sponsored waiting and other seats only above 0.
export function seatLines(ledger: Ledger): LedgerLine[] {
  const { seats, bundles } = ledger
  const bundleText = (n: number) => `${n} (${plural(n * (bundles.groupSize ?? 0), 'seat', 'seats')})`
  return [
    { key: 'capacity', label: 'Total Screening Capacity', value: String(CINEMA_SEATS) },
    { key: 'confirmed', label: 'Confirmed Seats', value: String(confirmedSeats(ledger)) },
    { key: 'paid', label: 'Actual Paid Seats', value: String(seats.paid) },
    { key: 'sponsored', label: 'Sponsored Seats', value: String(seats.sponsored_partner + seats.sponsored_other) },
    { key: 'partner', label: 'W4W / Partner Allocated Seats', value: String(seats.sponsored_partner) },
    { key: 'pending', label: 'Reserved Seats – Pending Payment', value: String(seats.pending) },
    ...(seats.sponsored_waiting ? [{ key: 'sponsored_waiting', label: 'Sponsored Seats – Waiting Confirmation', value: String(seats.sponsored_waiting) }] : []),
    { key: 'remaining', label: 'Remaining Seats', value: String(seats.unsold) },
    ...(seats.other ? [{ key: 'other', label: 'Other (check with Simon)', value: String(seats.other), note: `${ledger.otherNote}, e.g. held by hand. Not counted as money.` }] : []),
    { key: 'bundles_confirmed', label: 'Confirmed Corporate Bundles', value: bundleText(bundles.confirmed) },
    { key: 'bundles_reserved', label: 'Reserved Corporate Bundles', value: bundleText(bundles.reserved) },
  ]
}

const confirmedSeats = ({ seats }: Ledger) => seats.paid + seats.sponsored_partner + seats.sponsored_other

// "120 + 30 + 145 = 315": confirmed + pending + sponsored waiting + remaining (+ other), the
// seat lines that add up to the cinema. Sponsored waiting and other only when above 0, like their lines.
export function checkSum(ledger: Ledger) {
  const { seats } = ledger
  const parts = [confirmedSeats(ledger), seats.pending, seats.sponsored_waiting || null, seats.unsold, seats.other || null].filter(n => n !== null)
  return `${parts.join(' + ')} = ${ledger.seatsCounted}`
}

// REVENUE. Forecasted = actual + pending + potential ("–" while the seats don't add up).
// Value of Sponsored Seats is given away: never part of any total.
export function revenueLines(ledger: Ledger): LedgerLine[] {
  return [
    { key: 'actual', label: 'Actual Gross Revenue', value: moneyText(ledger.actual) },
    { key: 'pending', label: 'Pending Revenue (reserved seats)', value: moneyText(ledger.pending) },
    { key: 'potential', label: 'Potential Revenue (remaining seats)', value: moneyText(ledger.potential) },
    { key: 'forecast', label: 'Forecasted Revenue', value: ledger.addsUp ? moneyText(ledger.forecast) : '–', total: true },
    { key: 'sponsored_value', label: 'Value of Sponsored Seats (given away)', value: moneyText(ledger.sponsoredValue) },
  ]
}

// ---------------------------------------------------------------------------
// "Copy today's report": the same lines as plain text for the group chat (and Jenna's costing
// sheet). Stamped with the moment it is copied (Manila time). Not a past cutoff: seats changed by
// hand, deleted bookings and later type changes can't be rebuilt for an earlier time.
// ---------------------------------------------------------------------------

const reportStamp = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const asText = (lines: LedgerLine[]) => lines.map(line => `${line.label}: ${line.value}`)

// Only for a ledger that adds up (the button is off otherwise)
export function reportText(ledger: Ledger, at: Date) {
  return [
    'Movies4Water – Seat & Revenue Update',
    `As of ${reportStamp.format(at)} (Manila time)`,
    '',
    'TICKET SALES & SEAT ALLOCATION',
    ...asText(seatLines(ledger)),
    `Check: ${checkSum(ledger)} ✓`,
    '',
    'REVENUE',
    ...asText(revenueLines(ledger)),
  ].join('\n')
}
