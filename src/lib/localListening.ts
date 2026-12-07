// On-device listening for the language subjects, with Whisper (OpenAI's speech model, MIT licence) run
// by Transformers.js in a worker (src/lib/whisperWorker.ts). One model covers every language: it is
// downloaded once from Hugging Face (about 80 MB with its runtime), kept in the browser's cache, and the
// learner's voice never leaves the device. Reading and Spelling Bee keep the browser's own listening.
//
// Whisper hears a whole phrase at a time rather than word by word, so this listens for the learner to
// start talking, waits for a short pause (or for Hold to talk to be let go), then writes down what was
// said, usually within a second or two.
//
// If anything here fails, the app quietly uses the browser's listening as before.
import type { Mode } from './types'
import type { RecognitionLike } from './speech'
import { IS_IOS } from './speech'
import type { WhisperReply, WhisperRequest } from './whisperWorker'

/** Whisper's name for each language. */
export const LOCAL_LANG: Partial<Record<Mode, string>> = { spanish: 'spanish', tagalog: 'tagalog', japanese: 'japanese', korean: 'korean', mandarin: 'chinese' }

/** The model: Whisper base (multilingual), 8-bit, about 80 MB with the runtime. Small enough for a phone. */
export const WHISPER_MODEL = 'onnx-community/whisper-base'
export const DOWNLOAD_MB = 80

type Fake = {
  load(onProgress: (mb: number) => void): Promise<void>
  transcribe(audio: Float32Array, language: string): Promise<string>
  /** How well each text fits the last recording (tests; leave out for "can't score"). */
  score?(texts: string[], language: string): Promise<number[]>
}
type G = { __whisperFake?: Fake; __localMic?: { open(): Promise<void> }; crossOriginIsolated?: boolean }
const g = () => globalThis as unknown as G

let broken: string | null = null
/** Why on-device listening was switched off for this visit (null while it works). */
export const localProblem = () => broken

/** True when this device can listen with Whisper. */
export function localAvailable(): boolean {
  if (broken) return false
  if (g().__whisperFake) return true // tests
  try { if (localStorage.getItem('ls-listen-builtin') === '1') return false } catch { /* storage blocked */ }
  return typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && typeof AudioContext !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
}

/** Whisper's language for this subject, if it should listen on the device here. */
export function localFor(mode: Mode): string | null {
  const l = LOCAL_LANG[mode]
  return l && localAvailable() ? l : null
}

/** Whether the model was downloaded before on this device (so it only needs opening). */
export function modelSaved(): boolean {
  try { return localStorage.getItem('ls-whisper-saved') === WHISPER_MODEL } catch { return false }
}

// ---- the worker --------------------------------------------------------------------------------

let worker: Worker | null = null
let ready: Promise<void> | null = null
let nextId = 0
const waiting = new Map<number, { ok: (t: { text: string; scorable: boolean }) => void; fail: (e: Error) => void }>()
const scoring = new Map<number, { ok: (s: number[]) => void; fail: (e: Error) => void }>()
const progress = new Set<(mb: number) => void>()
/** How long the last transcription and the last scoring took, for the problem log. */
export let lastMs = 0
export let lastScoreMs = 0

/** Downloads (first time) or opens the model. */
export function loadModel(onProgress?: (mb: number) => void): Promise<void> {
  if (onProgress) progress.add(onProgress)
  const fake = g().__whisperFake
  if (fake) {
    ready ??= fake.load((mb) => progress.forEach((fn) => fn(mb)))
    return ready
  }
  ready ??= new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./whisperWorker.ts', import.meta.url), { type: 'module' })
    worker = w
    w.onmessage = (e: MessageEvent<WhisperReply>) => {
      const m = e.data
      if (m.type === 'progress') progress.forEach((fn) => fn(m.loaded / 1e6))
      else if (m.type === 'ready') {
        try { localStorage.setItem('ls-whisper-saved', WHISPER_MODEL) } catch { /* storage blocked */ }
        resolve()
      } else if (m.type === 'result') {
        lastMs = m.ms
        waiting.get(m.id)?.ok({ text: m.text, scorable: m.scorable })
        waiting.delete(m.id)
      } else if (m.type === 'scores') {
        lastScoreMs = m.ms
        scoring.get(m.id)?.ok(m.scores)
        scoring.delete(m.id)
      } else if (m.type === 'error') {
        if (m.id === undefined) reject(new Error(m.message))
        else {
          waiting.get(m.id)?.fail(new Error(m.message))
          waiting.delete(m.id)
          scoring.get(m.id)?.fail(new Error(m.message))
          scoring.delete(m.id)
        }
      }
    }
    w.onerror = (e) => reject(new Error(e.message || 'worker failed'))
    const base = new URL(import.meta.env.BASE_URL, location.href).href
    w.postMessage({ type: 'load', model: WHISPER_MODEL, base } satisfies WhisperRequest)
  }).catch((e: unknown) => {
    ready = null
    worker?.terminate()
    worker = null
    throw e
  })
  void ready.finally(() => progress.clear()).catch(() => {})
  return ready
}

/** Writes a phrase down. Its id is kept by the worker for a little while, for scoring answers. */
function transcribe(audio: Float32Array, language: string): Promise<{ text: string; id: number; scorable: boolean }> {
  const id = ++nextId
  const fake = g().__whisperFake
  if (fake) return fake.transcribe(audio, language).then((text) => ({ text, id, scorable: Boolean(fake.score) }))
  if (!worker) return Promise.reject(new Error('not loaded'))
  return new Promise<{ text: string; scorable: boolean }>((ok, fail) => {
    waiting.set(id, { ok, fail })
    worker!.postMessage({ type: 'transcribe', id, audio, language } satisfies WhisperRequest, [audio.buffer])
  }).then((r) => ({ ...r, id }))
}

/**
 * How well each text fits a phrase that was written down (closer to 0 is better; see
 * whisperWorker.ts). Null when it can't be scored any more (or at all).
 */
export function scorePhrase(phrase: number, language: string, texts: string[]): Promise<number[] | null> {
  const fake = g().__whisperFake
  if (fake) return fake.score ? fake.score(texts, language) : Promise.resolve(null)
  if (!worker) return Promise.resolve(null)
  const id = ++nextId
  return new Promise<number[]>((ok, fail) => {
    scoring.set(id, { ok, fail })
    worker!.postMessage({ type: 'score', id, phrase, language, texts } satisfies WhisperRequest)
  }).catch(() => null)
}

/** For tests. */
export function resetLocal() {
  broken = null
  ready = null
  worker?.terminate()
  worker = null
  waiting.clear()
  scoring.clear()
  progress.clear()
  capture.release()
}

/**
 * Whisper sometimes "hears" captions in noise or silence ("[Music]", "(laughs)", "Thank you.").
 * Drop bracketed bits, and a lone thank-you nobody said in a language lesson.
 */
export function cleanTranscript(text: string): string {
  const t = text.replace(/\[[^\]]*\]|\([^)]*\)|♪/g, ' ').replace(/\s+/g, ' ').trim()
  if (/^(thank you( for watching)?|thanks for watching|you)[.!]?$/i.test(t)) return ''
  return t
}

// ---- microphone --------------------------------------------------------------------------------
// One shared microphone, cleaned up by the browser (noise suppression, echo cancellation), turned
// into 16 kHz mono for the model.

type Sink = ((pcm16k: Float32Array) => void) | null

export function resampleTo16k(input: Float32Array, rate: number): Float32Array {
  if (rate === 16000) return input
  const ratio = rate / 16000
  const out = new Float32Array(Math.floor(input.length / ratio))
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio
    const j = Math.floor(x)
    const f = x - j
    out[i] = (input[j] ?? 0) * (1 - f) + (input[j + 1] ?? input[j] ?? 0) * f
  }
  return out
}

const capture = {
  ctx: null as AudioContext | null,
  media: null as MediaStream | null,
  src: null as MediaStreamAudioSourceNode | null,
  node: null as AudioNode | null,
  sink: null as Sink,
  opening: null as Promise<void> | null,
  timer: undefined as ReturnType<typeof setTimeout> | undefined,

  open(): Promise<void> {
    clearTimeout(this.timer)
    const fake = g().__localMic
    if (fake) {
      // Tests: they feed sound in through window.__feedLocal.
      ;(globalThis as unknown as { __feedLocal?: (pcm: Float32Array) => void }).__feedLocal = (pcm) => this.sink?.(pcm)
      return fake.open()
    }
    if (this.media?.getAudioTracks().some((t) => t.readyState === 'live') && this.ctx?.state !== 'closed') {
      return this.ctx?.state === 'suspended' ? this.ctx.resume() : Promise.resolve()
    }
    this.opening ??= this.openNow().finally(() => { this.opening = null })
    return this.opening
  },

  async openNow() {
    const media = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true, channelCount: 1 } })
    this.media = media
    if (!this.ctx || this.ctx.state === 'closed') this.ctx = new AudioContext()
    const ctx = this.ctx
    if (ctx.state === 'suspended') await ctx.resume()
    const rate = ctx.sampleRate
    const feed = (chunk: Float32Array) => this.sink?.(resampleTo16k(chunk, rate))
    this.src = ctx.createMediaStreamSource(media)
    try {
      await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}mic-capture-worklet.js`)
      const node = new AudioWorkletNode(ctx, 'ls-mic-capture')
      node.port.onmessage = (e: MessageEvent<Float32Array>) => feed(e.data)
      this.node = node
    } catch {
      // Older browsers: the (deprecated but universal) script processor.
      const node = ctx.createScriptProcessor(4096, 1, 1)
      node.onaudioprocess = (e) => feed(new Float32Array(e.inputBuffer.getChannelData(0)))
      this.node = node
    }
    this.src.connect(this.node)
    this.node.connect(ctx.destination) // keeps it running; the worklet outputs silence
  },

  /** Microphone off (the browser's mic light goes out). */
  release() {
    clearTimeout(this.timer)
    this.sink = null
    try { this.src?.disconnect() } catch { /* already */ }
    try { this.node?.disconnect() } catch { /* already */ }
    this.media?.getTracks().forEach((t) => t.stop())
    this.media = null
    this.src = null
    this.node = null
  },

  /** Everything off, including the audio engine (when on-device listening gives up). */
  shutdown() {
    this.release()
    const ctx = this.ctx
    this.ctx = null
    void ctx?.close().catch(() => {})
  },

  /**
   * Between turns the microphone stays open briefly so the next word starts instantly. On iPhone and
   * iPad an open microphone makes Iris's voice quiet, so there it goes off right away.
   */
  releaseSoon() {
    clearTimeout(this.timer)
    if (IS_IOS) this.release()
    else this.timer = setTimeout(() => this.release(), 20_000)
  },
}

/** Tests: sound from the (fake) microphone, 16 kHz. */
export const feedLocalMic = (pcm16k: Float32Array) => capture.sink?.(pcm16k)

/** Turns the on-device microphone off (leaving practice, pop-ups). */
export const releaseLocalMic = () => capture.release()

// ---- hearing when someone talks ------------------------------------------------------------------

const RATE = 16000
const rms = (a: Float32Array) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * a[i]
  return Math.sqrt(s / Math.max(1, a.length))
}

/**
 * Finds where someone talks: louder than the room's background noise (which it keeps learning) for a
 * moment, ending after a short pause. Keeps a little sound from just before, so a soft first syllable
 * isn't cut off.
 */
export class SpeechFinder {
  private floor = 0.004
  private pre: Float32Array[] = []
  private seg: Float32Array[] = []
  private voiced = 0
  private quiet = 0
  private len = 0
  /** Everything heard this session (for Hold to talk: whatever was said while holding). */
  private all: Float32Array[] = []
  private allLen = 0
  private loudest = 0
  /**
   * Hold to talk: the learner is the one holding the phone, so the closest (loudest) voice is theirs.
   * Once they've spoken, anything much quieter (people farther away, a TV) doesn't count as speech.
   */
  focus = false
  private peak = 0
  talking = false

  private readonly onStart: () => void
  private readonly onPhrase: (audio: Float32Array) => void
  private readonly opts: { pauseMs: number; maxMs: number; preMs: number }

  constructor(onStart: () => void, onPhrase: (audio: Float32Array) => void, opts = { pauseMs: 750, maxMs: 9000, preMs: 300 }) {
    this.onStart = onStart
    this.onPhrase = onPhrase
    this.opts = opts
  }

  push(chunk: Float32Array) {
    const level = rms(chunk)
    if (this.focus) this.peak = Math.max(this.peak, level)
    const loud = level > Math.max(0.012, this.floor * 3, this.focus ? this.peak * 0.3 : 0)
    if (!loud && !this.talking) this.floor = this.floor * 0.9 + level * 0.1
    this.loudest = Math.max(this.loudest, level / Math.max(this.floor, 1e-4))
    if (this.allLen < RATE * 15) {
      this.all.push(chunk)
      this.allLen += chunk.length
    }
    const ms = (chunk.length / RATE) * 1000
    if (!this.talking) {
      this.pre.push(chunk)
      while (this.pre.length > Math.ceil(this.opts.preMs / ms) + 1) this.pre.shift()
      if (!loud) return
      this.talking = true
      this.seg = [...this.pre]
      this.len = this.seg.reduce((n, c) => n + c.length, 0)
      this.voiced = 0
      this.quiet = 0
      this.onStart()
      return
    }
    this.seg.push(chunk)
    this.len += chunk.length
    if (loud) {
      this.voiced += ms
      this.quiet = 0
    } else this.quiet += ms
    const tooLong = (this.len / RATE) * 1000 >= this.opts.maxMs
    if ((this.quiet >= this.opts.pauseMs && this.voiced >= 150) || tooLong) this.finish()
    else if (this.quiet >= this.opts.pauseMs) this.talking = false // just a click or bump
  }

  /** Forget everything heard so far (Iris started talking: none of it is the learner). */
  reset() {
    this.talking = false
    this.pre = []
    this.seg = []
    this.len = 0
    this.voiced = 0
    this.quiet = 0
    this.all = []
    this.allLen = 0
    this.loudest = 0
    this.peak = 0
  }

  private finish() {
    this.talking = false
    const audio = join(this.seg)
    this.seg = []
    this.len = 0
    this.pre = []
    this.onPhrase(audio)
  }

  /**
   * The session is over (Hold to talk let go, or stopped): a phrase in progress is finished, and if
   * nothing was caught but something louder than the room was heard, the whole session is used.
   * Returns false when there was nothing to hear.
   */
  flush(phrasesSoFar: number): boolean {
    if (this.talking && this.voiced >= 100) {
      this.finish()
      return true
    }
    if (phrasesSoFar === 0 && this.loudest >= 2.5 && this.allLen >= RATE * 0.3) {
      this.onPhrase(join(this.all))
      return true
    }
    return false
  }
}

const join = (parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

// ---- the recognizer --------------------------------------------------------------------------------

/**
 * Whisper dressed as the browser's SpeechRecognition, so the practice engine treats both the same:
 * start / stop sessions, results, start, audio, speech and end events.
 */
export class LocalRecognition implements RecognitionLike {
  readonly kind = 'local' as const
  lang = ''
  continuous = true
  interimResults = true
  maxAlternatives = 1
  onstart: (() => void) | null = null
  onspeechstart: (() => void) | null = null
  onaudiostart: (() => void) | null = null
  onnomatch: (() => void) | null = null
  onresult: RecognitionLike['onresult'] = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  /** Download progress in MB while the model loads (0 at the start), then null. */
  onloading: ((mb: number | null) => void) | null = null
  /** True while the model is downloading or opening. */
  loading = false
  /** What went wrong, for the problem log. */
  lastError = ''
  /** A phrase was heard and Whisper is writing it down (true), or finished with nothing to show (false). */
  onchecking: ((on: boolean) => void) | null = null
  readonly language: string
  /** Iris is talking (or just finished): the microphone's sound is ignored. */
  private muted = false
  private mutedUntil = 0

  private session = 0
  private active = false
  private heard: string[] = []
  private pending = 0
  private finder: SpeechFinder | null = null
  private ending = false

  constructor(language: string) {
    this.language = language
  }

  /**
   * While Iris talks, ignore the microphone (on a computer her voice comes out of the speakers and
   * would be heard as the learner's), and anything that was being heard is dropped. After she stops,
   * a short tail is ignored too.
   */
  /**
   * Hold to talk, pressed: the microphone is already open (kept ready, muted, between holds), so
   * listening starts the instant the button goes down, focused on the closest voice.
   */
  private holdPressed = false
  hold() {
    this.holdPressed = true
    this.finder?.reset()
    if (this.finder) this.finder.focus = true
    this.muted = false
    this.mutedUntil = 0
  }

  mute(on: boolean, tailMs = 500) {
    if (on) {
      this.holdPressed = false
      if (this.finder) this.finder.focus = false
      this.muted = true
      this.finder?.reset()
    } else if (this.muted) {
      this.muted = false
      this.mutedUntil = Date.now() + tailMs
    }
  }

  start(): void {
    if (this.active) throw new DOMException('already started', 'InvalidStateError')
    this.active = true
    this.ending = false
    void this.run(++this.session)
  }

  /** Stop listening; anything already said is still written down before it ends. */
  stop(): void {
    if (!this.active || this.ending) return
    this.ending = true
    capture.sink = null
    const s = this.session
    this.finder?.flush(this.heard.length + this.pending)
    this.finishWhenDone(s)
  }

  abort(): void {
    if (!this.active) return
    this.end(true)
  }

  private finishWhenDone(s: number) {
    if (s !== this.session) return
    if (this.pending > 0) {
      setTimeout(() => this.finishWhenDone(s), 50)
      return
    }
    this.end(false)
  }

  private async run(s: number) {
    try {
      if (this.loading || !(await isReady())) {
        this.loading = true
        this.onloading?.(0)
        await loadModel((mb) => { if (this.loading) this.onloading?.(mb) })
        this.loading = false
        this.onloading?.(null)
      }
      if (s !== this.session || this.ending) return
      await capture.open()
      if (s !== this.session || this.ending) return
      this.heard = []
      this.pending = 0
      this.finder = new SpeechFinder(
        () => { if (s === this.session) this.onspeechstart?.() },
        (audio) => this.write(audio, s),
      )
      // Hold to talk pressed while the microphone was still opening.
      if (!this.muted && this.holdPressed) this.finder.focus = true
      const finder = this.finder
      capture.sink = (pcm) => {
        if (s !== this.session || this.ending) return
        if (this.muted || Date.now() < this.mutedUntil) return
        finder.push(pcm)
      }
      this.onstart?.()
      this.onaudiostart?.()
    } catch (err) {
      this.loading = false
      this.onloading?.(null)
      this.fail(s, err)
    }
  }

  /** Whisper writes down one phrase; it's passed on as a final result. */
  private write(audio: Float32Array, s: number) {
    if (this.muted) return
    this.pending += 1
    this.onchecking?.(true)
    transcribe(audio, this.language).then(({ text: raw, id, scorable }) => {
      // Listening was restarted meanwhile (a new word, Iris talking): this phrase is old news, but
      // don't leave "Checking…" on the screen.
      if (s !== this.session) {
        if (!this.pending) this.onchecking?.(false)
        return
      }
      const text = cleanTranscript(raw)
      if (!text) {
        if (this.pending <= 1) this.onchecking?.(false)
        return
      }
      this.heard.push(text)
      this.onresult?.(Object.assign({
        resultIndex: this.heard.length - 1,
        results: this.heard.map((t) => Object.assign([{ transcript: t }], { isFinal: true })),
      }, { phrase: scorable ? id : null }))
    }, (err: unknown) => {
      this.fail(s, err)
    }).finally(() => { if (s === this.session) this.pending -= 1 })
  }

  private fail(s: number, err: unknown) {
    if (s !== this.session || !this.active) return
    const name = (err as { name?: string })?.name ?? ''
    this.lastError = `${name ? `${name}: ` : ''}${(err as Error)?.message ?? String(err)}`.slice(0, 200)
    const code = name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed'
      : name === 'NotReadableError' || name === 'NotFoundError' || name === 'AbortError' ? 'audio-capture'
      : 'local-failed'
    // Anything but the microphone itself: stop using on-device listening for this visit.
    if (code === 'local-failed') broken = this.lastError || 'failed'
    this.end(code === 'local-failed')
    this.onerror?.({ error: code })
  }

  private end(release: boolean) {
    if (!this.active) return
    this.active = false
    this.ending = false
    this.session++
    // Phrases still being written down belong to the old session: they no longer count as pending.
    this.pending = 0
    capture.sink = null
    this.finder = null
    if (broken) capture.shutdown()
    else if (release) capture.release()
    else capture.releaseSoon()
    setTimeout(() => this.onend?.(), 0)
  }
}

async function isReady(): Promise<boolean> {
  if (!ready) return false
  try {
    await ready
    return true
  } catch {
    return false
  }
}

export const isLocal = (r: RecognitionLike | null | undefined): r is LocalRecognition =>
  (r as { kind?: string } | null)?.kind === 'local'
