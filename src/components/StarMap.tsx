import { useState } from 'react'
import { availableSubjects } from '../lib/learnersApi'
import { maxLevel } from '../lib/progress'
import { CONSTELLATION_NAMES, skyFor, starsLit, type Constellation } from '../lib/starmap'
import { subjectBest, subjectLevel } from '../lib/subjects'
import type { Learner, Mode } from '../lib/types'

// Fixed night colors (hex, not theme colors), so the sky stays dark with bright stars in light and dark mode.
const C = {
  night: 'linear-gradient(180deg, #070b1f 0%, #141a46 55%, #0c1230 100%)',
  card: '#0e1433',
  cardDone: '#2a2208',
  gold: '#fbbf24',
  goldSoft: '#fde68a',
  dim: '#64748b',
  line: '#334155',
  text: '#e0e7ff',
  muted: '#a5b4fc',
}

/** "Fill your sky!": a constellation for every 10 levels, one star per level. */
export function StarMap({ learner }: { learner: Learner }) {
  const started = availableSubjects().filter((s) => s.id === learner.mode || subjectBest(learner, s.id) > 1)
  const [mode, setMode] = useState<Mode>(learner.mode)
  const s = started.find((x) => x.id === mode) ?? started[0]
  const sky = skyFor(learner, s.id, subjectLevel(learner, s.id))
  const lit = starsLit(sky)
  const total = maxLevel(s.id)
  const done = sky.filter((c) => c.complete).length

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Whose sky">
        {started.map((x) => {
          const on = x.id === s.id
          return (
            <button key={x.id} type="button" aria-pressed={on} onClick={() => setMode(x.id)}
              className="rounded-full border-2 px-3 py-1.5 text-sm font-bold"
              style={on ? { background: '#312e81', borderColor: '#312e81', color: '#fff' } : { background: '#fff', borderColor: '#cbd5e1', color: '#1e293b' }}>
              {x.icon} {x.shortLabel}
            </button>
          )
        })}
      </div>
      <div className="rounded-3xl p-4 shadow-inner" style={{ background: C.night, color: C.text }}>
        <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
          <h3 className="font-kids text-xl font-bold" style={{ color: '#fff' }}>🌌 Fill your sky!</h3>
          <p className="text-base font-black" style={{ color: C.goldSoft }} data-testid="sky-count">
            ⭐ {lit} of {total} stars lit
          </p>
        </div>
        <div className="mb-2 h-3 overflow-hidden rounded-full" style={{ background: '#1e293b' }} aria-hidden="true">
          <div className="h-full rounded-full" style={{ width: `${(lit / Math.max(1, total)) * 100}%`, background: `linear-gradient(90deg, ${C.gold}, ${C.goldSoft})` }} />
        </div>
        <p className="mb-3 text-sm font-semibold" style={{ color: C.muted }}>
          {done} of {sky.length} constellation{sky.length === 1 ? '' : 's'} complete · each star is a level of {s.label}
        </p>
        <Legend />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {sky.map((c) => <Sky key={c.index} c={c} />)}
        </div>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Constellations: {CONSTELLATION_NAMES.slice(0, sky.length).join(', ')}.</p>
    </div>
  )
}

function Legend() {
  const item = (icon: React.ReactNode, label: string) => (
    <span className="flex items-center gap-1.5">{icon}<span>{label}</span></span>
  )
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold" style={{ color: C.text }} aria-label="What the stars mean">
      {item(<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill={C.gold} /></svg>, 'Lit: level passed')}
      {item(<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke={C.dim} strokeWidth="2" /><circle cx="8" cy="8" r="5.5" fill="none" stroke={C.gold} strokeWidth="2.5" strokeDasharray="17 40" transform="rotate(-90 8 8)" /></svg>, 'Filling up: learning its words')}
      {item(<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.5" fill="none" stroke={C.dim} strokeWidth="1.8" /></svg>, 'Not yet')}
    </div>
  )
}

function Sky({ c }: { c: Constellation }) {
  const litHere = c.stars.filter((s) => s.light >= 1).length
  const started = c.stars.some((s) => s.light > 0)
  return (
    <figure className="rounded-2xl border-2 p-2" style={{ background: c.complete ? C.cardDone : C.card, borderColor: c.complete ? C.gold : started ? '#4f46e5' : '#1e293b' }}>
      <figcaption className="flex items-center justify-between gap-2 px-1 pb-1">
        <span className="text-sm font-bold" style={{ color: c.complete ? C.goldSoft : started ? '#fff' : C.muted }}>{c.complete ? '✨ ' : ''}{c.name}</span>
        <span className="rounded-full px-2 py-0.5 text-xs font-black" data-testid="constellation-count"
          style={litHere ? { background: C.gold, color: '#1c1300' } : { background: '#1e293b', color: C.muted }}>
          {litHere}/10 ⭐
        </span>
      </figcaption>
      <svg viewBox="0 0 300 180" className="w-full" role="img" aria-label={`${c.name}: levels ${c.index * 10 + 1} to ${c.index * 10 + 10}, ${litHere} of 10 stars lit`}>
        {c.stars.slice(1).map((s, i) => {
          const a = c.stars[i]
          const on = a.light >= 1 && s.light >= 1
          return <line key={s.level} x1={a.x} y1={a.y} x2={s.x} y2={s.y} stroke={on ? C.gold : C.line} strokeWidth={on ? 2.5 : 1.5} strokeDasharray={on ? undefined : '4 5'} strokeLinecap="round" />
        })}
        {c.stars.map((s) => {
          const full = s.light >= 1
          const part = !full && s.light > 0
          const ring = 2 * Math.PI * 7
          return (
            <g key={s.level}>
              {full && <circle cx={s.x} cy={s.y} r={14} fill={C.gold} opacity={0.25} />}
              {full && <circle cx={s.x} cy={s.y} r={7.5} fill={C.gold} stroke="#fff7d6" strokeWidth={1.5} />}
              {part && (
                <>
                  <circle cx={s.x} cy={s.y} r={7} fill="#1e293b" stroke={C.dim} strokeWidth={2} />
                  <circle cx={s.x} cy={s.y} r={7} fill="none" stroke={C.gold} strokeWidth={3} strokeLinecap="round"
                    strokeDasharray={`${ring * s.light} ${ring}`} transform={`rotate(-90 ${s.x} ${s.y})`} />
                  <circle cx={s.x} cy={s.y} r={2 + s.light * 2.5} fill={C.goldSoft} />
                </>
              )}
              {!full && !part && <circle cx={s.x} cy={s.y} r={5} fill="#0b1026" stroke={C.dim} strokeWidth={1.8} />}
              {s.current && (
                <>
                  <circle cx={s.x} cy={s.y} r={11} fill="none" stroke="#a5b4fc" strokeWidth={2}>
                    <animate attributeName="r" values="10;14;10" dur="2s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="1;0.3;1" dur="2s" repeatCount="indefinite" />
                  </circle>
                  <text x={s.x} y={s.y - 16} textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff" stroke="#0b1026" strokeWidth={3} paintOrder="stroke">
                    You {part ? `${Math.round(s.light * 100)}%` : 'are here'}
                  </text>
                </>
              )}
              <text x={s.x} y={s.y + 21} textAnchor="middle" fontSize="11" fontWeight="800" fill={full ? C.goldSoft : part ? '#fff' : C.dim}
                stroke="#0b1026" strokeWidth={3} paintOrder="stroke">{s.level}</text>
            </g>
          )
        })}
      </svg>
      <div className="flex items-center gap-2 px-1 pt-1">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: '#1e293b' }} aria-hidden="true">
          <div className="h-full rounded-full" style={{ width: `${litHere * 10}%`, background: C.gold }} />
        </div>
        <span className="text-[11px] font-bold" style={{ color: C.muted }}>Levels {c.index * 10 + 1}–{c.index * 10 + 10}</span>
      </div>
    </figure>
  )
}
