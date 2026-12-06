import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { SUBJECTS } from '../lib/subjects'
import { TERMS_VERSION } from '../lib/legal'
import { KEYS, local } from '../lib/storage'
import type { AgeGroup, Mode } from '../lib/types'
import { LegalLinks } from './Legal'
import { Notice } from './ui/Notice'

export interface GuestStart { name: string; mode: Mode; age: AgeGroup }

const AGES: { id: AgeGroup; label: string }[] = [
  { id: '3-4', label: '3–4' }, { id: '5-6', label: '5–6' }, { id: '7-8', label: '7–8' }, { id: '9+', label: '9+' }, { id: 'adult', label: 'Grown-up' },
]

/**
 * "Try it now": a name, a subject and an age, and the first round starts. No account yet: it's a
 * guest sign-in, saved later with an email (the safety card on Who's learning?). The parent still
 * confirms they're an adult and agrees to the Terms, in one tick.
 */
export default function TryNow({ onSignIn }: { onSignIn: () => void }) {
  const [name, setName] = useState('')
  const [mode, setMode] = useState<Mode>('reading')
  const [age, setAge] = useState<AgeGroup>('5-6')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const firstThree = SUBJECTS.filter((s) => ['reading', 'spelling', 'spanish'].includes(s.id))
  const more = SUBJECTS.filter((s) => !['reading', 'spelling', 'spanish'].includes(s.id))

  async function start(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Type the learner’s first name.')
    if (!agree) return setError('Tick the box to confirm you’re 18 or older and agree to the Terms.')
    setBusy(true)
    setError('')
    const start: GuestStart = { name: n.slice(0, 30), mode, age }
    local.setJson(KEYS.guestStart, start)
    local.setJson(KEYS.pendingTerms, { email: 'guest', version: TERMS_VERSION, adult: true, guardian: age !== 'adult' })
    const { error: err } = await supabase.auth.signInAnonymously({ options: { data: { guest: true } } })
    if (err) {
      local.remove(KEYS.guestStart)
      local.remove(KEYS.pendingTerms)
      setBusy(false)
      setError(/disabled|not enabled|anonymous/i.test(err.message)
        ? 'Trying it without an account isn’t turned on yet. Create an account instead.'
        : 'Couldn’t start. Check the connection and try again.')
    }
    // Signed in: the app takes it from here (makes the learner and opens the first round).
  }

  const pill = (on: boolean) => `btn min-h-12 border-2 ${on ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-800'}`
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10" data-testid="try-now">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-3xl shadow-md" aria-hidden="true">⭐</div>
      <h1 className="font-kids text-3xl font-bold">Language Stars</h1>
      <p className="mt-1 text-sm text-slate-600">Try a round now. No account needed.</p>
      <form onSubmit={start} className="mt-6 space-y-5 rounded-3xl border border-indigo-100 bg-white p-5 shadow-xl">
        <div>
          <label className="label" htmlFor="try-name">Learner’s first name</label>
          <input id="try-name" className="input" autoComplete="off" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <fieldset>
          <legend className="label">What to practice</legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {firstThree.map((s) => (
              <button key={s.id} type="button" aria-pressed={mode === s.id} className={pill(mode === s.id)} onClick={() => setMode(s.id as Mode)}>{s.shortLabel}</button>
            ))}
          </div>
          {more.length > 0 && (
            <select aria-label="More languages" className="input mt-2" value={more.some((s) => s.id === mode) ? mode : ''} onChange={(e) => e.target.value && setMode(e.target.value as Mode)}>
              <option value="">More languages…</option>
              {more.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          )}
        </fieldset>
        <fieldset>
          <legend className="label">Age</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {AGES.map((a) => (
              <button key={a.id} type="button" aria-pressed={age === a.id} className={`${pill(age === a.id)} flex-1 px-2`} onClick={() => setAge(a.id)}>{a.label}</button>
            ))}
          </div>
        </fieldset>
        <label className="flex gap-2.5 rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-600" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>I’m <b>18 or older</b>, the parent or guardian of this learner, and I agree to the <LegalLinks className="font-semibold text-indigo-700" />.</span>
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <button className="btn-primary min-h-14 w-full text-base" disabled={busy}>{busy ? 'Starting…' : 'Start the first round'}</button>
      </form>
      <p className="mt-4 rounded-2xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">Stars are kept on this device. After the round, save them with your email so nothing is lost.</p>
      <p className="mt-6 text-center text-sm text-slate-600">Have an account? <button type="button" className="link" onClick={onSignIn}>Sign in</button></p>
    </div>
  )
}
