/// <reference lib="webworker" />
// Runs Whisper (OpenAI, MIT licence) with Transformers.js (Hugging Face, Apache 2.0) in its own worker,
// so the page stays smooth while it thinks. Used by src/lib/localListening.ts.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

declare const self: DedicatedWorkerGlobalScope

export type WhisperRequest =
  | { type: 'load'; model: string; base: string }
  | { type: 'transcribe'; id: number; audio: Float32Array; language: string }

export type WhisperReply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; threads: number }
  | { type: 'error'; id?: number; message: string }
  | { type: 'result'; id: number; text: string; ms: number }

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null
const post = (m: WhisperReply) => self.postMessage(m)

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

self.onmessage = async (e: MessageEvent<WhisperRequest>) => {
  const m = e.data
  if (m.type === 'load') {
    load(m.model, m.base)
    return
  }
  try {
    if (!asr) throw new Error('not loaded')
    const run = await asr
    const t0 = performance.now()
    const out = await run(m.audio, { language: m.language, task: 'transcribe' })
    const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text
    post({ type: 'result', id: m.id, text: text.trim(), ms: Math.round(performance.now() - t0) })
  } catch (err) {
    post({ type: 'error', id: m.id, message: String((err as Error)?.message ?? err) })
  }
}
