/// <reference lib="webworker" />
// Runs Whisper (OpenAI, MIT licence) with Transformers.js (Hugging Face, Apache 2.0) in its own worker,
// so the page stays smooth while it thinks. Used by src/lib/localListening.ts.
//
// Two jobs:
// - transcribe: write down what was said (as Whisper hears it, free text).
// - score: for the same recording, how well each of a few given answers fits it (the expected answer,
//   the other words of the level, and what Whisper wrote). Checking "was it this word?" is far more
//   reliable than hoping the free text is spelled right, especially for short words and children.
//   The recording's encoding is kept from the transcription, so scoring costs only the decoder.
import { env, pipeline, Tensor, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

declare const self: DedicatedWorkerGlobalScope

export type WhisperRequest =
  | { type: 'load'; model: string; base: string }
  | { type: 'transcribe'; id: number; audio: Float32Array; language: string }
  | { type: 'score'; id: number; phrase: number; language: string; texts: string[] }

export type WhisperReply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; threads: number }
  | { type: 'error'; id?: number; message: string }
  | { type: 'result'; id: number; text: string; ms: number; scorable: boolean }
  | { type: 'scores'; id: number; scores: number[]; ms: number }

/** Whisper's language codes. */
const CODES: Record<string, string> = { spanish: 'es', tagalog: 'tl', japanese: 'ja', korean: 'ko', chinese: 'zh', english: 'en' }

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null
const post = (m: WhisperReply) => self.postMessage(m)

/** The last few recordings' encodings, for scoring answers against them. */
const encodings = new Map<number, Tensor>()
const keep = (id: number, enc: Tensor) => {
  encodings.set(id, enc)
  while (encodings.size > 3) encodings.delete(encodings.keys().next().value as number)
}

function load(model: string, base: string) {
  // Models come from Hugging Face and are kept in the browser's cache; the runtime's WebAssembly
  // files come from this site (no other servers).
  env.allowLocalModels = false
  env.useBrowserCache = true
  const wasm = env.backends.onnx.wasm!
  const dir = `${base}ort/${__ORT_VERSION__}/`
  // The plain CPU build (the WebGPU-ready one isn't needed: Whisper runs on the CPU here).
  wasm.wasmPaths = { mjs: `${dir}ort-wasm-simd-threaded.mjs`, wasm: `${dir}ort-wasm-simd-threaded.wasm` }
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1
  wasm.numThreads = threads
  const files = new Map<string, { loaded: number; total: number }>()
  asr ??= (pipeline('automatic-speech-recognition', model, {
    device: 'wasm',
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== 'progress' || !p.file) return
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 })
      let loaded = 0
      let total = 0
      for (const f of files.values()) {
        loaded += f.loaded
        total += f.total
      }
      post({ type: 'progress', loaded, total })
    },
  }) as Promise<AutomaticSpeechRecognitionPipeline>)
  asr.then(() => post({ type: 'ready', threads }), (e: unknown) => {
    asr = null
    post({ type: 'error', message: String((e as Error)?.message ?? e) })
  })
}

type Model = AutomaticSpeechRecognitionPipeline['model'] & {
  sessions: Record<string, { run(feeds: Record<string, unknown>): Promise<Record<string, unknown>> }>
  generation_config: { decoder_start_token_id: number; eos_token_id: number; no_timestamps_token_id: number; lang_to_id: Record<string, number>; task_to_id: Record<string, number> }
}

/** Write down what was said; keep the recording's encoding for scoring. */
async function transcribe(run: AutomaticSpeechRecognitionPipeline, id: number, audio: Float32Array, language: string): Promise<{ text: string; scorable: boolean }> {
  try {
    const model = run.model as Model
    const { input_features } = (await run.processor(audio)) as { input_features: Tensor }
    const out = await model.sessions['model'].run({ input_features: (input_features as unknown as { ort_tensor: unknown }).ort_tensor })
    const enc = new (Tensor as unknown as new (ort: unknown) => Tensor)(out.last_hidden_state)
    const ids = await model.generate({ inputs: input_features, encoder_outputs: enc, language, task: 'transcribe', max_new_tokens: 64 } as Parameters<typeof model.generate>[0])
    const text = run.tokenizer.batch_decode(ids as Tensor, { skip_special_tokens: true })[0] ?? ''
    keep(id, enc)
    return { text, scorable: true }
  } catch {
    // The library changed under us: the plain way still writes it down (without scoring).
    const out = await run(audio, { language, task: 'transcribe' })
    return { text: Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text, scorable: false }
  }
}

/**
 * How well each text fits the recording: the average log-probability of its words (and of it ending
 * there), with the recording's encoding and Whisper's usual start (language, transcribe, no
 * timestamps). Closer to 0 is better; a right answer is usually above -1, a wrong one below -2.
 */
async function score(run: AutomaticSpeechRecognitionPipeline, enc: Tensor, language: string, texts: string[]): Promise<number[]> {
  const model = run.model as Model
  const gc = model.generation_config
  const prompt = [gc.decoder_start_token_id, gc.lang_to_id[`<|${CODES[language] ?? 'en'}|>`], gc.task_to_id['transcribe'], gc.no_timestamps_token_id]
  const seqs = texts.map((t) => [...prompt, ...(run.tokenizer.encode(` ${t.trim()}`, { add_special_tokens: false }) as number[]), gc.eos_token_id])
  const out: number[] = []
  // A few at a time: each one needs its own copy of the encoding.
  for (let at = 0; at < seqs.length; at += 4) {
    const batch = seqs.slice(at, at + 4)
    const B = batch.length
    const L = Math.max(...batch.map((s) => s.length))
    const ids = new BigInt64Array(B * L)
    batch.forEach((s, b) => { for (let i = 0; i < L; i++) ids[b * L + i] = BigInt(s[i] ?? gc.eos_token_id) })
    const one = enc.data as Float32Array
    const tiled = new Float32Array(B * one.length)
    for (let b = 0; b < B; b++) tiled.set(one, b * one.length)
    const res = (await (model as unknown as (x: object) => Promise<{ logits: Tensor }>)({
      encoder_outputs: new Tensor('float32', tiled, [B, ...enc.dims.slice(1)]),
      decoder_input_ids: new Tensor('int64', ids, [B, L]),
    }))
    const data = res.logits.data as Float32Array
    const V = res.logits.dims[2]
    batch.forEach((s, b) => {
      let sum = 0
      for (let p = prompt.length; p < s.length; p++) {
        const off = (b * L + p - 1) * V
        let max = -Infinity
        for (let v = 0; v < V; v++) if (data[off + v] > max) max = data[off + v]
        let z = 0
        for (let v = 0; v < V; v++) z += Math.exp(data[off + v] - max)
        sum += data[off + s[p]] - max - Math.log(z)
      }
      out.push(sum / Math.max(1, s.length - prompt.length))
    })
  }
  return out
}

// One job at a time: the model's sessions shouldn't run two things at once (a phrase can arrive
// while the last one is still being scored).
let queue: Promise<void> = Promise.resolve()

self.onmessage = (e: MessageEvent<WhisperRequest>) => {
  const m = e.data
  if (m.type === 'load') {
    load(m.model, m.base)
    return
  }
  queue = queue.then(() => handle(m))
}

async function handle(m: Exclude<WhisperRequest, { type: 'load' }>) {
  try {
    if (!asr) throw new Error('not loaded')
    const run = await asr
    const t0 = performance.now()
    if (m.type === 'transcribe') {
      const { text, scorable } = await transcribe(run, m.id, m.audio, m.language)
      post({ type: 'result', id: m.id, text: text.trim(), ms: Math.round(performance.now() - t0), scorable })
    } else {
      const enc = encodings.get(m.phrase)
      if (!enc) throw new Error('recording no longer kept')
      const scores = await score(run, enc, m.language, m.texts)
      post({ type: 'scores', id: m.id, scores, ms: Math.round(performance.now() - t0) })
    }
  } catch (err) {
    post({ type: 'error', id: m.id, message: String((err as Error)?.message ?? err) })
  }
}
