// Check-in lanes: each registration table checks in its own rows (components/admin/staff.ts).
// Display only: works on bookings already loaded.
import { seatsByRow } from './format'
import { LANES } from './staff'

// 'mine': only bookings with a seat in the table's rows; 'all': every booking
export type RowFilter = 'mine' | 'all'

const rowOf = (seatId: string) => seatId.split('-')[0]
// "A–E"
export const rowsLabel = (rows: string[]) => rows.length > 1 ? `${rows[0]}–${rows[rows.length - 1]}` : rows[0] ?? ''
// The booking has a seat in these rows (always true with no lane)
export const touchesRows = (seatIds: string[], rows: string[] | null) => !rows || seatIds.some(id => rows.includes(rowOf(id)))
// Shown under the filter: with "My rows", only bookings in the table's rows
export const inFilter = (seatIds: string[], rows: string[] | null, filter: RowFilter) => filter === 'all' || touchesRows(seatIds, rows)

// "My rows (A–E)" · "All rows". Nothing for staff without a lane.
export function RowFilterButtons({ rows, value, onChange }: { rows: string[] | null; value: RowFilter; onChange: (value: RowFilter) => void }) {
  if (!rows) return null
  return <div className="admin-tabs admin-filter" role="group" aria-label="Show rows">
    <button className="admin-tab" type="button" aria-pressed={value === 'mine'} onClick={() => onChange('mine')}>My rows ({rowsLabel(rows)})</button>
    <button className="admin-tab" type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')}>All rows</button>
  </div>
}

// One line per row ("Row E · Seats 21, 22"); the table's own rows in gold. A booking that also
// has seats in another lane says so: "Also in rows F (Mel)".
export function SeatLines({ seatIds, rows }: { seatIds: string[]; rows: string[] | null }) {
  const lines = seatsByRow(seatIds)
  const elsewhere = rows && touchesRows(seatIds, rows) ? [...new Set(seatIds.map(rowOf).filter(row => !rows.includes(row)))].sort() : []
  const owners = LANES.filter(lane => lane.rows.some(row => elsewhere.includes(row))).map(lane => `${elsewhere.filter(row => lane.rows.includes(row)).join(', ')} (${lane.name})`)
  return <>
    {lines.map(line => {
      const mine = !!rows && rows.includes(line.split(' ')[1])
      return <span key={line} className={`admin-row-meta${mine ? ' is-my-row' : ''}`}>{line}{mine && <span className="sr-only"> (your rows)</span>}</span>
    })}
    {owners.length > 0 && <span className="admin-row-meta">Also in rows {owners.join('; ')}</span>}
  </>
}
