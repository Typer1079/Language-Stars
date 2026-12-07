// Browser speech: recognition (the learner's voice) and synthesis (the coach's voice).
// Audio is handled by the browser's own speech service; this app never records or uploads it.
import { local } from './storage'

/**
 * Who says the words in a language: Iris herself (the default: one familiar voice, as loud as the
 * rest of what she says), or the device's voice for that language (a truer accent, but a different
 * voice, and often quicker or quieter).
 */
export type LanguageVoice = 'iris' | 'native'
export const languageVoice = (): LanguageVoice => (local.get('language-voice') === 'native' ? 'native' : 'iris')
export const setLanguageVoice = (v: LanguageVoice) => local.set('language-voice', v)

export interface VoiceSegment {
  text: string
  /** BCP-47 voice language: en-US, es-ES, fr-FR, ja-JP … */
  lang: string
  /** Slower or faster than normal for this part only (spelling words are said slowly). */
  rate?: number
}

interface RecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onspeechstart: (() => void) | null
  onaudiostart?: (() => void) | null
  onnomatch?: (() => void) | null
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  /** Newer Chrome/Edge accept a microphone track, so the app can hand it a noise-suppressed one. */
  start(track?: MediaStreamTrack): void
  stop(): void
  abort(): void
  /** On-device listening only: still downloading or opening its model (src/lib/localListening.ts). */
  loading?: boolean
}

type RecognitionCtor = new () => RecognitionLike

/** iPhone / iPad (including iPads that report as a Mac). */
export const IS_IOS =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

export function recognitionSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition)
}

export function createRecognition(): RecognitionLike | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Ctor) return null
  const r = new Ctor()
  // iPhone/iPad Safari is unreliable in continuous mode (it can stop returning results after the
  // first one), so there each utterance is its own short session and the app restarts it.
  r.continuous = !IS_IOS
  r.interimResults = true
  // Ask for several guesses: short words like "sun" often come back as "son" first.
  r.maxAlternatives = 5
  return r
}

export type { RecognitionLike }

// ---- noise-filtered microphone -------------------------------------------------------------
// Browsers can clean up the microphone (noise suppression, echo cancellation, steady volume)
// before speech recognition hears it. Newer Chrome and Edge let the app pass that cleaned-up
// track to the recognizer. iPhones/iPads use Apple's dictation, which filters noise on its own.

let cleanTrack: MediaStreamTrack | null = null
let pending: Promise<MediaStreamTrack | null> | null = null

/** True where the recognizer can take a microphone track (unprefixed SpeechRecognition, not iOS). */
const NO_FILTER_KEY = 'language-stars.mic-filter-off'
/** The noise-filtered microphone brought back no words on this device before: don't use it. */
export function filteredMicOk(): boolean {
  try { return localStorage.getItem(NO_FILTER_KEY) !== '1' } catch { return true }
}
export function noFilteredMic() {
  try { localStorage.setItem(NO_FILTER_KEY, '1') } catch { /* private mode */ }
}

export function canFilterNoise(): boolean {
  return !IS_IOS && typeof window !== 'undefined' && 'SpeechRecognition' in window && Boolean(navigator.mediaDevices?.getUserMedia)
}

/** A noise-suppressed microphone track, or null if the browser can't provide one. */
export function getCleanMicTrack(): Promise<MediaStreamTrack | null> {
  if (cleanTrack && cleanTrack.readyState === 'live') return Promise.resolve(cleanTrack)
  if (pending) return pending
  pending = navigator.mediaDevices
    .getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true, channelCount: 1 } })
    .then((stream) => {
      cleanTrack = stream.getAudioTracks()[0] ?? null
      return cleanTrack
    })
    .catch(() => null)
    .finally(() => { pending = null })
  return pending
}

/** Turns the filtered microphone off (leaving the screen, pop-ups, sign-out). */
export function releaseCleanMic() {
  try { cleanTrack?.stop() } catch { /* already stopped */ }
  cleanTrack = null
}

// Iris's voice: the most natural-sounding female voice the device has.
// Apple's "Premium"/"Enhanced" voices, Google's and Microsoft's "Natural" voices sound far less robotic.
const PREFERRED: Record<string, string[]> = {
  en: ['ava (premium)', 'zoe (premium)', 'ava (enhanced)', 'zoe (enhanced)', 'samantha (enhanced)', 'allison (enhanced)', 'susan (enhanced)',
    'microsoft ava online', 'microsoft aria online', 'microsoft jenny online', 'google us english', 'ava', 'samantha', 'allison', 'karen', 'moira', 'tessa', 'serena'],
  es: ['paulina (premium)', 'marisol (premium)', 'paulina (enhanced)', 'mónica (enhanced)', 'monica (enhanced)', 'microsoft elvira online', 'microsoft dalia online',
    'google español de estados unidos', 'google español', 'paulina', 'mónica', 'monica', 'marisol', 'angelica'],
}
// Novelty and robotic system voices to avoid.
const AVOID = /albert|bad news|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|grandpa|grandma|rocko|eddy|flo|reed|sandy|shelley/i

function voiceScore(v: SpeechSynthesisVoice, lang: string): number {
  const name = v.name.toLowerCase()
  const vl = (v.lang || '').toLowerCase().replace('_', '-')
  const base = lang.split('-')[0].toLowerCase()
  if (!vl.startsWith(base) || AVOID.test(name)) return -1
  let score = vl === lang.toLowerCase() ? 20 : 10
  const rank = (PREFERRED[base] ?? []).findIndex((p) => name.includes(p))
  if (rank >= 0) score += 100 - rank * 3
  if (/premium|enhanced|natural|neural/.test(name)) score += 40
  return score
}

const voiceCache: Record<string, SpeechSynthesisVoice | null> = {}

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null
  if (voiceCache[lang] !== undefined) return voiceCache[lang]
  const voices = window.speechSynthesis.getVoices()
  let best: SpeechSynthesisVoice | null = null
  let bestScore = -1
  for (const v of voices) {
    const sc = voiceScore(v, lang)
    if (sc > bestScore) { best = v; bestScore = sc }
  }
  if (voices.length) voiceCache[lang] = best
  return best
}

/**
 * True when the device has a voice for this language (fil and tl both mean Tagalog). Unknown
 * (voices not loaded yet) counts as yes, so Iris tries the language voice first.
 */
export function hasVoice(lang: string): boolean {
  if (!('speechSynthesis' in window)) return false
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return true
  const base = lang.split('-')[0].toLowerCase()
  const alt = base === 'fil' ? 'tl' : base === 'tl' ? 'fil' : base
  return voices.some((v) => { const b = (v.lang || '').toLowerCase().split(/[-_]/)[0]; return b === base || b === alt })
}

/** The voice Iris uses on this device (for the Account screen). */
export function irisVoiceName(): string {
  return pickVoice('en-US')?.name ?? 'device default'
}

export function primeVoices() {
  try {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.getVoices()
    window.speechSynthesis.onvoiceschanged = () => {
      for (const k of Object.keys(voiceCache)) delete voiceCache[k]
      window.speechSynthesis.getVoices()
    }
  } catch {
    // ignore
  }
}

/**
 * Call from inside a tap: lets Iris talk later even if the tap was a while ago. Safari only allows
 * speech that began in a tap; a silent utterance now "unlocks" it for the rest of the visit.
 */
export function unlockSpeech() {
  try {
    if (!('speechSynthesis' in window)) return
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    window.speechSynthesis.speak(u)
  } catch {
    // ignore
  }
}

/**
 * Words voices say wrong, spelled the way they sound in US English (only what Iris says; the screen
 * keeps the real spelling). "Reading" can come out as the English town ("Redding"), and "read" in
 * "Let's read" as the past tense ("red").
 */
const SAY_IT_RIGHT: [RegExp, string][] = [
  [/\breading\b/gi, 'reeding'],
  [/\b(let'?s|let’s) read\b/gi, "$1 reed"],
  [/(^|[.!?]\s+)Read (the|it|this|out)\b/g, '$1Reed $2'],
]
export function sayItRight(text: string): string {
  return SAY_IT_RIGHT.reduce((t, [re, to]) => t.replace(re, to), text)
}

/** How long a line can take before Iris is assumed done (a voice that never says "finished"). */
export function speechLimitMs(text: string, rate: number): number {
  return 4000 + (text.length * 120) / Math.max(0.5, rate)
}

export function cancelSpeech() {
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  } catch {
    // ignore
  }
}

/**
 * Speaks the segments in order (English and Spanish voices mixed), then calls done.
 * Returns a cancel function. done is called at most once, including on cancel.
 */
/** speed: 1 = normal coach pace; above 1 = brisker voice for adults and confident learners. */
export function speakSegments(segments: VoiceSegment[], done: () => void, speed = 1): () => void {
  let finished = false
  let cancelled = false
  const finish = () => {
    if (finished) return
    finished = true
    done()
  }
  if (!('speechSynthesis' in window) || segments.length === 0) {
    setTimeout(finish, 0)
    return () => {}
  }
  cancelSpeech()
  let i = 0
  const next = () => {
    if (cancelled) return
    if (i >= segments.length) return finish()
    const seg = segments[i++]
    const text = seg.lang.startsWith('en') ? sayItRight(seg.text.trim()) : seg.text.trim()
    if (!text) return next()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = seg.lang
    const voice = pickVoice(seg.lang)
    if (voice) u.voice = voice
    // A touch brighter and closer to a normal speaking pace sounds warmer than slow and flat.
    u.rate = seg.rate ?? (seg.lang.startsWith('en') ? 1.0 : 0.9) * speed
    u.pitch = 1.1
    u.volume = 1
    // Each line moves on once: when it ends, fails, never starts (a browser that blocks speech
    // without a recent tap says nothing at all), or runs far past how long it should take.
    // A voice still loading (Chrome's online voices can take a few seconds) is "pending": wait for
    // it. Moving on early let Iris start talking over the microphone a moment later.
    let moved = false
    let started = false
    const timers: ReturnType<typeof setTimeout>[] = []
    const move = (stop = false) => {
      if (moved) return
      moved = true
      timers.forEach(clearTimeout)
      // Given up on this line: make sure it can't start late, on top of listening.
      if (stop) cancelSpeech()
      next()
    }
    const synth = window.speechSynthesis
    u.onstart = () => { started = true }
    u.onend = () => move()
    u.onerror = () => move()
    synth.speak(u)
    timers.push(setTimeout(() => {
      if (!started && !synth.speaking && !synth.pending) move(true)
    }, 2500))
    timers.push(setTimeout(() => { if (!started) move(true) }, 8000))
    timers.push(setTimeout(() => move(true), speechLimitMs(text, u.rate)))
  }
  next()
  return () => {
    cancelled = true
    cancelSpeech()
  }
}
