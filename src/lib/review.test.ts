import { describe, expect, it } from 'vitest'
import { levelItems, pickRound, seedReview, solveWord } from './progress'
import { dueReviews, learned, REVIEW_DAYS, REVIEW_LATER, reviewed } from './review'
import type { Learner } from './types'

const base: Learner = {
  id: 'x', display_name: 'Test', kind: 'child', age_group: '5-6', sticker_style: 'any', mode: 'reading',
  reading_level: 6, spanish_level: 1, reading_best: 6, spanish_best: 1, lifetime_stars: 0, spendable_stars: 0, mastered: {}, stickers: [],
  review: { reading: {} },
}
const DAY = 20000

describe('words come back for review', () => {
  it('a word learned at its level comes back tomorrow', () => {
    const word = levelItems(6, 'reading')[0]
    const r = solveWord(base, word, false)
    expect(r.learner.review?.reading?.[word.key]).toEqual([0, expect.any(Number), 6])
  })
  it('a word said with help is not learned, so it isn’t scheduled', () => {
    const r = solveWord(base, levelItems(6, 'reading')[0], true)
    expect(r.learner.review?.reading).toEqual({})
  })
  it('each right answer moves it further out: 1, 3, 7, 14, 30 days, then every 60', () => {
    let l = learned(base, 'they', 2, DAY)
    expect(l.review!.reading!.they[1]).toBe(DAY + 1)
    const gaps: number[] = []
    let today = DAY + 1
    for (let i = 0; i < 6; i++) {
      l = reviewed(l, 'they', true, today)
      gaps.push(l.review!.reading!.they[1] - today)
      today = l.review!.reading!.they[1]
    }
    expect(gaps).toEqual([...REVIEW_DAYS.slice(1), REVIEW_LATER, REVIEW_LATER])
  })
  it('a missed review word comes back the same day (next round)', () => {
    let l = learned(base, 'they', 2, DAY)
    l = reviewed(l, 'they', true, DAY + 1)
    l = reviewed(l, 'they', false, DAY + 4)
    expect(l.review!.reading!.they).toEqual([0, DAY + 4, 2])
    expect(dueReviews(l, 6, DAY + 4)).toEqual([{ word: 'they', level: 2 }])
  })
  it('only words from earlier levels that are due, most overdue first, two at a time', () => {
    let l = base
    l = learned(l, 'aa', 1, DAY - 5)
    l = learned(l, 'bb', 2, DAY - 1)
    l = learned(l, 'cc', 3, DAY - 3)
    l = learned(l, 'dd', 6, DAY - 9) // this level: not review
    l = learned(l, 'ee', 4, DAY + 3) // not due yet
    expect(dueReviews(l, 6, DAY).map((d) => d.word)).toEqual(['aa', 'cc'])
  })
  it('a round has the due review words at spots 4 and 8, tagged, and still 10 words', () => {
    const w1 = levelItems(2, 'reading')[0].key
    const w2 = levelItems(3, 'reading')[1].key
    let l = learned(base, w1, 2, DAY - 2)
    l = learned(l, w2, 3, DAY - 2)
    const round = pickRound(l, Math.random, DAY)
    expect(round).toHaveLength(10)
    expect(round.filter((i) => i.reviewLevel).map((i) => i.key).sort()).toEqual([w1, w2].sort())
    expect(round[3].reviewLevel ?? round[7].reviewLevel).toBeTruthy()
    expect(new Set(round.map((i) => i.key)).size).toBe(10)
  })
  it('a review word said right earns a star and doesn’t count toward this level', () => {
    const w = levelItems(2, 'reading')[0]
    const l = learned(base, w.key, 2, DAY)
    const r = solveWord(l, { ...w, reviewLevel: 2 }, false)
    expect(r.learner.lifetime_stars).toBe(1)
    expect(r.learner.mastered['6']).toBeUndefined()
    expect(r.learner.review!.reading![w.key][0]).toBe(1)
  })
  it('learners from before review get their last 5 levels’ words once, spread over a week', () => {
    const old: Learner = { ...base, review: undefined }
    const s = seedReview(old, DAY)
    const book = s.review!.reading!
    expect(Object.values(book).every(([, due, lvl]) => due >= DAY && due < DAY + 7 && lvl >= 1 && lvl <= 5)).toBe(true)
    expect(Object.keys(book).length).toBeGreaterThan(20)
    expect(seedReview(s, DAY)).toBe(s)
  })
  it('languages and spelling don’t use review yet', () => {
    const sp: Learner = { ...base, mode: 'spanish', spanish_level: 3 }
    expect(learned(sp, 'hola', 1, DAY)).toBe(sp)
    expect(pickRound(sp).some((i) => i.reviewLevel)).toBe(false)
  })
})
