import { describe, expect, it } from 'vitest'
import { READING_LEVELS } from './curriculum'
import { meaningOf } from './readingMeanings'
import { soundPlan, soundsSpoken } from './soundBoxes'

const show = (w: string) => soundPlan(w).boxes.map((b) => (b.silent ? `(${b.letters})` : b.letters)).join('|')

describe('sound boxes', () => {
  it('splits short words into one box per sound', () => {
    expect(show('cat')).toBe('c|a|t')
    expect(show('am')).toBe('a|m')
    expect(soundsSpoken(soundPlan('cat'))).toEqual(['kuh', 'ah', 'tuh'])
  })
  it('keeps letter teams together', () => {
    expect(show('ship')).toBe('sh|i|p')
    expect(show('light')).toBe('l|igh|t')
    expect(show('queen')).toBe('qu|ee|n')
    expect(show('duck')).toBe('d|u|ck')
    expect(show('king')).toBe('k|i|ng')
    expect(show('chair')).toBe('ch|air')
  })
  it('marks silent e and makes the vowel say its name', () => {
    expect(show('cake')).toBe('c|a|k|(e)')
    expect(soundsSpoken(soundPlan('cake'))).toEqual(['kuh', 'ay', 'kuh'])
    expect(show('horse')).toBe('h|or|s|(e)')
    expect(soundsSpoken(soundPlan('home'))).toEqual(['huh', 'oh', 'mmm'])
  })
  it('says open vowels and y the long way', () => {
    expect(soundsSpoken(soundPlan('go'))).toEqual(['guh', 'oh'])
    expect(soundsSpoken(soundPlan('my'))).toEqual(['mmm', 'eye'])
    expect(soundsSpoken(soundPlan('is'))).toEqual(['ih', 'zzz'])
  })
  it('claps longer words into parts', () => {
    const p = soundPlan('rabbit')
    expect(p.kind).toBe('parts')
    expect(show('rabbit')).toBe('rab|bit')
    expect(soundsSpoken(soundPlan('banana'))).toEqual(['buh', 'nan', 'uh'])
  })
  it('keeps heart words whole', () => {
    expect(soundPlan('of').kind).toBe('heart')
    expect(soundPlan('to').kind).toBe('heart')
  })
  it('splits every single-word reading level without losing letters', () => {
    for (let l = 1; l <= 15; l++) {
      for (const w of READING_LEVELS[l]) {
        const p = soundPlan(w)
        expect(p.boxes.map((b) => b.letters).join('')).toBe(w)
        expect(p.boxes.every((b) => b.silent || b.say)).toBe(true)
      }
    }
  })
})

describe('reading meanings', () => {
  it('has a sentence for every single word in levels 1-15, using the word', () => {
    for (let l = 1; l <= 15; l++) {
      for (const w of READING_LEVELS[l]) {
        const m = meaningOf(w)
        expect(m, w).not.toBeNull()
        expect(m!.sentence.toLowerCase(), w).toMatch(new RegExp(`\\b${w}\\b`))
      }
    }
  })
  it('has no meaning for phrases', () => {
    expect(meaningOf('big cat')).toBeNull()
  })
})
