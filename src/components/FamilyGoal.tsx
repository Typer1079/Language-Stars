import { useEffect, useState } from 'react'
import { familyGoal, setFamilyGoal, type FamilyGoal as Goal } from '../lib/learnersApi'

const IDEAS = ['Family movie night', 'Pizza party', 'Trip to the park', 'Ice cream outing', 'Game night']
const TARGETS = [500, 1000, 2000, 5000]

/**
 * The family's shared star goal: every star any learner earns counts. Parents set it (readOnly
 * hides the controls, for linked learner devices). Hidden until database update 021 is run.
 */
export function FamilyGoal({ readOnly = false, refreshKey = 0 }: { readOnly?: boolean; refreshKey?: number }) {
  const [goal, setGoal] = useState<Goal | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(IDEAS[0])
  const [target, setTarget] = useState(1000)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    void familyGoal().then((g) => { if (live) setGoal(g) })
    return () => { live = false }
  }, [refreshKey])

  if (goal === undefined || (goal === null && readOnly)) return null

  const save = async (t: string | null) => {
    setError('')
    try {
      setGoal(await setFamilyGoal(t, target))
      setEditing(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save the goal.')
    }
  }

  if (editing || (goal === null && !readOnly && editing)) {
    return (
      <section aria-label="Set a family goal" className="mb-4 rounded-3xl border-2 border-teal-200 bg-white p-4 shadow-sm">
        <h2 className="font-kids text-lg font-bold text-teal-900">👨‍👩‍👧 Set a family goal</h2>
        <p className="mb-3 text-xs text-slate-500">Every star anyone in the family earns from now on counts toward it.</p>
        <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="fg-title">Reward</label>
        <input id="fg-title" list="fg-ideas" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)}
          className="mb-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <datalist id="fg-ideas">{IDEAS.map((i) => <option key={i} value={i} />)}</datalist>
        <p className="mb-2 mt-3 text-sm font-semibold text-slate-700">Stars needed</p>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Stars needed">
          {TARGETS.map((t) => (
            <button key={t} type="button" aria-pressed={target === t} onClick={() => setTarget(t)}
              className={`rounded-full px-3 py-1.5 text-sm font-bold ${target === t ? 'bg-teal-600 text-white' : 'bg-teal-50 text-teal-800 ring-1 ring-teal-200'}`}>{t.toLocaleString()} ⭐</button>
          ))}
        </div>
        {error && <p role="alert" className="mb-2 text-sm text-rose-700">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className="btn-primary btn-sm" disabled={!title.trim()} onClick={() => void save(title.trim())}>Start the goal</button>
          <button type="button" className="pill pill-slate" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </section>
    )
  }

  if (goal === null) {
    return (
      <button type="button" onClick={() => setEditing(true)}
        className="mb-4 flex w-full items-center gap-3 rounded-3xl border-2 border-dashed border-teal-300 bg-teal-50/60 px-4 py-3 text-left hover:bg-teal-50">
        <span className="text-3xl" aria-hidden="true">👨‍👩‍👧</span>
        <span><span className="block font-bold text-teal-900">Set a family goal</span><span className="text-xs text-teal-800">Pick a reward everyone earns together with their stars.</span></span>
      </button>
    )
  }

  const pct = Math.min(100, Math.round((goal.progress / goal.target) * 100))
  const done = goal.progress >= goal.target
  return (
    <section aria-label="Family goal" className={`mb-4 rounded-3xl border-2 p-4 shadow-sm ${done ? 'border-amber-300 bg-gradient-to-r from-amber-50 to-yellow-50' : 'border-teal-200 bg-white'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-kids text-lg font-bold text-teal-900">👨‍👩‍👧 Family goal: {goal.title}</h2>
        {!readOnly && <button type="button" className="pill pill-slate" onClick={() => setEditing(true)}>{done ? 'New goal' : 'Change'}</button>}
      </div>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={goal.target} aria-valuenow={Math.min(goal.progress, goal.target)} aria-label="Family stars toward the goal">
        <div className={`h-full rounded-full ${done ? 'bg-amber-400' : 'bg-gradient-to-r from-teal-400 to-emerald-500'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-sm font-semibold text-slate-700">
        {done ? `🎉 Goal reached! Time for: ${goal.title}` : `${goal.progress.toLocaleString()} of ${goal.target.toLocaleString()} ⭐ · ${(goal.target - goal.progress).toLocaleString()} to go, together!`}
      </p>
    </section>
  )
}
