import { useCallback, useEffect, useRef, useState } from 'react'
import { FEEDBACK_KINDS, FEEDBACK_MAX, submitFeedback, type FeedbackKind } from '../lib/feedback'
import { useDictation } from '../lib/dictation'
import { Notice } from './ui/Notice'
import { supabase } from '../lib/supabase'

/**
 * Send feedback: pick what kind, then type it or tap 🎤 Speak and say it. Signed-in accounts can attach
 * their email so the admin can write back (not offered on a learner's linked device).
 */
export function Feedback({ onClose, page }: { onClose: () => void; page: string }) {
  const [canReply, setCanReply] = useState(false)
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setCanReply(Boolean(data.session?.user && !data.session.user.is_anonymous && data.session.user.email)))
  }, [])
  const [kind, setKind] = useState<FeedbackKind>('idea')
  const [text, setText] = useState('')
  const [spoken, setSpoken] = useState(false)
  const [reply, setReply] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)

  const addSpoken = useCallback((t: string) => {
    setSpoken(true)
    setText((cur) => {
      const piece = cur && !/[\s\n]$/.test(cur) ? ` ${t}` : t.charAt(0).toUpperCase() + t.slice(1)
      return (cur + piece).slice(0, FEEDBACK_MAX)
    })
  }, [])
  const dict = useDictation(addSpoken)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const send = async () => {
    dict.stop()
    setBusy(true)
    setError('')
    try {
      await submitFeedback({ kind, message: text, spoken, reply: canReply && reply, page })
      setSent(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t send. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const hint = FEEDBACK_KINDS.find((k) => k.kind === kind)?.hint ?? ''
  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-6" role="dialog" aria-modal="true" aria-labelledby="fb-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="mx-auto mt-6 w-full max-w-lg rounded-3xl border-4 border-indigo-100 bg-white p-4 shadow-2xl sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="fb-title" className="font-kids text-2xl font-bold">💬 Send feedback</h2>
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>{sent ? 'Done' : 'Close'}</button>
        </div>

        {sent ? (
          <div className="py-6 text-center" role="status">
            <div className="text-5xl" aria-hidden>💌</div>
            <p className="mt-2 font-kids text-xl font-bold">Thank you!</p>
            <p className="mt-1 text-sm text-slate-600">Your message was sent{canReply && reply ? '. We may email you back.' : '.'}</p>
            <button type="button" className="btn-secondary btn-sm mt-4" onClick={() => { setSent(false); setText(''); setSpoken(false) }}>Send another</button>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="What kind of feedback">
              {FEEDBACK_KINDS.map((k) => (
                <button key={k.kind} type="button" role="radio" aria-checked={kind === k.kind} onClick={() => setKind(k.kind)}
                  className={`rounded-full px-3 py-1.5 text-sm font-bold ${kind === k.kind ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                  {k.icon} {k.label}
                </button>
              ))}
            </div>

            <label htmlFor="fb-text" className="mb-1 block text-sm font-semibold text-slate-700">{hint}</label>
            <textarea id="fb-text" ref={box} className="input min-h-36 resize-y" maxLength={FEEDBACK_MAX} value={text}
              placeholder={dict.supported ? 'Type here, or tap 🎤 Speak and say it.' : 'Type here.'}
              onChange={(e) => setText(e.target.value)} />
            {dict.listening && (
              <p className="mt-1 min-h-5 text-sm text-slate-500 italic" aria-live="polite">{dict.interim ? `“${dict.interim}”` : 'Listening… say your feedback.'}</p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-2">
              {dict.supported && (
                dict.listening ? (
                  <button type="button" className="btn-danger btn-sm" onClick={() => { dict.stop(); box.current?.focus() }} data-testid="fb-stop">
                    <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" aria-hidden /> Stop listening
                  </button>
                ) : (
                  <button type="button" className="btn-secondary btn-sm" onClick={dict.start} data-testid="fb-speak">🎤 Speak</button>
                )
              )}
              <span className="ml-auto text-xs text-slate-400">{text.length}/{FEEDBACK_MAX}</span>
            </div>
            {dict.error && <Notice tone="warn" className="mt-2">{dict.error}</Notice>}

            {canReply && (
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} />
                You can email me back about this
              </label>
            )}
            <p className="mt-2 text-xs text-slate-500">Please don’t include children’s full names or other private details.</p>

            {error && <Notice tone="error" className="mt-2">{error}</Notice>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
              <button type="button" className="btn-primary" disabled={busy || text.trim().length < 2} onClick={() => void send()}>
                {busy ? 'Sending…' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
