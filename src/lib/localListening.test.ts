import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanTranscript, feedLocalMic, isLocal, LOCAL_LANG, localAvailable, localFor, localProblem, LocalRecognition, resampleTo16k, resetLocal, SpeechFinder } from './localListening'
import { SUBJECTS } from './subjects'

const chunk = (level: number, ms = 100) => new Float32Array((16000 * ms) / 1000).fill(level)
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms))

/** A pretend Whisper: the test decides what it writes down. */
function fakeWhisper(opts: { fail?: boolean; text?: string; delay?: number } = {}) {
  const state = { calls: [] as { seconds: number; language: string }[] }
  const g = globalThis as unknown as Record<string, unknown>
  g.__whisperFake = {
    load: async (onProgress: (mb: number) => void) => {
      if (opts.fail) throw new Error('no model')
      onProgress(12)
    },
    transcribe: async (audio: Float32Array, language: string) => {
      state.calls.push({ seconds: audio.length / 16000, language })
      if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay))
      return opts.text ?? 'salamat'
    },
  }
  g.__localMic = { open: async () => {} }
  return state
}

beforeEach(() => resetLocal())
afterEach(() => {
  const g = globalThis as unknown as Record<string, unknown>
  delete g.__whisperFake
  delete g.__localMic
})

describe('finding speech in the microphone sound', () => {
  it('hears a phrase from when the voice starts until a short pause, with a little sound from before', () => {
    const phrases: Float32Array[] = []
    let starts = 0
    const f = new SpeechFinder(() => { starts += 1 }, (a) => phrases.push(a))
    for (let i = 0; i < 10; i++) f.push(chunk(0.002)) // the room
    for (let i = 0; i < 8; i++) f.push(chunk(0.1)) // talking, 0.8 s
    expect(starts).toBe(1)
    for (let i = 0; i < 8; i++) f.push(chunk(0.002)) // pause
    expect(phrases).toHaveLength(1)
    // 0.3 s before + 0.8 s talking + the pause
    expect(phrases[0].length / 16000).toBeCloseTo(0.3 + 0.8 + 0.8, 1)
  })

  it('Hold to talk: once the closest voice has spoken, a much quieter voice farther away doesn’t count', () => {
    const phrases: Float32Array[] = []
    const f = new SpeechFinder(() => {}, (a) => phrases.push(a))
    f.focus = true
    for (let i = 0; i < 5; i++) f.push(chunk(0.002))
    for (let i = 0; i < 8; i++) f.push(chunk(0.2)) // the learner, close
    for (let i = 0; i < 8; i++) f.push(chunk(0.002))
    expect(phrases).toHaveLength(1)
    for (let i = 0; i < 8; i++) f.push(chunk(0.04)) // someone across the room
    for (let i = 0; i < 8; i++) f.push(chunk(0.002))
    expect(phrases).toHaveLength(1)
    // Without focus, the same quieter voice is a phrase.
    const g: Float32Array[] = []
    const h = new SpeechFinder(() => {}, (a) => g.push(a))
    for (let i = 0; i < 5; i++) h.push(chunk(0.002))
    for (let i = 0; i < 8; i++) h.push(chunk(0.04))
    for (let i = 0; i < 8; i++) h.push(chunk(0.002))
    expect(g).toHaveLength(1)
  })

  it('ignores a click or bump', () => {
    const phrases: Float32Array[] = []
    const f = new SpeechFinder(() => {}, (a) => phrases.push(a))
    for (let i = 0; i < 10; i++) f.push(chunk(0.002))
    f.push(chunk(0.2, 50))
    for (let i = 0; i < 10; i++) f.push(chunk(0.002))
    expect(phrases).toHaveLength(0)
  })

  it('learns a noisy room, so steady noise isn’t taken for talking', () => {
    const phrases: Float32Array[] = []
    let starts = 0
    const f = new SpeechFinder(() => { starts += 1 }, (a) => phrases.push(a))
    for (let i = 0; i < 40; i++) f.push(chunk(0.006 + (i % 2) * 0.001))
    expect(starts).toBe(0)
    for (let i = 0; i < 6; i++) f.push(chunk(0.08))
    expect(starts).toBe(1)
  })

  it('Hold to talk: letting go finishes what was being said', () => {
    const phrases: Float32Array[] = []
    const f = new SpeechFinder(() => {}, (a) => phrases.push(a))
    for (let i = 0; i < 5; i++) f.push(chunk(0.002))
    for (let i = 0; i < 6; i++) f.push(chunk(0.1))
    expect(f.flush(0)).toBe(true)
    expect(phrases).toHaveLength(1)
  })

  it('Hold to talk with only silence: nothing to write down', () => {
    const f = new SpeechFinder(() => {}, () => {})
    for (let i = 0; i < 10; i++) f.push(chunk(0.002))
    expect(f.flush(0)).toBe(false)
  })
})

describe('on-device listening (Whisper)', () => {
  it('covers every language subject, and only those', () => {
    const langs = SUBJECTS.filter((s) => s.language).map((s) => s.id).sort()
    expect(Object.keys(LOCAL_LANG).sort()).toEqual(langs)
    fakeWhisper()
    expect(localFor('reading')).toBeNull()
    expect(localFor('mandarin')).toBe('chinese')
  })

  it('is off where the browser has no audio engine', () => {
    expect(localAvailable()).toBe(false)
  })

  it('acts like the browser recognizer: loads once, hears a phrase, writes it down, ends', async () => {
    const state = fakeWhisper()
    const r = new LocalRecognition('tagalog')
    expect(isLocal(r)).toBe(true)
    const events: string[] = []
    const loading: (number | null)[] = []
    const heard: string[] = []
    r.onloading = (mb) => loading.push(mb)
    r.onstart = () => events.push('start')
    r.onaudiostart = () => events.push('audio')
    r.onspeechstart = () => events.push('speech')
    r.onresult = (e) => heard.push(`${e.results[e.resultIndex][0].transcript}${e.results[e.resultIndex].isFinal ? '!' : ''}`)
    r.onend = () => events.push('end')
    r.start()
    await tick()
    expect(loading).toEqual([0, 12, null])
    expect(events).toEqual(['start', 'audio'])
    for (let i = 0; i < 5; i++) feedLocalMic(chunk(0.002))
    for (let i = 0; i < 7; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick()
    expect(events).toContain('speech')
    expect(state.calls).toHaveLength(1)
    expect(state.calls[0].language).toBe('tagalog')
    expect(heard).toEqual(['salamat!'])
    r.stop()
    await tick(80)
    expect(events.at(-1)).toBe('end')
    // The next session doesn't load again.
    r.start()
    await tick()
    expect(loading).toEqual([0, 12, null])
    r.abort()
  })

  it('Hold to talk: letting go writes down what was said before it ends', async () => {
    fakeWhisper({ text: 'magandang gabi' })
    const r = new LocalRecognition('tagalog')
    const order: string[] = []
    r.onresult = (e) => order.push(e.results[0][0].transcript)
    r.onend = () => order.push('end')
    r.start()
    await tick()
    for (let i = 0; i < 3; i++) feedLocalMic(chunk(0.002))
    for (let i = 0; i < 10; i++) feedLocalMic(chunk(0.1))
    r.stop()
    await tick(120)
    expect(order).toEqual(['magandang gabi', 'end'])
  })

  it('while Iris talks the microphone is ignored, and a phrase that was being heard is dropped', async () => {
    const state = fakeWhisper()
    const r = new LocalRecognition('tagalog')
    const heard: string[] = []
    r.onresult = (e) => heard.push(e.results[e.resultIndex][0].transcript)
    r.start()
    await tick()
    for (let i = 0; i < 3; i++) feedLocalMic(chunk(0.002))
    for (let i = 0; i < 4; i++) feedLocalMic(chunk(0.1)) // something starts…
    r.mute(true) // …and Iris starts talking
    for (let i = 0; i < 10; i++) feedLocalMic(chunk(0.1)) // her voice through the speakers
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    r.mute(false, 0)
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick()
    expect(state.calls).toHaveLength(0)
    expect(heard).toEqual([])
    // After she stops, the learner is heard again.
    for (let i = 0; i < 7; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick()
    expect(heard).toEqual(['salamat'])
    r.abort()
  })

  it('a short tail after Iris stops is ignored too', async () => {
    const state = fakeWhisper()
    const r = new LocalRecognition('tagalog')
    r.start()
    await tick()
    r.mute(true)
    r.mute(false, 10_000)
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick()
    expect(state.calls).toHaveLength(0)
    r.abort()
  })

  it('says when it’s checking what was said, and when that came to nothing', async () => {
    fakeWhisper({ text: '(coughs)' })
    const r = new LocalRecognition('tagalog')
    const checking: boolean[] = []
    r.onchecking = (on) => checking.push(on)
    r.start()
    await tick()
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick()
    expect(checking).toEqual([true, false])
    r.abort()
  })

  it('Hold to talk: the microphone stays ready but muted between holds, and hears the moment it’s pressed', async () => {
    const calls = fakeWhisper()
    const r = new LocalRecognition('tagalog')
    const onresult = vi.fn()
    r.onresult = onresult
    r.mute(true)
    r.start()
    await tick()
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1)) // talking before the press: not heard
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick(20)
    expect(calls.calls).toHaveLength(0)
    r.hold()
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick(20)
    expect(onresult).toHaveBeenCalledTimes(1)
    r.abort()
  })

  it('a phrase still being written down when listening stops doesn’t leave “Checking…” up', async () => {
    fakeWhisper({ delay: 30 })
    const r = new LocalRecognition('tagalog')
    const checking: boolean[] = []
    const onresult = vi.fn()
    r.onchecking = (on) => checking.push(on)
    r.onresult = onresult
    r.start()
    await tick()
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    expect(checking).toEqual([true])
    r.abort() // the next word, say
    await tick(60)
    expect(onresult).not.toHaveBeenCalled()
    expect(checking).toEqual([true, false])
    // Listening again afterwards: nothing left over counts as still being written down.
    r.start()
    await tick()
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick(60)
    expect(onresult).toHaveBeenCalledTimes(1)
    r.abort()
  })

  it('drops captions Whisper invents in silence', async () => {
    expect(cleanTranscript(' [Music] ')).toBe('')
    expect(cleanTranscript('Thank you.')).toBe('')
    expect(cleanTranscript('(laughs) Hola amigo')).toBe('Hola amigo')
    fakeWhisper({ text: '[BLANK_AUDIO]' })
    const r = new LocalRecognition('spanish')
    const onresult = vi.fn()
    r.onresult = onresult
    r.start()
    await tick()
    for (let i = 0; i < 8; i++) feedLocalMic(chunk(0.1))
    for (let i = 0; i < 9; i++) feedLocalMic(chunk(0.002))
    await tick()
    expect(onresult).not.toHaveBeenCalled()
    r.abort()
  })

  it('when the model won’t load, says so once and steps aside for this visit', async () => {
    fakeWhisper({ fail: true })
    const r = new LocalRecognition('tagalog')
    const onerror = vi.fn()
    const onend = vi.fn()
    r.onerror = onerror
    r.onend = onend
    r.start()
    await tick()
    expect(onerror).toHaveBeenCalledWith({ error: 'local-failed' })
    expect(onend).toHaveBeenCalledTimes(1)
    expect(localProblem()).toContain('no model')
    expect(localFor('tagalog')).toBeNull()
  })

  it('turns 48 kHz microphone sound into 16 kHz', () => {
    const out = resampleTo16k(new Float32Array(4800).fill(0.5), 48000)
    expect(out.length).toBe(1600)
    expect(out[10]).toBeCloseTo(0.5)
  })
})
