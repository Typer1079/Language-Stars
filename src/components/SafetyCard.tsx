import { useEffect, useState, type FormEvent } from 'react'
import { faceIdMessage, faceIdSupported, listPasskeys, setUpFaceId, wasCancelled } from '../lib/faceid'
import { setKidsLocked } from '../lib/learnersApi'
import { supabase } from '../lib/supabase'
import { local } from '../lib/storage'
import type { Learner } from '../lib/types'
import { safetySteps } from '../lib/safety'

function Row({ ok, title, sub, children }: { ok: boolean; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ok ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300'}`}>{ok ? '✓' : ''}</span>
      <span className="min-w-0 flex-1 text-sm">
        <span className={ok ? 'text-slate-600' : 'font-semibold text-slate-900'}>{title}</span>
        {sub && !ok && <span className="block text-xs text-slate-500">{sub}</span>}
      </span>
      {!ok && children}
    </li>
  )
}

const LATER_KEY = (id: string) => `safety-later.${id}`
const LATER_MS = 3 * 24 * 3600 * 1000

/**
 * "Keep Olivia's stars safe": after the first round, the steps that protect the family's progress,
 * one tap each. Guests save with an email first (same account, nothing is lost). Never blocks play;
 * "Remind me later" hides it for 3 days; gone once every step is done.
 */
export function SafetyCard({ accountId, guest, learners, kidsLocked, verified, onEnrollCode, onVerify, onLocked, onAccount }: {
  accountId: string
  guest: boolean
  learners: Learner[]
  kidsLocked: boolean
  /** This sign-in used two-step or Face ID. */
  verified: boolean
  onEnrollCode: () => void
  onVerify: () => void
  onLocked: () => void
  onAccount?: () => void
}) {
  const played = learners.some((l) => l.lifetime_stars > 0)
  const who = learners.find((l) => l.lifetime_stars > 0)?.display_name ?? learners[0]?.display_name ?? 'your learner'
  const [passkeys, setPasskeys] = useState(0)
  const [factors, setFactors] = useState({ totp: false, webauthn: false })
  const [later, setLater] = useState(() => Number(local.get(LATER_KEY(accountId)) ?? 0) > Date.now())
  const [email, setEmail] = useState('')
  // Remembered (per account) so it survives the reload that saving causes.
  const sentKey = `guest-save-sent.${accountId}`
  const [sent, setSentState] = useState(() => local.get(sentKey) ?? '')
  const setSent = (v: string) => { setSentState(v); local.set(sentKey, v) }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [needVerify, setNeedVerify] = useState(false)

  useEffect(() => {
    if (guest) return
    let live = true
    if (faceIdSupported()) void listPasskeys().then((l) => live && setPasskeys(l?.length ?? 0))
    void supabase.auth.mfa.listFactors().then(({ data }) => {
      if (!live) return
      const all = data?.all ?? []
      setFactors({
        totp: all.some((f) => f.factor_type === 'totp' && f.status === 'verified'),
        webauthn: all.some((f) => f.factor_type === 'webauthn' && f.status === 'verified'),
      })
    })
    return () => { live = false }
  }, [guest])

  const done = safetySteps({ played, guest, passkeys, totp: factors.totp, webauthn: factors.webauthn, kidsLocked })
  const count = Object.values(done).filter(Boolean).length
  const total = Object.keys(done).length
  if (!guest && (later || count === total || !played)) return null

  const saveEmail = async (e: FormEvent) => {
    e.preventDefault()
    const to = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return setMsg('Type a full email address.')
    setBusy(true)
    setMsg('')
    const { error } = await supabase.auth.updateUser({ email: to }, { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL })
    setBusy(false)
    if (error) return setMsg(/registered|exists|already/i.test(error.message) ? 'That email already has an account. Sign in to it instead (your guest stars stay on this device until then).' : 'Couldn’t send the email. Check the address and try again.')
    setSent(to)
  }
  const addPasskey = async () => {
    setBusy(true)
    setMsg('')
    const r = await setUpFaceId()
    setBusy(false)
    if (r.signIn) setPasskeys((n) => n + 1)
    if (r.secondStep) setFactors((f) => ({ ...f, webauthn: true }))
    if (r.error && !wasCancelled(r.error)) setMsg(faceIdMessage(r.error, 'setup'))
  }
  const lock = async () => {
    setBusy(true)
    setMsg('')
    try {
      await setKidsLocked(true)
      onLocked()
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      if (/two-step|Face ID/i.test(m) || !verified) setNeedVerify(true)
      else setMsg('Couldn’t lock them. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const canSecure = !guest
  const twoStep = done.passkey || done.code

  return (
    <section aria-labelledby="safety-title" data-testid="safety-card" className="mt-6 rounded-3xl border-2 border-indigo-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 id="safety-title" className="font-kids text-lg font-bold text-indigo-950">Keep {who}’s stars safe</h2>
        <span className="text-xs font-bold text-indigo-700">{count} of {total}</span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-indigo-100" aria-hidden="true"><div className="h-2 rounded-full bg-indigo-600 transition-all" style={{ width: `${(count / total) * 100}%` }} /></div>
      <ul className="mt-2 divide-y divide-slate-100">
        <Row ok={done.played} title="Try a round" sub="Play once to see how it works." />
        <Row ok={done.email} title={guest ? 'Save with your email' : 'Saved with your email'} sub="Keeps stars if this phone is lost or cleared. Same account, nothing starts over." />
        {guest && !done.email && (
          <li className="pb-3">
            {sent ? (
              <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Check <b>{sent}</b> and tap the link to finish saving. Keep this page open on this device.</p>
            ) : (
              <form onSubmit={saveEmail} className="flex gap-2">
                <label className="sr-only" htmlFor="save-email">Your email</label>
                <input id="save-email" type="email" className="input min-w-0 flex-1" placeholder="you@example.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="btn-primary shrink-0" disabled={busy}>{busy ? 'Sending…' : 'Save'}</button>
              </form>
            )}
          </li>
        )}
        <Row ok={done.passkey} title="Add Face ID or a passkey" sub={canSecure ? 'Sign in with a look. About 20 seconds.' : 'After saving with your email.'}>
          {canSecure && faceIdSupported() && <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => void addPasskey()}>Add</button>}
        </Row>
        <Row ok={done.code} title="Backup code app" sub={canSecure ? 'An authenticator code, for a new phone or computer.' : 'After saving with your email.'}>
          {canSecure && <button type="button" className="btn-secondary btn-sm" onClick={onEnrollCode}>Set up</button>}
        </Row>
        <Row ok={done.lock} title="Lock kids’ profiles" sub={twoStep ? 'Only you, with Face ID or your code, can open them.' : 'After Face ID or a code app.'}>
          {canSecure && twoStep && <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => void lock()}>Lock</button>}
        </Row>
      </ul>
      {needVerify && (
        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Confirm it’s you first, then tap Lock again. <button type="button" className="link" onClick={onVerify}>Confirm now</button>
        </p>
      )}
      {msg && <p role="alert" className="mt-2 text-sm text-rose-700">{msg}</p>}
      <div className="mt-2 flex justify-between text-sm">
        {onAccount && !guest ? <button type="button" className="link" onClick={onAccount}>See all in Account</button> : <span />}
        {!guest && <button type="button" className="text-slate-500 underline-offset-2 hover:underline" onClick={() => { local.set(LATER_KEY(accountId), String(Date.now() + LATER_MS)); setLater(true) }}>Remind me later</button>}
      </div>
    </section>
  )
}
