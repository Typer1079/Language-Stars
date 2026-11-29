import { useEffect, useState } from 'react'
import { badgeStatus, MAX_SHIELDS, questsFor, savedStreak, TIER_LOOK, TIER_STARS, TIERS, type Quest } from '../lib/goals'
import { listRounds, rewardsAvailable, type RoundRecord } from '../lib/learnersApi'
import type { Learner } from '../lib/types'

/** Quests, streak and badges (the 🎯 tab of the collection). Progress comes from practice rounds. */
export function Goals({ learner }: { learner: Learner }) {
  const [rounds, setRounds] = useState<RoundRecord[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let live = true
    listRounds(learner.id, 3650).then((r) => { if (live) setRounds(r) }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [learner.id])

  if (error) return <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Couldn’t load practice history, so quests and badges can’t be shown right now.</p>
  if (!rounds) return <p className="text-sm text-slate-500">Loading…</p>

  const quests = questsFor(learner, rounds)
  const streak = savedStreak(learner)
  const badges = badgeStatus(learner, rounds)
  const daily = quests.filter((q) => !q.weekly)
  const weekly = quests.find((q) => q.weekly)

  return (
    <div className="space-y-4">
      {!rewardsAvailable() && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Quests and badges are shown, but stars for them are paid once database update 020 has been run.</p>
      )}

      <section aria-label="Streak" className="flex flex-wrap items-center gap-3 rounded-3xl border-2 border-orange-200 bg-gradient-to-r from-orange-50 to-amber-50 p-4">
        <span className="text-4xl" aria-hidden="true">🔥</span>
        <div className="min-w-0 flex-1">
          <p className="font-kids text-xl font-bold text-orange-900">{streak.current} day{streak.current === 1 ? '' : 's'} in a row</p>
          <p className="text-xs text-orange-900/80">{streak.today ? 'You practiced today. See you tomorrow!' : 'Practice today to keep it going.'} Every 7 days in a row earns a 🛡️ shield that covers one missed day.</p>
        </div>
        <span className="rounded-2xl bg-white px-3 py-2 text-center text-sm font-bold text-sky-800 ring-2 ring-sky-200" aria-label={`${streak.shields} of ${MAX_SHIELDS} streak shields`}>
          {'🛡️'.repeat(streak.shields) || '—'}<span className="block text-[10px] font-semibold text-slate-500">{streak.shields}/{MAX_SHIELDS} shields</span>
        </span>
      </section>

      <section aria-label="Today's quests" className="rounded-3xl border-2 border-indigo-100 bg-white p-4">
        <h3 className="mb-2 font-kids text-lg font-bold text-indigo-900">🎯 Today’s quests</h3>
        <ul className="space-y-2">{daily.map((q) => <QuestRow key={q.id} q={q} />)}</ul>
        {weekly && (
          <>
            <h3 className="mt-4 mb-2 font-kids text-lg font-bold text-indigo-900">📅 This week</h3>
            <ul><QuestRow q={weekly} /></ul>
          </>
        )}
        <p className="mt-2 text-[11px] text-slate-500">New quests every day. Stars are added at the end of the round that finishes a quest.</p>
      </section>

      <section aria-label="Badges" className="rounded-3xl border-2 border-amber-200 bg-white p-4">
        <h3 className="mb-1 font-kids text-lg font-bold text-amber-900">🏅 Badges</h3>
        <p className="mb-3 text-xs text-slate-500">Bronze +{TIER_STARS.bronze} ⭐, Silver +{TIER_STARS.silver} ⭐, Gold +{TIER_STARS.gold} ⭐. Some badges are secret until you find them!</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {badges.map((s) => {
            const secret = s.badge.hidden && !s.tier
            const prevGoal = s.tier ? s.badge.goals[TIERS.indexOf(s.tier)] : 0
            const pct = s.next ? Math.min(100, Math.round(((s.value - prevGoal) / (s.next - prevGoal)) * 100)) : 100
            return (
              <li key={s.badge.id} aria-label={secret ? 'Secret badge' : `${s.badge.name}${s.tier ? `, ${TIER_LOOK[s.tier].label}` : ''}`}
                className={`flex items-center gap-3 rounded-2xl border p-3 ${s.tier ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200'}`}>
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl ring-4 ${s.tier ? `${TIER_LOOK[s.tier].ring} ${TIER_LOOK[s.tier].bg}` : 'bg-slate-100 ring-slate-200'}`}
                  style={s.tier ? undefined : { filter: 'grayscale(1)', opacity: 0.5 }} aria-hidden="true">{secret ? '❔' : s.badge.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">
                    {secret ? '???' : s.badge.name}
                    {s.tier && <span className={`ml-1.5 rounded-full px-1.5 text-[10px] font-black ${TIER_LOOK[s.tier].bg}`}>{TIER_LOOK[s.tier].label}</span>}
                  </p>
                  <p className="text-[11px] text-slate-500">{secret ? 'A secret badge. Keep practicing to find it!' : s.next ? s.badge.how.replace('{n}', s.next.toLocaleString()) : 'All three tiers earned! 🎉'}</p>
                  {!secret && s.next && (
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.max(0, pct)}%` }} /></div>
                      <span className="text-[10px] font-bold text-slate-500">{Math.min(s.value, s.next).toLocaleString()}/{s.next.toLocaleString()}</span>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function QuestRow({ q }: { q: Quest }) {
  return (
    <li className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${q.done ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200'}`} aria-label={`${q.title}: ${q.progress} of ${q.target}${q.done ? ', done' : ''}`}>
      <span className="text-2xl" aria-hidden="true">{q.done ? '✅' : q.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-900">{q.title}</p>
        <div className="mt-1 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${q.done ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${(q.progress / q.target) * 100}%` }} /></div>
          <span className="text-[10px] font-bold text-slate-500">{q.progress}/{q.target}</span>
        </div>
      </div>
      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">+{q.stars} ⭐{q.sticker ? ' + 🎁' : ''}</span>
    </li>
  )
}
