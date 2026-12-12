'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { setBookingType, type AdminBooking, type BookingType, type BookingTypeInfo } from '@/lib/admin-api'
import { TYPE_LABELS, manilaClock, manilaDay } from './format'
import { usePauseRefresh } from './refresh-pause'

const TYPES = Object.keys(TYPE_LABELS) as BookingType[]

// Sponsored bookings carry a grey badge with words; Paid shows nothing
export const TypeBadge = ({ info }: { info?: BookingTypeInfo }) =>
  info && info.type !== 'paid' ? <span className="admin-badge">{TYPE_LABELS[info.type]}</span> : null

type Props = {
  booking: AdminBooking
  info?: BookingTypeInfo // undefined while types can't be read (not loaded yet, or migration 010 not run)
  onSaved: () => Promise<void> // reloads the data, so the new type shows everywhere
  onNoAccess: () => void
}

// "Booking type: Paid · Change". Change opens three choices; nothing is saved until "Save booking
// type". Only the reports use it: the guest, their emails, seats and check-in stay the same.
export function BookingTypeControl({ booking, info, onSaved, onNoAccess }: Props) {
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState<BookingType>('paid')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const saving = useRef(false) // blocks a second tap before the screen re-renders
  const change = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLFieldSetElement>(null)
  const reopened = useRef(false)
  usePauseRefresh(open) // no auto-refresh while choosing

  useEffect(() => {
    if (open) picker.current?.querySelector<HTMLInputElement>('input:checked')?.focus()
    else if (reopened.current) change.current?.focus()
  }, [open])

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(false), 4000)
    return () => window.clearTimeout(timer)
  }, [saved])

  const id = `type-${booking.id}`
  const editable = !!info && booking.status !== 'rejected'
  const close = () => { reopened.current = true; setOpen(false); setError('') }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving.current || !info) return
    if (choice === info.type) return close()
    saving.current = true
    setBusy(true)
    setError('')
    const result = await setBookingType(booking.id, choice)
    if (result.ok) {
      await onSaved()
      saving.current = false
      setBusy(false)
      setSaved(true)
      return close()
    }
    saving.current = false
    setBusy(false)
    if (result.error === 'not_admin') return onNoAccess()
    setError(result.error === 'booking_rejected' ? 'This booking was marked not approved, so its type can’t be changed.'
      : result.error === 'booking_not_found' ? 'This booking no longer exists. Nothing was changed.'
      : result.error === 'not_set_up' ? 'Booking types aren’t set up yet. Please tell the team lead.'
      : 'Couldn’t save this. Check your connection and try again.')
  }

  if (open && info) return <form className="admin-type-picker" onSubmit={submit} noValidate>
    <fieldset className="admin-reasons" ref={picker} aria-describedby={`${id}-note`}>
      <legend className="admin-payment-label">Booking type for {booking.fullName}</legend>
      {TYPES.map(type => <label key={type} className="admin-reason">
        <input type="radio" name={id} value={type} checked={choice === type} onChange={() => { setChoice(type); setError('') }} disabled={busy} />
        <span>{TYPE_LABELS[type]}</span>
      </label>)}
    </fieldset>
    <p className="admin-type-note" id={`${id}-note`}>Only changes the reports. The guest, their emails and check-in stay the same.</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    {busy && <p className="admin-step-saving" role="status">Saving…</p>}
    <div className="admin-type-buttons">
      <button className="btn-primary" type="submit" disabled={busy}>Save booking type</button>
      <button className="btn-ghost" type="button" onClick={close} disabled={busy}>Cancel</button>
    </div>
  </form>

  return <div className="admin-payment admin-type">
    <span className="admin-payment-label">Booking type</span>
    <strong>{info ? TYPE_LABELS[info.type] : '–'}</strong>
    {editable && <button ref={change} className="btn-ghost admin-btn-small" type="button" aria-label={`Change booking type for ${booking.fullName}`} onClick={() => { setChoice(info.type); setOpen(true) }}>Change</button>}
    {info?.setBy && info.setAt && <span className="admin-type-meta">Set by {info.setBy}, {manilaDay(info.setAt)}, {manilaClock(info.setAt)}</span>}
    {/* Live region stays in the page (empty and hidden when there's nothing to say) */}
    <span className={saved ? 'admin-type-meta' : 'sr-only'} role="status">{saved ? 'Booking type saved.' : ''}</span>
  </div>
}
