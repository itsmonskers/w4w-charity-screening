// Who is signed in, by login email (matched without regard to case). The app can't read
// admins.label (that table has no read policy), so the event-day names live here.
// A login that isn't listed shows its email and every row.
// rows: the check-in table's lane (its rows), or null for no lane (sees every row).
export type Staff = { name: string; rows: string[] | null }

// The four registration tables on the day (Dec 19), by row
export const LANES: { name: string; rows: string[] }[] = [
  { name: 'Noe', rows: ['A', 'B', 'C', 'D', 'E'] },
  { name: 'Mel', rows: ['F', 'G', 'H', 'I'] },
  { name: 'Sarah', rows: ['J', 'K', 'L', 'M'] },
  { name: 'Greggs', rows: ['N', 'O', 'P', 'Q'] },
]
const lane = (name: string) => LANES.find(l => l.name === name)?.rows ?? null

const STAFF: Record<string, Staff> = {
  'simon@wavesforwater.org': { name: 'Simon', rows: null },
  'patrickm@wavesforwater.org': { name: 'Patrick', rows: null },
  'jenna@wavesforwater.org': { name: 'Jenna', rows: null },
  'noelleene@wavesforwater.org': { name: 'Noe', rows: lane('Noe') },
  'meliza@wavesforwater.org': { name: 'Mel', rows: lane('Mel') },
  'sarah@wavesforwater.org': { name: 'Sarah', rows: lane('Sarah') },
  'grex@wavesforwater.org': { name: 'Greggs', rows: lane('Greggs') },
}

export const staffFor = (email: string): Staff => STAFF[email.trim().toLowerCase()] ?? { name: email, rows: null }
