import { supabase } from './supabase'
import { deviceSummary } from './problems'

/** Feedback from users (database update 022), and the admin's email alert settings. */
export type FeedbackKind = 'idea' | 'problem' | 'praise' | 'question' | 'other'

export const FEEDBACK_KINDS: { kind: FeedbackKind; icon: string; label: string; hint: string }[] = [
  { kind: 'idea', icon: '💡', label: 'Idea', hint: 'What would make Language Stars better?' },
  { kind: 'problem', icon: '🐞', label: 'Problem', hint: 'What happened, and what did you expect?' },
  { kind: 'praise', icon: '💖', label: 'I love it', hint: 'What do you like best?' },
  { kind: 'question', icon: '❓', label: 'Question', hint: 'What would you like to know?' },
]
export const feedbackKind = (k: string) => FEEDBACK_KINDS.find((x) => x.kind === k) ?? { kind: 'other' as const, icon: '💬', label: 'Feedback', hint: '' }

export const FEEDBACK_MAX = 4000

export interface FeedbackDraft {
  kind: FeedbackKind
  message: string
  /** Some of it came from the microphone. */
  spoken: boolean
  /** Attach the account's email so the admin can write back. */
  reply: boolean
  /** Where it was sent from ("picker", "practice · tagalog L1"). */
  page: string
}

export interface FeedbackItem {
  id: string
  kind: FeedbackKind
  message: string
  spoken: boolean
  reply_to: string | null
  page: string | null
  device: string | null
  app_version: string | null
  created_at: string
  read_at: string | null
  user: string | null
}

/** Friendlier text for what the database says back. */
function feedbackError(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? ''
  if (e?.code === 'PGRST202' || /submit_feedback|schema cache/i.test(m)) return 'Feedback isn’t switched on yet (database update 022).'
  if (/fetch|network|Load failed/i.test(m)) return 'No internet connection. Please try again in a moment.'
  return m || 'Couldn’t send. Please try again.'
}

export async function submitFeedback(d: FeedbackDraft): Promise<void> {
  const message = d.message.trim().slice(0, FEEDBACK_MAX)
  if (message.length < 2) throw new Error('Please write a little more.')
  const { error } = await supabase.rpc('submit_feedback', {
    f: {
      kind: d.kind, message, spoken: d.spoken, reply: d.reply, page: d.page.slice(0, 80),
      device: deviceSummary(), app_version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null,
    },
  })
  if (error) throw new Error(feedbackError(error))
}

// ---- admin ---------------------------------------------------------------------------------

/** undefined: database update 022 isn't run yet. */
export async function fetchFeedback(days: number, includeRead: boolean): Promise<FeedbackItem[] | undefined> {
  const { data, error } = await supabase.rpc('admin_feedback', { days, include_read: includeRead })
  if (error) {
    if (error.code === 'PGRST202' || /admin_feedback|schema cache/i.test(error.message)) return undefined
    throw error
  }
  return (data ?? []) as FeedbackItem[]
}

export async function markFeedback(ids: string[], isRead = true): Promise<number> {
  const { data, error } = await supabase.rpc('admin_mark_feedback', { ids, is_read: isRead })
  if (error) throw error
  return (data as number) ?? 0
}

export interface AlertSend {
  kind: 'signup' | 'feedback' | 'test' | string
  subject: string | null
  created_at: string
  status: number | null
  error: string | null
  pending: boolean
}

export interface AlertSettings {
  to_email: string | null
  has_key: boolean
  from_email: string
  on_signup: boolean
  on_feedback: boolean
  recent: AlertSend[]
}

export async function alertSettings(): Promise<AlertSettings | undefined> {
  const { data, error } = await supabase.rpc('admin_alert_settings')
  if (error) {
    if (error.code === 'PGRST202' || /admin_alert_settings|schema cache/i.test(error.message)) return undefined
    throw error
  }
  return data as AlertSettings
}

/** `key`: null keeps the saved key, '' removes it. */
export async function saveAlertSettings(s: { to_email: string; key: string | null; on_signup: boolean; on_feedback: boolean }): Promise<void> {
  const { error } = await supabase.rpc('admin_set_alerts', { to_email: s.to_email, resend_key: s.key, on_signup: s.on_signup, on_feedback: s.on_feedback })
  if (error) throw new Error(error.message)
}

export async function sendTestAlert(): Promise<void> {
  const { error } = await supabase.rpc('admin_test_alert')
  if (error) throw new Error(error.message)
}

/** "✓ sent", "✗ 403 …", "sending…": how one alert email went. */
export function sendStatus(s: AlertSend): { ok: boolean | null; text: string } {
  if (s.error) return { ok: false, text: s.error.slice(0, 160) }
  if (s.status != null) return s.status < 300 ? { ok: true, text: 'Sent' } : { ok: false, text: `Not sent (${s.status})` }
  if (s.pending) return { ok: null, text: 'Sending…' }
  return { ok: null, text: 'Handed to Resend' }
}
