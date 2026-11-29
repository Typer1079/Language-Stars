/**
 * Phase 2 of "Say it. Star it. Collect it!": badges, daily and weekly quests, and day streaks with
 * streak shields. Progress is worked out from the learner's practice rounds; what has been paid out
 * (so nothing pays twice), shields and the current streak are kept in `learner.rewards`.
 */
import { buyMystery, ownedIds, SETS } from './album'
import type { RoundRecord } from './learnersApi'
import { subjectBest, SUBJECTS, subject } from './subjects'
import type { Learner, Mode, Rewards } from './types'

// ---- dates (the learner's own time zone) ----------------------------------------------------------

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00`)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}
/** The Monday that starts this date's week. */
export function weekKey(d: Date): string {
  const k = dayKey(d)
  return addDays(k, -((new Date(`${k}T12:00:00`).getDay() + 6) % 7))
}
const roundDay = (r: RoundRecord) => (r.created_at ? dayKey(new Date(r.created_at)) : '')

/** Small, stable hash: the same learner gets the same quests all day on every device. */
function hash(s: string): number {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

const claimed = (l: Learner) => new Set(l.rewards?.claimed ?? [])

// ---- quests --------------------------------------------------------------------------------------

export interface Quest {
  id: string
  icon: string
  title: string
  progress: number
  target: number
  stars: number
  /** Weekly quests also give a free mystery sticker. */
  sticker?: boolean
  weekly?: boolean
  done: boolean
  claimed: boolean
}

interface QuestTemplate {
  key: string
  icon: string
  title: (l: Learner, pick: Mode) => string
  target: number
  stars: number
  progress: (today: RoundRecord[], pick: Mode) => number
}

const sum = (rs: RoundRecord[], f: (r: RoundRecord) => number) => rs.reduce((n, r) => n + f(r), 0)

const DAILY: QuestTemplate[] = [
  { key: 'words', icon: '🗣️', title: () => 'Get 15 words on your own', target: 15, stars: 5, progress: (t) => sum(t, (r) => r.clean) },
  { key: 'rounds', icon: '🔁', title: () => 'Finish 2 rounds', target: 2, stars: 3, progress: (t) => t.length },
  { key: 'minutes', icon: '⏱️', title: () => 'Practice for 10 minutes', target: 10, stars: 5, progress: (t) => Math.floor(sum(t, (r) => r.seconds) / 60) },
  { key: 'great', icon: '🎯', title: () => 'Get 8 on your own in one round', target: 8, stars: 5, progress: (t) => Math.max(0, ...t.map((r) => r.clean)) },
  { key: 'subject', icon: '🧭', title: (_l, m) => `Do a round of ${subject(m).label}`, target: 1, stars: 5, progress: (t, m) => t.filter((r) => r.mode === m).length },
]

/** Today's three quests and this week's quest, with progress from the rounds. */
export function questsFor(l: Learner, rounds: RoundRecord[], now = new Date(), subjects = SUBJECTS): Quest[] {
  const today = dayKey(now)
  const week = weekKey(now)
  const todays = rounds.filter((r) => roundDay(r) === today)
  const got = claimed(l)
  const seed = hash(`${l.id}|${today}`)
  // Three different quests a day, picked the same way on every device.
  const order = DAILY.map((t, i) => ({ t, k: hash(`${seed}|${i}`) })).sort((a, b) => a.k - b.k).map((x) => x.t).slice(0, 3)
  // "Do a round of …": a subject they've started that isn't today's choice, or their current one.
  const started = subjects.filter((s) => s.id !== l.mode && (subjectBest(l, s.id) > 1 || rounds.some((r) => r.mode === s.id)))
  const pick = started.length ? started[seed % started.length].id : l.mode
  const out: Quest[] = order.map((t) => {
    const id = `d:${today}:${t.key}`
    const progress = Math.min(t.target, t.progress(todays, pick))
    return { id, icon: t.icon, title: t.title(l, pick), progress, target: t.target, stars: t.stars, done: progress >= t.target, claimed: got.has(id) }
  })
  const days = new Set(rounds.map(roundDay).filter((d) => d >= week && d <= addDays(week, 6)))
  const wid = `w:${week}`
  const wp = Math.min(4, days.size)
  out.push({ id: wid, icon: '📅', title: 'Practice on 4 different days this week', progress: wp, target: 4, stars: 15, sticker: true, weekly: true, done: wp >= 4, claimed: got.has(wid) })
  return out
}

// ---- badges --------------------------------------------------------------------------------------

export type Tier = 'bronze' | 'silver' | 'gold'
export const TIERS: Tier[] = ['bronze', 'silver', 'gold']
export const TIER_STARS: Record<Tier, number> = { bronze: 10, silver: 25, gold: 50 }
export const TIER_LOOK: Record<Tier, { label: string; ring: string; bg: string }> = {
  bronze: { label: 'Bronze', ring: 'ring-orange-400', bg: 'bg-orange-100' },
  silver: { label: 'Silver', ring: 'ring-slate-400', bg: 'bg-slate-100' },
  gold: { label: 'Gold', ring: 'ring-amber-400', bg: 'bg-amber-100' },
}

export interface BadgeDef {
  id: string
  icon: string
  name: string
  /** "{n}" is replaced with the next goal. */
  how: string
  goals: [number, number, number]
  /** Shown as "???" until the first tier is earned. */
  hidden?: boolean
  value: (l: Learner, rounds: RoundRecord[]) => number
}

const days = (rounds: RoundRecord[]) => [...new Set(rounds.map(roundDay).filter(Boolean))].sort()
const hourOf = (r: RoundRecord) => (r.created_at ? new Date(r.created_at).getHours() : 12)

/** Longest run of days in a row with practice (or a shield). */
export function bestStreak(dayList: string[]): number {
  let best = 0
  let run = 0
  let prev = ''
  for (const d of [...new Set(dayList)].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return best
}

export const BADGES: BadgeDef[] = [
  { id: 'words', icon: '🗣️', name: 'Word Power', how: 'Get {n} words on your own', goals: [100, 1000, 5000], value: (_l, r) => sum(r, (x) => x.clean) },
  { id: 'days', icon: '📅', name: 'Regular', how: 'Practice on {n} different days', goals: [7, 30, 100], value: (_l, r) => days(r).length },
  { id: 'streak', icon: '🔥', name: 'On Fire', how: 'Practice {n} days in a row', goals: [3, 7, 30], value: (l, r) => bestStreak([...days(r), ...(l.rewards?.shielded ?? [])]) },
  { id: 'perfect', icon: '💯', name: 'Perfectionist', how: 'Get every word on your own in {n} rounds', goals: [1, 10, 50], value: (_l, r) => r.filter((x) => x.items >= 5 && x.clean === x.items).length },
  { id: 'marathon', icon: '🏃', name: 'Marathon', how: 'Finish {n} rounds in one day', goals: [3, 5, 10], value: (_l, r) => Math.max(0, ...Object.values(r.reduce<Record<string, number>>((m, x) => { const d = roundDay(x); m[d] = (m[d] ?? 0) + 1; return m }, {}))) },
  { id: 'explorer', icon: '🧭', name: 'Explorer', how: 'Practice {n} different subjects', goals: [2, 4, 8], value: (_l, r) => new Set(r.map((x) => x.mode)).size },
  { id: 'polyglot', icon: '🌍', name: 'Polyglot', how: 'Pass Level 1 in {n} languages', goals: [2, 3, 5], value: (l) => SUBJECTS.filter((s) => s.language && subjectBest(l, s.id) >= 2).length },
  { id: 'collector', icon: '📒', name: 'Collector', how: 'Collect {n} different stickers', goals: [10, 30, 60], value: (l) => ownedIds(l).size },
  { id: 'earlybird', icon: '🌅', name: 'Early Bird', how: 'Practice before 8 in the morning {n} times', goals: [1, 5, 20], hidden: true, value: (_l, r) => r.filter((x) => x.created_at && hourOf(x) < 8).length },
  { id: 'nightowl', icon: '🦉', name: 'Night Owl', how: 'Practice after 8 at night {n} times', goals: [1, 5, 20], hidden: true, value: (_l, r) => r.filter((x) => x.created_at && hourOf(x) >= 20).length },
  { id: 'comeback', icon: '🎉', name: 'Comeback Kid', how: 'Come back after a week away {n} times', goals: [1, 2, 3], hidden: true, value: (_l, r) => { const d = days(r); return d.filter((x, i) => i > 0 && addDays(d[i - 1], 7) <= x).length } },
]

export interface BadgeStatus {
  badge: BadgeDef
  value: number
  /** Highest tier earned, if any. */
  tier: Tier | null
  /** The next goal, or null at gold. */
  next: number | null
}

export function badgeStatus(l: Learner, rounds: RoundRecord[]): BadgeStatus[] {
  return BADGES.map((badge) => {
    const value = badge.value(l, rounds)
    const reached = badge.goals.filter((g) => value >= g).length
    return { badge, value, tier: reached ? TIERS[reached - 1] : null, next: reached < 3 ? badge.goals[reached] : null }
  })
}

// ---- streaks and shields -------------------------------------------------------------------------

export const MAX_SHIELDS = 2

export interface StreakInfo {
  /** Days in a row up to today (or yesterday, if today has no practice yet). */
  current: number
  shields: number
  /** Practiced today? */
  today: boolean
}

/** Streak to show on the learner card, from what was saved at the end of the last round. */
export function savedStreak(l: Learner, now = new Date()): StreakInfo {
  const r = l.rewards
  const today = dayKey(now)
  const last = r?.streakDay
  const alive = last === today || last === addDays(today, -1) || (last === addDays(today, -2) && (r?.shields ?? 0) > 0)
  return { current: alive ? r?.streak ?? 0 : 0, shields: r?.shields ?? 0, today: last === today }
}

// ---- paying out at the end of a round ------------------------------------------------------------

export interface GoalEvents {
  quests: Quest[]
  badges: { badge: BadgeDef; tier: Tier }[]
  /** A shield covered a missed day. */
  shieldUsed: boolean
  /** A new shield was earned (every 7 days in a row). */
  shieldEarned: boolean
  streak: number
  /** Free stickers from weekly quests. */
  stickers: { emoji: string; label: string }[]
  stars: number
}

/**
 * Called after each round (with that round included in `rounds`): updates the streak and shields,
 * and pays out finished quests and newly earned badge tiers, once each.
 */
export function settleGoals(l: Learner, rounds: RoundRecord[], now = new Date(), rand: () => number = Math.random): { learner: Learner; events: GoalEvents } {
  const today = dayKey(now)
  const r: Rewards = { ...(l.rewards ?? {}) }
  const paid = new Set(r.claimed ?? [])
  const ev: GoalEvents = { quests: [], badges: [], shieldUsed: false, shieldEarned: false, streak: 0, stickers: [], stars: 0 }

  // Streak: a shield covers one missed day when the learner comes back the day after it.
  const practiced = new Set(days(rounds))
  const shielded = new Set(r.shielded ?? [])
  const covered = (d: string) => practiced.has(d) || shielded.has(d)
  const yesterday = addDays(today, -1)
  let shields = r.shields ?? 0
  if (practiced.has(today) && !covered(yesterday) && covered(addDays(today, -2)) && shields > 0) {
    shielded.add(yesterday)
    shields -= 1
    ev.shieldUsed = true
  }
  let streak = 0
  for (let d = covered(today) ? today : yesterday; covered(d); d = addDays(d, -1)) streak += 1
  if (practiced.has(today) && streak > 0 && streak % 7 === 0 && r.shieldDay !== today && shields < MAX_SHIELDS) {
    shields += 1
    r.shieldDay = today
    ev.shieldEarned = true
  }
  ev.streak = streak
  r.streak = streak
  r.streakDay = practiced.has(today) ? today : r.streakDay
  r.shields = shields
  r.shielded = [...shielded].sort().slice(-30)

  let next: Learner = { ...l, rewards: r }
  const pay = (id: string, stars: number) => {
    paid.add(id)
    ev.stars += stars
    next = { ...next, lifetime_stars: next.lifetime_stars + stars, spendable_stars: next.spendable_stars + stars }
  }

  for (const q of questsFor(next, rounds, now)) {
    if (!q.done || paid.has(q.id)) continue
    pay(q.id, q.stars)
    if (q.sticker) {
      // A free surprise sticker from a set that still has gaps (never a repeat).
      const sets = SETS.filter((s) => s.items.some((i) => !ownedIds(next).has(i.id)))
      const set = sets[Math.floor(rand() * sets.length) % Math.max(1, sets.length)]
      const got = set && buyMystery({ ...next, spendable_stars: next.spendable_stars + 2 }, set, rand)
      if (got) {
        next = { ...got.learner, spendable_stars: next.spendable_stars }
        ev.stickers.push({ emoji: got.item.emoji, label: got.item.label })
      }
    }
    ev.quests.push({ ...q, claimed: true })
  }

  for (const s of badgeStatus(next, rounds)) {
    for (const tier of TIERS.slice(0, s.tier ? TIERS.indexOf(s.tier) + 1 : 0)) {
      const id = `b:${s.badge.id}:${tier}`
      if (paid.has(id)) continue
      pay(id, TIER_STARS[tier])
      ev.badges.push({ badge: s.badge, tier })
    }
  }

  // Keep the list short: old daily and weekly quest ids can go after a few weeks.
  const cutoff = addDays(today, -21)
  r.claimed = [...paid].filter((id) => id.startsWith('b:') || (id.split(':')[1] ?? '') >= cutoff)
  return { learner: { ...next, rewards: { ...r } }, events: ev }
}
