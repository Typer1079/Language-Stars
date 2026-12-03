// On-device listening with Moonshine (MIT-licensed models, https://github.com/moonshine-ai/moonshine).
// Each language's model is downloaded once from Moonshine's CDN, kept in the browser's cache, and run
// on this device: the learner's voice never leaves it. Used for the language subjects; Reading and
// Spelling Bee keep the browser's own listening (English works well everywhere).
//
// It needs a cross-origin-isolated page (SharedArrayBuffer for the WebAssembly threads). GitHub Pages
// can't send those headers, so the service worker adds them (src/sw.ts). Until then, or if anything
// here fails, the app quietly uses the browser's listening as before.
//
// The model runs in its own worker: the page stays smooth, and the page's strict security policy
// (no eval) stays as it is; only the worker's code needs what its WebAssembly glue uses.
import type { SttWorkerHost, TranscriptLine } from '@moonshine-ai/moonshine-wasm'
import type { Mode } from './types'
import type { RecognitionLike } from './speech'
import { IS_IOS } from './speech'

export type MoonshineLang = 'es' | 'tl' | 'ja' | 'zh' | 'ko'

interface ModelSpec {
  /** ModelArch: 0 = Tiny, 2 = TinyStreaming. */
  arch: number
  dir: string
  files: string[]
  /** About how big the download is, for the progress note. */
  mb: number
  /** Only the streaming models are MIT; Korean has only the Moonshine Community License model. */
  license: 'MIT' | 'Moonshine Community'
}

const CDN = 'https://download.moonshine.ai/model'
const STREAMING = ['adapter.ort', 'cross_kv.ort', 'decoder_kv.ort', 'encoder.ort', 'frontend.model.ort', 'frontend.weights.ort', 'streaming_config.json', 'tokenizer.bin']

/** The smallest model for each language (fits a phone), from Moonshine's own catalog. */
export const MODELS: Record<MoonshineLang, ModelSpec> = {
  tl: { arch: 2, dir: 'tiny-streaming-tl/quantized_26_08_24', files: STREAMING, mb: 50, license: 'MIT' },
  es: { arch: 2, dir: 'tiny-streaming-es/quantized_26_08_24', files: STREAMING, mb: 50, license: 'MIT' },
  ja: { arch: 2, dir: 'tiny-streaming-ja/quantized_26_08_23', files: STREAMING, mb: 50, license: 'MIT' },
  zh: { arch: 2, dir: 'tiny-streaming-zh/quantized_26_08_24', files: STREAMING, mb: 50, license: 'MIT' },
  ko: { arch: 0, dir: 'tiny-ko/quantized/tiny-ko', files: ['encoder_model.ort', 'decoder_model_merged.ort', 'tokenizer.bin'], mb: 72, license: 'Moonshine Community' },
}

/** Which subjects listen with Moonshine. */
export const MOONSHINE_LANG: Partial<Record<Mode, MoonshineLang>> = { spanish: 'es', tagalog: 'tl', japanese: 'ja', mandarin: 'zh', korean: 'ko' }

export const modelUrls = (lang: MoonshineLang): Record<string, string> =>
  Object.fromEntries(MODELS[lang].files.map((f) => [f, `${CDN}/${MODELS[lang].dir}/${f}`]))

type Lib = typeof import('@moonshine-ai/moonshine-wasm')
type G = { __moonshineLib?: Lib; crossOriginIsolated?: boolean }

let broken: string | null = null
/** Why on-device listening was switched off for this visit (null while it works). */
export const moonshineProblem = () => broken
/** For tests. */
export function resetMoonshine() {
  broken = null
  libP = null
  hostP = null
  loads.clear()
  capture.release()
}

/**
 * Off until Moonshine publishes a web library that can open these models. The published one
 * (@moonshine-ai/moonshine-wasm 0.1.6) only knows the older model files: the Tagalog, Spanish,
 * Japanese and Mandarin streaming models fail with "Invalid argument" as soon as they're opened
 * (seen on iPhone and confirmed in Chrome, Dec 2026), and its catalog has no older Spanish, Mandarin
 * or Tagalog model either. Moonshine's own source already reads the new files, so turning this back
 * on should only need the newer library.
 */
export const WEB_LIBRARY_READY = false

/** True when this device can listen with Moonshine right now. */
export function moonshineAvailable(): boolean {
  if (broken) return false
  const g = globalThis as unknown as G
  if (g.__moonshineLib) return true // tests
  if (!WEB_LIBRARY_READY) return false
  try { if (localStorage.getItem('ls-listen-builtin') === '1') return false } catch { /* storage blocked */ }
  return g.crossOriginIsolated === true && typeof WebAssembly === 'object' && typeof AudioContext !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
}

/** The Moonshine language for this subject, if it should listen with Moonshine here. */
export function moonshineFor(mode: Mode): MoonshineLang | null {
  const l = MOONSHINE_LANG[mode]
  return l && moonshineAvailable() ? l : null
}

let libP: Promise<Lib> | null = null
function loadLib(): Promise<Lib> {
  const fake = (globalThis as unknown as G).__moonshineLib
  if (fake) return Promise.resolve(fake)
  // Served as-is from /moonshine/<version>/ (copied from the npm package at build time), so its worker
  // and WebAssembly threads can find their own files.
  libP ??= (import(/* @vite-ignore */ `${libBase()}index.js`) as Promise<Lib>).catch((e) => {
    libP = null
    throw e
  })
  return libP
}
const libBase = () => new URL(`${import.meta.env.BASE_URL}moonshine/${__MOONSHINE_VERSION__}/`, globalThis.location?.href ?? 'http://localhost/').href

let hostP: Promise<SttWorkerHost> | null = null
function getHost(): Promise<SttWorkerHost> {
  hostP ??= loadLib().then((lib) => {
    const host = new lib.SttWorkerHost(libBase())
    host.onProgress = (id, loaded) => progress.get(id as MoonshineLang)?.forEach((fn) => fn(loaded / 1e6))
    return host
  }).catch((e) => {
    hostP = null
    throw e
  })
  return hostP
}

const loads = new Map<MoonshineLang, Promise<SttWorkerHost>>()
const progress = new Map<MoonshineLang, Set<(mb: number) => void>>()

/** Downloads (first time) or opens (from the cache) a language's model in the listening worker. */
export function loadModel(lang: MoonshineLang, onProgress?: (mb: number) => void): Promise<SttWorkerHost> {
  if (onProgress) {
    const set = progress.get(lang) ?? new Set()
    set.add(onProgress)
    progress.set(lang, set)
  }
  let p = loads.get(lang)
  if (!p) {
    p = getHost().then(async (host) => {
      await host.loadTranscriber({ transcriberId: lang, modelArch: MODELS[lang].arch, source: { kind: 'urls', files: modelUrls(lang) } })
      return host
    })
    p.catch(() => loads.delete(lang))
    p.finally(() => progress.delete(lang)).catch(() => {})
    loads.set(lang, p)
  }
  return p
}

/** True if this language's model is already saved on this device (no download needed). */
export async function modelSaved(lang: MoonshineLang): Promise<boolean> {
  try {
    const cache = await caches.open('moonshine-models-v1')
    const urls = Object.values(modelUrls(lang))
    for (const u of urls) if (!(await cache.match(u))) return false
    return true
  } catch {
    return false
  }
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
    const fake = (globalThis as unknown as { __moonshineMic?: { open(): Promise<void> } }).__moonshineMic
    if (fake) return fake.open() // tests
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
export const feedMoonshineMic = (pcm16k: Float32Array) => capture.sink?.(pcm16k)

/** Turns Moonshine's microphone off (leaving practice, pop-ups). */
export const releaseMoonshineMic = () => capture.release()

// ---- the recognizer --------------------------------------------------------------------------------

interface Line { id: string; text: string; final: boolean }

/**
 * Moonshine dressed as the browser's SpeechRecognition, so the practice engine treats both the same:
 * start / stop sessions, interim and final results, start, audio and end events.
 */
export class MoonshineRecognition implements RecognitionLike {
  readonly kind = 'moonshine' as const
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

  private host: SttWorkerHost | null = null
  private streamId: string | null = null
  private session = 0
  private active = false
  private lines: Line[] = []

  readonly code: MoonshineLang

  constructor(code: MoonshineLang) {
    this.code = code
  }

  start(): void {
    if (this.active) throw new DOMException('already started', 'InvalidStateError')
    this.active = true
    void this.run(++this.session)
  }

  stop(): void { this.end(false) }

  abort(): void { this.end(true) }

  private async run(s: number) {
    try {
      if (!this.host) {
        this.loading = true
        this.onloading?.(0)
        this.host = await loadModel(this.code, (mb) => { if (this.loading) this.onloading?.(mb) })
        this.loading = false
        this.onloading?.(null)
      }
      if (s !== this.session) return
      this.lines = []
      const host = this.host
      const id = `${this.code}-${++streamCount}`
      // The model's stream first, then the microphone: if the model can't run, the microphone was
      // never touched and the browser's listening takes over cleanly.
      await host.createStream(this.code, id, { updateInterval: 0.3 })
      host.setListener(id, {
        onLineStarted: (e) => this.onLine(e.line, s, false),
        onLineTextChanged: (e) => this.onLine(e.line, s, false),
        onLineCompleted: (e) => this.onLine(e.line, s, true),
        onError: (e) => { this.lastError = String(e.error?.message ?? e.error) },
      })
      await host.start(id)
      if (s !== this.session) {
        closeStream(host, id)
        return
      }
      await capture.open()
      if (s !== this.session) {
        closeStream(host, id)
        return
      }
      this.streamId = id
      capture.sink = (pcm) => {
        if (s !== this.session) return
        try {
          host.addAudio(id, pcm, 16000, { transcribe: true })
        } catch (err) {
          this.fail(s, err)
        }
      }
      this.onstart?.()
      this.onaudiostart?.()
    } catch (err) {
      this.loading = false
      this.onloading?.(null)
      this.fail(s, err)
    }
  }

  private fail(s: number, err: unknown) {
    if (s !== this.session || !this.active) return
    const name = (err as { name?: string })?.name ?? ''
    this.lastError = `${name ? `${name}: ` : ''}${(err as Error)?.message ?? String(err)}`.slice(0, 200)
    const code = name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed'
      : name === 'NotReadableError' || name === 'NotFoundError' || name === 'AbortError' ? 'audio-capture'
      : 'moonshine-failed'
    // Anything but the microphone itself: stop using Moonshine for this visit.
    if (code === 'moonshine-failed') broken = this.lastError || 'failed'
    this.end(code === 'moonshine-failed')
    this.onerror?.({ error: code })
  }

  private onLine(line: TranscriptLine, s: number, final: boolean) {
    if (s !== this.session) return
    let i = this.lines.findIndex((l) => l.id === line.id)
    if (i < 0) {
      i = this.lines.push({ id: line.id, text: '', final: false }) - 1
      this.onspeechstart?.()
    }
    const l = this.lines[i]
    l.text = line.text ?? ''
    if (final) l.final = true
    if (!l.text.trim() && !final) return
    this.onresult?.({
      resultIndex: i,
      results: this.lines.map((x) => Object.assign([{ transcript: x.text }], { isFinal: x.final })),
    })
  }

  private end(release: boolean) {
    if (!this.active) return
    this.active = false
    this.session++
    capture.sink = null
    if (this.host && this.streamId) closeStream(this.host, this.streamId)
    this.streamId = null
    if (broken) capture.shutdown()
    else if (release) capture.release()
    else capture.releaseSoon()
    setTimeout(() => this.onend?.(), 0)
  }
}

let streamCount = 0
function closeStream(host: SttWorkerHost, id: string) {
  void host.stop(id).catch(() => {}).then(() => host.closeStream(id)).catch(() => {})
}

export const isMoonshine = (r: RecognitionLike | null | undefined): r is MoonshineRecognition =>
  (r as { kind?: string } | null)?.kind === 'moonshine'
