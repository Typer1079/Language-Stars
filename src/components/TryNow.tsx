import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { unlockSpeech } from '../lib/speech'
import { TERMS_VERSION } from '../lib/legal'
import { KEYS, local } from '../lib/storage'
import type { AgeGroup, Mode } from '../lib/types'
import { LegalLinks } from './Legal'
import { VersionTag } from './VersionTag'

export interface GuestStart { name: string; mode: Mode; age: AgeGroup }

/**
 * The first screen on a new device: type the learner's name, tap Start, and the first round begins.
 * No account: it's a guest sign-in, saved later with an email from the safety card. Subject and age
 * start as Reading, 5–6 and can be changed on the learner's card.
 */
export default function TryNow({ onSignIn }: { onSignIn: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function start(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Type the learner’s first name.')
    setBusy(true)
    setError('')
    // The tap is now; Iris first talks a few seconds later, once the account is ready.
    unlockSpeech()
    const start: GuestStart = { name: n.slice(0, 30), mode: 'reading', age: '5-6' }
    local.setJson(KEYS.guestStart, start)
    // Starting is agreeing (the line under the button says so); recorded once the guest is signed in.
    local.setJson(KEYS.pendingTerms, { email: 'guest', version: TERMS_VERSION, adult: true, guardian: true })
    const { error: err } = await supabase.auth.signInAnonymously({ options: { data: { guest: true } } })
    if (err) {
      local.remove(KEYS.guestStart)
      local.remove(KEYS.pendingTerms)
      setBusy(false)
      setError(/disabled|not enabled|anonymous/i.test(err.message)
        ? 'Starting without an account isn’t turned on yet. Sign in instead.'
        : 'Couldn’t start. Check the connection and try again.')
    }
    // Signed in: the app takes it from here (makes the learner and opens the first round).
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col px-6 py-10" data-testid="try-now">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 text-4xl shadow-md" aria-hidden="true">⭐</div>
        <h1 className="mt-4 font-kids text-4xl font-bold">Language Stars</h1>
        <form onSubmit={start} className="mt-8 w-full space-y-3">
          <label className="sr-only" htmlFor="try-name">Learner’s first name</label>
          <input id="try-name" className="input min-h-14 rounded-full px-5 text-center text-lg" placeholder="Learner’s first name"
            autoComplete="off" autoFocus maxLength={30} value={name} onChange={(e) => { setName(e.target.value); setError('') }} />
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <button className="btn-primary min-h-14 w-full rounded-full text-lg" disabled={busy}>{busy ? 'Starting…' : 'Start'}</button>
        </form>
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          By starting, you confirm you’re 18 or older and this learner’s parent or guardian, and agree to the <LegalLinks className="text-slate-600 underline" />.
        </p>
      </div>
      <p className="text-center text-sm text-slate-600">
        Have an account? <button type="button" className="link" onClick={onSignIn}>Sign in</button>
        <span className="block pt-3 text-[11px] text-slate-400"><VersionTag /></span>
      </p>
    </div>
  )
}
