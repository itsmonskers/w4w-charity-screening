'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, QrCode, Search, Undo2 } from 'lucide-react'
import { MOCK_REQUESTED, checkInSeats, getAdminMode, getCheckInBooking, lookupCheckIn, undoCheckIn, type AdminBooking, type CheckInBooking, type CheckInError, type CheckInState } from '@/lib/admin-api'
import { tokenFromQr } from '@/lib/checkin-code'
import { manilaClock, matchesSearch, seatsByRow, sortSeats } from './format'
import { RowFilterButtons, SeatLines, rowsLabel, touchesRows, type RowFilter } from './lanes'
import type { CheckInPage } from './shell'

// Event-day check-in (#checkin). One thing on screen at a time, laptop and phone.
// Start: search first (name, booker or reference; Enter opens the top match, Esc clears),
// then Scan QR code and the counter. Search → Result (seats, allergies, Check in N guests) →
// back to an empty search with "Checked in …" and Undo. Scan → Result → Checked in → Scan next
// guest. Every database step goes through lib/admin-api.

type Screen =
  | { kind: 'start' }
  | { kind: 'scan' }
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'error'; error: CheckInError; retry: () => void }
  | { kind: 'result'; booking: CheckInBooking; notice?: string }
  | { kind: 'done'; booking: CheckInBooking; changed: string[]; missed: string[] }

const ERRORS: Record<CheckInError, string> = {
  not_set_up: 'Check-in isn’t set up in the database yet. Please tell the team lead.',
  booking_not_found: 'This booking couldn’t be found. Search by name or reference instead.',
  booking_not_confirmed: 'Not confirmed yet, check with the team lead.',
  invalid_seats: 'Those seats don’t match this booking. Please scan again.',
  not_admin: 'This account doesn’t have admin access.',
  unknown: 'Couldn’t reach the server. Check your connection and try again.',
}

const guests = (count: number) => `${count} guest${count === 1 ? '' : 's'}`
// Laptops (the sidebar layout): the search box takes focus by itself; phones wait for a tap
const isLaptop = () => window.matchMedia('(min-width: 1024px)').matches

// The last check-in made from the search, shown above the empty search with Undo
type Last = { booking: CheckInBooking; changed: string[]; missed: string[]; undone?: boolean; error?: boolean }

// A search match's arrival: Not confirmed yet / Not arrived / 2 of 3 arrived / Arrived 4:02 PM
function ArrivalBadge({ booking, entry }: { booking: AdminBooking; entry?: CheckInState['bookings'][string] }) {
  if (booking.status !== 'approved') return <span className="admin-badge is-gold">Not confirmed yet</span>
  if (!entry || !entry.arrived) return <span className="admin-badge">Not arrived</span>
  if (entry.arrived < entry.seats) return <span className="admin-badge is-gold">{entry.arrived} of {entry.seats} arrived</span>
  return <span className="admin-badge is-accent admin-badge-icon"><Check size={14} aria-hidden />Arrived{entry.lastAt ? ` ${manilaClock(entry.lastAt)}` : ''}</span>
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// The guest's other confirmed bookings. The same guest: the same name (capitals, extra spaces and
// anything in [brackets] or (brackets) ignored), or the same email unless it's a W4W address
// (the team books partners and VIPs under its own email).
const guestName = (name: string) => name.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
const guestEmail = (email: string) => {
  const value = email.trim().toLowerCase()
  return !value || value.endsWith('@wavesforwater.org') ? null : value
}
function otherBookings(bookings: AdminBooking[] | null, bookingId: string) {
  const booking = bookings?.find(b => b.id === bookingId)
  if (!bookings || !booking) return []
  const name = guestName(booking.fullName)
  const email = guestEmail(booking.email)
  return bookings.filter(b => b.id !== bookingId && b.status === 'approved' && ((!!name && guestName(b.fullName) === name) || (!!email && guestEmail(b.email) === email)))
    .sort((a, b) => a.referenceCode.localeCompare(b.referenceCode))
}

// "Seff Soriano also has 3 other bookings. Show them": one calm sentence; the list (seats and
// arrival, each opening that booking) only when asked
function OtherBookings({ name, others, state, onOpen }: { name: string; others: AdminBooking[]; state: CheckInState | null; onOpen: (bookingId: string) => void }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  if (!others.length) return null
  const status = (b: AdminBooking) => {
    const entry = state?.bookings[b.id]
    return !entry?.arrived ? 'Not arrived' : entry.arrived < entry.seats ? `${entry.arrived} of ${entry.seats} arrived` : 'Arrived'
  }
  return <div className="admin-checkin-others">
    <p className="admin-card-text">
      {name} also has {others.length} other booking{others.length === 1 ? '' : 's'}.
      <button className="admin-text-link" type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>{open ? 'Hide them' : 'Show them'}</button>
    </p>
    <ul id={listId} hidden={!open}>
      {others.map(b => <li key={b.id}>
        <button className="admin-text-link" type="button" onClick={() => onOpen(b.id)}>{seatLines(b.seatIds)} · {status(b)}</button>
      </li>)}
    </ul>
  </div>
}

const seatLines = (seats: string[]) => seatsByRow(seats).join('; ')

// Seats already checked in, grouped by when and by whom: "Row P · Seats 1, 2 at 4:02 PM by Jenna"
function arrivedGroups(booking: CheckInBooking) {
  const groups = new Map<string, { at: string; by: string | null; seats: string[] }>()
  for (const seat of booking.seats) {
    if (!seat.checkedInAt) continue
    const key = `${seat.checkedInAt}|${seat.checkedInBy ?? ''}`
    const group = groups.get(key) ?? { at: seat.checkedInAt, by: seat.checkedInBy, seats: [] }
    group.seats.push(seat.seatId)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.at.localeCompare(b.at))
    .map(g => `${seatLines(g.seats)} at ${manilaClock(g.at)}${g.by ? ` by ${g.by}` : ''}`)
}

// Which address each screen lives at (the phone's Back goes one step back between them)
const pageFor = (screen: Screen): CheckInPage => screen.kind === 'start' ? 'checkin' : screen.kind === 'scan' ? 'checkin-scan' : 'checkin-guest'
const isGuestScreen = (screen: Screen) => pageFor(screen) === 'checkin-guest'

// Swap the current address without adding a step (no hashchange fires, so announce it)
function replacePage(page: CheckInPage) {
  if (window.location.hash === `#${page}`) return
  window.history.replaceState(window.history.state, '', `#${page}`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

type Props = {
  // The address the page is at (#checkin, #checkin-scan, #checkin-guest)
  page: CheckInPage
  bookings: AdminBooking[] | null
  state: CheckInState | null
  // After every check-in or undo: reload the counter and the search list
  onChanged: () => void
  onNoAccess: () => void
  // The camera (or anything that turns a QR into text); rendered on the Scan screen
  scanner: (onCode: (text: string) => void) => ReactNode
  // A booking to open straight away (tapped in Check-in history); onOpened clears it
  openBookingId?: string | null
  onOpened?: () => void
  // The table's rows (null: no lane), and the "My rows" / "All rows" choice
  lane: string[] | null
  rowFilter: RowFilter
  onRowFilter: (value: RowFilter) => void
}

export function CheckIn({ page, bookings, state, onChanged, onNoAccess, scanner, openBookingId, onOpened, lane, rowFilter, onRowFilter }: Props) {
  const [screen, setScreen] = useState<Screen>({ kind: 'start' })
  const [query, setQuery] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const first = useRef(true)
  // One step back from the camera / a card: the start (this page added the step) or Check-in
  // history (the card was opened there); null when the page was loaded straight here
  const cameFrom = useRef<'start' | 'history' | null>(null)
  const shown = useRef<Screen>(screen)
  const lastGuest = useRef<Screen | null>(null) // reopened by the browser's Forward
  const focusSearch = useRef(false)
  const mainButton = useRef<HTMLButtonElement>(null)
  // The card was opened from the search: Enter-ready "Check in", and back to the search after
  const viaSearch = useRef(false)
  const [last, setLast] = useState<Last | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)
  // Reload the counter and the matches whenever the start screen comes back
  const refreshList = useRef(onChanged)
  useEffect(() => { refreshList.current = onChanged })
  // Goes up whenever the guest's card is left (or the page closes): a slow lookup or check-in
  // that finishes afterwards is ignored, so it can't pull the card back up
  const visit = useRef(0)
  useEffect(() => () => { visit.current++ }, [])

  useEffect(() => {
    shown.current = screen
    if (isGuestScreen(screen)) lastGuest.current = screen
  }, [screen])

  // Show a screen at its address. Leaving the start adds a step; camera ↔ card replaces it,
  // so Back from anywhere goes to the start (or to the history the card came from).
  const go = useCallback((next: Screen) => {
    const target = pageFor(next)
    const current = pageFor(shown.current)
    if (target !== 'checkin-guest') visit.current++
    shown.current = next
    setScreen(next)
    // Already at that address (e.g. a card opened from Check-in history): no step, keep where it came from
    if (target === current || window.location.hash === `#${target}`) return
    if (current === 'checkin') {
      cameFrom.current = 'start'
      window.location.hash = target
    } else {
      replacePage(target)
    }
  }, [])

  // Back to the start: the browser's Back when the start is the step before (no duplicate step)
  const goStart = useCallback((thenSearch = false) => {
    focusSearch.current = thenSearch
    if (shown.current.kind === 'start') { if (thenSearch) search.current?.focus(); return }
    visit.current++
    if (cameFrom.current === 'start' && window.location.hash !== '#checkin') return window.history.back()
    cameFrom.current = null
    setScreen({ kind: 'start' })
    replacePage('checkin')
  }, [])

  // "‹ History": the browser's Back when the card was opened there, else straight to it
  const goHistory = useCallback(() => {
    visit.current++
    if (cameFrom.current === 'history' && window.location.hash === '#checkin-guest') return window.history.back()
    window.location.hash = 'checkin-history'
  }, [])

  // The address changed from outside (Back, Forward, the menu, a reload): follow it
  useEffect(() => {
    if (page === pageFor(shown.current)) return
    if (page === 'checkin-guest' && openBookingId) return // opened from history: shown below
    visit.current++
    if (page === 'checkin') { cameFrom.current = null; setScreen({ kind: 'start' }); return }
    if (page === 'checkin-guest' && lastGuest.current) { setScreen(lastGuest.current); return }
    // Loaded straight at the camera or a card (nothing in memory): go to the start instead,
    // never starting the camera by itself
    cameFrom.current = null
    setScreen({ kind: 'start' })
    replacePage('checkin')
  }, [page, openBookingId])

  // Keep the phone screen on while the Check-in page is open (Wake Lock: Android Chrome,
  // iPhone Safari 16.4+). Not supported or refused: nothing happens, the screen dims as usual.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let closed = false
    const request = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      navigator.wakeLock.request('screen').then(sentinel => { if (closed) sentinel.release(); else lock = sentinel }, () => {})
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => { closed = true; document.removeEventListener('visibilitychange', request); lock?.release() }
  }, [])

  // Each new screen: focus its heading (not on the first load, so the page title keeps focus).
  // The start: the search box on a laptop, or after "Search instead" / a check-in (a frame later,
  // after the dashboard has focused the page title). A card opened from the search: its
  // "Check in N guests" button, so Enter checks in.
  useEffect(() => {
    const wasFirst = first.current
    first.current = false
    if (screen.kind === 'start') {
      if (!wasFirst) refreshList.current()
      if (focusSearch.current || isLaptop()) {
        focusSearch.current = false
        const frame = window.requestAnimationFrame(() => search.current?.focus())
        return () => window.cancelAnimationFrame(frame)
      }
    }
    if (wasFirst) return
    if (screen.kind === 'result' && viaSearch.current && mainButton.current) return mainButton.current.focus()
    heading.current?.focus()
  }, [screen])

  const fail = useCallback((error: CheckInError, retry: () => void) => {
    if (error === 'not_admin') return onNoAccess()
    go({ kind: 'error', error, retry })
  }, [onNoAccess, go])

  const openBooking = useCallback(async function open(bookingId: string) {
    go({ kind: 'loading' })
    const at = visit.current
    const result = await getCheckInBooking(bookingId)
    if (visit.current !== at) return // the card was left while looking it up
    if (!result.ok) return fail(result.error, () => open(bookingId))
    go(result.booking ? { kind: 'result', booking: result.booking } : { kind: 'error', error: 'booking_not_found', retry: () => open(bookingId) })
  }, [fail, go])

  // Opened from Check-in history (already at #checkin-guest): show that booking's card (Undo is there)
  useEffect(() => {
    if (!openBookingId) return
    viaSearch.current = false
    cameFrom.current = 'history'
    openBooking(openBookingId)
    onOpened?.()
  }, [openBookingId, openBooking, onOpened])

  const onCode = useCallback(async function scanned(text: string) {
    const token = tokenFromQr(text)
    if (!token) return go({ kind: 'invalid' })
    go({ kind: 'loading' })
    const at = visit.current
    const result = await lookupCheckIn(token)
    if (visit.current !== at) return
    if (!result.ok) return fail(result.error, () => scanned(text))
    go(result.booking ? { kind: 'result', booking: result.booking } : { kind: 'invalid' })
  }, [fail, go])

  // Test mode only: `window.dispatchEvent(new CustomEvent('admin-mock:scan', { detail: 'W4W1:…' }))`
  // acts as if the camera read that text (the real build never has this listener)
  useEffect(() => {
    if (!MOCK_REQUESTED || screen.kind !== 'scan' || getAdminMode().kind !== 'mock') return
    const onMockScan = (event: Event) => onCode((event as CustomEvent<string>).detail)
    window.addEventListener('admin-mock:scan', onMockScan)
    return () => window.removeEventListener('admin-mock:scan', onMockScan)
  }, [screen.kind, onCode])

  const scan = () => { viaSearch.current = false; go({ kind: 'scan' }) }
  const searchInstead = () => goStart(true)
  const openFromSearch = (bookingId: string) => {
    viaSearch.current = true
    setLast(null)
    openBooking(bookingId)
  }
  // From a card: open the other booking in its place (same way back); from the start: as a search match
  const others = (booking: CheckInBooking, fromStart = false) =>
    <OtherBookings name={booking.fullName} others={otherBookings(bookings, booking.bookingId)} state={state} onOpen={id => fromStart ? openFromSearch(id) : openBooking(id)} />

  // Esc on a card or message: back to the search (or to Check-in history, where the card came from)
  useEffect(() => {
    if (screen.kind === 'start' || screen.kind === 'scan' || screen.kind === 'loading') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (cameFrom.current === 'history') goHistory(); else goStart(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [screen.kind, goStart, goHistory])

  // "Looking up…" taking long (weak signal): after 10 seconds also offer the way back
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (screen.kind !== 'loading') return
    const timer = window.setTimeout(() => setSlow(true), 10_000)
    return () => { window.clearTimeout(timer); setSlow(false) }
  }, [screen])

  // "‹ History" when the card was opened from Check-in history, else "‹ Check-in". Same place
  // as the phone's Back (it uses the browser's Back when that's the step before).
  const back = cameFrom.current === 'history'
    ? <a className="admin-back" href="#checkin-history" aria-label="Back to Check-in history" onClick={event => { event.preventDefault(); goHistory() }}><ChevronLeft size={18} aria-hidden />History</a>
    : <a className="admin-back" href="#checkin" aria-label="Back to Check-in" onClick={event => { event.preventDefault(); goStart() }}><ChevronLeft size={18} aria-hidden />Check-in</a>

  // The check-in / undo is saved even if the card was left meanwhile; only the screen isn't changed
  async function confirm(booking: CheckInBooking, seats: string[]) {
    const at = visit.current
    const result = await checkInSeats(booking.bookingId, seats)
    if (visit.current !== at) return onChanged()
    if (!result.ok) {
      if (result.error === 'booking_not_confirmed') return go({ kind: 'result', booking: { ...booking, status: 'pending' } })
      return fail(result.error, () => go({ kind: 'result', booking }))
    }
    onChanged()
    // Nothing changed: someone else checked these seats in first
    if (!result.changed.length) return go({ kind: 'result', booking: result.booking })
    const missed = seats.filter(id => !result.changed.includes(id))
    // From the search: straight back to an empty search, with "Checked in …" and Undo above it
    if (viaSearch.current) {
      setLast({ booking: result.booking, changed: result.changed, missed })
      setQuery('')
      return goStart(true)
    }
    // Same address as the card (no new step), so Back never shows the used "Check in" button
    go({ kind: 'done', booking: result.booking, changed: result.changed, missed })
  }

  async function undo(booking: CheckInBooking, seats: string[]) {
    const at = visit.current
    const result = await undoCheckIn(booking.bookingId, seats)
    if (visit.current !== at) return onChanged()
    if (!result.ok) return fail(result.error, () => go({ kind: 'result', booking }))
    onChanged()
    go({ kind: 'result', booking: result.booking, notice: result.changed.length ? `Check-in undone for ${seatLines(result.changed)}.` : 'Nothing to undo: those seats weren’t checked in.' })
  }

  // Undo the last check-in from the search screen; focus stays on the search
  async function undoLast(item: Last) {
    setUndoBusy(true)
    const result = await undoCheckIn(item.booking.bookingId, item.changed)
    setUndoBusy(false)
    if (!result.ok && result.error === 'not_admin') return onNoAccess()
    setLast({ ...item, undone: result.ok, error: !result.ok })
    if (result.ok) onChanged()
    search.current?.focus()
  }

  if (screen.kind === 'scan') return <section className="admin-card admin-checkin-panel" aria-labelledby="checkin-heading">
    <h2 className="admin-checkin-heading" id="checkin-heading" ref={heading} tabIndex={-1}>Scan QR code</h2>
    {scanner(onCode)}
    <div className="admin-checkin-buttons">
      <button className="btn-ghost" type="button" onClick={searchInstead}><Search size={18} aria-hidden />Search instead</button>
      <button className="admin-text-link" type="button" onClick={() => goStart()}>Back to check-in</button>
    </div>
  </section>

  if (screen.kind === 'loading') return <section className="admin-card admin-checkin-panel" aria-busy="true">
    {slow && back}
    <h2 className="admin-checkin-heading" id="checkin-heading" ref={heading} tabIndex={-1}>Looking up…</h2>
    <p className="admin-card-text" role="status">Finding the booking.</p>
  </section>

  if (screen.kind === 'invalid') return <section className="admin-card admin-checkin-panel is-error" aria-labelledby="checkin-heading">
    {back}
    <h2 className="admin-checkin-heading" id="checkin-heading" ref={heading} tabIndex={-1}>Not a valid ticket</h2>
    <p className="admin-card-text" role="alert">This QR code isn’t a Movies4Water check-in code. Ask for the guest’s name or reference code.</p>
    <div className="admin-checkin-buttons">
      <button className="btn-primary" type="button" onClick={searchInstead}><Search size={18} aria-hidden />Search instead</button>
      <button className="btn-ghost" type="button" onClick={scan}><QrCode size={18} aria-hidden />Scan again</button>
    </div>
  </section>

  if (screen.kind === 'error') return <section className="admin-card admin-checkin-panel is-error" aria-labelledby="checkin-heading">
    {back}
    <h2 className="admin-checkin-heading" id="checkin-heading" ref={heading} tabIndex={-1}>Something went wrong</h2>
    <p className="admin-card-text" role="alert">{ERRORS[screen.error]}</p>
    <div className="admin-checkin-buttons">
      {screen.error !== 'not_set_up' && <button className="btn-primary" type="button" onClick={screen.retry}>Try again</button>}
      <button className="btn-ghost" type="button" onClick={searchInstead}><Search size={18} aria-hidden />Search instead</button>
      <button className="admin-text-link" type="button" onClick={scan}>Scan next guest</button>
    </div>
  </section>

  if (screen.kind === 'result') return <ResultCard key={screen.booking.bookingId + (screen.notice ?? '')} booking={screen.booking} notice={screen.notice} back={back} calm={cameFrom.current === 'history'} headingRef={heading} others={others(screen.booking)} mainRef={mainButton} nextSearch={viaSearch.current} onConfirm={confirm} onUndo={undo} onNext={viaSearch.current ? searchInstead : scan} />

  if (screen.kind === 'done') {
    const left = screen.booking.seats.filter(s => !s.checkedInAt).map(s => s.seatId)
    return <section className="admin-card admin-checkin-panel is-done" aria-labelledby="checkin-heading">
      {back}
      <span className="admin-badge is-accent admin-badge-icon"><Check size={14} aria-hidden />Checked in</span>
      <h2 className="admin-checkin-heading" id="checkin-heading" ref={heading} tabIndex={-1}>{screen.booking.fullName}</h2>
      <p className="admin-card-text is-large" role="status">{guests(screen.changed.length)} checked in: {seatLines(screen.changed)}</p>
      {screen.missed.length > 0 && <p className="admin-warning">Already checked in by someone else: {seatLines(screen.missed)}</p>}
      {left.length > 0 && <p className="admin-card-text">Still to arrive: {seatLines(left)}</p>}
      {others(screen.booking)}
      <div className="admin-checkin-buttons">
        <button className="btn-primary admin-checkin-main" type="button" onClick={scan}><QrCode size={20} aria-hidden />Scan next guest</button>
        <button className="btn-ghost" type="button" onClick={() => undo(screen.booking, screen.changed)}><Undo2 size={18} aria-hidden />Undo this check-in</button>
        <button className="admin-text-link" type="button" onClick={searchInstead}><Search size={18} aria-hidden />Search next guest</button>
      </div>
    </section>
  }

  // Start: search first, then Scan QR code, then the counter
  const arrived = state?.arrived ?? 0
  const total = state?.total ?? 0
  const q = query.trim()
  const ref = q.toLowerCase()
  // The exact reference first, then confirmed bookings, then A–Z
  const matches = q && bookings ? bookings.filter(b => b.status !== 'rejected' && matchesSearch(b, q))
    .sort((a, b) => Number(b.referenceCode.toLowerCase() === ref) - Number(a.referenceCode.toLowerCase() === ref)
      || Number(b.status === 'approved') - Number(a.status === 'approved') || a.fullName.localeCompare(b.fullName)) : []
  // "My rows": only matches with a seat in the table's rows. None there: every match, with a note.
  const lanePick = rowFilter === 'mine' && lane ? matches.filter(b => touchesRows(b.seatIds, lane)) : matches
  const visible = lanePick.length ? lanePick : matches
  const inOtherRows = matches.length - visible.length

  return <div className="admin-checkin">
    <section className="admin-card admin-checkin-panel admin-checkin-find" aria-labelledby="checkin-find-title">
      <h2 className="admin-checkin-heading" id="checkin-find-title" ref={heading} tabIndex={-1}>Find the guest</h2>
      <p className="admin-card-text">Ask for the guest’s name, the booker’s name or the reference. Enter opens the first match.</p>
      <label className="admin-search">
        <Search size={20} aria-hidden />
        <span className="sr-only">Search name, booker or reference</span>
        <input ref={search} className="input" type="search" enterKeyHint="go" autoComplete="off" placeholder="Name, booker or reference" value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && visible.length) { e.preventDefault(); openFromSearch(visible[0].id) }
            if (e.key === 'Escape') { e.preventDefault(); setQuery('') }
          }} />
      </label>
      <RowFilterButtons rows={lane} value={rowFilter} onChange={onRowFilter} />

      {last && <div className={`admin-notice admin-checkin-last${last.error ? ' is-error' : ''}`} role="status">
        <p>{last.undone ? <>Check-in undone for {last.booking.fullName}: {seatLines(last.changed)}.</>
          : <><Check size={16} aria-hidden /> Checked in {last.booking.fullName}: {guests(last.changed.length)} · {seatLines(last.changed)}</>}
          {last.error && ' Couldn’t undo. Check your connection and try again.'}</p>
        {!last.undone && <button className="btn-ghost admin-btn-small" type="button" disabled={undoBusy} onClick={() => undoLast(last)}><Undo2 size={16} aria-hidden />{undoBusy ? 'Undoing…' : 'Undo'}</button>}
      </div>}
      {last && !last.undone && last.missed.length > 0 && <p className="admin-warning">Already checked in by someone else: {seatLines(last.missed)}</p>}
      {last && !last.undone && others(last.booking, true)}

      {q && !bookings && <p className="admin-empty" role="status">Loading bookings…</p>}
      {q && bookings && !matches.length && <p className="admin-empty" role="status">No booking matches “{q}”. Check the spelling, try the booker’s name, or ask the team lead.</p>}
      {lane && rowFilter === 'mine' && matches.length > 0 && !lanePick.length && <p className="admin-card-text">No match in your rows ({rowsLabel(lane)}). Showing all rows.</p>}
      {visible.length > 0 && <>
        <p className="sr-only" role="status">{visible.length} match{visible.length === 1 ? '' : 'es'}</p>
        <ul className="admin-rows">
          {visible.map(b => <li key={b.id} className="admin-row">
            <button className="admin-row-button" type="button" onClick={() => openFromSearch(b.id)}>
              <span className="admin-row-main">
                <span className="admin-row-name">{b.fullName}</span>
                <span className="admin-row-meta">{b.referenceCode}{b.payerName && !sameName(b.payerName, b.fullName) ? ` · paid by ${b.payerName}` : ''}</span>
                <SeatLines seatIds={b.seatIds} rows={lane} />
              </span>
              <ArrivalBadge booking={b} entry={state?.bookings[b.id]} />
              <ChevronRight className="admin-row-chevron" size={18} aria-hidden />
            </button>
          </li>)}
        </ul>
        {inOtherRows > 0 && <button className="admin-text-link" type="button" onClick={() => onRowFilter('all')}>Show {inOtherRows} more in other rows</button>}
      </>}

      <div className="admin-checkin-buttons">
        <button className="btn-ghost" type="button" onClick={scan}><QrCode size={18} aria-hidden />Scan QR code</button>
        <a className="admin-text-link" href="#checkin-history">See who’s checked in</a>
      </div>
    </section>

    <section className="admin-card admin-checkin-panel" aria-labelledby="checkin-count">
      <p className="admin-card-number" id="checkin-count" aria-live="polite">{state ? arrived : '–'} <span>of {state ? total : '–'} guests arrived</span></p>
      <div className="admin-progress" aria-hidden="true"><span style={{ width: `${total ? Math.round(arrived / total * 100) : 0}%` }} /></div>
    </section>
  </div>
}

type ResultProps = {
  booking: CheckInBooking
  notice?: string
  // "‹ History" or "‹ Check-in", at the top-left
  back: ReactNode
  // Opened from Check-in history: an outline "Check in N guests…" that asks first, so browsing
  // can't check anyone in by accident. From a scan or search: one big button, one tap.
  calm: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
  // The guest's other confirmed bookings, if any
  others: ReactNode
  // The one-tap "Check in N guests" button (focused when the card was opened from the search)
  mainRef: RefObject<HTMLButtonElement | null>
  // Opened from the search: "Next guest" goes back to the search instead of the camera
  nextSearch: boolean
  onConfirm: (booking: CheckInBooking, seats: string[]) => Promise<void>
  onUndo: (booking: CheckInBooking, seats: string[]) => Promise<void>
  onNext: () => void
}

// A scanned or searched booking: the seats still to arrive start selected; tap one to leave it for later
function ResultCard({ booking, notice, back, calm, headingRef, others, mainRef, nextSearch, onConfirm, onUndo, onNext }: ResultProps) {
  const open = sortSeats(booking.seats.filter(s => !s.checkedInAt).map(s => s.seatId))
  const done = sortSeats(booking.seats.filter(s => s.checkedInAt).map(s => s.seatId))
  const [selected, setSelected] = useState<string[]>(open)
  const [busy, setBusy] = useState(false)
  const [askUndo, setAskUndo] = useState(false)
  const [askCheckIn, setAskCheckIn] = useState(false)
  const confirmed = booking.status === 'approved'
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(s => s !== id) : sortSeats([...current, id]))
  const run = async (action: () => Promise<void>) => { setBusy(true); await action(); setBusy(false) }

  return <section className={`admin-card admin-checkin-panel${confirmed ? '' : ' is-error'}`} aria-labelledby="checkin-heading" aria-busy={busy}>
    {back}
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    <span className="admin-ref">{booking.referenceCode}</span>
    <h2 className="admin-checkin-heading" id="checkin-heading" ref={headingRef} tabIndex={-1}>{booking.fullName}</h2>
    {calm && <p className="admin-card-text">Opened from history. Nothing changes until you confirm.</p>}
    {others}

    {!confirmed ? <>
      <p className="admin-warning" role="alert"><AlertTriangle size={18} aria-hidden /> Not confirmed yet, check with the team lead.</p>
      <p className="admin-card-text">Seats on this booking: {seatLines(booking.seatIds)}. Don’t let these guests in until the team lead says so.</p>
    </> : <>
      {done.length > 0 && <div className="admin-warning" role={open.length ? undefined : 'alert'}>
        <p className="admin-checkin-warning-title"><AlertTriangle size={18} aria-hidden /> {open.length ? 'Some seats are already checked in' : 'Already checked in'}</p>
        <ul>{arrivedGroups(booking).map(line => <li key={line}>{line}</li>)}</ul>
      </div>}

      {open.length > 0 && <fieldset className="admin-seat-chips">
        <legend>Seats <span>· tap a seat to leave it for later</span></legend>
        <div>
          {open.map(id => {
            const on = selected.includes(id)
            return <button key={id} type="button" className="admin-seat-chip" aria-pressed={on} onClick={() => toggle(id)} disabled={busy}>
              {on && <Check size={16} aria-hidden />}{id}<span className="sr-only">{on ? ', checking in' : ', left for later'}</span>
            </button>
          })}
        </div>
      </fieldset>}

      {booking.foodAllergies && <div className="admin-allergies">
        <p className="admin-allergies-title">Food allergies</p>
        <p>{booking.foodAllergies}</p>
      </div>}
    </>}

    <div className="admin-checkin-buttons">
      {confirmed && open.length > 0 && !calm && <button ref={mainRef} className="btn-primary admin-checkin-main" type="button" disabled={busy || !selected.length} onClick={() => run(() => onConfirm(booking, selected))}>
        <Check size={20} aria-hidden />{busy ? 'Checking in…' : `Check in ${guests(selected.length)}`}
      </button>}
      {confirmed && open.length > 0 && calm && !askCheckIn && <button className="btn-ghost admin-checkin-main" type="button" disabled={busy || !selected.length} onClick={() => { setAskUndo(false); setAskCheckIn(true) }}>
        <Check size={20} aria-hidden />Check in {guests(selected.length)}…
      </button>}
      {askCheckIn && <div className="admin-checkin-undo" role="group" aria-label="Check in">
        <p>Check in {booking.fullName}’s {selected.length} seat{selected.length === 1 ? '' : 's'} now?</p>
        <div className="admin-checkin-buttons">
          <button className="btn-primary" type="button" disabled={busy || !selected.length} onClick={() => run(() => onConfirm(booking, selected))}>{busy ? 'Checking in…' : 'Yes, check in'}</button>
          <button className="btn-ghost" type="button" disabled={busy} onClick={() => setAskCheckIn(false)}>Keep as is</button>
        </div>
      </div>}
      {confirmed && done.length > 0 && !askUndo && <button className="btn-ghost" type="button" disabled={busy} onClick={() => { setAskCheckIn(false); setAskUndo(true) }}><Undo2 size={18} aria-hidden />Undo check-in</button>}
      {askUndo && <div className="admin-checkin-undo" role="group" aria-label="Undo check-in">
        <p>Undo check-in for {seatLines(done)}? They’ll show as not arrived.</p>
        <div className="admin-checkin-buttons">
          <button className="btn-primary" type="button" disabled={busy} onClick={() => run(() => onUndo(booking, done))}>{busy ? 'Undoing…' : 'Yes, undo'}</button>
          <button className="btn-ghost" type="button" disabled={busy} onClick={() => setAskUndo(false)}>Keep it</button>
        </div>
      </div>}
      <button className={open.length && confirmed ? 'admin-text-link' : 'btn-primary admin-checkin-main'} type="button" disabled={busy} onClick={onNext}>{nextSearch ? <><Search size={18} aria-hidden />Next guest</> : <><QrCode size={18} aria-hidden />Scan next guest</>}</button>
    </div>
  </section>
}
