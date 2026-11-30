/**
 * "Say it. Star it. Collect it!" — the sticker album and language passport.
 *
 * - Sets: every shop pack plus the Classics is a page in the album. A sticker counts as collected
 *   while it's on the learner's wall. Missing ones show as silhouettes, so there's always a next one.
 * - Rarity: Common (1 ⭐), Rare (2 ⭐), Epic (3 ⭐) in the shop. Legendary stickers can't be bought:
 *   they're earned (a full set, a level, a star milestone) and placed on the wall for free.
 * - Mystery sticker: a fixed price for a surprise from a set, always one the learner doesn't have yet.
 * - Passport: a stamp for each milestone level in every subject (languages at 5, 10, 20 and 30).
 *
 * Everything here is worked out from the learner's stickers and levels, so nothing extra is stored.
 */
import { STICKER_PACKS } from './stickerPacks'
import { STICKER_POOL, type StickerItem } from './stickerPool'
import { buySticker, MAX_STICKERS } from './stickers'
import { SUBJECTS, subjectBest, type Subject } from './subjects'
import { GROW_CHAINS } from './growups'
import { newId, type Learner, type Mode, type PlacedSticker } from './types'

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

export const RARITY: Record<Rarity, { label: string; ring: string; chip: string; glow: string }> = {
  common: { label: 'Common', ring: 'border-slate-200', chip: 'bg-slate-100 text-slate-700', glow: '' },
  rare: { label: 'Rare', ring: 'border-sky-400', chip: 'bg-sky-100 text-sky-800', glow: 'drop-shadow(0 0 6px rgb(56 189 248 / 0.7))' },
  epic: { label: 'Epic', ring: 'border-fuchsia-500', chip: 'bg-fuchsia-100 text-fuchsia-800', glow: 'drop-shadow(0 0 8px rgb(217 70 239 / 0.75))' },
  legendary: { label: 'Legendary', ring: 'border-amber-400', chip: 'bg-amber-100 text-amber-900', glow: 'drop-shadow(0 0 10px rgb(251 191 36 / 0.9))' },
}

export const rarityOf = (cost: number): Rarity => (cost >= 3 ? 'epic' : cost === 2 ? 'rare' : 'common')

export interface StickerSet {
  id: string
  name: string
  icon: string
  items: StickerItem[]
}

/** Album pages: the Classics, then each themed pack. */
export const SETS: StickerSet[] = [
  { id: 'classics', name: 'Classics', icon: '⭐', items: STICKER_POOL },
  ...STICKER_PACKS.map((p) => ({ id: p.id, name: p.name, icon: p.icon, items: p.items })),
]

const ALL_ITEMS = SETS.flatMap((s) => s.items)

/** Which album item a placed sticker is (older stickers have no id saved: matched by picture and name). */
export function itemIdOf(st: Pick<PlacedSticker, 'item' | 'emoji' | 'label'>): string | null {
  if (st.item) return st.item
  return ALL_ITEMS.find((i) => i.emoji === st.emoji && i.label === st.label)?.id ?? null
}

export function ownedIds(l: Pick<Learner, 'stickers'>): Set<string> {
  return new Set(l.stickers.map(itemIdOf).filter((x): x is string => Boolean(x)))
}

export function setProgress(l: Pick<Learner, 'stickers'>, set: StickerSet, owned = ownedIds(l)) {
  const have = set.items.filter((i) => owned.has(i.id)).length
  return { have, total: set.items.length, complete: have === set.items.length }
}

// ---- Legendary stickers -------------------------------------------------------------------------

export interface Legend {
  id: string
  emoji: string
  label: string
  /** How to earn it, shown while it's locked. */
  how: string
  earned: (l: Learner) => boolean
}

const languages = () => SUBJECTS.filter((s) => s.language)
/** Highest level ever reached in a subject. */
const best = (l: Learner, id: Mode) => subjectBest(l, id)
const setDone = (id: string) => (l: Learner) => setProgress(l, SETS.find((s) => s.id === id)!).complete

const SET_LEGENDS: Record<string, [string, string]> = {
  classics: ['💎', 'Diamond Classic'],
  treats: ['🍰', 'Golden Cake'],
  angels: ['💖', 'Angel Heart'],
  robots: ['👾', 'Robo Master'],
  cars: ['🎖️', 'Racing Legend'],
  moto: ['🌋', 'Volcano Rider'],
  sports: ['🏟️', 'Stadium Star'],
  growups: ['🦚', 'Grown-Up Garden'],
}

export const LEGENDS: Legend[] = [
  ...SETS.map((s): Legend => ({
    id: `legend-set-${s.id}`, emoji: SET_LEGENDS[s.id]?.[0] ?? '🏅', label: SET_LEGENDS[s.id]?.[1] ?? `${s.name} Master`,
    how: `Collect the whole ${s.name} set`, earned: setDone(s.id),
  })),
  { id: 'legend-stars-100', emoji: '🌟', label: 'Star Catcher', how: 'Earn 100 stars', earned: (l) => l.lifetime_stars >= 100 },
  { id: 'legend-stars-1000', emoji: '🌠', label: 'Shooting Star', how: 'Earn 1,000 stars', earned: (l) => l.lifetime_stars >= 1000 },
  { id: 'legend-stars-10000', emoji: '🌌', label: 'Galaxy Keeper', how: 'Earn 10,000 stars', earned: (l) => l.lifetime_stars >= 10000 },
  { id: 'legend-reading-25', emoji: '📚', label: 'Bookworm', how: 'Reach Reading Level 25', earned: (l) => best(l, 'reading') >= 25 },
  { id: 'legend-reading-50', emoji: '🦉', label: 'Wise Owl', how: 'Reach Reading Level 50', earned: (l) => best(l, 'reading') >= 50 },
  { id: 'legend-reading-100', emoji: '🧙', label: 'Word Wizard', how: 'Reach Reading Level 100', earned: (l) => best(l, 'reading') >= 100 },
  { id: 'legend-spelling-25', emoji: '🐝', label: 'Busy Bee', how: 'Reach Spelling Level 25', earned: (l) => best(l, 'spelling') >= 25 },
  { id: 'legend-spelling-50', emoji: '🏰', label: 'Spelling Castle', how: 'Reach Spelling Level 50', earned: (l) => best(l, 'spelling') >= 50 },
  { id: 'legend-language-10', emoji: '🌍', label: 'World Explorer', how: 'Reach Level 10 in any language', earned: (l) => languages().some((s) => best(l, s.id) >= 10) },
  { id: 'legend-polyglot', emoji: '🗺️', label: 'Polyglot', how: 'Pass Level 1 in 3 languages', earned: (l) => languages().filter((s) => best(l, s.id) >= 2).length >= 3 },
  { id: 'legend-passport', emoji: '🛂', label: 'Globetrotter', how: 'Collect 10 passport stamps', earned: (l) => passportStamps(l).filter((s) => s.earned).length >= 10 },
  { id: 'legend-collector', emoji: '🧸', label: 'Super Collector', how: 'Collect 30 different stickers', earned: (l) => ownedIds(l).size >= 30 },
  { id: 'legend-sets-3', emoji: '🎩', label: 'Master Collector', how: 'Complete 3 sticker sets', earned: (l) => SETS.filter((s) => setProgress(l, s).complete).length >= 3 },
]

export const isLegend = (st: Pick<PlacedSticker, 'item'>) => Boolean(st.item?.startsWith('legend-'))

export const earnedLegends = (l: Learner) => LEGENDS.filter((g) => g.earned(l))

/** Puts an earned legendary sticker on the wall (free). Null if not earned, already there, or the wall is full. */
export function placeLegend(l: Learner, id: string, rand: () => number = Math.random): Learner | null {
  const g = LEGENDS.find((x) => x.id === id)
  if (!g || !g.earned(l) || l.stickers.some((s) => s.item === id) || l.stickers.length >= MAX_STICKERS) return null
  const placed: PlacedSticker = { id: newId(), item: g.id, emoji: g.emoji, label: g.label, x: 30 + rand() * 40, y: 25 + rand() * 40, rot: Math.floor(rand() * 16) - 8, growCount: 0 }
  return { ...l, stickers: [...l.stickers, placed] }
}

// ---- Buying from the album ----------------------------------------------------------------------

/** Buys one particular sticker from an album page (to fill a gap). */
export function buyFromAlbum(l: Learner, item: StickerItem, rand: () => number = Math.random): Learner | null {
  return buySticker(l, { ...item, uid: newId(), rot: Math.floor(rand() * 24) - 12 }, rand)
}

export const MYSTERY_COST = 2

/** A surprise sticker from a set, always one the learner doesn't have. Null if none are left or they can't afford it. */
export function buyMystery(l: Learner, set: StickerSet, rand: () => number = Math.random): { learner: Learner; item: StickerItem } | null {
  const owned = ownedIds(l)
  const missing = set.items.filter((i) => !owned.has(i.id))
  if (!missing.length || l.spendable_stars < MYSTERY_COST || l.stickers.length >= MAX_STICKERS) return null
  const item = missing[Math.floor(rand() * missing.length) % missing.length]
  const bought = buySticker(l, { ...item, cost: MYSTERY_COST, uid: newId(), rot: Math.floor(rand() * 24) - 12 }, rand)
  return bought ? { learner: bought, item } : null
}

// ---- Passport -----------------------------------------------------------------------------------

/** Levels that earn a stamp: languages go to 30, Reading and Spelling Bee to 100. */
export function stampLevels(s: Subject): number[] {
  return s.language && s.language.maxLevel <= 30 ? [5, 10, 20, 30] : [10, 25, 50, 75, 100]
}

/** A friendly hello for each passport page. */
export const GREETING: Partial<Record<Mode, string>> = {
  reading: 'Happy reading!', spelling: 'Bee brilliant!', spanish: '¡Hola!', french: 'Bonjour !', portuguese: 'Olá!',
  tagalog: 'Kumusta!', japanese: 'Konnichiwa!', korean: 'Annyeong!', mandarin: 'Nǐ hǎo!', farsi: 'Salaam!',
}

export interface Stamp {
  key: string
  subject: Mode
  level: number
  earned: boolean
}

export function passportStamps(l: Learner, subjects: readonly Subject[] = SUBJECTS): Stamp[] {
  return subjects.flatMap((s) => stampLevels(s).map((level) => ({ key: `${s.id}-${level}`, subject: s.id, level, earned: best(l, s.id) >= level })))
}

/** Stamps and legendary stickers earned between two versions of a learner (for the round celebration). */
export function newlyEarned(before: Learner, after: Learner): { stamps: Stamp[]; legends: Legend[] } {
  const had = new Set(passportStamps(before).filter((s) => s.earned).map((s) => s.key))
  return {
    stamps: passportStamps(after).filter((s) => s.earned && !had.has(s.key)),
    legends: LEGENDS.filter((g) => g.earned(after) && !g.earned(before)),
  }
}

/** Rarity of a sticker on the wall (Common for older stickers that aren't in the album). */
export function rarityOfPlaced(st: Pick<PlacedSticker, 'item' | 'emoji' | 'label'>): Rarity {
  const id = itemIdOf(st)
  if (id?.startsWith('legend-')) return 'legendary'
  const item = id ? ALL_ITEMS.find((i) => i.id === id) : undefined
  return item ? rarityOf(item.cost) : 'common'
}

/**
 * Gives one of a learner's stickers to a brother or sister (parents' screen only). Legendary
 * stickers stay with whoever earned them; a grow-up starts growing with the new owner.
 */
export function giftSticker(from: Learner, to: Learner, stickerId: string, rand: () => number = Math.random): { from: Learner; to: Learner } | null {
  const st = from.stickers.find((s) => s.id === stickerId)
  if (!st || isLegend(st) || from.id === to.id || to.stickers.length >= MAX_STICKERS) return null
  const moved: PlacedSticker = {
    ...st, id: newId(), x: 10 + rand() * 72, y: 14 + rand() * 64,
    ...(st.evo ? { evo: { subject: to.mode, start: subjectBest(to, to.mode) } } : {}),
  }
  // A grow-up starts again from its first form with its new owner.
  const chain = GROW_CHAINS.find((c) => c.id === st.item)
  if (chain && st.evo) Object.assign(moved, { emoji: chain.stages[0][0], label: chain.stages[0][1] })
  return { from: { ...from, stickers: from.stickers.filter((s) => s.id !== stickerId) }, to: { ...to, stickers: [...to.stickers, moved] } }
}

/** Adult learners start their collection with the passport and quests; children start with stickers. */
export function startsWithPassport(l: Pick<Learner, 'age_group'>): boolean {
  return l.age_group === 'adult'
}
