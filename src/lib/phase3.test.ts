import { describe, expect, it } from 'vitest'
import { buyFromAlbum, giftSticker, placeLegend, SETS } from './album'
import { GROW_CHAINS, growStage, growUpStickers, levelsToNextStage } from './growups'
import { SCENES, sceneOf } from './scenes'
import { skyFor, starsLit } from './starmap'
import { levelItems } from './progress'
import type { Learner } from './types'

const base: Learner = {
  id: 'l1', display_name: 'Ethan', kind: 'child', age_group: '7-8', sticker_style: 'any', mode: 'reading',
  reading_level: 3, spanish_level: 1, reading_best: 3, spanish_best: 1, lifetime_stars: 50, spendable_stars: 50, mastered: {}, stickers: [],
}
const growups = SETS.find((s) => s.id === 'growups')!

describe('grow-up stickers', () => {
  it('are a sticker set, and remember the subject and level they were bought at', () => {
    expect(growups.items.map((i) => i.id)).toEqual(GROW_CHAINS.map((c) => c.id))
    const l = buyFromAlbum(base, growups.items[0])!
    expect(l.stickers[0].evo).toEqual({ subject: 'reading', start: 3 })
    expect(levelsToNextStage(l, l.stickers[0])).toBe(1)
  })
  it('grow after 1, 3 and 6 new levels, once each', () => {
    const egg = buyFromAlbum(base, growups.items[0])!
    expect(growUpStickers(egg).grew).toHaveLength(0)
    const up1 = { ...egg, reading_level: 4, reading_best: 4 }
    const g1 = growUpStickers(up1)
    expect(g1.grew).toEqual([{ from: '🥚', to: '🐣', label: 'Hatchling' }])
    expect(growUpStickers(g1.learner).grew).toHaveLength(0)
    const up6 = { ...g1.learner, reading_level: 9, reading_best: 9 }
    expect(growStage(up6, up6.stickers[0])).toBe(3)
    expect(growUpStickers(up6).learner.stickers[0].emoji).toBe('🦅')
  })
})

describe('star map', () => {
  it('a constellation per 10 levels; passed levels shine, the current one by words learned', () => {
    const items = levelItems(3, 'reading').slice(0, 4).map((i) => i.key)
    const l = { ...base, mastered: { '3': items, '3_r': items } }
    const sky = skyFor(l, 'reading', 3)
    expect(sky).toHaveLength(10)
    expect(sky[0].stars[0].light).toBe(1)
    expect(sky[0].stars[1].light).toBe(1)
    expect(sky[0].stars[2].current).toBe(true)
    expect(sky[0].stars[3].light).toBe(0)
    expect(starsLit(sky)).toBe(2)
    expect(skyFor(base, 'tagalog', 1)).toHaveLength(3)
  })
})

describe('scenes', () => {
  it('start with polka dots; others unlock by collecting', () => {
    expect(sceneOf(base).id).toBe('dots')
    const chosenLocked = { ...base, rewards: { scene: 'space' } }
    expect(sceneOf(chosenLocked).id).toBe('dots')
    const rich = { ...chosenLocked, lifetime_stars: 1200 }
    expect(sceneOf(rich).id).toBe('space')
    expect(SCENES.find((s) => s.id === 'meadow')!.unlocked(placeLegend({ ...base, lifetime_stars: 150 }, 'legend-stars-100')!)).toBe(true)
  })
})

describe('gifts', () => {
  it('move a sticker to a sibling; legends stay; grow-ups start again', () => {
    const olivia: Learner = { ...base, id: 'l2', display_name: 'Olivia', mode: 'spanish', spanish_level: 6, spanish_best: 6 }
    let ethan = buyFromAlbum(base, growups.items[0])!
    ethan = growUpStickers({ ...ethan, reading_level: 5, reading_best: 5 }).learner
    expect(ethan.stickers[0].emoji).toBe('🐣')
    const r = giftSticker(ethan, olivia, ethan.stickers[0].id)!
    expect(r.from.stickers).toHaveLength(0)
    expect(r.to.stickers[0]).toMatchObject({ emoji: '🥚', evo: { subject: 'spanish', start: 6 } })
    const legend = placeLegend({ ...base, lifetime_stars: 150 }, 'legend-stars-100')!
    expect(giftSticker(legend, olivia, legend.stickers[0].id)).toBeNull()
  })
})
