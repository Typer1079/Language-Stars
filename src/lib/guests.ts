import type { GuestRow } from './learnersApi'
import { kindLabel } from './problems'

/** How guests got on: the funnel, then each guest (newest first) and where they stopped. */
export function guestFunnel(rows: GuestRow[]) {
  return [
    { label: 'Started', n: rows.length },
    { label: 'Said a word', n: rows.filter((r) => r.words > 0 || r.stars > 0).length },
    { label: 'Finished a round', n: rows.filter((r) => r.rounds >= 1).length },
    { label: 'Came back for more', n: rows.filter((r) => r.rounds >= 2).length },
    { label: 'Saved with email', n: rows.filter((r) => r.saved).length },
  ]
}

/** Where a guest stopped, in a few words. */
export function stoppedAt(r: GuestRow): string {
  if (r.saved) return 'Saved with an email'
  if (r.last_report?.kind === 'left') return r.last_report.detail ?? 'Left mid-round'
  if (r.rounds === 0 && r.stars === 0) return r.reports ? `Never said a word (${kindLabel(r.last_report?.kind ?? '')})` : 'Never said a word'
  if (r.rounds === 0) return `Said ${r.stars} word${r.stars === 1 ? '' : 's'}, didn’t finish round 1`
  return `${r.rounds} round${r.rounds === 1 ? '' : 's'}, then stopped`
}

