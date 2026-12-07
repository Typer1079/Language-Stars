import { describe, expect, it } from 'vitest'
import { safetySteps } from './safety'
import { NEXT_STEPS, nextStepMessage } from '../../supabase/functions/inactivity-notices/nextSteps'

describe('safety checklist', () => {
  it('a guest who has played has 1 of 5 done; saving, Face ID, a code app and locking tick the rest', () => {
    const s = safetySteps({ played: true, guest: true, passkeys: 0, totp: false, webauthn: false, kidsLocked: false })
    expect(Object.values(s).filter(Boolean)).toHaveLength(1)
    expect(safetySteps({ played: true, guest: false, passkeys: 1, totp: true, webauthn: false, kidsLocked: true })).toEqual({ played: true, email: true, passkey: true, code: true, lock: true })
  })
})

describe('next-step emails', () => {
  const base = { user_id: 'u', email: 'parent@example.com', learner: 'olivia', detail: 2, token: 'tok' }
  it('every step has a subject, a link to the app and an unsubscribe link', () => {
    for (const step of NEXT_STEPS) {
      const m = nextStepMessage({ ...base, step }, 'https://example.com/app')
      expect(m.subject.length).toBeGreaterThan(5)
      expect(m.text).toContain('https://example.com/app/')
      expect(m.text).toContain('https://example.com/app/?unsubscribe=tok')
      expect(m.text).not.toMatch(/undefined|null/)
    }
  })
  it('names the learner, and counts words to the next level', () => {
    expect(nextStepMessage({ ...base, step: 'level_close' }, 'https://x.y/').subject).toBe('Olivia is 2 words from the next level')
    expect(nextStepMessage({ ...base, step: 'level_close', detail: 1 }, 'https://x.y/').subject).toBe('Olivia is 1 word from the next level')
    expect(nextStepMessage({ ...base, step: 'round2', learner: null }, 'https://x.y/').subject).toBe('Your learner is ready for round 2')
  })
})

describe('Iris never leaves the microphone waiting', () => {
  it('a voice that never starts (speech blocked without a tap) moves on after 2.5 s', async () => {
    const { vi } = await import('vitest')
    vi.useFakeTimers()
    const spoken: unknown[] = []
    const g = globalThis as unknown as Record<string, unknown>
    g.window = globalThis
    g.SpeechSynthesisUtterance = class { text: string; constructor(t: string) { this.text = t } }
    g.speechSynthesis = { speak: (u: unknown) => spoken.push(u), cancel: () => {}, getVoices: () => [], speaking: false }
    const { speakSegments } = await import('./speech')
    let done = false
    speakSegments([{ text: 'Say the word!', lang: 'en-US' }], () => { done = true })
    expect(spoken).toHaveLength(1)
    vi.advanceTimersByTime(2400)
    expect(done).toBe(false)
    vi.advanceTimersByTime(200)
    expect(done).toBe(true)
    vi.useRealTimers()
  })
})

describe('guests in Admin', async () => {
  const { guestFunnel, stoppedAt } = await import('./guests')
  const row = (o: Partial<import('./learnersApi').GuestRow>) => ({ id: 'abc123', started_at: '', saved: false, mode: 'reading', level: 1, stars: 0, rounds: 0, words: 0, minutes: 0, last_active: '', reports: 0, kinds: [], last_report: null, device: null, ...o })
  it('the funnel counts each stage', () => {
    const f = guestFunnel([row({}), row({ stars: 3 }), row({ stars: 9, rounds: 1, words: 9 }), row({ stars: 20, rounds: 2, words: 18, saved: true })])
    expect(f.map((x) => x.n)).toEqual([4, 3, 2, 1, 1])
  })
  it('says where each guest stopped', () => {
    expect(stoppedAt(row({}))).toBe('Never said a word')
    expect(stoppedAt(row({ reports: 1, last_report: { kind: 'mic', detail: null, item: null, at: '' } }))).toBe('Never said a word (Microphone problem)')
    expect(stoppedAt(row({ stars: 2, reports: 1, last_report: { kind: 'left', detail: 'Went home at word 3 of 10', item: null, at: '' } }))).toBe('Went home at word 3 of 10')
    expect(stoppedAt(row({ stars: 2 }))).toBe('Said 2 words, didn’t finish round 1')
    expect(stoppedAt(row({ rounds: 2, stars: 15 }))).toBe('2 rounds, then stopped')
    expect(stoppedAt(row({ saved: true }))).toBe('Saved with an email')
  })
})

describe('Iris says "reading" and "read" the US way', async () => {
  const { sayItRight } = await import('./speech')
  it('respells only what is spoken', () => {
    expect(sayItRight('Reading Level 3')).toBe('reeding Level 3')
    expect(sayItRight("Hi Jim! It's Iris. Let's read together! Read the word out loud.")).toBe("Hi Jim! It's Iris. Let's reed together! Reed the word out loud.")
    expect(sayItRight("Let's read it together. cat")).toBe("Let's reed it together. cat")
    expect(sayItRight('You read it all by yourself')).toBe('You read it all by yourself')
    expect(sayItRight('bread, ready, already')).toBe('bread, ready, already')
  })
})

describe('Iris waits for a voice that is still loading', () => {
  it('a line still "pending" isn’t given up on at 2.5 s, but is at 8 s, and is stopped so it can’t start late', async () => {
    const { vi } = await import('vitest')
    vi.useFakeTimers()
    let cancels = 0
    const g = globalThis as unknown as Record<string, unknown>
    g.window = globalThis
    g.SpeechSynthesisUtterance = class { text: string; constructor(t: string) { this.text = t } }
    g.speechSynthesis = { speak: () => {}, cancel: () => { cancels += 1 }, getVoices: () => [], speaking: false, pending: true }
    const { speakSegments } = await import('./speech')
    let done = false
    speakSegments([{ text: 'Hi!', lang: 'en-US' }], () => { done = true })
    const before = cancels
    vi.advanceTimersByTime(3000)
    expect(done).toBe(false)
    vi.advanceTimersByTime(5100)
    expect(done).toBe(true)
    expect(cancels).toBeGreaterThan(before)
    vi.useRealTimers()
  })
})

describe('short words at the lower levels switch to Hold to talk when other voices are heard', async () => {
  const { syllables, shortWordLevel, otherVoices } = await import('./practiceEngine')
  it('counts syllables well enough', () => {
    expect(['hi', 'it', 'lock', 'wing', 'shop', 'make', 'thin', 'cake', 'jumped'].map(syllables)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1])
    expect(['little', 'happy', 'water', 'banana', 'salamat'].map(syllables)).toEqual([2, 2, 2, 3, 3])
  })
  it('short = two letters or one syllable, levels 1–10 only, single words', () => {
    expect(shortWordLevel('am', 1)).toBe(true)
    expect(shortWordLevel('lock', 7)).toBe(true)
    expect(shortWordLevel('lock', 11)).toBe(false)
    expect(shortWordLevel('little', 3)).toBe(false)
    expect(shortWordLevel('a cat', 3)).toBe(false)
    expect(shortWordLevel('はい', 2)).toBe(true)
  })
  it('other voices: two or more words without the word itself', () => {
    expect(otherVoices('Moments going to ask', 'hi')).toBe(true)
    expect(otherVoices('That feel', 'it')).toBe(true)
    expect(otherVoices('Comfort', 'it')).toBe(false)
    expect(otherVoices('hi there', 'hi')).toBe(false)
  })
})

describe('very small words are accepted more broadly', async () => {
  const { isWordMatch } = await import('./match')
  it('one letter off, or the same rhyme (m/n/ng, c/k, s/z alike)', () => {
    for (const [heard, word] of [['an', 'am'], ['at', 'it'], ['me', 'we'], ['Swim', 'wing'], ['sing', 'wing'], ['jam', 'am'], ['us', 'is'], ['bit', 'it'], ['lock', 'lock'], ['clock', 'lock']]) {
      expect(isWordMatch(heard, word), `${heard} for ${word}`).toBe(true)
    }
  })
  it('but not something else entirely', () => {
    for (const [heard, word] of [['Monster', 'wing'], ['on', 'am'], ['banana', 'it'], ['little', 'lock']]) {
      expect(isWordMatch(heard, word), `${heard} for ${word}`).toBe(false)
    }
  })
})
