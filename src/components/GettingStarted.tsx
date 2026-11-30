import { useEffect, useState } from 'react'
import { faceIdMessage, faceIdSupported, listPasskeys, setUpFaceId, wasCancelled } from '../lib/faceid'
import { runningInstalled, useInstallPrompt } from '../lib/installPrompt'
import { passkeyWords } from '../lib/passkeyWords'
import { local } from '../lib/storage'
import type { Learner } from '../lib/types'
import { InstallButton } from './InstallApp'
import { gettingStartedKey, setupGuideActive } from '../lib/gettingStarted'

type StepId = 'account' | 'learner' | 'passkey' | 'install' | 'play'

/**
 * "Getting started" on the learner list for a new account: account ✓ → save a passkey → add a learner
 * → save the app to the Home Screen → play the first round. Optional steps can be skipped; the card
 * goes away when everything is done or it's hidden (remembered on this device, per account).
 */
export function GettingStarted({ account, learners, onAddLearner, onPlay }: {
  account: { id: string; createdAt?: string }
  learners: Learner[]
  onAddLearner: () => void
  onPlay: (l: Learner) => void
}) {
  const key = gettingStartedKey(account.id)
  const [state, setState] = useState<{ hidden?: boolean; skipped?: StepId[] }>(() => {
    try { return JSON.parse(local.get(key) ?? '{}') as { hidden?: boolean; skipped?: StepId[] } } catch { return {} }
  })
  const save = (next: typeof state) => { setState(next); local.set(key, JSON.stringify(next)) }
  const skip = (id: StepId) => save({ ...state, skipped: [...new Set([...(state.skipped ?? []), id])] })

  // Passkey: null = passkeys aren't turned on (the step is left out).
  const [passkeys, setPasskeys] = useState<number | null | undefined>(() => (faceIdSupported() ? undefined : null))
  useEffect(() => {
    if (!faceIdSupported()) return
    let live = true
    void listPasskeys().then((l) => live && setPasskeys(l === null ? null : l.length))
    return () => { live = false }
  }, [])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const savePasskey = async () => {
    setBusy(true)
    setMsg('')
    const r = await setUpFaceId()
    setBusy(false)
    if (r.signIn) setPasskeys((n) => (n ?? 0) + 1)
    else if (r.error && !wasCancelled(r.error)) setMsg(faceIdMessage(r.error, 'setup'))
  }
  const { installed } = useInstallPrompt()
  const [inApp] = useState(runningInstalled)

  const played = learners.some((l) => l.lifetime_stars > 0 || Object.keys(l.mastered ?? {}).length > 0)
  const skipped = new Set(state.skipped ?? [])
  const W = passkeyWords()

  const steps: { id: StepId; icon: string; title: string; text: string; done: boolean; optional?: boolean; action?: React.ReactNode }[] = [
    { id: 'account', icon: '✉️', title: 'Create your account', text: 'Done: your email is confirmed and you’re signed in.', done: true },
    ...(passkeys === null ? [] : [{
      id: 'passkey' as const, icon: '🔑', title: 'Save a passkey', optional: true, done: Boolean(passkeys),
      text: `Do this first: sign in with ${W.how} instead of a password from now on. Kids’ profiles need it (or a code) to open, so it saves a step when you add your learners next.`,
      action: <button type="button" className="btn-primary btn-sm" disabled={busy || passkeys === undefined} onClick={() => void savePasskey()}>{busy ? `Waiting for ${W.unlock}…` : 'Save a passkey'}</button>,
    }]),
    {
      id: 'learner', icon: '🧒', title: 'Add a learner', done: learners.length > 0,
      text: 'Add yourself, or each child. Each learner picks what to practice: reading, spelling or a language.',
      action: <button type="button" className="btn-primary btn-sm" onClick={onAddLearner}>+ Add learner</button>,
    },
    {
      id: 'install', icon: '📲', title: 'Save it to your Home Screen', optional: true, done: inApp || installed,
      text: 'It opens full screen like an app, so it’s one tap to practice.',
      action: <InstallButton />,
    },
    {
      id: 'play', icon: '▶️', title: 'Play your first round', done: played,
      text: learners.length ? `Tap ▶ Play on ${learners[0].display_name}’s card. Iris says each word and listens; allow the microphone when asked.` : 'Once a learner is added, tap ▶ Play on their card.',
      action: learners.length ? <button type="button" className="btn-primary btn-sm" onClick={() => onPlay(learners[0])}>▶ Play as {learners[0].display_name}</button> : undefined,
    },
  ]
  const finished = (s: (typeof steps)[number]) => s.done || (s.optional && skipped.has(s.id))
  const doneCount = steps.filter(finished).length
  const next = steps.find((s) => !finished(s))

  if (state.hidden || !setupGuideActive(account.id, account.createdAt, learners.length) || !next) return null

  return (
    <section className="card mt-4 border-indigo-200 bg-gradient-to-br from-indigo-50 to-white" aria-labelledby="gs-title">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="gs-title" className="font-kids text-lg font-bold text-indigo-900">🚀 Getting started</h2>
          <p className="text-xs text-slate-500">{doneCount} of {steps.length} done · a few quick steps to set up your family</p>
        </div>
        <button type="button" className="rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-white" onClick={() => save({ ...state, hidden: true })}>Hide</button>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-indigo-100" aria-hidden="true">
        <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-3 space-y-2" aria-label="Setup steps">
        {steps.map((s, i) => {
          const current = s.id === next.id
          const ok = finished(s)
          return (
            <li key={s.id} aria-current={current ? 'step' : undefined}
              className={`rounded-2xl border p-3 ${current ? 'border-indigo-300 bg-white shadow-sm' : 'border-transparent'} ${ok && !current ? 'opacity-70' : ''}`}>
              <div className="flex items-center gap-2">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? 'bg-emerald-500 text-white' : ok ? 'bg-slate-300 text-white' : current ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {s.done ? '✓' : ok ? '–' : i + 1}
                </span>
                <span className="text-lg" aria-hidden="true">{s.icon}</span>
                <span className={`font-bold ${current ? 'text-indigo-900' : 'text-slate-700'}`}>{s.title}</span>
                {s.optional && !s.done && <span className="text-[11px] font-semibold text-slate-400">optional</span>}
                {s.done && <span className="sr-only">(done)</span>}
              </div>
              {current && (
                <div className="mt-2 pl-9">
                  <p className="text-sm text-slate-600">{s.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {s.action}
                    {s.optional && <button type="button" className="link text-xs" onClick={() => skip(s.id)}>{s.id === 'install' ? 'I did it, or skip' : 'Skip for now'}</button>}
                  </div>
                  {s.id === 'passkey' && msg && <p className="mt-1 text-xs text-rose-700">{msg}</p>}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
