// "All 315 seats" ledger for /admin Home. Pure calculation, no data access: works on the seats,
// bookings, booking types and regular price the dashboard already loads.
// Every seat lands in exactly ONE row, so the seat rows always add up to the cinema. Money is
// separate and never double counted: actual (confirmed Paid bookings' stored amounts, so bundle
// discounts are exact) + pending (waiting Paid bookings' stored amounts) + potential (unsold
// seats × the regular price) = forecasted. Sponsored seats are ₱0; not-approved bookings and
// "other" seats are not money.
import type { AdminBooking, BookingTypes, SeatStatus } from '@/lib/admin-api'
import { formatPrice } from '@/lib/event-config'
import { seatLayout } from '@/lib/seat-layout'

// 315: the Cinema 7 layout (lib/seat-layout.ts, read only)
export const CINEMA_SEATS = Object.values(seatLayout).reduce((total, segments) => total + segments.reduce((n, [, seats]) => n + seats.length, 0), 0)

// amount: known pesos; tbdBookings / tbdSeats: bookings or seats without a price yet ([PRICE TBD])
export type Money = { amount: number; tbdBookings: number; tbdSeats: number }
export type LedgerRowKey = 'paid' | 'sponsored_partner' | 'sponsored_other' | 'pending' | 'sponsored_waiting' | 'unsold' | 'other'
// money null: not counted as money ("–")
export type LedgerRow = { key: LedgerRowKey; label: string; note: string; seats: number; money: Money | null }
export type Ledger = {
  rows: LedgerRow[]
  seatsCounted: number // sum of the seat rows
  seatsLoaded: number // seats read from the database
  addsUp: boolean // seat rows = seats read = the cinema's 315
  actual: Money // Actual gross revenue
  pending: Money // Pending revenue
  potential: Money // Potential revenue
  forecast: Money // Forecasted revenue = actual + pending + potential
  regularPrice: number | null // the price the potential revenue used
}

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
export function buildLedger(seats: SeatStatus[], bookings: AdminBooking[], types: BookingTypes | null, regularPrice: number | null): Ledger | null {
  if (!types?.ok) return null
  const typeOf = (b: AdminBooking) => types.types[b.id]?.type ?? 'paid'

  // Seat → its waiting or confirmed booking (a seat is in at most one; the first one wins)
  const active = new Map<string, AdminBooking>()
  for (const b of bookings) if (b.status !== 'rejected') for (const id of b.seatIds) if (!active.has(id)) active.set(id, b)

  const count: Record<LedgerRowKey, number> = { paid: 0, sponsored_partner: 0, sponsored_other: 0, pending: 0, sponsored_waiting: 0, unsold: 0, other: 0 }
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
  const otherNote = [
    other.takenNoBooking && `${other.takenNoBooking} taken without a confirmed booking`,
    other.heldNoBooking && `${other.heldNoBooking} on hold without a waiting booking`,
    other.freeInBooking && `${other.freeInBooking} marked free but in a booking`,
  ].filter(Boolean).join(' · ')

  const rows: LedgerRow[] = [
    { key: 'paid', label: 'Paid and confirmed', note: 'Actual gross revenue', seats: count.paid, money: actual },
    { key: 'sponsored_partner', label: 'Sponsored – Partner/VIP, confirmed', note: 'No money in', seats: count.sponsored_partner, money: money() },
    { key: 'sponsored_other', label: 'Sponsored – Other, confirmed', note: 'No money in', seats: count.sponsored_other, money: money() },
    { key: 'pending', label: 'Pending verification', note: 'Pending revenue (Paid bookings, amounts as booked)', seats: count.pending, money: pending },
    { key: 'sponsored_waiting', label: 'Sponsored – waiting confirmation', note: 'No money in', seats: count.sponsored_waiting, money: money() },
    { key: 'unsold', label: 'Unsold (available)', note: regularPrice === null ? 'Potential revenue: the regular price isn’t set yet' : `Potential revenue at ${formatPrice(regularPrice)} a seat. Corporate Bundle discounts could lower it.`, seats: count.unsold, money: potential },
    { key: 'other', label: 'Other seat states', note: otherNote ? `${otherNote}, e.g. held by hand. Not counted as money.` : 'None. (Seats held by hand would show here.)', seats: count.other, money: null },
  ]
  const seatsCounted = rows.reduce((sum, row) => sum + row.seats, 0)
  return {
    rows,
    seatsCounted,
    seatsLoaded: seats.length,
    addsUp: seatsCounted === seats.length && seats.length === CINEMA_SEATS,
    actual,
    pending,
    potential,
    forecast: add(actual, pending, potential),
    regularPrice,
  }
}

// "Value of sponsored seats": what the sponsored seats (confirmed and waiting) would bring in at
// the regular price. A note only, never a row or revenue: the 315 total, actual, pending,
// potential and forecast don't change. null when there are no sponsored seats.
export function sponsoredValueText(ledger: Ledger) {
  const seatsOf = (key: LedgerRowKey) => ledger.rows.find(row => row.key === key)?.seats ?? 0
  const confirmed = seatsOf('sponsored_partner') + seatsOf('sponsored_other')
  const waiting = seatsOf('sponsored_waiting')
  const seats = confirmed + waiting
  if (!seats) return null
  const split = waiting ? ` (${confirmed} confirmed, ${waiting} waiting)` : ''
  const total = ledger.regularPrice === null ? null : seats * ledger.regularPrice
  return `Value of sponsored seats: ${plural(seats, 'seat', 'seats')}${split} × ${formatPrice(ledger.regularPrice)} = ${formatPrice(total)} (given away, not received)`
}

// ---------------------------------------------------------------------------
// "Copy today's report": the ledger as plain text for a group chat, same rows and terms.
// Stamped with the moment it is copied (Manila time). Not a past cutoff: seats changed by hand,
// deleted bookings and later type changes can't be rebuilt for an earlier time.
// ---------------------------------------------------------------------------

const REPORT_LABELS: Record<LedgerRowKey, string> = {
  paid: 'Paid and confirmed',
  sponsored_partner: 'Sponsored – Partner/VIP (confirmed)',
  sponsored_other: 'Sponsored – Other (confirmed)',
  pending: 'Pending verification',
  sponsored_waiting: 'Sponsored – waiting confirmation',
  unsold: 'Unsold',
  other: 'Other (e.g. held by hand)',
}
const reportStamp = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

// Only for a ledger that adds up (the button is off otherwise)
export function reportText(ledger: Ledger, at: Date) {
  const { regularPrice } = ledger
  const sponsored = sponsoredValueText(ledger)
  const unsold = ledger.rows.find(row => row.key === 'unsold')?.seats ?? 0
  const potential = regularPrice === null
    ? `${plural(unsold, 'unsold seat', 'unsold seats')}, the price isn’t set yet`
    : `${plural(unsold, 'unsold seat', 'unsold seats')} at ${formatPrice(regularPrice)}; Corporate Bundle discounts could lower it`
  return [
    'Movies4Water – Avengers: Doomsday Block Screening',
    'Seats and revenue report',
    `As of ${reportStamp.format(at)} (Manila time)`,
    '',
    `SEATS (Cinema 7, ${CINEMA_SEATS} seats)`,
    ...ledger.rows.map(row => `• ${REPORT_LABELS[row.key]}: ${row.seats}`),
    `Total: ${ledger.seatsCounted} seats ✓ (all seats counted once)`,
    '',
    'MONEY',
    `• Actual gross revenue (paid and confirmed): ${moneyText(ledger.actual)}`,
    `• Pending revenue (waiting for payment check): ${moneyText(ledger.pending)}`,
    `• Potential revenue (${potential}): ${moneyText(ledger.potential)}`,
    `Forecasted revenue (actual + pending + potential): ${moneyText(ledger.forecast)}`,
    ...(sponsored ? [sponsored] : []),
    '',
    'Not-approved bookings are not counted.',
  ].join('\n')
}
