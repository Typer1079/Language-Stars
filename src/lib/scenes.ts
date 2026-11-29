/** Sticker wall scenes: backgrounds unlocked by collecting. The chosen one is kept in learner.rewards. */
import { LEGENDS, passportStamps, SETS, setProgress } from './album'
import type { Learner } from './types'

export interface Scene {
  id: string
  name: string
  icon: string
  how: string
  unlocked: (l: Learner) => boolean
  /** Background for the wall. */
  style: React.CSSProperties
  /** A few big faded pictures in the background. */
  decor: { emoji: string; x: number; y: number; size: number }[]
}

const setsDone = (l: Learner) => SETS.filter((s) => setProgress(l, s).complete).length

export const SCENES: Scene[] = [
  { id: 'dots', name: 'Polka dots', icon: '🟣', how: 'Ready from the start', unlocked: () => true,
    style: { backgroundColor: 'rgb(255 255 255 / 0.7)', backgroundImage: 'radial-gradient(rgb(217 70 239 / 0.12) 1.5px, transparent 1.5px)', backgroundSize: '22px 22px' }, decor: [] },
  { id: 'meadow', name: 'Meadow', icon: '🌷', how: 'Earn any legendary sticker', unlocked: (l) => LEGENDS.some((g) => g.earned(l)),
    style: { backgroundImage: 'linear-gradient(to bottom, #bae6fd 0%, #e0f2fe 55%, #bbf7d0 55%, #86efac 100%)' },
    decor: [{ emoji: '☀️', x: 85, y: 8, size: 70 }, { emoji: '☁️', x: 15, y: 12, size: 60 }, { emoji: '🌷', x: 8, y: 80, size: 40 }, { emoji: '🌼', x: 70, y: 85, size: 36 }] },
  { id: 'beach', name: 'Beach', icon: '🏖️', how: 'Complete any sticker set', unlocked: (l) => setsDone(l) >= 1,
    style: { backgroundImage: 'linear-gradient(to bottom, #7dd3fc 0%, #e0f2fe 45%, #38bdf8 45%, #0ea5e9 62%, #fde68a 62%, #fcd34d 100%)' },
    decor: [{ emoji: '🌴', x: 6, y: 50, size: 80 }, { emoji: '⛱️', x: 80, y: 70, size: 56 }, { emoji: '🐚', x: 50, y: 88, size: 30 }] },
  { id: 'space', name: 'Outer space', icon: '🚀', how: 'Earn 1,000 stars', unlocked: (l) => l.lifetime_stars >= 1000,
    style: { backgroundColor: '#0f172a', backgroundImage: 'radial-gradient(white 1px, transparent 1px), radial-gradient(rgb(199 210 254 / 0.7) 1px, transparent 1px)', backgroundSize: '60px 60px, 90px 90px', backgroundPosition: '0 0, 30px 40px' },
    decor: [{ emoji: '🪐', x: 80, y: 15, size: 80 }, { emoji: '🌙', x: 10, y: 10, size: 56 }, { emoji: '🌍', x: 12, y: 78, size: 60 }] },
  { id: 'city', name: 'Night city', icon: '🏙️', how: 'Complete 2 sticker sets', unlocked: (l) => setsDone(l) >= 2,
    style: { backgroundImage: 'linear-gradient(to bottom, #312e81 0%, #6d28d9 60%, #f472b6 100%)' },
    decor: [{ emoji: '🏙️', x: 5, y: 72, size: 90 }, { emoji: '🌃', x: 70, y: 74, size: 80 }, { emoji: '🌙', x: 82, y: 8, size: 48 }] },
  { id: 'castle', name: 'Castle', icon: '🏰', how: 'Earn a Gold badge', unlocked: (l) => (l.rewards?.claimed ?? []).some((c) => c.endsWith(':gold')),
    style: { backgroundImage: 'linear-gradient(to bottom, #fbcfe8 0%, #fce7f3 50%, #a7f3d0 50%, #6ee7b7 100%)' },
    decor: [{ emoji: '🏰', x: 40, y: 30, size: 110 }, { emoji: '🌈', x: 75, y: 6, size: 64 }, { emoji: '🦄', x: 8, y: 76, size: 50 }] },
  { id: 'world', name: 'Around the world', icon: '🌍', how: 'Collect 10 passport stamps', unlocked: (l) => passportStamps(l).filter((s) => s.earned).length >= 10,
    style: { backgroundImage: 'linear-gradient(135deg, #ccfbf1 0%, #e0e7ff 50%, #fef3c7 100%)' },
    decor: [{ emoji: '🗺️', x: 40, y: 35, size: 120 }, { emoji: '✈️', x: 78, y: 10, size: 50 }, { emoji: '🧭', x: 8, y: 80, size: 46 }] },
]

export const sceneOf = (l: Learner): Scene => {
  const s = SCENES.find((x) => x.id === l.rewards?.scene)
  return s && s.unlocked(l) ? s : SCENES[0]
}
