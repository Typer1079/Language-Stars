export type Mode = 'reading' | 'spanish' | 'spelling' | 'tagalog' | 'japanese' | 'korean' | 'mandarin'
export const MODES: Mode[] = ['reading', 'spanish', 'spelling', 'tagalog', 'japanese', 'korean', 'mandarin']
export type AgeGroup = '3-4' | '5-6' | '7-8' | '9+' | 'adult'
export type StickerStyle = 'boy' | 'girl' | 'any'
export type LearnerKind = 'child' | 'self'

export const AGE_GROUPS: AgeGroup[] = ['3-4', '5-6', '7-8', '9+', 'adult']

export interface PlacedSticker {
  id: string
  emoji: string
  label: string
  /** Position as a percentage of the screen. */
  x: number
  y: number
  rot: number
  /** Starting size (older stickers); growing adds 0.25 per step on top. */
  scale?: number
  growCount?: number
  /** Stars spent on this sticker (buying + growing); selling refunds exactly this. */
  spent?: number
  /** Which album sticker this is ("treats-cupcake-cutie", "legend-stars-100"); older stickers have none. */
  item?: string
  /** Grow-up stickers: the subject they grow with and its best level when bought. */
  evo?: { subject: Mode; start: number }
}

/** A learner profile, stored in the `learners` table. */
/** Quests and badges already paid out, streak and shields (database update 020). */
export interface Rewards {
  /** Paid-out quest and badge ids ("d:2026-11-29:words", "w:2026-11-23", "b:words:gold"). */
  claimed?: string[]
  /** Days in a row with practice (or a shield), as of `streakDay`. */
  streak?: number
  streakDay?: string
  /** Streak shields ready to cover a missed day (0–2). */
  shields?: number
  /** Days a shield covered. */
  shielded?: string[]
  /** Day the last shield was earned (one per 7 days in a row). */
  shieldDay?: string
  /** Sticker wall scene. */
  scene?: string
  /** Saved sticker wall view: zoom, and the wall's size (px) when saved, so practice shows it the same way. */
  wall?: { zoom: number; w: number; h: number }
}

export interface Learner {
  id: string
  display_name: string
  kind: LearnerKind
  age_group: AgeGroup
  sticker_style: StickerStyle
  /** Profile character (an emoji); null = default from the profile. */
  avatar?: string | null
  mode: Mode
  reading_level: number
  spanish_level: number
  /** Highest level ever reached; level-up bonuses are only paid for new highs. */
  reading_best: number
  spanish_best: number
  /** Spelling Bee path (needs database update 008; missing on older databases). */
  spelling_level?: number
  spelling_best?: number
  /**
   * Level and best level per subject, from the learner_subjects table (database update 014/015).
   * Read and change these through src/lib/subjects.ts, which keeps them and the columns above in step.
   */
  levels?: Partial<Record<Mode, { level: number; best: number }>>
  lifetime_stars: number
  spendable_stars: number
  /** Mastered words per level: "1".."5" for reading, "1_es".."6_es" for Spanish. */
  mastered: Record<string, string[]>
  stickers: PlacedSticker[]
  rewards?: Rewards
  /** Learned words and when each comes back for review (database update 023; see src/lib/review.ts). */
  review?: Partial<Record<Mode, Record<string, [number, number, number]>>>
  updated_at?: string
}

export type LearnerDraft = Omit<Learner, 'id' | 'updated_at'>

export function newLearnerDraft(name: string, kind: LearnerKind, age: AgeGroup, style: StickerStyle): LearnerDraft {
  return {
    display_name: name,
    kind,
    age_group: age,
    sticker_style: style,
    mode: age === 'adult' ? 'spanish' : 'reading',
    reading_level: 1,
    spanish_level: 1,
    reading_best: 1,
    spanish_best: 1,
    lifetime_stars: 0,
    spendable_stars: 0,
    mastered: {},
    stickers: [],
  }
}

export function newId(prefix = 'stk'): string {
  const rand = crypto.getRandomValues(new Uint32Array(2))
  return `${prefix}_${Date.now().toString(36)}_${rand[0].toString(36)}${rand[1].toString(36)}`
}
