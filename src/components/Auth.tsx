import { useEffect, useState, type FormEvent } from 'react'
import { faceIdMessage, faceIdOnDevice, faceIdSupported, signInWithFaceId, wasCancelled } from '../lib/faceid'
import { supabase } from '../lib/supabase'
import InstallApp from './InstallApp'
import { runningInstalled } from '../lib/installPrompt'
import { AgreementChecks, LegalLinks } from './Legal'
import { StartDeviceLink } from './Devices'
import { TERMS_VERSION } from '../lib/legal'
import { KEYS, local } from '../lib/storage'
import { Notice } from './ui/Notice'
import { PasswordField } from './ui/PasswordField'
import { checkPassword, missingSentence, passwordErrorText } from '../lib/password'
import { deviceCanUnlockPasskeys, passkeyWords } from '../lib/passkeyWords'

type Mode = 'signin' | 'signup' | 'reset'


export default function Auth() {
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)
  const [agree, setAgree] = useState({ adult: false, guardian: false, agree: false })
  // Just created an account: show what happens next (confirm email, sign in, set up).
  const [signedUp, setSignedUp] = useState<string | null>(null)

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

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-3xl shadow-md">⭐</div>
      <h1 className="font-kids text-3xl font-bold">Language Stars</h1>
      <p className="mt-1 text-sm text-slate-600">
        {mode === 'signin' ? 'Sign in to practice reading, spelling and eight languages.' : mode === 'signup' ? 'Create your account.' : 'Reset your password.'}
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

      {mode === 'signin' && signedUp && (
        <section className="mt-5 rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4" aria-labelledby="next-title" role="status">
          <h2 id="next-title" className="font-kids text-lg font-bold text-emerald-900">✉️ Account created! What’s next</h2>
          <ol className="mt-2 space-y-2 text-sm text-emerald-950">
            <li className="flex gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">1</span>
              <span>Open the email we sent to <b>{signedUp}</b> and tap <b>Confirm</b>. (Not there in a minute? Check spam or promotions.)</span></li>
            <li className="flex gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">2</span>
              <span>{runningInstalled() ? 'Come back here and sign in below.' : 'Save Language Stars to your Home Screen (below), open it from there, and sign in. Or just sign in below.'}</span></li>
            <li className="flex gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">3</span>
              <span>A short “Getting started” list walks you through adding learners, saving a passkey and the first round.</span></li>
          </ol>
          {!runningInstalled() && <InstallApp className="mt-3" />}
        </section>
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
      </form>

      <div className="mt-6 flex justify-between text-sm">
        {mode === 'signin' ? (
          <>
            <button type="button" className="link" onClick={() => setMode('signup')}>Create account</button>
            <button type="button" className="link" onClick={() => setMode('reset')}>Forgot password?</button>
          </>
        ) : (
          <button type="button" className="link" onClick={() => setMode('signin')}>Back to sign in</button>
        )}
      </div>

      {mode === 'signin' && <StartDeviceLink />}
      {mode === 'signin' && !signedUp && <InstallApp />}

      {/* System use notification (NIST 800-53 AC-8). */}
      <p className="mt-10 text-center text-[11px] leading-relaxed text-slate-500">
        Private family app for authorized users only. Activity on learner profiles is logged.
        <br /><LegalLinks />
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
