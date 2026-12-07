import type { Page, Route } from '@playwright/test'
import { TERMS_VERSION } from '../../src/lib/legal'

/**
 * A fake Supabase backend for browser tests: sign-in, learners, practice history and the RPCs the
 * screens call. Tests read and change `state` to set up a situation and check what was saved.
 * No real network, no real accounts.
 */
export const SUPABASE_URL = 'https://abcdefghij.supabase.co'
const USER_ID = '11111111-1111-1111-1111-111111111111'

export interface MockLearner {
  id: string
  display_name: string
  kind: 'child' | 'self'
  age_group: string
  sticker_style: string
  mode: string
  reading_level: number
  spanish_level: number
  spelling_level: number
  reading_best: number
  spanish_best: number
  spelling_best: number
  lifetime_stars: number
  spendable_stars: number
  mastered: Record<string, string[]>
  stickers: unknown[]
  avatar?: string | null
  rewards?: Record<string, unknown>
  review?: Record<string, Record<string, [number, number, number]>>
}

export interface MockState {
  learners: MockLearner[]
  rounds: Record<string, unknown>[]
  problems: Record<string, unknown>[]
  patches: number
  signups: number
  /** Level saves to learner_subjects (database update 015). Set `levelRowsTable: false` to act like an older database. */
  levelUpserts: number
  levelRowsTable: boolean
  /** Act like the database before update 020 (no learners.rewards). */
  noRewards?: boolean
  /** The family goal (database update 021); `familyGoals: false` acts like an older database. */
  family?: { title: string; target: number; progress: number } | null
  familyGoals?: boolean
  /** Feedback sent (database update 022) and the admin's email alert settings. */
  feedback: Record<string, unknown>[]
  alerts: { to_email: string | null; has_key: boolean; on_signup: boolean; on_feedback: boolean; tests: number }
  /** Act like the database before update 019: "insert or update" on learner_subjects is refused. */
  upsertDenied?: boolean
  /** Rows in the subjects table (all subjects after update 017; none before 015). */
  subjects: string[]
  /** Levels for subjects that have no learner column (the newer languages), per learner. */
  extraLevels: Record<string, Record<string, { level: number; best: number }>>
  admin: boolean
  rpcCalls: { name: string; body: unknown }[]
  /** Accounts the admin list shows. */
  users: Record<string, unknown>[]
  terms: string
  /** Confirmation emails sent again. */
  resends?: number
  /** When the signed-in account was created (default: long ago). */
  accountCreated?: string
  /** Open the app as a device that never signed in (starts on "Try it now"). */
  newDevice?: boolean
  /** Signed in with "Try it now" (anonymous guest), until saved with an email. */
  guest?: boolean
  /** Email asked for while saving a guest. */
  savedEmail?: string
  /** Kids' profiles need two-step (update 023; default true, like accounts from before it). */
  kidsLocked?: boolean
  nextStepEmails?: boolean
  /** Emails the admin sent (update 023). */
  sentEmails?: Record<string, unknown>[]
}

export function learner(over: Partial<MockLearner> & { id: string; display_name: string }): MockLearner {
  return {
    kind: 'self', age_group: '9+', sticker_style: 'any', mode: 'reading',
    reading_level: 1, spanish_level: 1, spelling_level: 1, reading_best: 1, spanish_best: 1, spelling_best: 1,
    lifetime_stars: 10, spendable_stars: 5, mastered: {}, stickers: [], ...over,
  }
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
let guestUser = false
function jwt(methods: string[]) {
  const now = Math.floor(Date.now() / 1000)
  const amr = methods.map((method) => ({ method, timestamp: now }))
  const aal = methods.includes('totp') ? 'aal2' : 'aal1'
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, aal, amr, exp: now + 3600, iat: now, role: 'authenticated', email: guestUser ? '' : 'parent@example.com', is_anonymous: guestUser, user_metadata: guestUser ? { guest: true } : {}, session_id: 's1' })}.sig`
}
let accountCreated = '2026-01-01T00:00:00Z'
const user = () => guestUser
  ? ({ id: USER_ID, aud: 'authenticated', role: 'authenticated', email: '', is_anonymous: true, app_metadata: { provider: 'anonymous' }, user_metadata: { guest: true }, created_at: accountCreated, factors: [] })
  : ({ id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'parent@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: accountCreated, factors: [] })
const session = (methods: string[]) => ({ access_token: jwt(methods), refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: user() })

/** Strong sign-in (Face ID / passkey), as the database's is_strong_session() sees it. */
const strong = (route: Route) => {
  const tok = (route.request().headers()['authorization'] ?? '').split(' ').pop() ?? ''
  try {
    const c = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()) as { aal?: string; amr?: { method: string }[] }
    return c.aal === 'aal2' || (c.amr ?? []).some((m) => ['passkey', 'webauthn'].includes(m.method))
  } catch {
    return false
  }
}

export async function mockSupabase(page: Page, init: Partial<MockState> = {}): Promise<MockState> {
  accountCreated = init.accountCreated ?? '2026-01-01T00:00:00Z'
  guestUser = Boolean(init.guest)
  // Tests sign in like a device that has an account (opens on Sign in), unless they ask for a new device.
  if (!init.newDevice) await page.addInitScript(() => { try { localStorage.setItem('language-stars.returning', '1') } catch { /* blocked */ } })
  const state: MockState = { learners: [], rounds: [], problems: [], patches: 0, signups: 0, levelUpserts: 0, levelRowsTable: true, subjects: ['reading', 'spanish', 'spelling', 'french', 'portuguese', 'tagalog', 'japanese', 'korean', 'mandarin', 'farsi'], extraLevels: {}, admin: false, rpcCalls: [], users: [], terms: TERMS_VERSION, feedback: [], alerts: { to_email: null, has_key: false, on_signup: true, on_feedback: true, tests: 0 }, ...init }
  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()
    const body = req.postData() ? JSON.parse(req.postData() as string) : null
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data), headers: { 'access-control-allow-origin': '*' } })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })

    if (path === '/auth/v1/resend') { state.resends = (state.resends ?? 0) + 1; return json({}) }
    if (path === '/auth/v1/signup' && !body?.email) {
      // signInAnonymously(): "Try it now"
      guestUser = true
      state.guest = true
      state.kidsLocked = false
      return json(session(['anonymous']))
    }
    if (path === '/auth/v1/signup') { state.signups += 1; return json({ id: 'new', email: body?.email, identities: [{}] }) }
    if (path === '/auth/v1/user' && method === 'PUT') { if (body?.email) state.savedEmail = body.email; return json(user()) }
    if (path === '/auth/v1/otp') { state.rpcCalls.push({ name: 'otp', body }); return json({}) }
    if (path === '/auth/v1/token') return json(session(body?.email === 'admin@example.com' || state.admin ? ['passkey'] : ['password']))
    if (path === '/auth/v1/user') return json(user())
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 })
    if (path.startsWith('/auth/v1/')) return json({}, 404)

    if (path === '/rest/v1/learners') {
      const visible = (l: MockLearner) => l.kind === 'self' || strong(route) || state.kidsLocked === false
      if (method === 'GET') {
        const embed = state.levelRowsTable && (url.searchParams.get('select') ?? '').includes('learner_subjects')
        if (!state.levelRowsTable && (url.searchParams.get('select') ?? '').includes('learner_subjects')) {
          return json({ code: 'PGRST200', message: "Could not find a relationship between 'learners' and 'learner_subjects' in the schema cache" }, 400)
        }
        if (state.noRewards && (url.searchParams.get('select') ?? '').includes('rewards')) {
          return json({ code: '42703', message: 'column learners.rewards does not exist' }, 400)
        }
        return json(state.learners.filter(visible).map((l) => embed
          ? { ...l, learner_subjects: [
              ...(['reading', 'spanish', 'spelling'] as const).map((s) => ({ subject: s, level: l[`${s}_level`], best: l[`${s}_best`] })),
              ...Object.entries(state.extraLevels[l.id] ?? {}).map(([subject, v]) => ({ subject, ...v })),
            ] }
          : l))
      }
      if (method === 'PATCH') {
        const id = (url.searchParams.get('id') ?? '').replace('eq.', '')
        const l = state.learners.find((x) => x.id === id && visible(x))
        if (l) { Object.assign(l, body); state.patches += 1 }
        return route.fulfill({ status: 204 })
      }
      if (method === 'POST') {
        const row = { ...(Array.isArray(body) ? body[0] : body), id: `new-${state.learners.length}` }
        state.learners.push(row)
        return json(row, 201)
      }
    }
    if (path === '/rest/v1/subjects') {
      if (!state.levelRowsTable) return json({ code: '42P01', message: 'relation "public.subjects" does not exist' }, 404)
      return json(state.subjects.map((id) => ({ id })))
    }
    if (path === '/rest/v1/learner_subjects') {
      if (!state.levelRowsTable) return json({ code: '42501', message: 'permission denied for table learner_subjects' }, 403)
      const prefer = req.headers()['prefer'] ?? ''
      if (state.upsertDenied && method === 'POST' && prefer.includes('merge-duplicates')) return json({ code: '42501', message: 'permission denied for table learner_subjects' }, 403)
      if (method === 'PATCH') {
        const lid = (url.searchParams.get('learner_id') ?? '').replace('eq.', '')
        const subj = (url.searchParams.get('subject') ?? '').replace('eq.', '') as 'reading' | 'spanish' | 'spelling'
        const l = state.learners.find((x) => x.id === lid)
        if (l && !(['reading', 'spanish', 'spelling'] as string[]).includes(subj)) {
          const prev = state.extraLevels[lid]?.[subj]
          if (prev) state.extraLevels[lid][subj] = { level: body.level, best: Math.max(prev.best, body.best, body.level) }
        } else if (l) {
          l[`${subj}_level`] = body.level
          l[`${subj}_best`] = Math.max(l[`${subj}_best`], body.best, body.level)
        }
        state.levelUpserts += 1
        return route.fulfill({ status: 204 })
      }
      const ignore = prefer.includes('ignore-duplicates')
      for (const r of (Array.isArray(body) ? body : [body]) as { learner_id: string; subject: 'reading' | 'spanish' | 'spelling'; level: number; best: number }[]) {
        const l = state.learners.find((x) => x.id === r.learner_id)
        if (!l) return json({ message: 'new row violates row-level security policy' }, 403)
        if (!state.subjects.includes(r.subject)) return json({ code: '23503', message: 'violates foreign key constraint "learner_subjects_subject_fkey"' }, 409)
        if (!['reading', 'spanish', 'spelling'].includes(r.subject)) {
          const prev = state.extraLevels[l.id]?.[r.subject]
          if (ignore && prev) continue
          state.extraLevels[l.id] = { ...state.extraLevels[l.id], [r.subject]: { level: r.level, best: Math.max(prev?.best ?? 1, r.best, r.level) } }
          continue
        }
        if (ignore) continue
        l[`${r.subject}_level`] = r.level
        l[`${r.subject}_best`] = Math.max(l[`${r.subject}_best`], r.best, r.level)
      }
      state.levelUpserts += 1
      return route.fulfill({ status: 201 })
    }
    if (path === '/rest/v1/practice_rounds') {
      if (method === 'POST') { state.rounds.push({ ...(Array.isArray(body) ? body[0] : body), created_at: new Date().toISOString() }); return route.fulfill({ status: 201 }) }
      const id = (url.searchParams.get('learner_id') ?? '').replace('eq.', '')
      return json(state.rounds.filter((r) => r.learner_id === id))
    }
    if (path === '/rest/v1/audit_log') return json([])

    const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc) {
      state.rpcCalls.push({ name: rpc, body })
      switch (rpc) {
        case 'my_account_status': return json({ archived: false, terms_version: state.terms, guest: Boolean(state.guest), kids_locked: state.kidsLocked ?? true, next_step_emails: state.nextStepEmails ?? true })
        case 'accept_terms': state.terms = body?.version; return json(null)
        case 'set_kids_locked': state.kidsLocked = Boolean(body?.locked); return json(state.kidsLocked)
        case 'set_next_step_emails': state.nextStepEmails = Boolean(body?.wanted); return json(state.nextStepEmails)
        case 'unsubscribe_emails': state.nextStepEmails = false; return json(body?.token === 'tok-1')
        case 'admin_send_email': {
          const u = state.users.find((x) => x.id === body?.target)
          state.sentEmails = [{ id: `e${(state.sentEmails ?? []).length}`, user_id: body?.target, email: u?.email ?? '', kind: 'admin', step: null, subject: body?.subject, body: body?.body, sent_at: new Date().toISOString(), status: 200, error: null }, ...(state.sentEmails ?? [])]
          return json('e')
        }
        case 'admin_sent_emails': return json((state.sentEmails ?? []).filter((e) => !body?.target || e.user_id === body.target))
        case 'admin_guests': return json([
          { id: 'g1a2b3', started_at: '2026-12-06T20:00:00Z', saved: false, mode: 'reading', level: 1, stars: 2, rounds: 0, words: 0, minutes: 0, last_active: '2026-12-06T20:04:00Z', reports: 1, kinds: ['left'], last_report: { kind: 'left', detail: 'Went home at word 3 of 10', item: 'cat', at: '2026-12-06T20:04:00Z' }, device: 'iPhone · iOS 18.7 · Safari' },
          { id: 'g4d5e6', started_at: '2026-12-05T18:00:00Z', saved: true, mode: 'reading', level: 2, stars: 24, rounds: 2, words: 19, minutes: 9, last_active: '2026-12-05T18:20:00Z', reports: 0, kinds: [], last_report: null, device: null },
        ])
        case 'admin_next_step_stats': return json({ welcome: { sent: 3, last: '2026-12-01' }, _unsubscribed: 1 })
        case 'is_admin': return json(state.admin)
        case 'my_ranks': return json({})
        case 'leaderboard': return json({ metric: body?.metric, total: 0, me: null, top: [] })
        case 'list_devices': return json([])
        case 'delete_my_account': return json(null)
        case 'report_problem': {
          const r = body?.r ?? {}
          state.problems.unshift({ ...r, id: `p${state.problems.length + 1}`, created_at: new Date().toISOString(), resolved_at: null, learner: r.learner_id ? String(r.learner_id).slice(0, 6) : null, learner_kind: 'self', reporter: 'abc123', heard: r.heard ?? [] })
          return json(null)
        }
        case 'admin_problems': return json(state.problems.filter((p) => body?.include_resolved || !p.resolved_at))
        case 'admin_resolve_problems': {
          let n = 0
          for (const p of state.problems) if ((body?.ids ?? []).includes(p.id)) { p.resolved_at = body?.resolved === false ? null : new Date().toISOString(); n++ }
          return json(n)
        }
        case 'admin_users': return json(state.users)
        case 'admin_set_plan': {
          const u = state.users.find((x) => x.id === body?.target)
          if (u) Object.assign(u, body?.new_status === 'none' ? { paying: false, plan_status: null } : { paying: true, plan_status: body?.new_status })
          return json(null)
        }
        case 'subjects_in_sync': return json({ rows: state.learners.length * 3, mismatched: 0 })
        case 'family_goal':
          if (state.familyGoals === false) return json({ code: 'PGRST202', message: 'Could not find the function public.family_goal' }, 404)
          return json(state.family ?? null)
        case 'submit_feedback': {
          const f = body.f
          state.feedback.unshift({ id: `f${state.feedback.length + 1}`, kind: f.kind, message: f.message, spoken: f.spoken, reply_to: f.reply ? 'parent@example.com' : null,
            page: f.page, device: f.device, app_version: f.app_version, created_at: new Date().toISOString(), read_at: null, user: 'abc123' })
          return json(true)
        }
        case 'admin_feedback': return json(state.feedback.filter((f) => body?.include_read || !f.read_at))
        case 'admin_mark_feedback': {
          for (const f of state.feedback) if ((body.ids as string[]).includes(f.id as string)) f.read_at = body.is_read ? new Date().toISOString() : null
          return json(body.ids.length)
        }
        case 'admin_alert_settings': {
          const a = state.alerts
          const recent = Array.from({ length: a.tests }, () => ({ kind: 'test', subject: 'Language Stars: test email', created_at: new Date().toISOString(), status: 200, error: null, pending: false }))
          return json({ to_email: a.to_email, has_key: a.has_key, from_email: 'Language Stars <onboarding@resend.dev>', on_signup: a.on_signup, on_feedback: a.on_feedback, recent })
        }
        case 'admin_set_alerts':
          if (body.resend_key && !/^re_/.test(body.resend_key)) return json({ code: '22023', message: 'A Resend API key starts with re_ (copy it from resend.com -> API Keys).' }, 400)
          Object.assign(state.alerts, { to_email: body.to_email || null, on_signup: body.on_signup, on_feedback: body.on_feedback, has_key: body.resend_key === null ? state.alerts.has_key : Boolean(body.resend_key) })
          return json(null)
        case 'admin_test_alert': state.alerts.tests += 1; return json(null)
        case 'set_family_goal':
          state.family = body.goal_title ? { title: body.goal_title, target: body.goal_target, progress: 0 } : null
          return json(state.family)
        case 'admin_subject_levels': {
          const modes: Record<string, number> = {}
          for (const l of state.learners) modes[l.mode] = (modes[l.mode] ?? 0) + 1
          const bands = [
            ...state.learners.flatMap((l) => (['reading', 'spanish', 'spelling'] as const).map((s) => ({ subject: s, band: Math.floor((l[`${s}_level`] - 1) / 10), n: 1 }))),
            ...Object.values(state.extraLevels).flatMap((m) => Object.entries(m).map(([subject, v]) => ({ subject, band: Math.floor((v.level - 1) / 10), n: 1 }))),
          ]
          const practice = Object.values(state.rounds.reduce<Record<string, { subject: string; rounds: number; items: number; clean: number; minutes: number; stars: number; learners: number }>>((m, r) => {
            const k = String(r.mode)
            const p = (m[k] ??= { subject: k, rounds: 0, items: 0, clean: 0, minutes: 0, stars: 0, learners: 1 })
            p.rounds += 1; p.items += Number(r.items ?? 0); p.clean += Number(r.clean ?? 0); p.stars += Number(r.stars ?? 0); p.minutes += Math.round(Number(r.seconds ?? 0) / 60)
            return m
          }, {}))
          return json({ modes, bands, practice })
        }
        case 'admin_kpis': {
          const day = (i: number) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)
          return json({
            generated_at: new Date().toISOString(), days: 7, accounts: 2, accounts_new: 1, learners: 3, learners_kids: 1, learners_reading: 2, learners_spanish: 1, learners_spelling: 0,
            active_accounts_1d: 1, active_accounts_7d: 2, active_accounts_30d: 2, active_learners_7d: 2,
            totals: { rounds: 4, items: 40, clean: 30, stars: 35, minutes: 20, questions: 0, questions_right: 0 },
            daily: [6, 5, 4, 3, 2, 1, 0].map((i) => ({ day: day(i), rounds: 1, items: 10, clean: 8, stars: 9, minutes: 5, learners: 1, accounts: 1 })),
            levels: [0, 1, 2].map((band) => ({ band, reading: 1, spanish: 0, spelling: 0 })),
          })
        }
        default: return json({}, 404)
      }
    }
    return json({}, 404)
  })
  return state
}

/** Replaces the browser's speech recognition with one the test controls: window.__say('red'). */
export const FAKE_SPEECH = `
try { localStorage.setItem('ls-listen-builtin', '1') } catch {}
window.__rec = null;
window.__aborts = 0;
window.__recs = 0;
class FakeRec { constructor(){ this.lang='en-US'; window.__rec=this; window.__recs++; this.running=false; this.results=[] }
  start(){ if(this.running) throw new DOMException('already started', 'InvalidStateError'); this.running=true; this.results=[];
    if ((window.__noLangs||[]).includes(this.lang)) { setTimeout(()=>{ this.running=false; this.onerror&&this.onerror({error: window.__noLangsError || 'service-not-allowed'}); this.onend&&this.onend() },10); return }
    // Like a real recognizer: no "start" for a session that already ended (an error right after start()).
    setTimeout(()=>{ if (!this.running) return; this.onstart&&this.onstart(); const d = window.__audioDelay ?? 0; setTimeout(()=>{ if (this.running) this.onaudiostart&&this.onaudiostart() }, d) },10) }
  stop(){ if(!this.running) return; this.running=false; setTimeout(()=>this.onend&&this.onend(),10) }
  abort(){ window.__aborts++; this.stop() } }
window.SpeechRecognition = FakeRec;
window.__micError = (code) => { const r = window.__rec; if (!r || !r.running) return false; r.running = false; r.onerror && r.onerror({ error: code }); r.onend && r.onend(); return true };
window.__speechStart = () => { const r = window.__rec; if (r && r.running && r.onspeechstart) { r.onspeechstart(); return true } return false };
window.__say = (t) => { const r = window.__rec; if (!(r && r.running && r.onresult)) return false; const res = [{ transcript: t }]; res.isFinal = true; r.results.push(res); r.onresult({ resultIndex: r.results.length - 1, results: r.results }); return true };
`

/**
 * A pretend Whisper (src/lib/localListening.ts): the model "loads" when the test calls __localReady(),
 * and __localSay(text) makes the learner say something it writes down as text. __localHeard lists the
 * languages it was asked to listen in.
 */
export const FAKE_WHISPER = `
let release;
const ready = new Promise((r) => { release = r });
window.__localReady = () => release();
window.__localHeard = [];
let next = '';
window.__whisperFake = {
  load: async (onProgress) => { onProgress(21); await ready },
  transcribe: async (audio, language) => { window.__localHeard.push(language); const t = next; next = ''; await new Promise((r) => setTimeout(r, window.__whisperDelay)); return t },
  // Checking the recording against answers: the test sets __scoreFor(texts) → scores (or nothing).
  score: async (texts) => { window.__scored = (window.__scored || []).concat([texts]); return window.__scoreFor ? window.__scoreFor(texts) : null },
};
window.__localMic = { open: async () => {} };
window.__localSay = (text, pause = true) => {
  if (!window.__feedLocal) return false;
  next = text;
  const chunk = (v) => new Float32Array(1600).fill(v);
  for (let i = 0; i < 5; i++) window.__feedLocal(chunk(0.002));
  for (let i = 0; i < 8; i++) window.__feedLocal(chunk(0.1));
  // Without the pause the phrase is still going (Hold to talk: written down when let go).
  if (pause) for (let i = 0; i < 9; i++) window.__feedLocal(chunk(0.002));
  return true;
};
// Whisper takes a moment to write things down, like on a phone.
window.__whisperDelay = 0;
`

export async function signIn(page: Page, email = 'parent@example.com') {
  await page.goto('./')
  await page.fill('#email', email)
  await page.fill('#password', 'correct horse battery')
  await page.click('form button:has-text("Sign in")')
}
