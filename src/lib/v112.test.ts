import { describe, expect, it } from 'vitest'
import { isWordMatch } from './match'
import { consonantKey, isLanguageAnswer } from './languageMatch'
import { levelItems } from './progress'
import { subject } from './subjects'
import { sendStatus, feedbackKind } from './feedback'

describe('reading phrases: short words the phone writes differently (problem report: "tan van")', () => {
  it('accepts near-sounding short words', () => {
    for (const h of ['Can van', 'Pan van pan', '10 van', 'Can van hand van', 'ten van']) expect(isWordMatch(h, 'tan van')).toBe(true)
  })
  it('still needs every word', () => {
    for (const h of ['Van Van', 'Van', 'Van Van Van', 'tan man', 'Ken van']) expect(isWordMatch(h, 'tan van')).toBe(false)
    expect(isWordMatch('a sun and a cake', 'a hen and a cake')).toBe(false)
  })
})

describe('languages the browser can’t listen in (Safari: Tagalog, Farsi)', () => {
  const tl = subject('tagalog').language!
  const items = levelItems(1, 'tagalog')
  const item = (es: string) => items.find((i) => i.spanish?.es === es)!
  it('compares English words by sound', () => {
    expect(consonantKey('pocky you sap')).toBe(consonantKey('pakiusap'))
    expect(isLanguageAnswer('pocky you sap', item('pakiusap'), items, tl, true)).toBe(true)
    expect(isLanguageAnswer('Magandang gabby', item('magandang gabi'), items, tl, true)).toBe(true)
    expect(isLanguageAnswer('my gun dung gobby', item('magandang gabi'), items, tl, true)).toBe(true)
    expect(isLanguageAnswer('Sala mat', item('salamat'), items, tl, true)).toBe(true)
  })
  it('only in that mode, and not for a different word', () => {
    expect(isLanguageAnswer('pocky you sap', item('pakiusap'), items, tl, false)).toBe(false)
    expect(isLanguageAnswer('pocky you sap', item('salamat'), items, tl, true)).toBe(false)
    expect(isLanguageAnswer('banana', item('pakiusap'), items, tl, true)).toBe(false)
  })
})

describe('feedback helpers', () => {
  it('labels alert results', () => {
    expect(sendStatus({ kind: 'test', subject: '', created_at: '', status: 200, error: null, pending: false }).ok).toBe(true)
    expect(sendStatus({ kind: 'test', subject: '', created_at: '', status: 403, error: '{"message":"bad"}', pending: false }).ok).toBe(false)
    expect(sendStatus({ kind: 'test', subject: '', created_at: '', status: null, error: null, pending: true }).text).toBe('Sending…')
    expect(feedbackKind('nope').icon).toBe('💬')
  })
})
