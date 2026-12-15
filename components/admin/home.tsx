'use client'

import { AlertTriangle, Check } from 'lucide-react'
import type { AdminBooking, AdminPrices, BookingTypes, SeatStatus } from '@/lib/admin-api'
import { waitingFor } from './format'
import { CopyButton } from './copy-button'
import { CINEMA_SEATS, buildLedger, checkSum, reportText, revenueLines, seatLines, type LedgerLine } from './ledger'

const plural = (count: number, one: string, many: string) => count === 1 ? one : many

// One table of the card: the report's lines, in the report's order (see ledger.ts)
function LedgerTable({ title, unit, lines }: { title: string; unit: string; lines: LedgerLine[] }) {
  return <table className="admin-ledger-table">
    <thead><tr><th scope="col">{title}</th><th scope="col">{unit}</th></tr></thead>
    <tbody>
      {lines.map(line => <tr key={line.key} className={line.total ? 'is-total' : undefined}>
        <th scope="row">{line.label}{line.note && <small>{line.note}</small>}</th>
        <td>{line.value}</td>
      </tr>)}
    </tbody>
  </table>
}

// "All 315 seats": the same lines and order as "Copy today's report", so what's seen is what's pasted
function SeatLedger({ bookings, seats, types, prices }: { bookings: AdminBooking[]; seats: SeatStatus[] | null; types: BookingTypes | null; prices: AdminPrices | null }) {
  const ledger = seats && buildLedger(seats, bookings, types, prices)
  const head = <div>
    <h2 className="admin-ledger-title" id="ledger-title">All {CINEMA_SEATS} seats</h2>
    <p className="admin-ledger-lede">The same lines as “Copy today’s report”. Seats first, then money.</p>
  </div>

  if (!ledger) return <section className="admin-ledger" aria-labelledby="ledger-title">
    {head}
    {seats && types && !types.ok
      ? <p className="admin-card-text is-warning">This table needs the Paid / Sponsored booking types, which aren’t set up yet. Please tell the team lead.</p>
      : <p className="admin-ledger-lede" role="status">Loading…</p>}
  </section>

  const { addsUp, seatsCounted } = ledger
  return <section className="admin-ledger" aria-labelledby="ledger-title">
    {head}
    <LedgerTable title="Ticket sales & seat allocation" unit="Seats" lines={seatLines(ledger)} />
    {addsUp
      ? <p className="admin-ledger-check"><Check size={18} aria-hidden /><span>Check: {checkSum(ledger)} seats. Everything adds up.</span></p>
      : <p className="admin-ledger-check is-warning" role="alert"><AlertTriangle size={18} aria-hidden /><span>The seats add up to {seatsCounted}, but the cinema has {CINEMA_SEATS} seats. The forecast is hidden until this is fixed. Press Refresh; if it stays, tell the team lead.</span></p>}
    <LedgerTable title="Revenue" unit="Amount" lines={revenueLines(ledger)} />
    {/* Plain text for the group chat, stamped with the moment it's copied. Off while it doesn't add up. */}
    <div className="admin-ledger-copy">
      <CopyButton className="btn-primary" text={() => reportText(ledger, new Date())} label="today’s report" disabled={!addsUp}>Copy today’s report</CopyButton>
    </div>
  </section>
}

// Home: what needs the admin today. Every button goes to a working list (no dead ends).
type Props = { bookings: AdminBooking[] | null; seats: SeatStatus[] | null; types: BookingTypes | null; prices: AdminPrices | null }
export function AdminHome({ bookings, seats, types, prices }: Props) {
  if (!bookings) return <p className="admin-empty" role="status">Loading bookings…</p>

  const pending = bookings.filter(b => b.status === 'pending')
  const confirmed = bookings.filter(b => b.status === 'approved').length
  const notApproved = bookings.filter(b => b.status === 'rejected').length
  // bookings come oldest first, but don't rely on it
  const oldest = pending.reduce<AdminBooking | null>((first, b) => !first || b.createdAt < first.createdAt ? b : first, null)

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

    <SeatLedger bookings={bookings} seats={seats} types={types} prices={prices} />
  </div>
}
