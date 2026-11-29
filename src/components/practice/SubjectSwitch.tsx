import { useEffect, useId, useRef, useState } from 'react'
import { levelOf } from '../../lib/progress'
import { type Subject } from '../../lib/subjects'
import type { Learner, Mode } from '../../lib/types'

/**
 * Reading, Spelling Bee and a Languages tile. The Languages tile shows the language being
 * practiced (or the one furthest along); tapping it opens a list of every language to choose from.
 */
export function SubjectSwitch({ learner, subjects, onSwitch, variant, label }: {
  learner: Learner
  subjects: readonly Subject[]
  onSwitch: (m: Mode) => void
  variant: 'tabs' | 'card'
  label: string
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const others = subjects.filter((s) => !s.language)
  const langs = subjects.filter((s) => s.language)
  const current = langs.find((s) => s.id === learner.mode)
    ?? [...langs].sort((a, b) => levelOf(learner, b.id) - levelOf(learner, a.id))[0]
  const tabs = variant === 'tabs'
  const onLang = Boolean(current && learner.mode === current.id)

  // Close the list with Escape or a tap anywhere else.
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    const click = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', click)
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', click) }
  }, [open])

  const choose = (m: Mode) => {
    setOpen(false)
    if (m !== learner.mode) onSwitch(m)
  }
  // Every choice is a clear button: white with a border when not chosen; the subject's colors and a ✓ when chosen.
  const tile = (on: boolean, activeClass: string) =>
    `relative flex min-h-12 min-w-0 items-center justify-center rounded-2xl border-2 font-bold transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 ${
      tabs ? 'gap-2 px-2 py-2.5 font-kids text-sm sm:text-base' : 'flex-col gap-0.5 px-1 py-2 text-[12px] leading-tight'
    } ${on
      ? `${activeClass} border-white text-white shadow-md ring-2 ring-indigo-300/70`
      : 'border-slate-200 bg-white text-slate-700 shadow-sm hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow'}`
  const level = (s: Subject, on: boolean) => (
    <span className={`rounded-full px-1.5 text-[10px] font-bold ${on ? 'bg-white/30 text-white' : 'bg-slate-100 text-slate-600'}`}>L{levelOf(learner, s.id)}</span>
  )
  const check = (on: boolean) => on && (
    <span className="absolute -top-2 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] text-emerald-600 shadow ring-1 ring-emerald-200" aria-hidden="true">✓</span>
  )
  const body = (s: Subject, on: boolean) => (
    <>
      {check(on)}
      <span className={tabs ? 'text-lg' : 'text-xl'} aria-hidden="true">{s.icon}</span>
      <span className="truncate">{s.shortLabel}</span>{' '}
      {level(s, on)}
    </>
  )

  const langButton = current && (
    <button type="button" aria-expanded={open} aria-controls={panelId} aria-pressed={onLang}
      aria-label={`Languages: ${current.label}${onLang ? ' (practicing now)' : ''}. Choose a language`}
      onClick={() => setOpen((o) => !o)}
      className={`${tile(onLang, current.activeClass)} col-span-2 max-sm:min-h-14 max-sm:flex-row max-sm:gap-2 max-sm:px-3 max-sm:text-base sm:col-span-1 ${open && !onLang ? 'border-indigo-400' : ''}`}>
      {check(onLang)}
      <span className={tabs ? 'text-lg' : 'text-xl'} aria-hidden="true">{current.icon}</span>
      <span className="truncate">{current.shortLabel}</span>{' '}
      {tabs ? (
        <span className={`rounded-full px-1.5 text-[10px] font-bold max-sm:ml-auto max-sm:px-2.5 max-sm:py-1 max-sm:text-xs ${onLang ? 'bg-white/30 text-white' : 'bg-indigo-600 text-white'}`}>🌍{langs.length > 1 ? ` ${langs.length}` : ''}<span className="sm:hidden"> languages</span> {open ? '▴' : '▾'}</span>
      ) : (
        <>
          {level(current, onLang)}
          <span className={`mt-0.5 rounded-full px-1.5 text-[9px] font-bold whitespace-nowrap max-sm:mt-0 max-sm:ml-auto max-sm:px-2.5 max-sm:py-1 max-sm:text-xs ${onLang ? 'bg-white/30 text-white' : 'bg-indigo-600 text-white'}`}>
            🌍 {langs.length > 1 ? `${langs.length} languages` : 'Language'} {open ? '▴' : '▾'}
          </span>
        </>
      )}
    </button>
  )

  return (
    <div ref={wrap} className={tabs ? 'w-full max-w-2xl' : 'mt-3'}>
      {!tabs && <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Practice today</div>}
      <div role="group" aria-label={label}
        className={tabs ? 'grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white/90 p-2 shadow-sm sm:grid-cols-3' : 'grid grid-cols-2 gap-2 sm:grid-cols-3'}>
        {others.map((s) => {
          const on = learner.mode === s.id
          return (
            <button key={s.id} type="button" aria-pressed={on} onClick={() => choose(s.id)} className={tile(on, s.activeClass)}>{body(s, on)}</button>
          )
        })}
        {langButton}
      </div>
      {open && (
        <div id={panelId} role="group" aria-label="Choose a language"
          className="mt-1.5 rounded-2xl border border-indigo-200 bg-white p-2 shadow-lg">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-700">🌍 Choose a language to practice</span>
            <button type="button" className="flex h-10 w-10 items-center justify-center rounded-xl text-base font-bold text-slate-500 hover:bg-slate-100" onClick={() => setOpen(false)} aria-label="Close the language list">✕</button>
          </div>
          <div className={`grid gap-1.5 ${tabs ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
            {langs.map((s) => {
              const on = learner.mode === s.id
              return (
                <button key={s.id} type="button" aria-pressed={on} onClick={() => choose(s.id)}
                  className={`flex min-h-14 items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left transition active:scale-[0.98] ${on ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/60'}`}>
                  <span className="text-2xl" aria-hidden="true">{s.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold text-slate-900 sm:text-sm">{s.label}{on ? ' ✓' : ''}</span>
                    <span className="block text-[11px] font-semibold text-slate-500">Level {levelOf(learner, s.id)}{s.language?.beta ? ' · Beta' : ''}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
