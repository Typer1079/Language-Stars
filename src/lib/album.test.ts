import { describe, expect, it } from 'vitest'
import {
  buyFromAlbum, buyMystery, itemIdOf, LEGENDS, MYSTERY_COST, newlyEarned, ownedIds, passportStamps, placeLegend, rarityOf,
  rarityOfPlaced, SETS, setProgress,
} from './album'
import { makeCatalog, sellSticker, sellValue } from './stickers'
import { SUBJECTS } from './subjects'
import type { Learner } from './types'

const base: Learner = {
  id: 'l1', display_name: 'Ethan', kind: 'child', age_group: '7-8', sticker_style: 'any', mode: 'reading',
  reading_level: 1, spanish_level: 1, reading_best: 1, spanish_best: 1, lifetime_stars: 50, spendable_stars: 50, mastered: {}, stickers: [],
}
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length] }
const treats = SETS.find((s) => s.id === 'treats')!

describe('sticker album', () => {
  it('has unique sticker ids across every set, with rarity from price', () => {
    const ids = SETS.flatMap((s) => s.items.map((i) => i.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect([rarityOf(1), rarityOf(2), rarityOf(3)]).toEqual(['common', 'rare', 'epic'])
  })

  it('counts stickers on the wall, including older ones saved without an id', () => {
    const cup = treats.items[0]
    const l = { ...base, stickers: [{ id: 'a', emoji: cup.emoji, label: cup.label, x: 1, y: 1, rot: 0 }] }
    expect(itemIdOf(l.stickers[0])).toBe(cup.id)
    expect(setProgress(l, treats)).toEqual({ have: 1, total: treats.items.length, complete: false })
  })

  it('buying from the album saves which sticker it is; a full set unlocks its legend', () => {
    let l: Learner = { ...base, spendable_stars: 500, lifetime_stars: 500 }
    for (const item of treats.items) l = buyFromAlbum(l, item)!
    expect(l.stickers.every((s) => s.item)).toBe(true)
    expect(setProgress(l, treats).complete).toBe(true)
    const legend = LEGENDS.find((g) => g.id === 'legend-set-treats')!
    expect(legend.earned(l)).toBe(true)
  })

  it('mystery stickers are never one you already have', () => {
    let l: Learner = { ...base, spendable_stars: 500, lifetime_stars: 500 }
    for (const item of treats.items.slice(0, -1)) l = buyFromAlbum(l, item)!
    const last = treats.items[treats.items.length - 1]
    const r = buyMystery(l, treats, seq(0.99, 0.1))!
    expect(r.item.id).toBe(last.id)
    expect(r.learner.spendable_stars).toBe(l.spendable_stars - MYSTERY_COST)
    expect(buyMystery(r.learner, treats)).toBeNull() // set complete: nothing left
  })

  it('legendary stickers: only once earned, free, once on the wall, and removing one refunds nothing', () => {
    expect(placeLegend(base, 'legend-stars-100')).toBeNull()
    const rich = { ...base, lifetime_stars: 120 }
    const l = placeLegend(rich, 'legend-stars-100')!
    const st = l.stickers[0]
    expect(st.emoji).toBe('🌟')
    expect(rarityOfPlaced(st)).toBe('legendary')
    expect(l.spendable_stars).toBe(rich.spendable_stars)
    expect(placeLegend(l, 'legend-stars-100')).toBeNull()
    expect(sellValue(st)).toBe(0)
    expect(sellSticker(l, st.id)!.spendable_stars).toBe(rich.spendable_stars)
    expect(ownedIds(l).has('legend-stars-100')).toBe(true)
  })

  it('the shop shows stickers you don’t have first', () => {
    let l: Learner = { ...base, spendable_stars: 500, lifetime_stars: 500 }
    for (const item of treats.items.slice(0, 6)) l = buyFromAlbum(l, item)!
    const cat = makeCatalog(l, Math.random, 'treats')
    const owned = ownedIds(l)
    expect(cat.filter((i) => owned.has(i.id))).toHaveLength(0)
  })
})

describe('passport', () => {
  it('stamps at 5, 10, 20, 30 in languages and 10, 25, 50, 75, 100 in Reading and Spelling', () => {
    const l: Learner = { ...base, reading_best: 26, reading_level: 26, levels: { korean: { level: 10, best: 11 } } }
    const s = passportStamps(l, SUBJECTS)
    const earned = s.filter((x) => x.earned).map((x) => x.key)
    expect(earned).toEqual(['reading-10', 'reading-25', 'korean-5', 'korean-10'])
    expect(s.filter((x) => x.subject === 'tagalog').map((x) => x.level)).toEqual([5, 10, 20, 30])
  })

  it('reports what a round newly earned', () => {
    const before: Learner = { ...base, reading_level: 9, reading_best: 9, lifetime_stars: 95 }
    const after: Learner = { ...before, reading_level: 10, reading_best: 10, lifetime_stars: 140 }
    const n = newlyEarned(before, after)
    expect(n.stamps.map((s) => s.key)).toEqual(['reading-10'])
    expect(n.legends.map((g) => g.id)).toEqual(['legend-stars-100'])
  })
})
