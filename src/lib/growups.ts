/**
 * Grow-up stickers: they change form as the learner levels up in the subject they were bought in
 * (🥚 → 🐣 → 🐥 → 🦅). Stage 2 after 1 new level, stage 3 after 3, stage 4 after 6.
 */
import { subjectBest } from './subjects'
import type { Learner, PlacedSticker } from './types'

export const GROW_STEPS = [0, 1, 3, 6]

/** Each chain: its pack item id (made from the first stage's name) and the four stages. */
export const GROW_CHAINS: { id: string; cost: number; stages: [string, string][] }[] = [
  { id: 'growups-mystery-egg', cost: 2, stages: [['🥚', 'Mystery Egg'], ['🐣', 'Hatchling'], ['🐥', 'Chirpy Chick'], ['🦅', 'Sky Eagle']] },
  { id: 'growups-tiny-seed', cost: 2, stages: [['🌰', 'Tiny Seed'], ['🌱', 'Little Sprout'], ['🪴', 'Leafy Plant'], ['🌳', 'Mighty Tree']] },
  { id: 'growups-dragon-egg', cost: 3, stages: [['🥚', 'Dragon Egg'], ['🦎', 'Baby Lizard'], ['🐊', 'Big Croc'], ['🐉', 'Grand Dragon']] },
  { id: 'growups-new-moon', cost: 2, stages: [['🌑', 'New Moon'], ['🌒', 'Crescent Moon'], ['🌓', 'Half Moon'], ['🌕', 'Full Moon']] },
  { id: 'growups-sparkle', cost: 2, stages: [['✨', 'Sparkle'], ['⭐', 'Little Star'], ['🌟', 'Bright Star'], ['🌠', 'Shooting Star']] },
  { id: 'growups-canoe', cost: 3, stages: [['🛶', 'Canoe'], ['⛵', 'Sailboat'], ['🚤', 'Speedboat'], ['🚀', 'Rocket Ship']] },
  { id: 'growups-flower-bud', cost: 2, stages: [['🌱', 'Flower Bud'], ['🌷', 'Tulip'], ['🌻', 'Sunflower'], ['💐', 'Bouquet']] },
  { id: 'growups-caterpillar', cost: 2, stages: [['🐛', 'Caterpillar'], ['🐛', 'Hungry Caterpillar'], ['🦋', 'Butterfly'], ['🦋', 'Monarch Butterfly']] },
]

export const isGrowUp = (id?: string) => Boolean(id && GROW_CHAINS.some((c) => c.id === id))

/** Which stage (0–3) a grow-up sticker has reached. */
export function growStage(l: Learner, st: Pick<PlacedSticker, 'item' | 'evo'>): number {
  if (!st.evo) return 0
  const progress = subjectBest(l, st.evo.subject) - st.evo.start
  return GROW_STEPS.filter((s) => progress >= s).length - 1
}

/** Updates grow-up stickers to their current stage; also lists the ones that just grew. */
export function growUpStickers(l: Learner): { learner: Learner; grew: { from: string; to: string; label: string }[] } {
  const grew: { from: string; to: string; label: string }[] = []
  const stickers = l.stickers.map((st) => {
    const chain = GROW_CHAINS.find((c) => c.id === st.item)
    if (!chain || !st.evo) return st
    const [emoji, label] = chain.stages[growStage(l, st)]
    if (emoji === st.emoji && label === st.label) return st
    grew.push({ from: st.emoji, to: emoji, label })
    return { ...st, emoji, label }
  })
  return { learner: grew.length ? { ...l, stickers } : l, grew }
}

/** Levels still to go before a grow-up sticker's next stage (null at the last stage). */
export function levelsToNextStage(l: Learner, st: Pick<PlacedSticker, 'item' | 'evo'>): number | null {
  if (!st.evo) return null
  const stage = growStage(l, st)
  if (stage >= GROW_STEPS.length - 1) return null
  return GROW_STEPS[stage + 1] - (subjectBest(l, st.evo.subject) - st.evo.start)
}
