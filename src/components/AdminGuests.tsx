import { useEffect, useState } from 'react'
import { adminGuests, type GuestRow } from '../lib/learnersApi'
import { formatDateTime } from '../lib/format'
import { kindLabel } from '../lib/problems'
import { guestFunnel, stoppedAt } from '../lib/guests'

export function AdminGuests() {
  const [days, setDays] = useState(14)
  const [rows, setRows] = useState<GuestRow[] | null | undefined>(undefined)
  useEffect(() => { adminGuests(days).then(setRows, () => setRows(null)) }, [days])
  return (
    <div className="mt-4 panel" data-testid="admin-guests">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700">🧭 Guests (Start without an account)</span>
        <select className="input w-auto py-1 text-xs" aria-label="Guests period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </div>
      {rows === undefined && <p className="text-xs text-slate-500">Loading…</p>}
      {rows === null && <p className="text-xs text-slate-500">Run database update 024 (supabase/migrations/024_guest_insights.sql) to see guests.</p>}
      {rows && (
        <>
          <ol className="grid grid-cols-5 gap-1 text-center text-[11px]" aria-label="Guest funnel">
            {guestFunnel(rows).map((f) => (
              <li key={f.label} className="rounded-xl bg-indigo-50 px-1 py-2"><b className="block font-kids text-lg text-indigo-900">{f.n}</b>{f.label}</li>
            ))}
          </ol>
          {rows.length === 0 ? <p className="mt-2 text-xs text-slate-500">No guests in this period.</p> : (
            <ul className="mt-2 max-h-96 divide-y divide-slate-100 overflow-y-auto text-xs">
              {rows.map((r) => (
                <li key={r.id} className="py-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold">{stoppedAt(r)}</span>
                    <span className="text-slate-500">started {formatDateTime(r.started_at)} · last {formatDateTime(r.last_active)}</span>
                  </div>
                  <p className="text-slate-500">
                    {r.mode ?? '—'} · {r.stars}⭐ · {r.rounds} round{r.rounds === 1 ? '' : 's'} · {r.minutes} min
                    {r.reports > 0 && ` · ${r.reports} report${r.reports === 1 ? '' : 's'} (${r.kinds.map(kindLabel).join(', ')})`}
                    {r.device && ` · ${r.device}`} · guest {r.id}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-slate-500">Each guest’s problem reports, including “Guest left” with the round’s log, are in Problems (marked Guest).</p>
        </>
      )}
    </div>
  )
}
