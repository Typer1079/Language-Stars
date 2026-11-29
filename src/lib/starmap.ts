/**
 * The star map ("Fill your sky!"): every 10 levels of a subject make a constellation, and every
 * level is one of its stars. A star gets brighter as that level's words are learned and shines
 * fully once the level is passed.
 */
import { levelItems, maxLevel, unmasteredItems } from './progress'
import { subjectBest } from './subjects'
import type { Learner, Mode } from './types'

export const CONSTELLATION_NAMES = ['The Seedling', 'The Kite', 'The Owl', 'The Rocket', 'The Dragon', 'The Whale', 'The Phoenix', 'The Crown', 'The Comet', 'The Galaxy']

export interface SkyStar {
  level: number
  /** 0 (dark) to 1 (fully lit). */
  light: number
  current: boolean
  x: number
  y: number
}

export interface Constellation {
  index: number
  name: string
  stars: SkyStar[]
  complete: boolean
}

/** Same shape every time for a given constellation (a gentle zig-zag across the box). */
function shape(index: number): { x: number; y: number }[] {
  let seed = (index + 1) * 9301
  const rand = () => { seed = (seed * 49297 + 233280) % 233280; return seed / 233280 }
  return Array.from({ length: 10 }, (_, i) => ({ x: 18 + i * 29 + (rand() - 0.5) * 14, y: 30 + rand() * 120 }))
}

/** How lit one level's star is: passed levels shine fully; the current one by words learned. */
export function levelLight(l: Learner, mode: Mode, level: number): number {
  const best = subjectBest(l, mode)
  if (level < best) return 1
  const items = levelItems(level, mode).length
  const done = items - unmasteredItems({ ...l, mode }, level).length
  return items ? done / items : 0
}

export function skyFor(l: Learner, mode: Mode, current: number): Constellation[] {
  const top = maxLevel(mode)
  return Array.from({ length: Math.ceil(top / 10) }, (_, c) => {
    const pts = shape(c)
    const stars = pts.map((p, i) => {
      const level = c * 10 + i + 1
      return { level, light: level <= top ? levelLight(l, mode, level) : 0, current: level === current, ...p }
    })
    return { index: c, name: CONSTELLATION_NAMES[c] ?? `Constellation ${c + 1}`, stars, complete: stars.every((s) => s.light >= 1) }
  })
}

/** "Stars lit" for a subject: each level counts as one star once it's fully lit. */
export const starsLit = (sky: Constellation[]) => sky.reduce((n, c) => n + c.stars.filter((s) => s.light >= 1).length, 0)
