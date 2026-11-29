import { useCallback, useEffect, useRef, useState } from 'react'
import { createRecognition, IS_IOS, recognitionSupported, type RecognitionLike } from './speech'

/**
 * Speak-to-type for free text (feedback). Finished phrases are handed to `onText`; the phrase still
 * being heard is in `interim`. The browser's own speech service does the listening; nothing is recorded.
 */
export function useDictation(onText: (text: string) => void, lang = 'en-US') {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<RecognitionLike | null>(null)
  const want = useRef(false)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const textCb = useRef(onText)
  useEffect(() => { textCb.current = onText }, [onText])
  const supported = typeof window !== 'undefined' && recognitionSupported()

  const stop = useCallback(() => {
    want.current = false
    clearTimeout(stopTimer.current)
    setListening(false)
    setInterim('')
    try { rec.current?.stop() } catch { /* not running */ }
  }, [])

  const start = useCallback(() => {
    if (!supported) return
    setError('')
    const r = rec.current ?? createRecognition()
    if (!r) return
    rec.current = r
    wire(r, lang, {
      onFinal: (t) => textCb.current(t),
      onInterim: setInterim,
      onError: (code) => {
        if (code === 'no-speech' || code === 'aborted') return
        want.current = false
        setListening(false)
        setInterim('')
        setError(code === 'not-allowed' || code === 'service-not-allowed'
          ? IS_IOS ? 'The microphone is off. Turn on Dictation (Settings → General → Keyboard) and allow the microphone, or tap the 🎤 on your keyboard.'
                   : 'The microphone is blocked for this site. Allow it in the browser’s address bar, or type instead.'
          : 'Couldn’t hear that. Tap Speak to try again, or type instead.')
      },
      onEnd: () => {
        setInterim('')
        // Phones end each phrase on their own: keep going until Stop is tapped.
        if (want.current) setTimeout(() => { if (want.current) try { r.start() } catch { /* already started */ } }, 150)
        else setListening(false)
      },
    })
    want.current = true
    setListening(true)
    try { r.start() } catch { /* already started */ }
    // A long ramble or a forgotten mic: stop after 3 minutes.
    clearTimeout(stopTimer.current)
    stopTimer.current = setTimeout(stop, 180_000)
  }, [lang, stop, supported])

  useEffect(() => () => {
    want.current = false
    clearTimeout(stopTimer.current)
    try { rec.current?.abort() } catch { /* not running */ }
  }, [])

  return { supported, listening, interim, error, start, stop }
}

/** Sets up a recognizer for free dictation and hands finished phrases, the live phrase, errors and ends to `h`. */
function wire(r: RecognitionLike, lang: string, h: { onFinal: (t: string) => void; onInterim: (t: string) => void; onError: (code: string) => void; onEnd: () => void }) {
  r.lang = lang
  r.maxAlternatives = 1
  r.continuous = !IS_IOS
  r.interimResults = true
  let done = 0 // results already handed over in this session
  r.onstart = () => { done = 0 }
  r.onspeechstart = null
  r.onresult = (e) => {
    let live = ''
    for (let i = Math.max(e.resultIndex, done); i < e.results.length; i++) {
      const res = e.results[i]
      const t = res[0]?.transcript ?? ''
      if (res.isFinal) {
        if (t.trim()) h.onFinal(t.trim())
        done = i + 1
      } else live += t
    }
    h.onInterim(live.trim())
  }
  r.onerror = (e) => h.onError(e.error)
  r.onend = h.onEnd
}
