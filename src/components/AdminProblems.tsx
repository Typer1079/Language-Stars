import { useEffect, useMemo, useState } from 'react'
import { dbMessage } from '../lib/learnersApi'
import { fetchProblems, problemsToText, resolveProblems, type ProblemKind, type ProblemReport } from '../lib/problems'
import { Notice } from './ui/Notice'
import { formatDateTime } from '../lib/format'
import { subject } from '../lib/subjects'
import { fixStatus } from '../lib/fixes'

const PERIODS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
]
const KINDS: { kind: ProblemKind; icon: string; short: string; tone: string }[] = [
  { kind: 'error', icon: '💥', short: 'App errors', tone: 'bg-rose-100 text-rose-800' },
  { kind: 'stuck', icon: '⏳', short: 'Stuck', tone: 'bg-amber-100 text-amber-800' },
  { kind: 'skipped', icon: '⏭️', short: 'Skipped', tone: 'bg-sky-100 text-sky-800' },
  { kind: 'gave_up', icon: '🙋', short: 'Coach gave up', tone: 'bg-violet-100 text-violet-800' },
  { kind: 'mic', icon: '🎤', short: 'Microphone', tone: 'bg-slate-200 text-slate-800' },
  { kind: 'left', icon: '🚪', short: 'Guest left', tone: 'bg-orange-100 text-orange-800' },
]
const kindInfo = (k: string) => KINDS.find((x) => x.kind === k) ?? KINDS[0]
const modeIcon = (m: string | null) => (m ? subject(m).icon : '')
const when = (d: string) => formatDateTime(d)
const RUNNING = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0'

// Reports the admin reopened by hand are never auto-resolved again (kept on this device).
const REOPENED_KEY = 'ls-reopened-problems'
function reopenedIds(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(REOPENED_KEY) ?? '[]') as string[]) } catch { return new Set() }
}
function rememberReopened(ids: string[]) {
  try { localStorage.setItem(REOPENED_KEY, JSON.stringify([...new Set([...reopenedIds(), ...ids])].slice(-500))) } catch { /* private mode */ }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers / no permission: select a hidden text box and copy that.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    ta.remove()
    return ok
  }
}

/** Counts per kind and the items that come up most, at the top of a copied list. */
function summary(list: ProblemReport[]): string {
  if (list.length < 3) return ''
  const byKind = KINDS.map((k) => [k.short, list.filter((p) => p.kind === k.kind).length] as const).filter(([, n]) => n > 0)
  const items = new Map<string, number>()
  for (const p of list) if (p.item && p.kind !== 'error') items.set(`${p.mode ?? ''} L${p.level ?? '?'} · ${p.item}`, (items.get(`${p.mode ?? ''} L${p.level ?? '?'} · ${p.item}`) ?? 0) + 1)
  const top = [...items.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 10)
  return [
    'Summary: ' + byKind.map(([k, n]) => `${k} ${n}`).join(' · '),
    ...(top.length ? ['Repeated items:', ...top.map(([k, n]) => `  ${n}× ${k}`)] : []),
  ].join('\n')
}

// Reports copied for Claude to fix ("sent"), kept on this device: id → when.
const SENT_KEY = 'ls-sent-problems'
function sentMap(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}') as Record<string, string> } catch { return {} }
}
function saveSent(m: Record<string, string>) {
  try { localStorage.setItem(SENT_KEY, JSON.stringify(Object.fromEntries(Object.entries(m).slice(-500)))) } catch { /* private mode */ }
}

type Tab = 'todo' | 'sent' | 'done'
type Status =
  | { tab: 'todo' }
  | { tab: 'sent'; text: string }
  | { tab: 'done'; text: string }

/** Where a report sits: to do, sent to be fixed (copied for Claude, or a fix is coming), or done. */
function statusOf(p: ProblemReport, sent: Record<string, string>): Status {
  const f = fixStatus(p, RUNNING)
  if (p.resolved_at) {
    return { tab: 'done', text: f?.state === 'fixed' ? (f.fix.version ? `Fixed in ${f.fix.version}: ${f.fix.title}` : `Not an app bug: ${f.fix.title}`) : `Marked fixed ${when(p.resolved_at)}` }
  }
  if (f?.state === 'waiting') return { tab: 'sent', text: `Fix ready in ${f.fix.version}, not live yet. It moves to Done by itself once ${f.fix.version} is live.` }
  if (sent[p.id]) return { tab: 'sent', text: `Sent to Claude ${when(sent[p.id])}. Waiting for a fix.` }
  return { tab: 'todo' }
}

const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'todo', label: '🆕 To do', empty: 'Nothing to do 🎉 New problems show up here.' },
  { id: 'sent', label: '📨 Sent to fix', empty: 'Nothing waiting on a fix.' },
  { id: 'done', label: '✅ Done', empty: 'Nothing fixed in this period yet.' },
]

/**
 * Super admin: problem reports as a to-do list. To do = new problems nobody has looked at. Copy them
 * for Claude and they move to "Sent to fix". When the update with the fix is live (or a report is
 * marked fixed, or turns out not to be an app bug) it moves to Done by itself.
 */
export function AdminProblems() {
  const [days, setDays] = useState(30)
  const [tab, setTab] = useState<Tab>('todo')
  const [list, setList] = useState<ProblemReport[] | null>(null)
  const [sent, setSent] = useState<Record<string, string>>(sentMap)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  // Open reports that a live update already fixed (or that aren't app bugs) are marked fixed
  // automatically, so To do only shows what still needs work.
  const autoResolve = async (l: ProblemReport[]): Promise<boolean> => {
    const skip = reopenedIds()
    const done = l.filter((p) => !p.resolved_at && !skip.has(p.id) && fixStatus(p, RUNNING)?.state === 'fixed')
    if (!done.length) return false
    try {
      await resolveProblems(done.map((p) => p.id), true)
    } catch {
      return false
    }
    setNote(`${done.length} report${done.length === 1 ? ' was' : 's were'} already fixed by an update (or weren’t app bugs) and moved to Done.`)
    return true
  }

  const load = (): Promise<void> => {
    return fetchProblems(days, true)
      .then(async (l) => {
        if (await autoResolve(l)) return load()
        setError('')
        setList(l)
      })
      .catch((e) => setError(/authoriz/i.test(String(e?.message)) ? 'Not allowed: admin with a two-step / Face ID sign-in only.' : /admin_problems/.test(String(e?.message)) ? 'Run database update 012 to see problem reports here.' : dbMessage(e)))
  }
  // Loads from the database (an external system) whenever the period changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [days])

  const withStatus = useMemo(() => (list ?? []).map((p) => ({ p, s: statusOf(p, sent) })), [list, sent])
  const counts = { todo: 0, sent: 0, done: 0 } as Record<Tab, number>
  for (const x of withStatus) counts[x.s.tab] += 1
  const shown = withStatus.filter((x) => x.s.tab === tab)
  const period = PERIODS.find((p) => p.days === days)?.label.toLowerCase() ?? `${days} days`

  async function copyForClaude(items: ProblemReport[]) {
    const sum = summary(items)
    const text = problemsToText(items, period).replace('\n', sum ? `\n${sum}\n` : '\n')
    if (!(await copyText(text))) return setNote('Couldn’t copy here. Try again in Safari or Chrome.')
    const now = new Date().toISOString()
    const next = { ...sent, ...Object.fromEntries(items.filter((p) => !p.resolved_at).map((p) => [p.id, now])) }
    saveSent(next)
    setSent(next)
    setNote(`Copied ${items.length} report${items.length === 1 ? '' : 's'} ✓ Paste into the chat with Claude. ${items.length === 1 ? 'It’s' : 'They’re'} now under “Sent to fix”.`)
  }

  function backToTodo(id: string) {
    const next = { ...sent }
    delete next[id]
    saveSent(next)
    setSent(next)
  }

  async function markFixed(ids: string[], fixed: boolean) {
    if (!ids.length) return
    setBusy(true)
    try {
      const n = await resolveProblems(ids, fixed)
      if (!fixed) {
        rememberReopened(ids)
        const next = { ...sent }
        for (const id of ids) delete next[id]
        saveSent(next)
        setSent(next)
      }
      setNote(`${fixed ? 'Moved to Done' : 'Moved back to To do'}: ${n} report${n === 1 ? '' : 's'}.`)
      await load()
    } catch (e) {
      setNote(dbMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const todoItems = withStatus.filter((x) => x.s.tab === 'todo').map((x) => x.p)
  return (
    <div className="mt-4 panel" id="problems">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-slate-800">🛠️ Problems to fix {list && <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${counts.todo ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-800'}`}>{counts.todo} to do</span>}</div>
          <div className="text-xs text-slate-500">Reports from learners’ devices · kept 90 days</div>
        </div>
        <div className="flex items-center gap-2">
          <select className="input w-auto py-1.5 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
            {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
          </select>
          <button type="button" className="chip" onClick={() => void load()}>↻ Refresh</button>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1" role="tablist" aria-label="Problem status">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`rounded-xl px-2 py-2 text-sm font-bold transition ${tab === t.id ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:bg-white/60'}`}>
            {t.label} <span className="font-semibold opacity-70">{list ? counts[t.id] : ''}</span>
          </button>
        ))}
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {note && <Notice tone="info" className="mb-2">{note}</Notice>}
      {!list && !error && <p className="py-4 text-center text-sm text-slate-500">Loading…</p>}

      {tab === 'todo' && todoItems.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-100 bg-indigo-50 p-2.5">
          <button type="button" className="btn-primary btn-sm" onClick={() => void copyForClaude(todoItems)}>📋 Copy all {todoItems.length} for Claude</button>
          <span className="text-xs text-indigo-900">Paste them into the chat. They move to “Sent to fix” so this list stays short.</span>
        </div>
      )}

      {list && shown.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{TABS.find((t) => t.id === tab)?.empty}</p>}

      <ul className="max-h-[36rem] space-y-2 overflow-y-auto" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {shown.map(({ p, s: st }) => {
          const k = kindInfo(p.kind)
          return (
            <li key={p.id} className={`rounded-2xl border p-3 ${st.tab === 'todo' ? 'border-rose-200 bg-white' : st.tab === 'sent' ? 'border-amber-200 bg-amber-50/50' : 'border-emerald-200 bg-emerald-50/40'}`}>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className={`rounded-full px-2 py-0.5 font-bold ${st.tab === 'todo' ? 'bg-rose-600 text-white' : st.tab === 'sent' ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'}`}>
                  {st.tab === 'todo' ? 'To do' : st.tab === 'sent' ? 'Sent to fix' : 'Done'}
                </span>
                <span className={`rounded-full px-2 py-0.5 font-bold ${k.tone}`}>{k.icon} {k.short}</span>
                {p.guest && <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-bold text-indigo-800">{p.guest_saved ? 'Guest · saved' : 'Guest'}</span>}
                {p.mode && <span className="font-semibold text-slate-700">{modeIcon(p.mode)} {subject(p.mode).shortLabel} L{p.level ?? '?'}</span>}
                <span className="text-slate-500">· {when(p.created_at)}</span>
                {p.seconds != null && p.kind !== 'error' && <span className="text-slate-500">· {p.seconds}s on it</span>}
              </div>
              {p.item && <p className="mt-1 text-sm font-bold text-slate-900" title={p.item}>{p.item}</p>}
              {p.heard.length > 0 && <p className="line-clamp-2 text-xs text-slate-600" title={p.heard.join(' | ')}>Heard: {p.heard.map((h) => `“${h}”`).join(' · ')}</p>}
              {p.detail && <p className="line-clamp-2 break-words font-mono text-[11px] text-rose-700">{p.detail}</p>}
              {st.tab !== 'todo' && <p className={`mt-1 text-xs font-semibold ${st.tab === 'sent' ? 'text-amber-800' : 'text-emerald-800'}`}>{st.text}</p>}
              <p className="mt-0.5 text-[11px] text-slate-400">{p.device ?? ''}{p.app_version ? ` · app ${p.app_version.split(' (')[0]}` : ''}{p.learner ? ` · learner ${p.learner}` : ''}</p>
              {open === p.id && p.log && <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-900 p-2 font-mono text-[11px] text-emerald-300">{p.log}</pre>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {st.tab === 'todo' && <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => void copyForClaude([p])}>📋 Copy for Claude</button>}
                {st.tab === 'sent' && <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => void copyText(problemsToText([p], period)).then((ok) => setNote(ok ? 'Copied again ✓' : 'Couldn’t copy here.'))}>📋 Copy again</button>}
                {st.tab !== 'done' && <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={busy} onClick={() => void markFixed([p.id], true)}>✓ Mark as fixed</button>}
                {st.tab === 'sent' && sent[p.id] && <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => backToTodo(p.id)}>↩ Back to To do</button>}
                {st.tab === 'done' && <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={busy} onClick={() => void markFixed([p.id], false)}>↩ Reopen</button>}
                {p.log && <button type="button" className="link px-1 text-xs" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Hide log' : 'Show log'}</button>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
