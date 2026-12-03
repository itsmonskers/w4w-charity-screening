'use client'

import { Fragment, useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { CinemaAtmosphere } from '@/components/cinema-atmosphere'
import { EventExclusives } from '@/components/event-exclusives'
import { PrizesPanel } from '@/components/prizes-panel'
import { RAFFLE_THUMBS } from '@/components/raffle-prizes'
import { BookingPanel, EVENT_DATE_SHORT, EVENT_PLACE, EVENT_TITLE, POLICIES } from '@/components/booking-panel'
import { SeatMap } from '@/components/seat-map'
import { StripeWave } from '@/components/stripe-wave'
import { W4WLogo } from '@/components/w4w-logo'
import { IS_MOCK, getSeats, getSettings, subscribe, type Settings } from '@/lib/booking-store'
import { EVENT, formatPrice, type Seat } from '@/lib/event-config'
import { bundleOffer, quote, seatLimit } from '@/lib/pricing'

const steps = ['Pick seats', 'Pay via QR & upload proof', 'Get your confirmation after we verify']

function daysToEvent() {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila' }))
  const event = new Date('2026-12-19T00:00:00+08:00')
  return Math.max(0, Math.ceil((event.getTime() - now.getTime()) / 86400000))
}

export default function Page() {
  const [selected, setSelected] = useState<string[]>([])
  const [availableSeats, setAvailableSeats] = useState<Seat[]>([])
  const [live, setLive] = useState(false)
  const [animatedSeatsLeft, setAnimatedSeatsLeft] = useState(315)
  const [days, setDays] = useState(daysToEvent())
  const [submitting, setSubmitting] = useState(false)
  const [booked, setBooked] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [prizesOpen, setPrizesOpen] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)
  const price = settings?.pricePerSeat ?? null
  const due = quote(settings, selected.length)
  const facts = [EVENT_DATE_SHORT, ...EVENT.time.split(' · '), EVENT_PLACE, `${formatPrice(price)} per seat`, 'Snacks and refreshments']

  useEffect(() => {
    getSeats().then(seats => { setAvailableSeats(seats); setLive(true) }, () => {})
    getSettings().then(setSettings, () => {})
    return subscribe(setAvailableSeats)
  }, [])

  const reservedCount = availableSeats.filter(seat => seat.status !== 'available').length
  const seatsLeft = 315 - reservedCount
  useEffect(() => {
    const start = animatedSeatsLeft
    const delta = seatsLeft - start
    if (!delta) return
    const started = performance.now()
    let frame = 0
    const tick = (time: number) => {
      const progress = Math.min(1, (time - started) / 400)
      setAnimatedSeatsLeft(Math.round(start + delta * progress))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [seatsLeft])
  useEffect(() => { const timer = window.setInterval(() => setDays(daysToEvent()), 86400000); return () => window.clearInterval(timer) }, [])
  const scrollToMap = () => document.getElementById('seats')?.scrollIntoView()

  return <main>
    <CinemaAtmosphere />
    {IS_MOCK && <div className="preview-notice">Preview mode: bookings are not saved</div>}
    <section id="top" className="title-block">
      <div className="wave-texture" aria-hidden="true"><StripeWave bg="transparent" /></div>
      <div className="container container-wide title-inner">
        <W4WLogo />
        <p className="eyebrow-caps">Now booking</p>
        <h1>{EVENT_TITLE}</h1>
        <p className="facts-line">{facts.map((fact, i) => <Fragment key={fact}>{i > 0 && ' '}<span>{fact}{i < facts.length - 1 && ' ·'}</span></Fragment>)}</p>
        <p className="cause-line">Every seat helps bring clean water to 4 Filipinos.</p>
        <PrizesPanel onOpenChange={setPrizesOpen}>
          <span className="prizes-thumbs">{RAFFLE_THUMBS.map(src => <img key={src} src={src} alt="" width={44} height={44} decoding="async" />)}</span>
          <span className="prizes-strip-text">
            <strong>Get a chance to win prizes</strong>
            <span className="prizes-strip-value">Prizes worth ₱500 to ₱10,000 each</span>
            <span className="prizes-strip-link">See the prizes <span aria-hidden="true">›</span></span>
          </span>
        </PrizesPanel>
        <div className="status-row">
          <span className="status-pill"><b>{animatedSeatsLeft}</b> seats available</span>
          {live ? <span className="live eyebrow-caps"><i aria-hidden="true" />Live</span> : <span className="live">Connecting…</span>}
          {days > 0 && <span className="countdown">{days} days to go</span>}
        </div>
        <p className="steps-line">{steps.map((step, i) => <span key={step}><b>0{i + 1}</b> {step}</span>)}</p>
        <button className="btn-primary title-cta" onClick={scrollToMap}>Pick your seats <ArrowRight /></button>
      </div>
    </section>
    <section id="seats" className="booking-zone" aria-label="Seat map and booking">
      <div className="container container-wide booking-grid">
        <div className="map-column">
          <SeatMap selected={selected} onChange={setSelected} submitting={submitting} occupancy={reservedCount / 315} maxSeats={seatLimit(settings)} bundle={bundleOffer(settings)} />
          <div className="selection-bar">
            <div><strong>{selected.length} seat{selected.length === 1 ? '' : 's'}</strong><span>{selected.length ? selected.join(' · ') : 'No seats selected'} · {formatPrice(due.total)}{due.bundle && ' (Corporate Bundle)'}</span></div>
            <button className="btn-primary" disabled={!selected.length && !booked} aria-haspopup="dialog" onClick={() => setSheetOpen(true)}>{booked && !selected.length ? 'View reservation' : 'Continue'} <ArrowRight /></button>
          </div>
        </div>
        <BookingPanel settings={settings} selected={selected} onSelectedChange={setSelected} onSubmittingChange={setSubmitting} onBookedChange={setBooked} onReserveMore={() => { setSheetOpen(false); scrollToMap() }} sheetOpen={sheetOpen} onSheetOpenChange={setSheetOpen} />
      </div>
    </section>
    <EventExclusives settings={settings} blocked={sheetOpen || prizesOpen} />
    <footer><div className="container container-wide footer-inner"><p>© 2026 Waves For Water Philippines · Questions? <a href="mailto:w4wph.movies4water@gmail.com">w4wph.movies4water@gmail.com</a>{POLICIES.map(({ href, label }) => <Fragment key={href}> · <a href={href} target="_blank" rel="noopener noreferrer">{label}</a></Fragment>)}</p></div></footer>
  </main>
}
