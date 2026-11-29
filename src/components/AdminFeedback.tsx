import { useCallback, useEffect, useState } from 'react'
import {
  alertSettings, feedbackKind, fetchFeedback, markFeedback, saveAlertSettings, sendStatus, sendTestAlert,
  type AlertSettings, type FeedbackItem,
} from '../lib/feedback'
import { dbMessage } from '../lib/learnersApi'
import { supabase } from '../lib/supabase'
import { formatDateTime } from '../lib/format'
import { Notice } from './ui/Notice'

const PERIODS = [7, 30, 90, 365] as const

/** Super admin: feedback people sent from the app (database update 022). */
export function AdminFeedback() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [list, setList] = useState<FeedbackItem[] | null | undefined>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    fetchFeedback(days, !unreadOnly)
      .then((r) => { setList(r); setError('') })
      .catch((e) => setError(dbMessage(e)))
  }, [days, unreadOnly])
  useEffect(load, [load])

  const mark = async (ids: string[], read: boolean) => {
    try {
      await markFeedback(ids, read)
      load()
    } catch (e) {
      setError(dbMessage(e))
    }
  }
  const unread = list?.filter((f) => !f.read_at) ?? []

  return (
    <div className="mt-4 panel">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700">💬 Feedback {list && `· ${list.length}${unread.length ? ` (${unread.length} new)` : ''}`}</span>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select className="rounded-lg border border-slate-200 bg-white px-2 py-1" value={days} aria-label="Time range"
            onChange={(e) => setDays(Number(e.target.value) as (typeof PERIODS)[number])}>
            {PERIODS.map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          <label className="flex items-center gap-1"><input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> New only</label>
          {unread.length > 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => void mark(unread.map((f) => f.id), true)}>Mark all read</button>}
        </div>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {list === undefined && <p className="text-xs text-slate-500">Run database update 022 (supabase/migrations/022_feedback_and_email_alerts.sql) to turn on feedback.</p>}
      {list === null && !error && <p className="text-xs text-slate-500">Loading…</p>}
      {list && list.length === 0 && <p className="text-xs text-slate-500">No feedback in this time range yet.</p>}
      {list && list.length > 0 && (
        <ul className="space-y-2" aria-label="Feedback messages">
          {list.map((f) => {
            const k = feedbackKind(f.kind)
            return (
              <li key={f.id} className={`rounded-xl border p-3 text-sm ${f.read_at ? 'border-slate-100 bg-white' : 'border-indigo-200 bg-indigo-50/60'}`}>
                <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="rounded-full bg-white px-2 py-0.5 font-bold text-slate-700 shadow-sm">{k.icon} {k.label}</span>
                  {f.spoken && <span title="Some of it was spoken">🎤 spoken</span>}
                  <span>{formatDateTime(f.created_at)}</span>
                  {f.page && <span>· {f.page}</span>}
                  <span>· {f.device ?? '—'} · app {f.app_version ?? '—'}</span>
                  <button type="button" className="ml-auto font-bold text-indigo-700 hover:underline" onClick={() => void mark([f.id], !f.read_at)}>
                    {f.read_at ? 'Mark new' : 'Mark read'}
                  </button>
                </div>
                <p className="whitespace-pre-wrap text-slate-800">{f.message}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {f.reply_to
                    ? <>Reply to: <a className="font-semibold text-indigo-700 underline" href={`mailto:${f.reply_to}?subject=${encodeURIComponent('Your Language Stars feedback')}`}>{f.reply_to}</a></>
                    : 'No reply wanted'}
                  {f.user && ` · user ${f.user}`}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Super admin: where alert emails go (new accounts, feedback) and whether they're being sent. */
export function AdminEmailAlerts() {
  const [s, setS] = useState<AlertSettings | null | undefined>(null)
  const [email, setEmail] = useState('')
  const [key, setKey] = useState('')
  const [onSignup, setOnSignup] = useState(true)
  const [onFeedback, setOnFeedback] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null)

  const load = useCallback(() => alertSettings()
    .then(async (r) => {
      setS(r)
      if (!r) return
      setOnSignup(r.on_signup)
      setOnFeedback(r.on_feedback)
      if (r.to_email) setEmail(r.to_email)
      else {
        // First time: suggest the admin's own address.
        const { data } = await supabase.auth.getSession()
        setEmail((cur) => cur || data.session?.user.email || '')
      }
    })
    .catch((e) => setMsg({ tone: 'error', text: dbMessage(e) })), [])
  useEffect(() => { void load() }, [load])

  const save = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await saveAlertSettings({ to_email: email.trim(), key: key.trim() ? key.trim() : null, on_signup: onSignup, on_feedback: onFeedback })
      setKey('')
      setMsg({ tone: 'success', text: 'Saved.' })
      await load()
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }
  const test = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await sendTestAlert()
      setMsg({ tone: 'info', text: `Test email sent to ${email}. It should arrive within a minute (check spam the first time).` })
      await load()
      setTimeout(() => void load(), 4000)
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 panel">
      <div className="mb-2 text-xs font-bold text-slate-700">✉️ Email alerts</div>
      {s === undefined && <p className="text-xs text-slate-500">Run database update 022 (supabase/migrations/022_feedback_and_email_alerts.sql) to turn on email alerts.</p>}
      {s === null && !msg && <p className="text-xs text-slate-500">Loading…</p>}
      {s && (
        <>
          <p className="mb-3 text-xs text-slate-600">
            Get an email when someone creates an account or sends feedback. Emails are sent by{' '}
            <a className="underline" href="https://resend.com" target="_blank" rel="noreferrer">Resend</a> (free): sign up there with the address below,
            open <b>API Keys → Create API key</b>, and paste the key here.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">Send alerts to
              <input className="input mt-1" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            <label className="text-xs font-semibold text-slate-700">Resend API key {s.has_key && <span className="font-normal text-emerald-700">· saved ✓</span>}
              <input className="input mt-1 font-mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)}
                placeholder={s.has_key ? 'Leave empty to keep the saved key' : 're_…'} />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={onSignup} onChange={(e) => setOnSignup(e.target.checked)} /> New accounts</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={onFeedback} onChange={(e) => setOnFeedback(e.target.checked)} /> New feedback</label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={busy || !email.trim()} onClick={() => void save()}>Save</button>
            <button type="button" className="btn-secondary btn-sm" disabled={busy || !s.has_key || !s.to_email} onClick={() => void test()}
              title={!s.has_key || !s.to_email ? 'Save an address and API key first' : undefined}>Send test email</button>
          </div>
          {msg && <Notice tone={msg.tone} className="mt-2">{msg.text}</Notice>}
          {s.recent.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <span>Recent emails</span>
                <button type="button" className="normal-case text-indigo-700 hover:underline" onClick={() => void load()}>Refresh</button>
              </div>
              <ul className="divide-y divide-slate-100 text-xs">
                {s.recent.map((r, i) => {
                  const st = sendStatus(r)
                  return (
                    <li key={`${r.created_at}-${i}`} className="flex flex-wrap items-center gap-2 py-1.5">
                      <span className={st.ok === true ? 'text-emerald-700' : st.ok === false ? 'text-rose-700' : 'text-slate-500'}>{st.ok === true ? '✓' : st.ok === false ? '✗' : '…'} {st.text}</span>
                      <span className="text-slate-700">{r.subject}</span>
                      <span className="ml-auto text-slate-400">{formatDateTime(r.created_at)}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}
