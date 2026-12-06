import { useEffect, useState } from 'react'
import { adminNextStepStats, adminSendEmail, adminSentEmails, type SentEmail } from '../lib/learnersApi'
import { formatDate } from '../lib/format'
import { Notice } from './ui/Notice'

const EMAIL_TEMPLATES: { id: string; label: string; subject: string; body: string }[] = [
  {
    id: 'thanks', label: 'Thanks for the feedback',
    subject: 'Thanks for your feedback on Language Stars',
    body: 'Hi! Thanks for taking the time to tell us how Language Stars is going. \n\n',
  },
  {
    id: 'fixed', label: 'We fixed your problem',
    subject: 'We fixed the problem you reported',
    body: 'Hi! The problem you reported is fixed in the latest version of Language Stars. Open the app (it updates by itself) and give it another try.\n\nThanks for letting us know.',
  },
  { id: 'blank', label: 'Blank', subject: '', body: '' },
]

const statusText = (e: SentEmail) => (e.error ? 'Not sent' : e.status === null ? 'Sending…' : e.status < 300 ? 'Sent' : `Error ${e.status}`)

/** Admin › Accounts › Email: write to one account, from a template or blank. Replies come to you. */
export function EmailComposer({ user, onClose }: { user: { id: string; email: string | null }; onClose: () => void }) {
  const [subject, setSubject] = useState(EMAIL_TEMPLATES[0].subject)
  const [body, setBody] = useState(EMAIL_TEMPLATES[0].body)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [history, setHistory] = useState<SentEmail[] | null>(null)
  const loadHistory = () => adminSentEmails(user.id, 365).then(setHistory, () => setHistory([]))
  useEffect(() => { void loadHistory() }, [user.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!subject.trim() || !body.trim()) return setMsg({ tone: 'error', text: 'Write a subject and a message.' })
    setBusy(true)
    setMsg(null)
    try {
      await adminSendEmail(user.id, subject, body)
      setMsg({ tone: 'success', text: `Sent to ${user.email}. Replies come to your email address.` })
      setPreview(false)
      void loadHistory()
    } catch (e) {
      const m = e instanceof Error ? e.message : ''
      setMsg({ tone: 'error', text: /admin_send_email/.test(m) ? 'Run database update 023 to send emails.' : m || 'Couldn’t send it.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="compose-title">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col gap-3 overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 id="compose-title" className="font-kids text-xl font-bold">Email {user.email}</h3>
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>Close</button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-slate-600">Start from:</span>
          {EMAIL_TEMPLATES.map((t) => (
            <button key={t.id} type="button" className="pill pill-indigo" onClick={() => { setSubject(t.subject); setBody(t.body); setPreview(false) }}>{t.label}</button>
          ))}
        </div>
        {preview ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm" data-testid="email-preview">
            <p className="text-xs text-slate-500">To: {user.email}</p>
            <p className="mt-1 font-bold">{subject}</p>
            <p className="mt-3 whitespace-pre-wrap text-slate-800">{body}</p>
          </div>
        ) : (
          <>
            <label className="block text-sm"><span className="label">Subject</span>
              <input className="input" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <label className="block text-sm"><span className="label">Message</span>
              <textarea className="input min-h-48" maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
          </>
        )}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Sent from the address in Email alerts. Replies go to your address. Kept below.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setPreview((v) => !v)}>{preview ? 'Edit' : 'Preview'}</button>
            <button type="button" className="btn-primary" disabled={busy} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button>
          </div>
        </div>
        <div>
          <p className="text-xs font-bold text-slate-700">Sent to this account</p>
          {history === null ? <p className="text-xs text-slate-500">Loading…</p> : history.length === 0 ? <p className="text-xs text-slate-500">Nothing yet.</p> : (
            <ul className="mt-1 divide-y divide-slate-100 text-xs" data-testid="email-history">
              {history.map((e) => (
                <li key={e.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span className="min-w-0 truncate"><b>{e.subject}</b> <span className="text-slate-500">· {e.kind === 'admin' ? 'from you' : `tip: ${e.step}`}</span></span>
                  <span className="text-slate-500">{formatDate(e.sent_at)} · {statusText(e)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

const STEP_INFO: { step: string; when: string; title: string; rule: string }[] = [
  { step: 'welcome', when: 'Day 0', title: 'Welcome, here’s how a round works', rule: 'After the email is confirmed' },
  { step: 'round2', when: 'Day 1+', title: 'Ready for round 2', rule: 'Only one round so far, a day ago' },
  { step: 'safety', when: 'Day 3+', title: 'Keep their stars safe', rule: 'No Face ID / code app, or kids not locked' },
  { step: 'level_close', when: 'Any time', title: '1–3 words from the next level', rule: 'Reading, no practice in 2 days' },
  { step: 'second_learner', when: 'Day 7+', title: 'Add a brother or sister?', rule: 'One learner, 3+ rounds' },
  { step: 'come_back', when: 'Day 14+', title: 'Their stars are waiting', rule: 'No practice for 14–45 days' },
]

/** Admin › Emails: the next-step emails, how many went out, and every email sent lately. */
export function AdminEmails() {
  const [stats, setStats] = useState<Awaited<ReturnType<typeof adminNextStepStats>> | null | undefined>(undefined)
  const [recent, setRecent] = useState<SentEmail[] | null>(null)
  useEffect(() => {
    adminNextStepStats().then(setStats, () => setStats(null))
    adminSentEmails(null, 30).then(setRecent, () => setRecent([]))
  }, [])
  return (
    <div className="mt-4 panel" data-testid="admin-emails">
      <div className="mb-2 text-xs font-bold text-slate-700">📬 Emails to families</div>
      {stats === null && <p className="text-xs text-slate-500">Run database update 023 (supabase/migrations/023_guests_review_and_emails.sql) for emails to families.</p>}
      {stats && (
        <>
          <p className="text-xs text-slate-600">Next-step tips go out nightly with the inactivity check: each one only while its step isn’t done, at most one every 2 days, new accounts only. {stats.unsubscribed} turned tips off.</p>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-slate-500"><tr><th className="py-1 pr-2">When</th><th className="py-1 pr-2">Email</th><th className="py-1 pr-2">Sent when</th><th className="py-1">Sent</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {STEP_INFO.map((s) => (
                <tr key={s.step}><td className="py-1.5 pr-2 font-bold text-indigo-700">{s.when}</td><td className="py-1.5 pr-2 font-semibold">{s.title}</td><td className="py-1.5 pr-2 text-slate-600">{s.rule}</td><td className="py-1.5">{stats.steps[s.step]?.sent ?? 0}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {recent && recent.length > 0 && (
        <>
          <p className="mt-3 text-xs font-bold text-slate-700">Last 30 days</p>
          <ul className="mt-1 divide-y divide-slate-100 text-xs">
            {recent.slice(0, 50).map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">{e.email} · <b>{e.subject}</b></span>
                <span className="text-slate-500">{e.kind === 'admin' ? 'you' : 'tip'} · {formatDate(e.sent_at)} · {statusText(e)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
