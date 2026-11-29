import { describe, expect, it } from 'vitest'
import { badgeStatus, bestStreak, dayKey, questsFor, savedStreak, settleGoals, weekKey } from './goals'
import type { RoundRecord } from './learnersApi'
import type { Learner } from './types'

const base: Learner = {
  id: 'l1', display_name: 'Ethan', kind: 'child', age_group: '7-8', sticker_style: 'any', mode: 'reading',
  reading_level: 1, spanish_level: 1, reading_best: 1, spanish_best: 1, lifetime_stars: 0, spendable_stars: 0, mastered: {}, stickers: [],
}
const at = (day: string, hour = 15) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString()
const round = (day: string, over: Partial<RoundRecord> = {}): RoundRecord => ({
  learner_id: 'l1', mode: 'reading', level: 1, level_after: 1, items: 10, clean: 8, coached: 1, skipped: 1, stars: 8,
  questions: 0, questions_right: 0, seconds: 300, created_at: at(day), ...over,
})
const NOW = new Date('2026-11-29T16:00:00') // a Sunday

describe('dates', () => {
  it('weeks start on Monday', () => {
    expect(weekKey(NOW)).toBe('2026-11-23')
    expect(weekKey(new Date('2026-11-23T08:00:00'))).toBe('2026-11-23')
    expect(dayKey(NOW)).toBe('2026-11-29')
  })
  it('longest run of days', () => {
    expect(bestStreak(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06'])).toBe(3)
  })
})

describe('quests', () => {
  it('three daily quests that stay the same all day, plus a weekly one', () => {
    const a = questsFor(base, [], NOW)
    const b = questsFor(base, [], new Date('2026-11-29T21:00:00'))
    expect(a.map((q) => q.id)).toEqual(b.map((q) => q.id))
    expect(a.filter((q) => !q.weekly)).toHaveLength(3)
    expect(a.find((q) => q.weekly)?.title).toMatch(/4 different days/)
  })
  it('progress comes from today’s rounds', () => {
    const rounds = [round('2026-11-29', { clean: 9 }), round('2026-11-29', { clean: 7 }), round('2026-11-28', { clean: 10 })]
    const q = questsFor(base, rounds, NOW)
    const words = q.find((x) => x.id.endsWith(':words'))
    if (words) expect(words.progress).toBe(15)
    const rr = q.find((x) => x.id.endsWith(':rounds'))
    if (rr) expect(rr.done).toBe(true)
    expect(q.find((x) => x.weekly)?.progress).toBe(2)
  })
})

describe('settling after a round', () => {
  it('pays a finished quest once', () => {
    const rounds = [round('2026-11-24'), round('2026-11-25'), round('2026-11-27'), round('2026-11-29')]
    const first = settleGoals(base, rounds, NOW, () => 0.5)
    const weekly = first.events.quests.find((q) => q.weekly)
    expect(weekly?.stars).toBe(15)
    expect(first.events.stickers).toHaveLength(1) // weekly prize: a free surprise sticker
    expect(first.learner.stickers).toHaveLength(1)
    const again = settleGoals(first.learner, rounds, NOW, () => 0.5)
    expect(again.events.quests).toHaveLength(0)
    expect(again.events.badges).toHaveLength(0)
    expect(again.learner.lifetime_stars).toBe(first.learner.lifetime_stars)
  })

  it('badges pay each tier once, and secret ones stay secret until earned', () => {
    const rounds = Array.from({ length: 13 }, (_, i) => round(`2026-11-${String(10 + i).padStart(2, '0')}`, { clean: 10, items: 10 }))
    const s = settleGoals(base, rounds, NOW)
    const ids = s.events.badges.map((b) => `${b.badge.id}:${b.tier}`)
    expect(ids).toContain('words:bronze') // 130 words
    expect(ids).toContain('perfect:silver') // 13 perfect rounds
    expect(ids).toContain('days:bronze')
    expect(ids).not.toContain('days:silver')
    const status = badgeStatus(s.learner, rounds)
    expect(status.find((b) => b.badge.id === 'earlybird')?.tier).toBeNull()
    expect(settleGoals(s.learner, rounds, NOW).events.badges).toHaveLength(0)
  })

  it('streaks: a shield every 7 days in a row, and it covers one missed day', () => {
    const week = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'].map((d) => round(d))
    const s7 = settleGoals(base, week, new Date('2026-11-22T18:00:00'))
    expect(s7.events.streak).toBe(7)
    expect(s7.events.shieldEarned).toBe(true)
    expect(s7.learner.rewards?.shields).toBe(1)
    // Misses the 23rd, comes back on the 24th: the shield covers it.
    const back = settleGoals(s7.learner, [...week, round('2026-11-24')], new Date('2026-11-24T18:00:00'))
    expect(back.events.shieldUsed).toBe(true)
    expect(back.events.streak).toBe(9)
    expect(back.learner.rewards?.shields).toBe(0)
    expect(savedStreak(back.learner, new Date('2026-11-25T09:00:00'))).toMatchObject({ current: 9, today: false })
    expect(savedStreak(back.learner, new Date('2026-11-27T09:00:00')).current).toBe(0)
  })
})
