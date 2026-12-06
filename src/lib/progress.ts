import type { Learner, Mode } from './types'
import { MAX_LEVEL, READING_LEVELS, SPANISH_LEVELS, SPELLING_LEVELS } from './curriculum'
import type { SpanishEntry } from './wordBanks'
import type { SpellEntry } from './spellingWords'
import { LANGUAGE_LEVELS } from './languages'
import { subject, subjectBest, subjectLevel, withSubjectLevel } from './subjects'
import { dayNumber, dueReviews, hasReview, learned, reviewed } from './review'

/** One word to practice. `target` is what the learner must say out loud. */
export interface PracticeItem {
  /** Key used for mastery (the English word in both modes). */
  key: string
  target: string
  spanish?: SpanishEntry
  /** Spelling Bee word details (definition, part of speech, sentence, origin). */
  spell?: SpellEntry
  /** Stretch item from a higher level, mixed in to spot learners who are ready to jump ahead. */
  stretchLevel?: number
  /** Level this item belongs to (languages: other items of the same level are checked as rivals). */
  level?: number
  /** A word learned at this earlier level, back for review (src/lib/review.ts). */
  reviewLevel?: number
}

export const ROUND_SIZE = 10
/** Each round mixes in this many items from higher levels (at +2, +4 and +6). */
export const STRETCH_STEPS = [2, 4, 6]
/** Master this many of a level's 10 items (without help) to move up. */
export const LEVEL_UP_AT = 8
/** Languages: mastered items at this level before bonus items from higher levels appear. */
export const LANGUAGE_STRETCH_AFTER = 5

/** Highest level in a subject (100; the newer language paths have 30 so far). */
export function maxLevel(mode?: Mode): number {
  return (mode && subject(mode).language?.maxLevel) || MAX_LEVEL
}

export function levelOf(l: Partial<Pick<Learner, 'reading_level' | 'spanish_level' | 'spelling_level'>>, mode: Mode): number {
  return subjectLevel(l, mode)
}

export function bestOf(l: Pick<Learner, 'reading_level' | 'spanish_level' | 'spelling_level' | 'reading_best' | 'spanish_best' | 'spelling_best'>, mode: Mode): number {
  return subjectBest(l, mode)
}

export function activeLevel(l: Pick<Learner, 'mode' | 'reading_level' | 'spanish_level' | 'spelling_level'>): number {
  return levelOf(l, l.mode)
}

export function masteryKey(level: number, mode: Mode): string {
  return `${level}${subject(mode).masterySuffix}`
}

export function levelItems(level: number, mode: Mode): PracticeItem[] {
  if (mode === 'spelling') {
    return (SPELLING_LEVELS[level] ?? SPELLING_LEVELS[1]).map((e) => ({ key: e.word.toLowerCase(), target: e.word, spell: e }))
  }
  if (subject(mode).language) {
    const levels = mode === 'spanish' ? SPANISH_LEVELS : LANGUAGE_LEVELS[mode]
    return (levels[level] ?? levels[1]).map((e) => ({ key: e.en.toLowerCase(), target: e.say ?? e.es, spanish: e, level }))
  }
  return (READING_LEVELS[level] ?? READING_LEVELS[1]).map((w) => ({ key: w.toLowerCase(), target: w }))
}

export function unmasteredItems(l: Learner, level = activeLevel(l)): PracticeItem[] {
  const done = new Set((l.mastered[masteryKey(level, l.mode)] ?? []).map((w) => w.toLowerCase()))
  return levelItems(level, l.mode).filter((it) => !done.has(it.key))
}

export function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Higher-level items to test whether the learner can skip ahead (one each from +2, +4, +6). */
export function pickStretch(l: Learner, rand: () => number = Math.random): PracticeItem[] {
  const level = activeLevel(l)
  const out: PracticeItem[] = []
  // Languages: no harder items until half of this level is mastered (or the learner has been higher),
  // so a beginner isn't asked for words nobody has taught them yet.
  if (subject(l.mode).language && bestOf(l, l.mode) <= level && levelItems(level, l.mode).length - unmasteredItems(l, level).length < LANGUAGE_STRETCH_AFTER) return out
  for (const step of STRETCH_STEPS) {
    const at = Math.min(level + step, maxLevel(l.mode))
    if (at <= level || out.some((o) => o.stretchLevel === at)) continue
    const pool = unmasteredItems(l, at)
    const it = shuffle(pool.length ? pool : levelItems(at, l.mode), rand)[0]
    if (it) out.push({ ...it, stretchLevel: at })
  }
  return out
}

/** Levels below the current one whose words are added to review the first time (learners from before review). */
export const REVIEW_SEED_LEVELS = 5

/**
 * Learners who passed levels before words were remembered for review: put the words of the last
 * few passed levels into review once, spread over the next week so they trickle back.
 */
export function seedReview(l: Learner, today = dayNumber()): Learner {
  if (!hasReview(l.mode) || l.review?.[l.mode]) return l
  const level = activeLevel(l)
  const book: Record<string, [number, number, number]> = {}
  let i = 0
  for (let at = level - 1; at >= Math.max(1, level - REVIEW_SEED_LEVELS); at--) {
    for (const it of levelItems(at, l.mode)) {
      if (book[it.key]) continue
      book[it.key] = [1, today + (i % 7), at]
      i += 1
    }
  }
  return { ...l, review: { ...(l.review ?? {}), [l.mode]: book } }
}

/** Review words from earlier levels that are due, as practice items. */
export function pickReview(l: Learner, today?: number): PracticeItem[] {
  const level = activeLevel(l)
  return dueReviews(l, level, today).map(({ word, level: at }) => {
    const it = levelItems(at, l.mode).find((i) => i.key === word) ?? { key: word, target: word }
    return { ...it, reviewLevel: at }
  })
}

/**
 * A round is always 10 items: up to 7 from this level (not-yet-mastered first, then review)
 * plus 3 stretch items from higher levels, mixed in at spots 3, 6 and 9. Reading: up to 2 of the
 * level's spots go to learned words from earlier levels that are due again (spots 4 and 8).
 */
export function pickRound(l: Learner, rand: () => number = Math.random, today?: number): PracticeItem[] {
  const level = activeLevel(l)
  const stretch = pickStretch(l, rand)
  const back = pickReview(l, today)
  const backKeys = new Set(back.map((i) => i.key))
  const fresh = shuffle(unmasteredItems(l, level).filter((i) => !backKeys.has(i.key)), rand)
  const freshKeys = new Set(fresh.map((i) => i.key))
  const review = shuffle(levelItems(level, l.mode).filter((i) => !freshKeys.has(i.key) && !backKeys.has(i.key)), rand)
  const base = [...fresh, ...review].slice(0, ROUND_SIZE - stretch.length - back.length)
  const out = [...base]
  stretch.forEach((it, i) => out.splice(Math.min(2 + i * 3, out.length), 0, it))
  back.forEach((it, i) => out.splice(Math.min(3 + i * 4, out.length), 0, it))
  return out
}

/** Challenge rounds: a short test a few levels up, offered after a perfect round. */
export const CHALLENGE_JUMP = 3
export const CHALLENGE_SIZE = 5
export const CHALLENGE_PASS = 4

export function pickChallenge(l: Learner, level: number, rand: () => number = Math.random): PracticeItem[] {
  return shuffle(levelItems(level, l.mode), rand).slice(0, CHALLENGE_SIZE)
}

export function setLevel(l: Learner, level: number): Learner {
  const lvl = Math.min(Math.max(1, Math.round(level) || 1), maxLevel(l.mode))
  return withSubjectLevel(l, l.mode, lvl)
}

export function bestLevel(l: Pick<Learner, 'mode' | 'reading_best' | 'spanish_best' | 'spelling_best' | 'reading_level' | 'spanish_level' | 'spelling_level'>): number {
  return bestOf(l, l.mode)
}

/** Removes this mode's mastered lists for levels at or above `fromLevel` (or at or below, with `below`). */
function clearMastered(l: Learner, level: number, below: boolean): Record<string, string[]> {
  const suffix = subject(l.mode).masterySuffix
  return Object.fromEntries(
    Object.entries(l.mastered).filter(([k]) => {
      if (k.replace(/^\d+/, '') !== suffix) return true
      const n = parseInt(k, 10)
      return below ? n > level : n < level
    }),
  )
}

export interface SolveResult {
  learner: Learner
  leveledUpTo: number | null
  bonus: number
}

/**
 * A word was said correctly: +1 star. Words said without the coach's help count as mastered.
 * Mastering 8 of a level's 10 words moves up a level with a bonus of (level x 5) stars.
 */
export function solveWord(l: Learner, item: PracticeItem, coached: boolean, opts: { challenge?: boolean } = {}): SolveResult {
  let next: Learner = { ...l, lifetime_stars: l.lifetime_stars + 1, spendable_stars: l.spendable_stars + 1 }
  // A word back for review: a star, and it moves further out (or comes back soon if Iris helped).
  if (item.reviewLevel) return { learner: reviewed(next, item.key, !coached && !opts.challenge), leveledUpTo: null, bonus: 0 }
  // Challenge items belong to a higher level: they earn a star but don't count toward this level.
  if (coached || opts.challenge) return { learner: next, leveledUpTo: null, bonus: 0 }
  // Stretch items: remembered as mastered in their own (higher) level, for when the learner gets there.
  if (item.stretchLevel) {
    const sk = masteryKey(item.stretchLevel, l.mode)
    const sl = next.mastered[sk] ?? []
    if (!sl.includes(item.key)) next = { ...next, mastered: { ...next.mastered, [sk]: [...sl, item.key] } }
    return { learner: learned(next, item.key, item.stretchLevel), leveledUpTo: null, bonus: 0 }
  }

  const level = activeLevel(l)
  const key = masteryKey(level, l.mode)
  const list = next.mastered[key] ?? []
  if (!list.includes(item.key)) next = { ...next, mastered: { ...next.mastered, [key]: [...list, item.key] } }
  next = learned(next, item.key, level)

  const total = levelItems(level, l.mode).length
  if (total - unmasteredItems(next, level).length >= Math.min(LEVEL_UP_AT, total) && level < maxLevel(l.mode)) {
    // Bonus only for reaching a new high, so dropping back and re-climbing doesn't pay twice.
    const bonus = level + 1 > bestLevel(l) ? level * 5 : 0
    // Finished levels don't need their word lists any more; keep the record small.
    const mastered = clearMastered(next, level, true)
    next = setLevel({ ...next, mastered, lifetime_stars: next.lifetime_stars + bonus, spendable_stars: next.spendable_stars + bonus }, level + 1)
    return { learner: next, leveledUpTo: level + 1, bonus }
  }
  return { learner: next, leveledUpTo: null, bonus: 0 }
}

/** How close the learner is to the next level: items mastered at this level, and how many are needed. */
export function levelProgress(l: Learner): { done: number; needed: number } {
  const level = activeLevel(l)
  const total = levelItems(level, l.mode).length
  const needed = Math.min(LEVEL_UP_AT, total)
  return { done: Math.min(needed, total - unmasteredItems(l, level).length), needed }
}

/** A round with fewer than 40% of its words said without help (coach or Next) moves down a level. */
export const MOVE_DOWN_BELOW = 0.4
/** Rounds shorter than this don't count (e.g. only two words were left in a level). */
export const MIN_ROUND_FOR_MOVE_DOWN = 5

export interface RoundResult {
  learner: Learner
  movedDownTo: number | null
  /** Moved up a level (perfect round) or jumped ahead (challenge passed). */
  movedUpTo?: number | null
  bonus?: number
  /** After a perfect round: try a short challenge at this level next. */
  challengeAt?: number | null
  challenge?: 'passed' | 'missed' | null
  /** Jumped ahead because the stretch items were easy. */
  jumped?: boolean
}

function withBonus(l: Learner, bonus: number): Learner {
  return bonus ? { ...l, lifetime_stars: l.lifetime_stars + bonus, spendable_stars: l.spendable_stars + bonus } : l
}

/** Moves up to `to` (clearing finished levels' lists); bonus only when it's a new best level. */
function moveUp(l: Learner, to: number): { learner: Learner; bonus: number } {
  const from = activeLevel(l)
  const bonus = to > bestLevel(l) ? (to - 1) * 5 : 0
  const mastered = clearMastered(l, to - 1, true)
  return { learner: withBonus(setLevel({ ...l, mastered }, to), bonus), bonus: from === to ? 0 : bonus }
}

/**
 * End of a round: a rough round (lots of skips or coach help) means some of this level hasn't
 * stuck yet, so step back one level to practice it again. The learner climbs back up the same
 * way as before, by mastering every item in that level. Stars are never taken away.
 */
export function endRound(l: Learner, clean: number, attempts: number, opts: { challengeLevel?: number | null; stretchCleared?: number[] } = {}): RoundResult {
  const level = activeLevel(l)
  const top = maxLevel(l.mode)

  // Stretch items said without help: two cleared means jump to the lower of them; all three, to the highest.
  const cleared = [...new Set(opts.stretchCleared ?? [])].filter((n) => n > level).sort((a, b) => a - b)
  if (!opts.challengeLevel && cleared.length >= 2) {
    const to = cleared.length >= 3 ? cleared[cleared.length - 1] : cleared[0]
    const up = moveUp(l, Math.min(to, top))
    return { learner: up.learner, movedDownTo: null, movedUpTo: to, bonus: up.bonus, jumped: true }
  }

  // Result of a challenge round.
  if (opts.challengeLevel) {
    if (clean >= CHALLENGE_PASS && opts.challengeLevel > level) {
      const up = moveUp(l, opts.challengeLevel)
      return { learner: up.learner, movedDownTo: null, movedUpTo: opts.challengeLevel, bonus: up.bonus, challenge: 'passed' }
    }
    return { learner: l, movedDownTo: null, challenge: 'missed' }
  }

  // Perfect full round with no coach help: move up now, then offer a challenge a few levels higher.
  if (attempts >= ROUND_SIZE - STRETCH_STEPS.length && clean === attempts && level < top) {
    const up = moveUp(l, level + 1)
    const target = Math.min(level + CHALLENGE_JUMP, top)
    return { learner: up.learner, movedDownTo: null, movedUpTo: level + 1, bonus: up.bonus, challengeAt: target > level + 1 ? target : null }
  }

  if (attempts < MIN_ROUND_FOR_MOVE_DOWN || level <= 1 || clean / attempts >= MOVE_DOWN_BELOW) return { learner: l, movedDownTo: null }
  const lower = level - 1
  const mastered = clearMastered(l, lower, false)
  return { learner: setLevel({ ...l, mastered }, lower), movedDownTo: lower }
}

/** Lifetime-star milestones that open the sticker shop. */
export const MILESTONES = [1, 5, 10]

export function newMilestone(before: number, after: number): number | null {
  for (const m of MILESTONES) if (before < m && after >= m) return m
  return null
}
