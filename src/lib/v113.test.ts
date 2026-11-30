import { describe, expect, it } from 'vitest'
import { layoutSize, MAX_GROW, stickerLevel } from './stickers'
import { cleanRewards } from './validate'

describe('sticker levels and the saved wall view', () => {
  it('a sticker is level 1 when bought and one more for each grow', () => {
    expect(stickerLevel({})).toBe(1)
    expect(stickerLevel({ growCount: 4 })).toBe(5)
    expect(stickerLevel({ growCount: 999 })).toBe(MAX_GROW + 1)
  })
  it('practice scales the saved zoom to its own width', () => {
    expect(layoutSize(undefined, 800)).toBeNull()
    expect(layoutSize({ zoom: 0.5, w: 1000 }, 1000)).toBe(0.5)
    expect(layoutSize({ zoom: 0.5, w: 1000 }, 500)).toBe(0.25)
    expect(layoutSize({ zoom: 1, w: 200 }, 6000)).toBe(1.5)
  })
  it('the saved view is checked when loaded', () => {
    expect(cleanRewards({ wall: { zoom: 0.3333, w: 1000.4, h: 700 } }).wall).toEqual({ zoom: 0.333, w: 1000, h: 700 })
    expect(cleanRewards({ wall: { zoom: 'big', w: 1000, h: 700 } }).wall).toBeUndefined()
    expect(cleanRewards({ wall: [1, 2] }).wall).toBeUndefined()
  })
})

describe('collection start', () => {
  it('adults start with the passport, children with stickers', async () => {
    const { startsWithPassport } = await import('./album')
    expect(startsWithPassport({ age_group: 'adult' })).toBe(true)
    expect(startsWithPassport({ age_group: '5-6' })).toBe(false)
    expect(startsWithPassport({ age_group: '9+' })).toBe(false)
  })
})

describe('reading: 6-letter vowel slips', () => {
  it('counts what the phone writes for words it doesn’t know', async () => {
    const { isWordMatch } = await import('./match')
    expect(isWordMatch('Proxies', 'praxis')).toBe(true)
    expect(isWordMatch('Practice', 'praxis')).toBe(false)
    expect(isWordMatch('ladder', 'letter')).toBe(false)
  })
})
