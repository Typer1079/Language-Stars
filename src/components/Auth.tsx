import { useEffect, useState, type FormEvent } from 'react'
import { faceIdMessage, faceIdOnDevice, faceIdSupported, signInWithFaceId, wasCancelled } from '../lib/faceid'
import { supabase } from '../lib/supabase'
import InstallApp from './InstallApp'
import { AgreementChecks, LegalLinks } from './Legal'
import { VersionTag } from './VersionTag'
import { StartDeviceLink } from './Devices'
import { TERMS_VERSION } from '../lib/legal'
import { KEYS, local } from '../lib/storage'
import { Notice } from './ui/Notice'
import { SUBJECTS } from '../lib/subjects'

/** "five languages": counted from the course, so it stays right when languages are added or taken out. */
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const languageCount = () => {
  const n = SUBJECTS.filter((s) => s.language).length
  return `${NUMBER_WORDS[n] ?? n} language${n === 1 ? '' : 's'}`
}
import { PasswordField } from './ui/PasswordField'
import { checkPassword, missingSentence, passwordErrorText } from '../lib/password'
import { deviceCanUnlockPasskeys, passkeyWords } from '../lib/passkeyWords'
import TryNow from './TryNow'

type Mode = 'start' | 'signin' | 'signup' | 'reset'


export default function Auth() {
  // New on this device: open on "Try it now". Signed in here before: open on Sign in.
  const [mode, setMode] = useState<Mode>(() => (local.get(KEYS.returning) || faceIdOnDevice() ? 'signin' : 'start'))
  const [linkSent, setLinkSent] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)
  const [agree, setAgree] = useState({ adult: false, guardian: false, agree: false })
  // Just created an account: show what happens next (confirm email, sign in, set up).
  const [signedUp, setSignedUpState] = useState<string | null>(() => { try { return sessionStorage.getItem('ls-signed-up') } catch { return null } })
  const setSignedUp = (v: string | null) => {
    setSignedUpState(v)
    try { if (v) sessionStorage.setItem('ls-signed-up', v); else sessionStorage.removeItem('ls-signed-up') } catch { /* private mode */ }
  }

  const redirectTo = window.location.origin + import.meta.env.BASE_URL
  const canFaceId = faceIdSupported()
  const faceIdFirst = canFaceId && faceIdOnDevice()
  const words = passkeyWords()
  const [canUnlock, setCanUnlock] = useState<boolean | undefined>(undefined)
  const [whatIs, setWhatIs] = useState(false)
  useEffect(() => { if (canFaceId) void deviceCanUnlockPasskeys().then(setCanUnlock) }, [canFaceId])

  async function faceIdSignIn() {
    setBusy(true)
    setMessage(null)
    const { error } = await signInWithFaceId()
    setBusy(false)
    // Success: the app moves on by itself (auth state change).
    if (error && !wasCancelled(error)) setMessage({ kind: 'error', text: faceIdMessage(error, 'signin') })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        // One message for every failure so the form never reveals which emails have accounts.
        if (error) throw new Error('Email or password is incorrect, or the email isn’t confirmed yet.')
      } else if (mode === 'signup') {
        if (!agree.adult || !agree.agree) throw new Error('To create an account, confirm you are 18 or older and agree to the Terms of Use and Privacy Policy.')
        if (!checkPassword(password).ok) throw new Error(missingSentence(password))
        if (password !== password2) throw new Error('The two passwords don’t match. Type the same password in both boxes.')
        const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectTo } })
        const pwText = passwordErrorText(error)
        if (pwText) throw new Error(pwText)
        if (error) throw new Error('Couldn’t create the account. New sign-ups may be turned off; ask the family admin for an invite.')
        // Recorded in the database at first sign-in (there's no session until the email is confirmed).
        local.setJson(KEYS.pendingTerms, { email: email.trim().toLowerCase(), version: TERMS_VERSION, adult: agree.adult, guardian: agree.guardian })
        setSignedUp(email.trim())
        setPassword('')
        setPassword2('')
        setMode('signin')
      } else {
        await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
        setMessage({ kind: 'info', text: 'If that email has an account, a reset link is on its way.' })
      }
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong.' })
    } finally {
      setBusy(false)
    }
  }

  /** For accounts saved from "Try it now" (no password): a sign-in link by email. */
  async function emailLink() {
    const to = email.trim()
    if (!to) return setMessage({ kind: 'error', text: 'Type your email first.' })
    setBusy(true)
    setMessage(null)
    await supabase.auth.signInWithOtp({ email: to, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } })
    setBusy(false)
    setLinkSent(true)
    // Same message either way, so the form never reveals which emails have accounts.
    setMessage({ kind: 'info', text: `If ${to} has an account, a sign-in link is on its way. Open it on this device.` })
  }

  if (mode === 'start') return <TryNow onSignIn={() => setMode('signin')} />

  if (signedUp) {
    return (
      <CheckEmail email={signedUp} redirectTo={redirectTo}
        onSignIn={() => { setEmail(signedUp); setSignedUp(null); setMode('signin') }}
        onStartOver={() => { setSignedUp(null); setMode('signup') }} />
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-3xl shadow-md">⭐</div>
      <h1 className="font-kids text-3xl font-bold">Language Stars</h1>
      <p className="mt-1 text-sm text-slate-600">
        {mode === 'signin' ? `Sign in to practice reading, spelling and ${languageCount()}.` : mode === 'signup' ? 'Create your account.' : 'Reset your password.'}
      </p>

      {mode === 'signup' && (
        <ol className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] font-semibold text-slate-600" aria-label="How setup works">
          {[['1', '📝', 'Create your account'], ['2', '✉️', 'Confirm your email'], ['3', '🚀', 'Sign in and add learners']].map(([n, icon, t]) => (
            <li key={n} className={`rounded-xl border p-2 ${n === '1' ? 'border-indigo-300 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white/70'}`}>
              <div className="text-lg" aria-hidden="true">{icon}</div><span className="font-bold">Step {n}</span><br />{t}
            </li>
          ))}
        </ol>
      )}

      {mode === 'signin' && canFaceId && (
        <>
          <button type="button" className={`${faceIdFirst ? 'btn-primary' : 'btn-secondary'} mt-6 w-full`} disabled={busy} onClick={faceIdSignIn}>
            🔑 Sign in with a passkey
          </button>
          <p className="mt-2 text-center text-xs leading-relaxed text-slate-500" data-testid="passkey-hint">
            {canUnlock === false
              ? <>This {words.device} can’t unlock a passkey by itself. Your browser will offer your phone (scan a code) or a password manager.</>
              : <>On this {words.device} you’ll confirm with {words.how}.{faceIdFirst ? ' You’ve used a passkey here before.' : ''}</>}
            {' '}<button type="button" className="link text-xs" aria-expanded={whatIs} onClick={() => setWhatIs((v) => !v)}>What’s a passkey?</button>
          </p>
          {whatIs && (
            <p className="mt-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs leading-relaxed text-indigo-900">
              A passkey replaces your password. It’s saved in {words.savedIn}{words.apple ? ' and syncs to your iPhone, iPad and Mac' : ''}, and {words.unlock === 'passkey' ? 'your screen lock' : words.unlock} just unlocks it, so nothing about your face or fingerprint is sent anywhere.
              {' '}No passkey yet? Sign in with your password once, then add one in ⚙️ Account. It also counts as the second step for kids’ profiles, so no codes.
            </p>
          )}
          <div className="mt-6 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            or use your email and password
            <span className="h-px flex-1 bg-slate-200" />
          </div>
        </>
      )}

      <form onSubmit={submit} method="post" action="#" className="mt-6 space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" className="input" type="email" autoComplete="username" autoCapitalize="none"
            spellCheck={false} required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {mode !== 'reset' && (
          <div>
            <PasswordField id="password" label="Password" value={password} onChange={setPassword} isNew={mode === 'signup'}
              {...(mode === 'signup' ? { confirm: password2, onConfirmChange: setPassword2 } : {})} />
            {mode === 'signup' && <p className="mt-1 text-xs text-slate-500">Tip: three or four words with a number and a symbol are easy to remember (for example Blue-Kite-Tacos-7).</p>}
          </div>
        )}
        {mode === 'signup' && <AgreementChecks {...agree} onChange={setAgree} />}
        {message && (
          <Notice tone={message.kind === 'error' ? 'error' : 'success'}>
            {message.text}
          </Notice>
        )}
        <button className={`${mode === 'signin' && faceIdFirst ? 'btn-secondary' : 'btn-primary'} w-full`} disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        </button>
        {mode === 'signin' && (
          <button type="button" className="btn-secondary w-full" disabled={busy || linkSent} onClick={() => void emailLink()}>
            {linkSent ? 'Sign-in link sent ✓' : '✉️ No password? Email me a sign-in link'}
          </button>
        )}
      </form>

      <div className="mt-6 flex justify-between text-sm">
        {mode === 'signin' ? (
          <>
            <button type="button" className="link" onClick={() => setMode('start')}>New? Try it now</button>
            <button type="button" className="link" onClick={() => setMode('signup')}>Create account</button>
            <button type="button" className="link" onClick={() => setMode('reset')}>Forgot password?</button>
          </>
        ) : (
          <button type="button" className="link" onClick={() => setMode('signin')}>Back to sign in</button>
        )}
      </div>

      {mode === 'signin' && <StartDeviceLink />}
      {mode === 'signin' && <InstallApp />}

      {/* System use notification (NIST 800-53 AC-8). */}
      <p className="mt-10 text-center text-[11px] leading-relaxed text-slate-500">
        Private family app for authorized users only. Activity on learner profiles is logged.
        <br /><LegalLinks /> · <VersionTag />
      </p>
    </div>
  )
}

/** Shown after following a password-reset link. */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!checkPassword(password).ok) return setError(missingSentence(password))
    if (password !== password2) return setError('The two passwords don’t match. Type the same password in both boxes.')
    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (err) return setError(passwordErrorText(err) ?? (/reauthentication|aal2|mfa/i.test(err.message) ? 'Verify your authenticator code first, then set the new password.' : 'Couldn’t update the password. Try the reset link again.'))
    onDone()
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="font-kids text-2xl font-bold">Set a new password</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div>
          <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} isNew confirm={password2} onConfirmChange={setPassword2} />
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </div>
  )
}

/** Big webmail links for common providers (a phone's Mail app can't be opened from a web page). */
function webmailFor(email: string): { name: string; url: string } | null {
  const d = email.split('@')[1]?.toLowerCase() ?? ''
  if (/^(gmail|googlemail)\.com$/.test(d)) return { name: 'Gmail', url: 'https://mail.google.com/mail/u/0/#search/Language+Stars' }
  if (/^(outlook|hotmail|live|msn)\./.test(d)) return { name: 'Outlook', url: 'https://outlook.live.com/mail/' }
  if (/^(yahoo|ymail)\./.test(d)) return { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' }
  if (/^(icloud|me|mac)\.com$/.test(d)) return { name: 'iCloud Mail', url: 'https://www.icloud.com/mail' }
  return null
}

/**
 * Right after "Create account": one clear job on the screen. Go to your email and tap the link.
 * Confirming in this browser signs in here by itself; otherwise "I've confirmed" goes to sign-in.
 */
function CheckEmail({ email, redirectTo, onSignIn, onStartOver }: { email: string; redirectTo: string; onSignIn: () => void; onStartOver: () => void }) {
  const [sent, setSent] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [wait, setWait] = useState(0)
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])
  const resend = async () => {
    setSent('sending')
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } })
    setSent(error ? 'error' : 'sent')
    setWait(60)
  }
  const web = webmailFor(email)
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10 text-center" role="main" aria-labelledby="check-title">
      <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-indigo-100 text-5xl shadow-inner" aria-hidden="true">✉️</div>
      <p className="mt-4 text-xs font-bold uppercase tracking-wide text-indigo-600">Step 2 of 3 · Confirm your email</p>
      <h1 id="check-title" className="mt-1 font-kids text-3xl font-bold">Check your email</h1>
      <p className="mt-3 text-base text-slate-700">We sent a link to<br /><b className="break-all text-slate-900">{email}</b></p>
      <div className="mt-5 rounded-2xl border-2 border-indigo-200 bg-white p-4 text-left text-sm text-slate-700 shadow-sm">
        <ol className="space-y-2">
          <li className="flex gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">1</span><span>Open your email app.</span></li>
          <li className="flex gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">2</span><span>Find the email about <b>confirming your sign-up</b>. Not there? Look in Spam or Promotions.</span></li>
          <li className="flex gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">3</span><span>Tap the <b>Confirm</b> link. Language Stars opens and you’re signed in.</span></li>
        </ol>
      </div>
      {web && <a className="btn-primary mt-5 w-full" href={web.url} target="_blank" rel="noreferrer">Open {web.name}</a>}
      <button type="button" className={`${web ? 'btn-secondary' : 'btn-primary'} mt-3 w-full`} onClick={onSignIn}>I’ve confirmed: sign in</button>
      <div className="mt-5 text-sm text-slate-600">
        {sent === 'sent' && <p className="mb-1 font-semibold text-emerald-700" role="status">Sent again ✓ Check your inbox.</p>}
        {sent === 'error' && <p className="mb-1 font-semibold text-rose-700" role="status">Couldn’t send it again. Wait a minute and try once more.</p>}
        <button type="button" className="link" disabled={sent === 'sending' || wait > 0} onClick={() => void resend()}>
          {sent === 'sending' ? 'Sending…' : wait > 0 ? `Send the email again (${wait}s)` : 'Didn’t get it? Send the email again'}
        </button>
        <span className="mx-2 text-slate-300">·</span>
        <button type="button" className="link" onClick={onStartOver}>Wrong email? Start over</button>
      </div>
    </div>
  )
}
