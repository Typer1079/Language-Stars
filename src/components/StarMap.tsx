import { useState } from 'react'
import { availableSubjects } from '../lib/learnersApi'
import { maxLevel } from '../lib/progress'
import { CONSTELLATION_NAMES, skyFor, starsLit, type Constellation } from '../lib/starmap'
import { subjectBest, subjectLevel } from '../lib/subjects'
import type { Learner, Mode } from '../lib/types'

/** "Fill your sky!": a constellation for every 10 levels, one star per level. */
export function StarMap({ learner }: { learner: Learner }) {
  const started = availableSubjects().filter((s) => s.id === learner.mode || subjectBest(learner, s.id) > 1)
  const [mode, setMode] = useState<Mode>(learner.mode)
  const s = started.find((x) => x.id === mode) ?? started[0]
  const sky = skyFor(learner, s.id, subjectLevel(learner, s.id))
  const lit = starsLit(sky)

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Whose sky">
        {started.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === s.id} onClick={() => setMode(x.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${x.id === s.id ? 'bg-indigo-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>{x.icon} {x.shortLabel}</button>
        ))}
      </div>
      <div className="rounded-3xl bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 p-4 text-white shadow-inner">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-kids text-xl font-bold">🌌 Fill your sky!</h3>
          <p className="text-sm font-semibold text-indigo-200">{lit}/{maxLevel(s.id)} stars lit · {sky.filter((c) => c.complete).length}/{sky.length} constellations</p>
        </div>
        <p className="mb-3 text-xs text-indigo-200">Each star is a level of {s.label}. It glows brighter as you learn its words and shines once you pass it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {sky.map((c) => <Sky key={c.index} c={c} />)}
        </div>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Constellations: {CONSTELLATION_NAMES.slice(0, sky.length).join(', ')}.</p>
    </div>
  )
}

function Sky({ c }: { c: Constellation }) {
  const any = c.stars.some((s) => s.light > 0)
  return (
    <figure className={`rounded-2xl border p-2 ${c.complete ? 'border-amber-300/70 bg-amber-200/10' : 'border-white/10 bg-white/5'}`}>
      <svg viewBox="0 0 300 180" className="w-full" role="img" aria-label={`${c.name}: levels ${c.index * 10 + 1} to ${c.index * 10 + 10}, ${c.stars.filter((s) => s.light >= 1).length} of 10 stars lit`}>
        {c.stars.slice(1).map((s, i) => {
          const a = c.stars[i]
          const on = a.light >= 1 && s.light >= 1
          return <line key={s.level} x1={a.x} y1={a.y} x2={s.x} y2={s.y} stroke={on ? '#fde68a' : '#ffffff'} strokeOpacity={on ? 0.8 : 0.12} strokeWidth={on ? 1.6 : 1} strokeDasharray={on ? undefined : '3 4'} />
        })}
        {c.stars.map((s) => (
          <g key={s.level}>
            {s.light > 0 && <circle cx={s.x} cy={s.y} r={6 + s.light * 8} fill="#fde68a" opacity={0.12 + s.light * 0.2} />}
            <circle cx={s.x} cy={s.y} r={2.5 + s.light * 3} fill={s.light > 0 ? '#fef3c7' : '#64748b'} opacity={s.light > 0 ? 0.45 + s.light * 0.55 : 0.6}>
              {s.current && <animate attributeName="r" values={`${3 + s.light * 3};${6 + s.light * 3};${3 + s.light * 3}`} dur="2s" repeatCount="indefinite" />}
            </circle>
            <text x={s.x} y={s.y + 16} textAnchor="middle" fontSize="8" fill="#c7d2fe" opacity={s.current || s.light >= 1 ? 0.9 : 0.35}>{s.level}</text>
          </g>
        ))}
      </svg>
      <figcaption className="flex items-center justify-between px-1 text-xs font-bold">
        <span className={c.complete ? 'text-amber-200' : any ? 'text-indigo-100' : 'text-slate-400'}>{c.complete ? '✨ ' : ''}{c.name}</span>
        <span className="text-indigo-300">Levels {c.index * 10 + 1}–{c.index * 10 + 10}</span>
      </figcaption>
    </figure>
  )
}
