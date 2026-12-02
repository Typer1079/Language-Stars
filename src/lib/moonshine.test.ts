import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { feedMoonshineMic, isMoonshine, modelUrls, MOONSHINE_LANG, moonshineAvailable, moonshineFor, moonshineProblem, MoonshineRecognition, resampleTo16k, resetMoonshine } from './moonshine'
import { SUBJECTS } from './subjects'

type Listener = { onLineStarted?(e: unknown): void; onLineTextChanged?(e: unknown): void; onLineCompleted?(e: unknown): void }

/** A pretend Moonshine library (its listening worker): the test says what the model "hears". */
function fakeLib(opts: { fail?: boolean } = {}) {
  const state = { listener: null as Listener | null, audio: 0, files: {} as Record<string, string>, arch: -1, streams: 0, closed: 0, base: '' }
  class SttWorkerHost {
    onProgress?: (id: string, loaded: number) => void
    constructor(base: string) { state.base = base }
    async loadTranscriber(c: { transcriberId: string; modelArch: number; source: { files: Record<string, string> } }) {
      if (opts.fail) throw new Error('model load failed')
      state.files = c.source.files
      state.arch = c.modelArch
      this.onProgress?.(c.transcriberId, 12e6)
    }
    async createStream() { state.streams += 1 }
    setListener(_id: string, l: Listener) { state.listener = l }
    async start() {}
    addAudio() { state.audio += 1 }
    async stop() {}
    async closeStream() { state.closed += 1 }
  }
  const g = globalThis as unknown as Record<string, unknown>
  g.__moonshineLib = { SttWorkerHost }
  g.__moonshineMic = { open: async () => {} }
  const line = (id: string, text: string, done = false) => {
    const l = { line: { id, text } }
    if (done) state.listener?.onLineCompleted?.(l)
    else state.listener?.onLineTextChanged?.(l)
  }
  return { state, line }
}

const tick = () => new Promise((r) => setTimeout(r, 5))

beforeEach(() => resetMoonshine())
afterEach(() => {
  const g = globalThis as unknown as Record<string, unknown>
  delete g.__moonshineLib
  delete g.__moonshineMic
})

describe('on-device listening (Moonshine)', () => {
  it('covers every language subject, and only those', () => {
    const langs = SUBJECTS.filter((s) => s.language).map((s) => s.id).sort()
    expect(Object.keys(MOONSHINE_LANG).sort()).toEqual(langs)
    expect(moonshineFor('reading')).toBeNull()
  })

  it('is off where the page is not cross-origin isolated', () => {
    expect(moonshineAvailable()).toBe(false)
    expect(moonshineFor('tagalog')).toBeNull()
  })

  it('downloads the MIT streaming Tagalog model from Moonshine', () => {
    expect(modelUrls('tl')['encoder.ort']).toBe('https://download.moonshine.ai/model/tiny-streaming-tl/quantized_26_08_24/encoder.ort')
    expect(Object.keys(modelUrls('ko'))).toEqual(['encoder_model.ort', 'decoder_model_merged.ort', 'tokenizer.bin'])
  })

  it('acts like the browser recognizer: start, results as they come, final lines, stop', async () => {
    const { state, line } = fakeLib()
    expect(moonshineFor('tagalog')).toBe('tl')
    const r = new MoonshineRecognition('tl')
    expect(isMoonshine(r)).toBe(true)
    const events: string[] = []
    const loading: (number | null)[] = []
    let last: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> } | null = null
    r.onloading = (mb) => loading.push(mb)
    r.onstart = () => events.push('start')
    r.onaudiostart = () => events.push('audio')
    r.onspeechstart = () => events.push('speech')
    r.onresult = (e) => { last = e; events.push('result') }
    r.onend = () => events.push('end')
    r.start()
    expect(r.loading).toBe(true)
    await tick()
    expect(loading).toEqual([0, 12, null])
    expect(state.arch).toBe(2)
    expect(state.files['encoder.ort']).toContain('tiny-streaming-tl')
    expect(state.base).toMatch(/\/moonshine\/[\d.]+\/$/)
    expect(events).toEqual(['start', 'audio'])
    feedMoonshineMic(new Float32Array(1600))
    expect(state.audio).toBe(1)
    line('a', 'sala')
    line('a', 'salamat')
    line('a', 'salamat', true)
    expect(events.filter((e) => e === 'speech')).toHaveLength(1)
    expect(last!.results[0][0].transcript).toBe('salamat')
    expect(last!.results[0].isFinal).toBe(true)
    line('b', 'po')
    expect(last!.resultIndex).toBe(1)
    expect(last!.results).toHaveLength(2)
    r.stop()
    await tick()
    expect(events.at(-1)).toBe('end')
    expect(state.closed).toBe(1)
    // A new session starts clean, without downloading again.
    r.start()
    await tick()
    line('c', 'oo')
    expect(last!.results).toHaveLength(1)
    expect(state.streams).toBe(2)
    r.abort()
  })

  it('ignores anything heard after it was stopped', async () => {
    const { line } = fakeLib()
    const r = new MoonshineRecognition('es')
    const heard: string[] = []
    r.onresult = (e) => heard.push(e.results[0][0].transcript)
    r.start()
    await tick()
    r.stop()
    line('x', 'hola')
    expect(heard).toEqual([])
  })

  it('when the model won’t load, says so once and steps aside for this visit', async () => {
    fakeLib({ fail: true })
    const r = new MoonshineRecognition('tl')
    const onerror = vi.fn()
    const onend = vi.fn()
    r.onerror = onerror
    r.onend = onend
    r.start()
    await tick()
    expect(onerror).toHaveBeenCalledWith({ error: 'moonshine-failed' })
    expect(onend).toHaveBeenCalledTimes(1)
    expect(r.lastError).toContain('model load failed')
    expect(moonshineProblem()).toContain('model load failed')
    expect(moonshineFor('tagalog')).toBeNull()
  })

  it('turns 48 kHz microphone sound into 16 kHz', () => {
    const out = resampleTo16k(new Float32Array(4800).fill(0.5), 48000)
    expect(out.length).toBe(1600)
    expect(out[10]).toBeCloseTo(0.5)
    const same = new Float32Array(10)
    expect(resampleTo16k(same, 16000)).toBe(same)
  })
})
