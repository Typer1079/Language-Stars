import { useState } from 'react'
import { Notice } from './ui/Notice'

type Where = 'ios-app' | 'ios-safari' | 'ios-other' | 'android-app' | 'android' | 'mac-safari' | 'desktop'

function where(): Where {
  const ua = navigator.userAgent
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios) return standalone ? 'ios-app' : /CriOS|FxiOS|EdgiOS/.test(ua) ? 'ios-other' : 'ios-safari'
  if (/Android/.test(ua)) return standalone ? 'android-app' : 'android'
  if (/Safari\//.test(ua) && /Macintosh/.test(ua) && !/Chrome\//.test(ua)) return 'mac-safari'
  return 'desktop'
}

const STEPS: Record<Where, string[]> = {
  'ios-safari': [
    'Tap the “aA” (or the page menu) at the left of the address bar.',
    'Tap “Website Settings”, then set Microphone to “Allow”.',
    'Tap “Reload page” below.',
  ],
  'ios-app': [
    'Close Language Stars completely (swipe up from the bottom and flick it away), then open it again. It will ask for the microphone again: tap “Allow”.',
    'If it doesn’t ask: open the Settings app → Apps → Safari → Microphone, and choose “Ask” or “Allow”. Then reopen Language Stars.',
  ],
  'ios-other': [
    'Open the Settings app → Apps → your browser (for example Chrome) → turn Microphone on.',
    'Come back and tap “Reload page” below.',
  ],
  android: [
    'Tap the icon at the left of the address bar (it looks like sliders or a lock).',
    'Tap “Permissions” → Microphone → “Allow”.',
    'Tap “Reload page” below.',
  ],
  'android-app': [
    'Long-press the Language Stars icon on your home screen → App info → Permissions → Microphone → “Allow”.',
    'Reopen Language Stars.',
  ],
  'mac-safari': [
    'In the menu bar choose Safari → Settings for this website (or Settings → Websites → Microphone).',
    'Set Microphone to “Allow”, then tap “Reload page” below.',
  ],
  desktop: [
    'Click the icon at the left of the address bar (a lock or sliders).',
    'Set Microphone to “Allow”.',
    'Click “Reload page” below.',
  ],
}

export type MicHelpReason = 'blocked' | 'dictation' | 'busy' | 'nostart' | 'quiet' | 'noisy'

const IOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Tips for microphone trouble that isn't a blocked permission. */
function troubleTips(reason: 'busy' | 'nostart' | 'quiet' | 'noisy', w: Where, language?: string): { title: string; intro: string; steps: string[] } {
  const ios = IOS()
  const englishNote = language && ios ? `On iPhone, Safari hears ${language} through English, so say each word slowly and clearly, and use 🗣️ “I said it” if it still misses you.` : null
  switch (reason) {
    case 'busy':
      return {
        title: 'The microphone is busy',
        intro: 'Another app is using it, or the phone took it away.',
        steps: [
          'End any call or video chat, and close apps that record (Voice Memos, video, games with voice chat).',
          w === 'ios-app' ? 'Close Language Stars (swipe it away) and open it again, or open it in Safari instead.' : 'Then tap “Ask for the microphone again” below.',
        ],
      }
    case 'nostart':
      return {
        title: 'The microphone didn’t turn on',
        intro: 'Let’s get it going.',
        steps: [
          ...(ios ? ['Check Dictation is on: Settings app → General → Keyboard → Enable Dictation.', 'Check the microphone is allowed: Settings app → Apps → Safari → Microphone → Allow.'] : ['Check the microphone is allowed for this site (the icon at the left of the address bar).']),
          'Tap “Ask for the microphone again” below, then tap 🎤 Listen.',
        ],
      }
    case 'quiet':
      return {
        title: 'Iris can’t hear you',
        intro: 'The microphone is on, but nothing is coming through.',
        steps: [
          'Hold the device about a forearm’s length away, and make sure a case, hand or sticker isn’t covering the microphone.',
          'Speak a little louder, one word at a time.',
          ...(englishNote ? [englishNote] : []),
          ...(w === 'ios-app' ? ['On iPhone, the Home Screen app sometimes stops hearing after Iris talks. Turn on Hold to talk (it starts the microphone fresh each time you hold), or open Language Stars in Safari instead.'] : []),
          'Still nothing? Tap “Ask for the microphone again”.',
        ],
      }
    default:
      return {
        title: 'It’s noisy here',
        intro: 'Iris is hearing other voices or sounds.',
        steps: [
          'Turn down the TV or music, or move somewhere quieter.',
          'Hold the device close and let one person talk at a time.',
          'Turn on Hold to talk: Iris then only listens while you hold the 🎤 button.',
          ...(englishNote ? [englishNote] : []),
        ],
      }
  }
}

/**
 * Microphone help. Blocked: the browser won't ask a second time on its own, so this asks again and
 * explains how to switch it on. Busy / won't start / can't hear / noisy: what to change, with
 * "Ask for the microphone again" and (noisy) "Turn on Hold to talk".
 */
export function MicHelp({ reason, onGranted, onClose, onHoldToTalk, language }: {
  reason: MicHelpReason
  onGranted: () => void
  onClose: () => void
  /** Offered for noisy rooms. */
  onHoldToTalk?: () => void
  /** The language being practiced (for iPhone tips). */
  language?: string
}) {
  const [status, setStatus] = useState<'idle' | 'asking' | 'still'>('idle')
  const w = where()

  async function askAgain() {
    setStatus('asking')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      stream.getTracks().forEach((t) => t.stop())
      onGranted()
    } catch {
      setStatus('still')
    }
  }

  const tips = reason === 'blocked' || reason === 'dictation' ? null : troubleTips(reason, w, language)
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true" aria-labelledby="mic-help-title">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
        <div className="text-4xl">{reason === 'noisy' ? '🔊' : '🎤'}</div>
        <h2 id="mic-help-title" className="mt-1 font-kids text-2xl font-bold">{tips ? tips.title : reason === 'dictation' ? 'Turn on Dictation' : 'Turn on the microphone'}</h2>
        {tips ? (
          <>
            <p className="mt-1 text-sm text-slate-600">{tips.intro}</p>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
              {tips.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </>
        ) : reason === 'dictation' ? (
          <p className="mt-1 text-sm text-slate-600">On iPhone and iPad, listening uses Apple’s Dictation. Open the Settings app → General → Keyboard → turn on <b>Enable Dictation</b>, then reopen Language Stars.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600">Language Stars needs the microphone to hear you. It looks like it was turned off (maybe “Don’t Allow” was tapped). Nothing is recorded or saved.</p>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
              {STEPS[w].map((s) => <li key={s}>{s}</li>)}
            </ol>
          </>
        )}
        {status === 'still' && <Notice tone="warn" className="mt-3">{tips ? 'The browser still won’t give the microphone. Follow the steps above, then reload.' : 'Still blocked. Follow the steps above, then reload.'}</Notice>}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {(reason === 'noisy' || reason === 'quiet') && onHoldToTalk && <button type="button" className="btn-primary sm:col-span-2" onClick={onHoldToTalk}>🗣️ Turn on Hold to talk</button>}
          <button type="button" className={(reason === 'noisy' || reason === 'quiet') && onHoldToTalk ? 'btn-secondary' : 'btn-primary'} disabled={status === 'asking'} onClick={askAgain}>
            {status === 'asking' ? 'Asking…' : tips ? '🎤 Ask for the microphone again' : 'Ask again'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>Reload page</button>
        </div>
        <button type="button" className="link mt-3 w-full text-sm" onClick={onClose}>{tips ? 'Got it' : 'Not now'}</button>
      </div>
    </div>
  )
}
