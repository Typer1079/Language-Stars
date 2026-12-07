import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { local } from '../lib/storage'

const sentKey = (accountId: string) => `guest-save-sent.${accountId}`

/**
 * Save & create account, for a guest: the email becomes this account (same account, nothing is
 * copied, nothing starts over). Remembers that the link was sent, across the reload saving causes.
 */
export function SaveGuest({ accountId, compact = false }: { accountId: string; compact?: boolean }) {
  const [email, setEmail] = useState('')
  const [sent, setSentState] = useState(() => local.get(sentKey(accountId)) ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const to = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return setMsg('Type a full email address.')
    setBusy(true)
    setMsg('')
    const { error } = await supabase.auth.updateUser({ email: to }, { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL })
    setBusy(false)
    if (error) return setMsg(/registered|exists|already/i.test(error.message) ? 'That email already has an account. Sign in to it instead.' : 'Couldn’t send the email. Check the address and try again.')
    local.set(sentKey(accountId), to)
    setSentState(to)
  }

  if (sent) {
    return (
      <div role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        Check <b>{sent}</b> and tap the link to finish. Keep this page open on this device.{' '}
        <button type="button" className="link text-xs" onClick={() => { local.remove(sentKey(accountId)); setSentState('') }}>Use a different email</button>
      </div>
    )
  }
  return (
    <form onSubmit={save} className="space-y-2">
      {!compact && <p className="text-sm text-slate-600">Your email keeps the stars and levels if this device is lost or cleared. No password needed.</p>}
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={`save-email-${compact ? 'c' : 'f'}`}>Your email</label>
        <input id={`save-email-${compact ? 'c' : 'f'}`} type="email" className="input min-w-0 flex-1" placeholder="you@example.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-primary shrink-0" disabled={busy}>{busy ? 'Sending…' : 'Save'}</button>
      </div>
      {msg && <p role="alert" className="text-sm text-rose-700">{msg}</p>}
    </form>
  )
}
