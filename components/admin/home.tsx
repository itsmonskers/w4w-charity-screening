'use client'

import { AlertTriangle, Check } from 'lucide-react'
import type { AdminBooking, BookingTypes, SeatStatus } from '@/lib/admin-api'
import { amountTotal, isBundle, seatLabel, typeOf, waitingFor } from './format'
import { CopyButton } from './copy-button'
import { CINEMA_SEATS, buildLedger, moneyText, reportText, sponsoredValueText } from './ledger'

const plural = (count: number, one: string, many: string) => count === 1 ? one : many

// Corporate Bundle vs Regular, by status, Paid bookings only (sponsored ones bring in no money):
// "3 bookings · 45 seats · ₱43,500"
const STATUSES: [AdminBooking['status'], string][] = [['pending', 'waiting for review'], ['approved', 'confirmed'], ['rejected', 'not approved']]
function splitRows(bookings: AdminBooking[], regularPrice: number) {
  return ([['Corporate Bundle', true], ['Regular', false]] as const).flatMap(([kind, bundle]) => STATUSES.map(([status, label]) => {
    const list = bookings.filter(b => b.status === status && isBundle(b, regularPrice) === bundle)
    const seats = list.reduce((sum, b) => sum + b.seatCount, 0)
    return { key: `${kind}-${status}`, label: `${kind}, ${label}`, value: `${list.length} ${plural(list.length, 'booking', 'bookings')} · ${seatLabel(seats)} · ${amountTotal(list)}` }
  }))
}

// "All 315 seats": every seat in exactly one row, seats and money side by side (see ledger.ts)
function SeatLedger({ bookings, seats, types, regularPrice }: { bookings: AdminBooking[]; seats: SeatStatus[] | null; types: BookingTypes | null; regularPrice: number | null }) {
  const ledger = seats && buildLedger(seats, bookings, types, regularPrice)
  const head = <div>
    <h2 className="admin-ledger-title" id="ledger-title">All {CINEMA_SEATS} seats</h2>
    <p className="admin-ledger-lede">Every seat in Cinema 7 is in exactly one row. Seats first, then money.</p>
  </div>

  if (!ledger) return <section className="admin-ledger" aria-labelledby="ledger-title">
    {head}
    {seats && types && !types.ok
      ? <p className="admin-card-text is-warning">This table needs the Paid / Sponsored booking types, which aren’t set up yet. Please tell the team lead.</p>
      : <p className="admin-ledger-lede" role="status">Loading…</p>}
  </section>

  const { rows, addsUp, seatsCounted } = ledger
  const sponsored = sponsoredValueText(ledger)
  return <section className="admin-ledger" aria-labelledby="ledger-title">
    {head}
    <table className="admin-ledger-table">
      <thead><tr><th scope="col">Category</th><th scope="col">Seats</th><th scope="col">Money</th></tr></thead>
      <tbody>
        {rows.map(row => <tr key={row.key}>
          <th scope="row">{row.label}<small>{row.note}</small></th>
          <td>{row.seats}</td>
          <td>{row.money ? moneyText(row.money) : '–'}</td>
        </tr>)}
        <tr className="is-total">
          <th scope="row">Total<small>Forecasted revenue = actual + pending + potential</small></th>
          <td>{addsUp ? seatsCounted : '–'}</td>
          <td>{addsUp ? moneyText(ledger.forecast) : '–'}</td>
        </tr>
      </tbody>
    </table>
    {addsUp
      ? <p className="admin-ledger-check"><Check size={18} aria-hidden /><span>Check: {rows.map(row => row.seats).join(' + ')} = {CINEMA_SEATS} seats. Everything adds up.</span></p>
      : <p className="admin-ledger-check is-warning" role="alert"><AlertTriangle size={18} aria-hidden /><span>The seat rows add up to {seatsCounted}, but the cinema has {CINEMA_SEATS} seats. Totals are hidden until this is fixed. Press Refresh; if it stays, tell the team lead.</span></p>}
    {/* A note, not a row: given-away value, outside every total (hidden with no sponsored seats) */}
    {sponsored && <p className="admin-ledger-lede">{sponsored}</p>}
    {/* Plain text for the group chat, stamped with the moment it's copied. Off while it doesn't add up. */}
    <div className="admin-ledger-copy">
      <CopyButton className="btn-primary" text={() => reportText(ledger, new Date())} label="today’s report" disabled={!addsUp}>Copy today’s report</CopyButton>
    </div>
  </section>
}

// Home: what needs the admin today. Every button goes to a working list (no dead ends).
type Props = { bookings: AdminBooking[] | null; seats: SeatStatus[] | null; types: BookingTypes | null; regularPrice: number | null }
export function AdminHome({ bookings, seats, types, regularPrice }: Props) {
  if (!bookings) return <p className="admin-empty" role="status">Loading bookings…</p>

  const pending = bookings.filter(b => b.status === 'pending')
  const confirmed = bookings.filter(b => b.status === 'approved').length
  const notApproved = bookings.filter(b => b.status === 'rejected').length
  // bookings come oldest first, but don't rely on it
  const oldest = pending.reduce<AdminBooking | null>((first, b) => !first || b.createdAt < first.createdAt ? b : first, null)
  // "See the numbers": only while the regular price and the booking types are known
  const paidBookings = types?.ok ? bookings.filter(b => typeOf(types, b.id)?.type === 'paid') : null

  return <div className="admin-home">
    {oldest
      ? <section className="admin-card is-attention" aria-labelledby="home-waiting">
        <span className="admin-badge is-gold">Needs attention</span>
        <p className="admin-card-number" id="home-waiting">{pending.length} <span>{plural(pending.length, 'booking needs a payment check', 'bookings need a payment check')}</span></p>
        <p className="admin-card-text">The oldest has been waiting {waitingFor(oldest.createdAt)}.</p>
        <a className="btn-primary" href="#check">Start checking</a>
      </section>
      : <section className="admin-card" aria-label="Waiting for review">
        <span className="admin-badge is-accent">All clear</span>
        <p className="admin-card-text is-large">No bookings are waiting for a check.</p>
      </section>}

    <div className="admin-home-pair">
      <section className="admin-card" aria-labelledby="home-confirmed">
        <span className="admin-badge is-accent">Done</span>
        <p className="admin-card-number is-small" id="home-confirmed">{confirmed} <span>{plural(confirmed, 'booking confirmed', 'bookings confirmed')}</span></p>
        <a className="btn-ghost" href="#confirmed">See confirmed list</a>
      </section>
      <section className="admin-card" aria-labelledby="home-not-approved">
        <span className="admin-badge">For your info</span>
        <p className="admin-card-number is-small" id="home-not-approved">{notApproved} <span>{plural(notApproved, 'booking we couldn’t verify', 'bookings we couldn’t verify')}</span></p>
        <a className="btn-ghost" href="#not-approved">See list</a>
      </section>
    </div>

    <SeatLedger bookings={bookings} seats={seats} types={types} regularPrice={regularPrice} />

    {regularPrice !== null && paidBookings && <details className="admin-numbers">
      <summary>See the numbers</summary>
      <p className="admin-numbers-note">Corporate Bundle and Regular, Paid bookings only.</p>
      <dl>
        {splitRows(paidBookings, regularPrice).map(row => <div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
      </dl>
    </details>}
  </div>
}
