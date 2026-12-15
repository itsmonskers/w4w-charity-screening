'use client'

import { useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { AdminBooking, AdminPrices, BookingTypes } from '@/lib/admin-api'
import { formatPrice } from '@/lib/event-config'
import { BookingTypeControl, TypeBadge } from './booking-type'
import { formatTime, isBundle, manilaDay, matchesBundleFilter, matchesSearch, seatLabel, seatsByRow, typeOf, type BundleFilter } from './format'
import { Screenshot } from './screenshot'

export const BundleLabel = () => <span className="admin-badge is-gold">Corporate Bundle</span>

// All / Corporate Bundle / Regular, above the booking lists (same look as Check-in history's tabs)
const FILTERS: { id: BundleFilter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'bundle', label: 'Corporate Bundle' }, { id: 'regular', label: 'Regular' }]
export function BundleFilterButtons({ value, onChange }: { value: BundleFilter; onChange: (value: BundleFilter) => void }) {
  return <div className="admin-tabs admin-filter" role="group" aria-label="Show bookings">
    {FILTERS.map(f => <button key={f.id} className="admin-tab" type="button" aria-pressed={value === f.id} onClick={() => onChange(f.id)}>{f.label}</button>)}
  </div>
}

export function StatusBadge({ status }: { status: AdminBooking['status'] }) {
  if (status === 'approved') return <span className="admin-badge is-accent admin-badge-icon"><Check size={14} aria-hidden />Confirmed</span>
  if (status === 'rejected') return <span className="admin-badge">Not approved</span>
  return <span className="admin-badge is-gold">Waiting</span>
}

// Confirmed / Not approved: simple rows, newest decision first. Tapping a row opens its
// details (read-only, with the payment screenshot) right under it.
type ListProps = {
  bookings: AdminBooking[] | null; status: 'approved' | 'rejected'; query: string; filter: BundleFilter; prices: AdminPrices | null
  types: BookingTypes | null; onTypeSaved: () => Promise<void>; onNoAccess: () => void // booking type (Paid / Sponsored)
}
export function BookingList({ bookings, status, query, filter, prices, types, onTypeSaved, onNoAccess }: ListProps) {
  const [open, setOpen] = useState<string | null>(null)
  // While a detail is open, the order is frozen: a refresh never moves or removes the open row
  // (rows that arrive meanwhile go at the end). Closing the detail returns to newest first.
  const frozen = useRef<{ ids: string[]; known: Map<string, AdminBooking> } | null>(null)
  if (!bookings) return <p className="admin-empty" role="status">Loading bookings…</p>

  const all = bookings.filter(b => b.status === status)
  const shown = (b: AdminBooking) => matchesSearch(b, query) && matchesBundleFilter(b, filter, prices, types)
  const sorted = all.filter(shown).sort((a, b) => (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt))
  let rows = sorted
  if (open && frozen.current) {
    const { ids, known } = frozen.current
    const latest = new Map(bookings.map(b => [b.id, b]))
    ids.forEach(id => { const b = latest.get(id); if (b) known.set(id, b) })
    rows = [...ids.map(id => known.get(id)!).filter(b => b.id === open || shown(b)), ...sorted.filter(b => !ids.includes(b.id))]
  }
  const toggle = (id: string) => {
    const opening = open !== id
    frozen.current = opening ? { ids: rows.map(b => b.id), known: new Map(rows.map(b => [b.id, b])) } : null
    setOpen(opening ? id : null)
  }
  const decided = status === 'approved' ? 'Confirmed' : 'Marked not approved'

  if (!all.length) return <p className="admin-empty">{status === 'approved' ? 'No confirmed bookings yet.' : 'No bookings have been marked not approved.'}</p>
  if (!rows.length) return <p className="admin-empty">{query.trim() ? 'No bookings match your search.' : 'No bookings of this kind.'}</p>

  return <ul className="admin-rows">
    {rows.map(b => {
      const expanded = open === b.id
      return <li key={b.id} className="admin-row">
        <button className="admin-row-button" type="button" aria-expanded={expanded} aria-controls={`row-${b.id}`} onClick={() => toggle(b.id)}>
          <span className="admin-row-main">
            <span className="admin-row-name">{b.fullName}</span>
            <span className="admin-row-meta">{formatPrice(b.amount)} · {seatLabel(b.seatCount)} · {manilaDay(b.reviewedAt ?? b.createdAt)}</span>
            {isBundle(b, prices, types) && <BundleLabel />}
            <TypeBadge info={typeOf(types, b.id)} />
          </span>
          <StatusBadge status={b.status} />
          <ChevronDown className="admin-row-chevron" size={20} aria-hidden />
        </button>
        {expanded && <div className="admin-row-detail" id={`row-${b.id}`}>
          {status === 'approved' && <BookingTypeControl booking={b} info={typeOf(types, b.id)} onSaved={onTypeSaved} onNoAccess={onNoAccess} />}
          <dl className="admin-details">
            <dt>{decided}</dt><dd>{b.reviewedAt ? formatTime(b.reviewedAt) : '–'}</dd>
            {b.reviewNote && <><dt>Team note</dt><dd>{b.reviewNote}</dd></>}
            <dt>Seats</dt><dd>{seatsByRow(b.seatIds).map(line => <span key={line}>{line}</span>)}</dd>
            <dt>Amount</dt><dd>{formatPrice(b.amount)}</dd>
            <dt>Payment ref</dt><dd>{b.paymentRef ?? '–'}</dd>
            <dt>Paid by</dt><dd>{b.payerName ?? '–'}</dd>
            <dt>Mobile</dt><dd>{b.contact}</dd>
            <dt>Email</dt><dd>{b.email}</dd>
            <dt>Organization</dt><dd>{b.organization ?? '–'}</dd>
            <dt>Food allergies</dt><dd>{b.foodAllergies ?? '–'}</dd>
            <dt>Notes</dt><dd>{b.notes ?? '–'}</dd>
            <dt>Booking code</dt><dd>{b.referenceCode}</dd>
            <dt>Received</dt><dd>{formatTime(b.createdAt)}</dd>
          </dl>
          <Screenshot path={b.screenshotPath} reference={b.referenceCode} guest={b.fullName} />
        </div>}
      </li>
    })}
  </ul>
}
