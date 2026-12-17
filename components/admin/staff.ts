// Who is signed in, by login email (matched without regard to case). The app can't read
// admins.label (that table has no read policy), so the event-day names live here.
// A login that isn't listed shows its email.
export type Staff = { name: string }

const STAFF: Record<string, Staff> = {
  'simon@wavesforwater.org': { name: 'Simon' },
  'patrickm@wavesforwater.org': { name: 'Patrick' },
  'jenna@wavesforwater.org': { name: 'Jenna' },
  'noelleene@wavesforwater.org': { name: 'Noe' },
  'meliza@wavesforwater.org': { name: 'Mel' },
  'sarah@wavesforwater.org': { name: 'Sarah' },
  'grex@wavesforwater.org': { name: 'Greggs' },
}

export const staffFor = (email: string): Staff => STAFF[email.trim().toLowerCase()] ?? { name: email }
