// FAKE DATA for testing /admin on localhost only (see lib/admin-api.ts for the guard).
// Same functions and types as lib/admin-store.ts. Everything lives in memory: nothing
// is saved, no email is sent, and this file never imports the Supabase client.
// Names, emails, phone numbers, payment refs and screenshots are all invented.
import type { AdminBooking, AdminPrices, BookingType, BookingTypeInfo, BookingTypes, CheckInBooking, CheckInError, CheckInHistory, CheckInHistoryEntry, CheckInLookup, CheckInResult, CheckInState, QrEmailBooking, QrEmailResult, ReviewResult, SeatStatus, SetBookingTypeResult, SignInResult } from './admin-store'
import { seatLayout } from './seat-layout'

export const ADMIN_AVAILABLE = true

const PRICE = 1000
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

// Booking ids that act out special cases
const EMAIL_FAILS = ['mock-liza', 'mock-jose'] // approve/reject works, but the guest email "fails"
const QR_FAILS = ['mock-carla'] // the confirmed email "sends", but without the QR image
const HANDLED_ELSEWHERE = 'mock-rafael' // "another admin" handles it first

// "E", 1, 3 -> E-1, E-2, E-3
const seatRange = (row: string, from: number, count: number) => Array.from({ length: count }, (_, i) => `${row}-${from + i}`)

type Fake = Partial<AdminBooking> & Pick<AdminBooking, 'id' | 'referenceCode' | 'fullName' | 'seatIds'> & { minutesAgo: number }

const fakes: Fake[] = [
  // Waiting for review, oldest first
  { id: 'mock-ana', referenceCode: 'W4W-DD-TAN2', fullName: 'Ana Reyes', seatIds: ['L-7', 'L-8'], minutesAgo: 3 * 24 * 60, organization: 'Example Org', payerName: 'Ana Reyes', foodAllergies: 'Peanuts\nShellfish', notes: 'Fake note: please seat us together.' },
  { id: 'mock-miguel', referenceCode: 'W4W-DD-TMG3', fullName: 'Miguel Santos', seatIds: ['F-3', 'F-4', 'G-5', 'G-6'], minutesAgo: 2 * 24 * 60, payerName: 'M Santos' },
  { id: 'mock-carla', referenceCode: 'W4W-DD-TCD4', fullName: 'Carla Dizon', seatIds: ['Q-10'], minutesAgo: 26 * 60 },
  { id: 'mock-jose', referenceCode: 'W4W-DD-TJR5', fullName: 'Jose Ramos', seatIds: ['B-12', 'B-13'], minutesAgo: 20 * 60, amount: null },
  { id: 'mock-bea', referenceCode: 'W4W-DD-TBV6', fullName: 'Bea Villanueva', seatIds: ['H-9'], minutesAgo: 6 * 60, screenshotPath: 'pending/mock-bea.heic' },
  { id: 'mock-paolo', referenceCode: 'W4W-DD-TPG7', fullName: 'Paolo Garcia', seatIds: ['M-2', 'M-3', 'M-4'], minutesAgo: 3 * 60, screenshotPath: 'pending/mock-missing.png' },
  { id: 'mock-liza', referenceCode: 'W4W-DD-TLM8', fullName: 'Liza Mendoza', seatIds: ['D-20'], minutesAgo: 60, payerName: 'Liza Mendoza' },
  { id: HANDLED_ELSEWHERE, referenceCode: 'W4W-DD-TRC9', fullName: 'Rafael Cruz', seatIds: ['O-14', 'O-15'], minutesAgo: 20 },
  // Confirmed
  { id: 'mock-nina', referenceCode: 'W4W-DD-TNB2', fullName: 'Nina Bautista', seatIds: ['J-7', 'J-8'], minutesAgo: 5 * 24 * 60, status: 'approved', reviewedAt: ago(4 * 24 * 60), payerName: 'Nina Bautista' },
  { id: 'mock-marco', referenceCode: 'W4W-DD-TML3', fullName: 'Marco Lim', seatIds: ['A-11'], minutesAgo: 4 * 24 * 60, status: 'approved', reviewedAt: ago(3 * 24 * 60), reviewNote: 'Fake note: paid in two parts.' },
  { id: 'mock-grace', referenceCode: 'W4W-DD-TGT4', fullName: 'Grace Tan', seatIds: ['P-1', 'P-2', 'P-3'], minutesAgo: 4 * 24 * 60, status: 'approved', reviewedAt: ago(2 * 24 * 60) },
  // Not approved
  { id: 'mock-ken', referenceCode: 'W4W-DD-TKA5', fullName: 'Ken Aquino', seatIds: ['C-5'], minutesAgo: 6 * 24 * 60, status: 'rejected', reviewedAt: ago(5 * 24 * 60), reviewNote: 'Fake reason: no matching payment found.' },
  { id: 'mock-joy', referenceCode: 'W4W-DD-TJN6', fullName: 'Joy Navarro', seatIds: ['K-3', 'K-4'], minutesAgo: 3 * 24 * 60, status: 'rejected', reviewedAt: ago(2 * 24 * 60), reviewNote: 'Fake reason: amount was different.' },
  // Corporate Bundle (kept last so the QR tokens above don't move). "Old" = booked before
  // migration 009 at ₱950 a seat; "new" = regular price stored, ₱500 off every 10 seats.
  { id: 'mock-dana', referenceCode: 'W4W-DD-TDO7', fullName: 'Dana Ocampo', seatIds: seatRange('E', 1, 10), minutesAgo: 30 * 60, organization: 'Example Corp A', pricePerSeat: 950, amount: 9500 },
  { id: 'mock-leo', referenceCode: 'W4W-DD-TLR8', fullName: 'Leo Rivera', seatIds: seatRange('I', 1, 15), minutesAgo: 2 * 60, organization: 'Example Corp B', amount: 14500 },
  { id: 'mock-mia', referenceCode: 'W4W-DD-TMC9', fullName: 'Mia Castro', seatIds: seatRange('E', 11, 10), minutesAgo: 5 * 24 * 60, status: 'approved', reviewedAt: ago(4 * 24 * 60), organization: 'Example Corp C', pricePerSeat: 950, amount: 9500 },
  { id: 'mock-rey', referenceCode: 'W4W-DD-TRS2', fullName: 'Rey Salazar', seatIds: [...seatRange('Q', 11, 11), ...seatRange('N', 2, 14)], minutesAgo: 2 * 24 * 60, status: 'approved', reviewedAt: ago(24 * 60), organization: 'Example Corp D', amount: 24000 },
  { id: 'mock-tess', referenceCode: 'W4W-DD-TTV3', fullName: 'Tess Valdez', seatIds: seatRange('K', 5, 11), minutesAgo: 4 * 24 * 60, status: 'rejected', reviewedAt: ago(3 * 24 * 60), reviewNote: 'Fake reason: amount was different.', amount: 10500 },
  // Bundle count test cases (bundleCount in components/admin/format.ts), kept last too.
  // Expected bundles in brackets.
  { id: 'mock-uy', referenceCode: 'W4W-DD-TUY4', fullName: 'Ramon Uy', seatIds: seatRange('D', 9, 6), minutesAgo: 6 * 24 * 60, status: 'approved', reviewedAt: ago(5 * 24 * 60), organization: 'Example Corp E', reviewNote: 'Fake note: bundle of 10, 4 seats given to another booking.', amount: 9500 }, // [1] seats reassigned
  { id: 'mock-pia', referenceCode: 'W4W-DD-TPA5', fullName: 'Pia Alonzo', seatIds: [...seatRange('O', 1, 2), ...seatRange('P', 4, 18)], minutesAgo: 3 * 24 * 60, status: 'approved', reviewedAt: ago(2 * 24 * 60), organization: 'Example Corp F', amount: 19000 }, // [2]
  { id: 'mock-gab', referenceCode: 'W4W-DD-TGB6', fullName: 'Gab Torres', seatIds: [...seatRange('A', 12, 11), ...seatRange('B', 1, 10)], minutesAgo: 90, organization: 'Example Corp G', amount: 20000 }, // [2] waiting
  { id: 'mock-ivy', referenceCode: 'W4W-DD-TIV7', fullName: 'Ivy Domingo', seatIds: [...seatRange('C', 1, 22), ...seatRange('D', 1, 8)], minutesAgo: 2 * 24 * 60, status: 'approved', reviewedAt: ago(30 * 60), organization: 'Example Corp H', amount: 28500 }, // [3]
  { id: 'mock-sam', referenceCode: 'W4W-DD-TSF8', fullName: 'Sam Flores', seatIds: seatRange('A', 1, 9), minutesAgo: 45 }, // [0] 9 seats, full price, waiting
  { id: 'mock-tina', referenceCode: 'W4W-DD-TTP9', fullName: 'Tina Pascual', seatIds: seatRange('F', 5, 10), minutesAgo: 3 * 24 * 60, status: 'approved', reviewedAt: ago(2 * 24 * 60) }, // [0] 10 seats, full price
  { id: 'mock-vic', referenceCode: 'W4W-DD-TVG2', fullName: 'Vic Gomez', seatIds: seatRange('O', 3, 10), minutesAgo: 4 * 24 * 60, status: 'approved', reviewedAt: ago(3 * 24 * 60), organization: 'Example Partner', amount: 9500 }, // [0] Sponsored – Partner/VIP
  // Check-in search and lanes: booked by Luz, paid by someone else (a gift), seats in rows E and F
  // (two lanes). Kept last so the QR tokens above don't move.
  { id: 'mock-luz', referenceCode: 'W4W-DD-TLF3', fullName: 'Luz Ferrer', seatIds: ['E-21', 'E-22', 'F-1', 'F-2'], minutesAgo: 3 * 24 * 60, status: 'approved', reviewedAt: ago(2 * 24 * 60), payerName: 'Carlos Ferrer' },
  // One guest, two confirmed bookings: the second under a longer name, same email (paz@example.com)
  { id: 'mock-paz', referenceCode: 'W4W-DD-TPZ4', fullName: 'Paz Medina', seatIds: ['G-1', 'G-2'], minutesAgo: 4 * 24 * 60, status: 'approved', reviewedAt: ago(3 * 24 * 60) },
  { id: 'mock-paz-2', referenceCode: 'W4W-DD-TPZ5', fullName: 'Paz Medina-Cruz', seatIds: ['H-1', 'H-2', 'H-3'], minutesAgo: 2 * 24 * 60, status: 'approved', reviewedAt: ago(24 * 60) },
  // Booked by the team under one W4W email (invented address): the email alone doesn't make them
  // one guest. Dina's two bookings match by name ([brackets], (brackets) and capitals ignored); Lito has none.
  { id: 'mock-team-1', referenceCode: 'W4W-DD-TTM1', fullName: '[Partner] Dina Ramos', email: 'team-bookings@wavesforwater.org', seatIds: ['K-1', 'K-2'], minutesAgo: 5 * 24 * 60, status: 'approved', reviewedAt: ago(4 * 24 * 60) },
  { id: 'mock-team-2', referenceCode: 'W4W-DD-TTM2', fullName: 'Lito Cruz (VIP)', email: 'team-bookings@wavesforwater.org', seatIds: ['L-1', 'L-2'], minutesAgo: 5 * 24 * 60, status: 'approved', reviewedAt: ago(4 * 24 * 60) },
  { id: 'mock-team-3', referenceCode: 'W4W-DD-TTM3', fullName: 'dina  ramos (guest of Lito)', email: 'team-bookings@wavesforwater.org', seatIds: ['M-5'], minutesAgo: 5 * 24 * 60, status: 'approved', reviewedAt: ago(4 * 24 * 60) },
]

const bookings: AdminBooking[] = fakes.map((fake, i) => {
  const first = fake.fullName.split(' ')[0].toLowerCase()
  return {
    contact: `+63 900 000 ${String(i + 1).padStart(4, '0')}`,
    email: `${first}@example.com`,
    organization: null,
    notes: null,
    seatCount: fake.seatIds.length,
    pricePerSeat: fake.amount === null ? null : PRICE,
    amount: fake.amount === null ? null : fake.seatIds.length * PRICE,
    screenshotPath: `pending/${fake.id}.png`,
    paymentRef: `TEST${String(482130 + i * 7)}`,
    payerName: null,
    foodAllergies: null,
    status: 'pending',
    reviewNote: null,
    reviewedAt: null,
    createdAt: ago(fake.minutesAgo),
    ...fake,
  }
})

// Sign-in: any email with any password except "wrong"; emails starting with
// "notadmin" sign in but are not admins.
let signedInEmail: string | null = null
const authListeners = new Set<(email: string | null) => void>()
const notifyAuth = () => authListeners.forEach(listener => listener(signedInEmail))

export async function signIn(email: string, password: string): Promise<SignInResult> {
  await delay(400)
  if (password === 'wrong') return { ok: false, error: 'invalid_credentials' }
  signedInEmail = email.trim()
  notifyAuth()
  return { ok: true }
}

export async function signOut() {
  await delay(100)
  signedInEmail = null
  notifyAuth()
}

export function onAuthChange(callback: (email: string | null) => void): () => void {
  authListeners.add(callback)
  setTimeout(() => { if (authListeners.has(callback)) callback(signedInEmail) }, 0)
  return () => { authListeners.delete(callback) }
}

export async function checkIsAdmin(): Promise<boolean> {
  await delay(200)
  return !!signedInEmail && !signedInEmail.toLowerCase().startsWith('notadmin')
}

// Every seat of the real layout: on hold for waiting bookings, taken for confirmed ones, else free.
// Test hooks (registered on the first fake load, so never in real mode):
// - `window.dispatchEvent(new CustomEvent('admin-mock:hand-held-seat', { detail: 'A-1' }))` marks a
//   free seat taken without a booking, like a seat held by hand in the Table Editor.
// - `window.dispatchEvent(new Event('admin-mock:seat-missing'))` leaves one seat out of the list,
//   so the ledger's seat rows no longer add up to 315 (until reload).
const allSeatIds = Object.entries(seatLayout).flatMap(([row, segments]) => segments.flatMap(([, numbers]) => numbers.map(n => `${row}-${n}`)))
const handHeld = new Set<string>()
let seatMissing = false
let seatHooks = false
function listenForSeatHooks() {
  if (seatHooks || typeof window === 'undefined') return
  seatHooks = true
  window.addEventListener('admin-mock:hand-held-seat', event => { handHeld.add((event as CustomEvent<string>).detail) })
  window.addEventListener('admin-mock:seat-missing', () => { seatMissing = true })
}

export async function getSeats(): Promise<SeatStatus[]> {
  listenForSeatHooks()
  await delay(200)
  const status = new Map<string, SeatStatus['status']>()
  for (const b of bookings) if (b.status !== 'rejected') for (const id of b.seatIds) status.set(id, b.status === 'approved' ? 'taken' : 'reserved')
  for (const id of handHeld) if (!status.has(id)) status.set(id, 'taken')
  const seats = allSeatIds.map(id => ({ id, status: status.get(id) ?? 'available' }))
  return seatMissing ? seats.slice(1) : seats
}

export async function getPrices(): Promise<AdminPrices> {
  await delay(100)
  return { regular: PRICE, groupSize: 10, groupPrice: 950 }
}

// Test hooks, registered on the first fake load (so they never exist in real mode):
// - `window.dispatchEvent(new Event('admin-mock:new-booking'))` adds a fake guest who "just
//   booked", to test bookings arriving during a check.
// - `window.dispatchEvent(new Event('admin-mock:fail-next-review'))` makes the next approve or
//   reject fail with an unknown error (like a lost connection); nothing changes.
// - `window.dispatchEvent(new CustomEvent('admin-mock:handle-elsewhere', { detail: 'mock-ana' }))`
//   confirms a waiting booking as if another admin did it (shows on the next refresh).
// Every load is logged ("[admin mock] getBookings" with the time) to test the auto-refresh.
let newBookingHook = false
let failNextReview = false
function listenForNewBookings() {
  if (newBookingHook || typeof window === 'undefined') return
  newBookingHook = true
  window.addEventListener('admin-mock:fail-next-review', () => { failNextReview = true })
  window.addEventListener('admin-mock:handle-elsewhere', event => {
    const booking = bookings.find(b => b.id === (event as CustomEvent<string>).detail)
    if (booking?.status === 'pending') {
      Object.assign(booking, { status: 'approved', reviewNote: 'Fake: handled by another admin', reviewedAt: new Date().toISOString() })
      addTickets(booking)
    }
  })
  window.addEventListener('admin-mock:new-booking', () => {
    const n = bookings.length + 1
    bookings.push({ id: `mock-new-${n}`, referenceCode: `W4W-DD-TNW${n}`, fullName: 'Sofia Torres', contact: '+63 900 000 9999', email: 'sofia@example.com', organization: null, notes: null, seatIds: ['N-1'], seatCount: 1, pricePerSeat: PRICE, amount: PRICE, screenshotPath: `pending/mock-new-${n}.png`, paymentRef: `TEST9${n}0000`, payerName: 'Sofia Torres', foodAllergies: null, status: 'pending', reviewNote: null, reviewedAt: null, createdAt: new Date().toISOString() })
  })
}

export async function getBookings(): Promise<AdminBooking[]> {
  listenForNewBookings()
  console.info('[admin mock] getBookings', JSON.stringify({ at: Date.now() }))
  await delay(300)
  return bookings.map(b => ({ ...b, seatIds: [...b.seatIds] })).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

// A plain invented receipt, drawn in code (no bank branding), clearly marked FAKE.
function fakeReceipt(booking: AdminBooking) {
  const amount = booking.amount === null ? 'PRICE TBD' : `PHP ${booking.amount.toLocaleString('en-PH')}.00`
  const lines = [['Amount', amount], ['Reference', booking.paymentRef ?? '–'], ['From', booking.payerName ?? booking.fullName], ['To', 'Test Account']]
  const text = lines.map(([label, value], i) => `<text x="24" y="${150 + i * 64}" font-size="16" fill="#d64545">${label}</text><text x="24" y="${176 + i * 64}" font-size="22" font-weight="700" fill="#d64545">${value}</text>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640" font-family="Arial, sans-serif"><rect width="360" height="640" fill="#fff"/><rect width="360" height="96" fill="#d64545"/><text x="24" y="44" font-size="24" font-weight="700" fill="#fff">FAKE RECEIPT</text><text x="24" y="74" font-size="14" fill="#fff">Test data only, not a real payment</text>${text}<text x="180" y="560" font-size="56" font-weight="700" fill="#d64545" fill-opacity=".18" text-anchor="middle" transform="rotate(-30 180 560)">FAKE</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export async function getScreenshotUrl(path: string, download = false): Promise<string | null> {
  void download
  await delay(250)
  const booking = bookings.find(b => b.screenshotPath === path)
  if (!booking || path.includes('missing')) return null
  return fakeReceipt(booking)
}

// Logged so tests can check exactly which "database" call the screen made.
// receipt: the AR picked in the confirm step. Nothing is sent; logged (name, size, type) so tests
// can check it arrived, and "sending" takes a little longer, like a real upload.
async function review(fn: 'approve_booking' | 'reject_booking', bookingId: string, note: string, receipt?: File): Promise<ReviewResult> {
  console.info(`[admin mock] ${fn}`, JSON.stringify({ p_booking_id: bookingId, p_note: note.trim() || null }))
  if (receipt) console.info('[admin mock] confirmed email with AR', JSON.stringify({ name: receipt.name, size: receipt.size, type: receipt.type }))
  await delay(receipt ? 1500 : 600)
  if (failNextReview) { failNextReview = false; return { ok: false, error: 'unknown' } }
  const booking = bookings.find(b => b.id === bookingId)
  if (!booking) return { ok: false, error: 'booking_not_found' }
  if (bookingId === HANDLED_ELSEWHERE && booking.status === 'pending') {
    Object.assign(booking, { status: 'approved', reviewNote: 'Fake: handled by another admin', reviewedAt: new Date().toISOString() })
    addTickets(booking)
  }
  if (booking.status !== 'pending') return { ok: false, error: 'booking_not_pending' }
  Object.assign(booking, { status: fn === 'approve_booking' ? 'approved' : 'rejected', reviewNote: note.trim() || null, reviewedAt: new Date().toISOString() })
  // Like approve_booking: one ticket per seat, ready for check-in
  if (fn === 'approve_booking') addTickets(booking)
  const emailSent = !EMAIL_FAILS.includes(bookingId)
  // Like the server: sent without the QR image, so it isn't the QR email (stays on Send check-in QR codes)
  if (fn === 'approve_booking' && emailSent && QR_FAILS.includes(bookingId)) return { ok: true, emailSent, withoutQr: true }
  // The "Booking confirmed" email carries the check-in QR, so it counts as the QR email
  if (fn === 'approve_booking' && emailSent) qrEmailed.add(bookingId)
  return { ok: true, emailSent }
}

export const approveBooking = (bookingId: string, note: string, receipt?: File) => review('approve_booking', bookingId, note, receipt)
export const rejectBooking = (bookingId: string, note: string) => review('reject_booking', bookingId, note)

// ---------------------------------------------------------------------------
// Event-day check-in (fake). Each fake booking's QR token is its position in the list above
// (1-based) as two hex digits, repeated 32 times: Ana = "01" × 32, Nina = "09" × 32,
// Marco = "0a" × 32, Grace = "0b" × 32, Ken (not approved) = "0c" × 32. The QR text is
// "W4W1:" + token. Confirmed bookings get one ticket per seat, like approve_booking.
// Test hooks (registered on the first fake load, so never in real mode):
// - `window.dispatchEvent(new CustomEvent('admin-mock:checked-in-elsewhere', { detail: { bookingId: 'mock-grace', seatIds: ['P-1'] } }))`
//   checks seats in as if another staff member did it (seatIds optional: all seats).
// - `window.dispatchEvent(new Event('admin-mock:fail-next-checkin'))`: the next lookup,
//   check-in or undo fails with an unknown error (like a lost connection); nothing changes.
// - `window.dispatchEvent(new Event('admin-mock:not-set-up'))`: check-in acts as if
//   migration 007 hasn't been run (until reload).
// - `window.dispatchEvent(new Event('admin-mock:history-not-set-up'))`: only the check-in
//   history acts as if migration 008 hasn't been run (until reload).
// - `window.dispatchEvent(new Event('admin-mock:slow-next-checkin'))`: the next lookup takes 15
//   seconds (weak signal), to test "Looking up…" and leaving it.
// Fake history: Grace's 3 seats checked in by "Simon", then P-3 undone by "Jenna"; Marco checked
// in by an admin with no label (shown as their login email). Every fake check-in and undo adds to it.
// ---------------------------------------------------------------------------

const OTHER_STAFF = 'Jenna (fake)'
type FakeTicket = { seatId: string; checkedInAt: string | null; checkedInBy: string | null }
const tokens = new Map(bookings.map((b, i) => [b.id, (i + 1).toString(16).padStart(2, '0').repeat(32)]))
const tickets = new Map<string, FakeTicket[]>()
function addTickets(booking: AdminBooking) {
  if (!tickets.has(booking.id)) tickets.set(booking.id, booking.seatIds.map(seatId => ({ seatId, checkedInAt: null, checkedInBy: null })))
}
bookings.filter(b => b.status === 'approved').forEach(addTickets)

// Like check_in_log: one entry per check-in or undo that changed something
const history: CheckInHistoryEntry[] = []
function logCheckIn(action: CheckInHistoryEntry['action'], bookingId: string, seatIds: string[], adminName: string, at = new Date().toISOString()) {
  const booking = bookings.find(b => b.id === bookingId)
  if (!booking || !seatIds.length) return
  history.push({ id: history.length + 1, at, action, bookingId, referenceCode: booking.referenceCode, fullName: booking.fullName, seatIds: [...seatIds], adminName })
}
// Seed the fake history, and set the same seats as checked in so the counter matches
function seedCheckIn(bookingId: string, seatIds: string[], adminName: string, minutesAgo: number) {
  const at = ago(minutesAgo)
  for (const t of tickets.get(bookingId) ?? []) if (seatIds.includes(t.seatId)) Object.assign(t, { checkedInAt: at, checkedInBy: adminName })
  logCheckIn('check_in', bookingId, seatIds, adminName, at)
}
function seedUndo(bookingId: string, seatIds: string[], adminName: string, minutesAgo: number) {
  for (const t of tickets.get(bookingId) ?? []) if (seatIds.includes(t.seatId)) Object.assign(t, { checkedInAt: null, checkedInBy: null })
  logCheckIn('undo', bookingId, seatIds, adminName, ago(minutesAgo))
}
seedCheckIn('mock-grace', ['P-1', 'P-2', 'P-3'], 'Simon', 42)
seedUndo('mock-grace', ['P-3'], 'Jenna', 38)
seedCheckIn('mock-marco', ['A-11'], 'patrick@example.com', 25) // admin with no label: login email shown

let failNextCheckIn = false
let notSetUp = false
let historyNotSetUp = false
let slowNextLookup = false
let checkInHooks = false
function listenForCheckInHooks() {
  if (checkInHooks || typeof window === 'undefined') return
  checkInHooks = true
  window.addEventListener('admin-mock:fail-next-checkin', () => { failNextCheckIn = true })
  window.addEventListener('admin-mock:not-set-up', () => { notSetUp = true })
  window.addEventListener('admin-mock:history-not-set-up', () => { historyNotSetUp = true })
  window.addEventListener('admin-mock:slow-next-checkin', () => { slowNextLookup = true })
  window.addEventListener('admin-mock:checked-in-elsewhere', event => {
    const { bookingId, seatIds } = (event as CustomEvent<{ bookingId: string; seatIds?: string[] }>).detail
    const now = new Date().toISOString()
    const changed: string[] = []
    for (const t of tickets.get(bookingId) ?? []) {
      if (!t.checkedInAt && (!seatIds || seatIds.includes(t.seatId))) { Object.assign(t, { checkedInAt: now, checkedInBy: OTHER_STAFF }); changed.push(t.seatId) }
    }
    logCheckIn('check_in', bookingId, changed, OTHER_STAFF, now)
  })
}

// A failure set by a test hook, or null to carry on
function checkInTrouble(): CheckInError | null {
  listenForCheckInHooks()
  if (notSetUp) return 'not_set_up'
  if (failNextCheckIn) { failNextCheckIn = false; return 'unknown' }
  return null
}

const details = (booking: AdminBooking): CheckInBooking => ({
  bookingId: booking.id,
  referenceCode: booking.referenceCode,
  fullName: booking.fullName,
  status: booking.status,
  foodAllergies: booking.foodAllergies,
  seatIds: [...booking.seatIds],
  seats: (tickets.get(booking.id) ?? []).map(t => ({ ...t })),
})

export async function getCheckInState(): Promise<CheckInState> {
  listenForCheckInHooks()
  await delay(200)
  const state: CheckInState = { total: 0, arrived: 0, bookings: {} }
  for (const [bookingId, list] of tickets) {
    const arrived = list.filter(t => t.checkedInAt)
    const lastAt = arrived.reduce<string | null>((latest, t) => !latest || t.checkedInAt! > latest ? t.checkedInAt : latest, null)
    state.bookings[bookingId] = { seats: list.length, arrived: arrived.length, lastAt }
    state.total += list.length
    state.arrived += arrived.length
  }
  return state
}

async function fakeLookup(find: () => AdminBooking | undefined, log: string): Promise<CheckInLookup> {
  console.info(`[admin mock] ${log}`)
  listenForCheckInHooks()
  const slow = slowNextLookup
  slowNextLookup = false
  await delay(slow ? 15_000 : 300)
  const trouble = checkInTrouble()
  if (trouble) return { ok: false, error: trouble }
  const booking = find()
  return { ok: true, booking: booking ? details(booking) : null }
}

export const lookupCheckIn = (token: string) => fakeLookup(() => bookings.find(b => tokens.get(b.id) === token.trim().toLowerCase()), `checkin_lookup ${JSON.stringify({ p_token: token })}`)
export const getCheckInBooking = (bookingId: string) => fakeLookup(() => bookings.find(b => b.id === bookingId), `checkin_booking ${JSON.stringify({ p_booking_id: bookingId })}`)

// Same rules as check_in_seats / undo_check_in: confirmed only, seats must belong to the
// booking, and only seats in the other state change
async function fakeChange(fn: 'check_in_seats' | 'undo_check_in', bookingId: string, seatIds: string[]): Promise<CheckInResult> {
  console.info(`[admin mock] ${fn}`, JSON.stringify({ p_booking_id: bookingId, p_seat_ids: seatIds }))
  await delay(500)
  const trouble = checkInTrouble()
  if (trouble) return { ok: false, error: trouble }
  const booking = bookings.find(b => b.id === bookingId)
  if (!booking) return { ok: false, error: 'booking_not_found' }
  if (fn === 'check_in_seats' && booking.status !== 'approved') return { ok: false, error: 'booking_not_confirmed' }
  if (!seatIds.length || !seatIds.every(id => booking.seatIds.includes(id))) return { ok: false, error: 'invalid_seats' }
  const now = new Date().toISOString()
  const changed: string[] = []
  for (const t of tickets.get(bookingId) ?? []) {
    if (!seatIds.includes(t.seatId)) continue
    if (fn === 'check_in_seats' && !t.checkedInAt) { Object.assign(t, { checkedInAt: now, checkedInBy: signedInEmail ?? 'you' }); changed.push(t.seatId) }
    if (fn === 'undo_check_in' && t.checkedInAt) { Object.assign(t, { checkedInAt: null, checkedInBy: null }); changed.push(t.seatId) }
  }
  // The signed-in fake admin has no label, so the history shows their email (like the real fallback)
  logCheckIn(fn === 'check_in_seats' ? 'check_in' : 'undo', bookingId, changed, signedInEmail ?? 'you', now)
  return { ok: true, changed, booking: details(booking) }
}

export const checkInSeats = (bookingId: string, seatIds: string[]) => fakeChange('check_in_seats', bookingId, seatIds)
export const undoCheckIn = (bookingId: string, seatIds: string[]) => fakeChange('undo_check_in', bookingId, seatIds)

// Same as checkin_history (migration 008): newest first, no allergies or contact details
export async function getCheckInHistory(): Promise<CheckInHistory> {
  console.info('[admin mock] checkin_history')
  await delay(300)
  if (historyNotSetUp) return { ok: false, error: 'not_set_up' }
  const trouble = checkInTrouble()
  if (trouble) return { ok: false, error: trouble }
  return { ok: true, entries: [...history].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id).map(e => ({ ...e, seatIds: [...e.seatIds] })) }
}

// One-time "Send check-in QR codes" (fake: nothing is sent). The confirmed fakes start without
// it, like the 2 live bookings confirmed before the QR existed. Marco's first send "fails"
// (to test Retry). Test hook: `window.dispatchEvent(new CustomEvent('admin-mock:qr-sent-elsewhere',
// { detail: 'mock-nina' }))` marks one as sent by another admin (the next send says "already sent").
const QR_FAILS_ONCE = new Set(['mock-marco'])
const qrEmailed = new Set<string>()
let qrHooks = false
function listenForQrHooks() {
  if (qrHooks || typeof window === 'undefined') return
  qrHooks = true
  window.addEventListener('admin-mock:qr-sent-elsewhere', event => { qrEmailed.add((event as CustomEvent<string>).detail) })
}

export async function getQrEmailsToSend(): Promise<QrEmailBooking[]> {
  listenForQrHooks()
  await delay(300)
  if (notSetUp) throw new Error('not_set_up')
  return bookings.filter(b => b.status === 'approved' && !qrEmailed.has(b.id))
    .map(b => ({ id: b.id, referenceCode: b.referenceCode, fullName: b.fullName, email: b.email, seatIds: [...b.seatIds] }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
}

// Same rules as the email route: confirmed only, once per booking
export async function sendCheckInQrEmail(bookingId: string): Promise<QrEmailResult> {
  console.info('[admin mock] send checkin email', JSON.stringify({ bookingId }))
  await delay(700)
  const booking = bookings.find(b => b.id === bookingId)
  if (!booking || booking.status !== 'approved') return 'failed'
  if (qrEmailed.has(bookingId)) return 'already_sent'
  if (QR_FAILS_ONCE.delete(bookingId)) return 'failed'
  qrEmailed.add(bookingId)
  return 'sent'
}

export async function getCheckInToken(bookingId: string): Promise<string | null> {
  await delay(150)
  return notSetUp ? null : tokens.get(bookingId) ?? null
}

// ---------------------------------------------------------------------------
// Booking type (fake migration 010). Every fake starts Paid except: Grace (confirmed) Sponsored –
// Partner/VIP and Marco (confirmed) Sponsored – Other, both "set by Jenna"; Liza (waiting)
// Sponsored – Partner/VIP, set by an admin with no label (shown as their login email); Vic
// (confirmed, a bundle amount) Sponsored – Partner/VIP, so it counts as no Corporate Bundle.
// Test hooks (registered on the first fake load, so never in real mode):
// - `window.dispatchEvent(new Event('admin-mock:types-not-set-up'))`: acts as if migration 010
//   hasn't been run (until reload).
// - `window.dispatchEvent(new Event('admin-mock:fail-next-type'))`: the next type change fails
//   with an unknown error (like a lost connection); nothing changes.
// ---------------------------------------------------------------------------

const bookingTypes = new Map<string, BookingTypeInfo>([
  ['mock-grace', { type: 'sponsored_partner', setAt: ago(26 * 60), setBy: 'Jenna' }],
  ['mock-marco', { type: 'sponsored_other', setAt: ago(25 * 60), setBy: 'Jenna' }],
  ['mock-liza', { type: 'sponsored_partner', setAt: ago(30), setBy: 'patrick@example.com' }],
  ['mock-vic', { type: 'sponsored_partner', setAt: ago(2 * 24 * 60), setBy: 'Jenna' }],
])
let typesNotSetUp = false
let failNextType = false
let typeHooks = false
function listenForTypeHooks() {
  if (typeHooks || typeof window === 'undefined') return
  typeHooks = true
  window.addEventListener('admin-mock:types-not-set-up', () => { typesNotSetUp = true })
  window.addEventListener('admin-mock:fail-next-type', () => { failNextType = true })
}

export async function getBookingTypes(): Promise<BookingTypes> {
  listenForTypeHooks()
  await delay(200)
  if (typesNotSetUp) return { ok: false, error: 'not_set_up' }
  return { ok: true, types: Object.fromEntries(bookings.map(b => [b.id, { ...(bookingTypes.get(b.id) ?? { type: 'paid', setAt: null, setBy: null }) }])) }
}

// Same rules as set_booking_type: waiting or confirmed only, one of the three types
export async function setBookingType(bookingId: string, type: BookingType): Promise<SetBookingTypeResult> {
  console.info('[admin mock] set_booking_type', JSON.stringify({ p_booking_id: bookingId, p_type: type }))
  listenForTypeHooks()
  await delay(500)
  if (typesNotSetUp) return { ok: false, error: 'not_set_up' }
  if (failNextType) { failNextType = false; return { ok: false, error: 'unknown' } }
  if (!['paid', 'sponsored_partner', 'sponsored_other'].includes(type)) return { ok: false, error: 'invalid_type' }
  const booking = bookings.find(b => b.id === bookingId)
  if (!booking) return { ok: false, error: 'booking_not_found' }
  if (booking.status === 'rejected') return { ok: false, error: 'booking_rejected' }
  // The signed-in fake admin has no label, so their email is shown (like the real fallback)
  bookingTypes.set(bookingId, { type, setAt: new Date().toISOString(), setBy: signedInEmail ?? 'you' })
  return { ok: true }
}
