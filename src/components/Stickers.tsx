import { useEffect, useRef, useState } from 'react'
import { bringStickerForward, buySticker, growCost, growSticker, makeCatalog, MAX_GROW, MAX_STICKER_PX, moveSticker, sellSticker, sellValue, layoutSize, stickerLevel, stickerScale, tidyStickers, type CatalogItem } from '../lib/stickers'
import { GROW_STEPS, growStage, levelsToNextStage } from '../lib/growups'
import { subject } from '../lib/subjects'
import { FOR_YOU, loadPackChoice, savePackChoice, STICKER_PACKS } from '../lib/stickerPacks'
import { playChime } from '../lib/sfx'
import { ownedIds, RARITY, rarityOf, rarityOfPlaced } from '../lib/album'
import { SCENES, sceneOf, type Scene } from '../lib/scenes'
import type { ConfettiPiece } from '../lib/confetti'
import type { Learner, PlacedSticker } from '../lib/types'

type MoveFn = (id: string, x: number, y: number) => void
type WallLayout = NonNullable<Learner['rewards']>['wall']

/** Width of an element, kept up to date. */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setW(el.clientWidth)
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    window.addEventListener('resize', measure)
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  return [ref, w]
}

/** Large screens: stickers sit behind the words, choices and buttons (never over them) and can be dragged around the open space. */
export function StickerCanvas({ stickers, onMove, layout }: { stickers: PlacedSticker[]; onMove: MoveFn; layout?: WallLayout }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const size = layoutSize(layout, width) ?? 1
  return (
    <div ref={ref} className="pointer-events-none fixed inset-0 z-[5] overflow-hidden" aria-label="Your stickers">
      {stickers.map((st) => (
        <DraggableSticker key={st.id} st={st} onMove={onMove} size={size} />
      ))}
    </div>
  )
}

/** Phones and tablets: a sticker board below the practice card. Scroll down to see it and drag stickers around inside it. */
export function StickerBoard({ name, stickers, onMove, onShop, scene = SCENES[0], layout }: { name: string; stickers: PlacedSticker[]; onMove: MoveFn; onShop: () => void; scene?: Scene; layout?: WallLayout }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const size = layoutSize(layout, width) ?? 0.8
  // With a saved wall view, the board has the wall's shape, so everything sits where it was saved.
  const ratio = layout ? Math.max(0.45, Math.min(2.5, layout.w / layout.h)) : null
  return (
    <section id="sticker-board" className="relative z-20 mx-auto w-full max-w-4xl px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6" aria-label={`${name}'s sticker board`}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-kids text-lg font-bold text-indigo-900">🖼️ {name}'s sticker board</h2>
        <button type="button" onClick={onShop} className="pill pill-fuchsia">🏪 Shop</button>
      </div>
      <div ref={ref} className={`relative overflow-hidden rounded-3xl border-4 border-dashed border-fuchsia-200 shadow-inner ${ratio ? '' : 'h-[75vh] min-h-[420px]'}`}
        style={{ ...scene.style, ...(ratio ? { aspectRatio: String(ratio) } : {}) }} data-testid="sticker-board">
        <SceneDecor scene={scene} />
        {stickers.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-semibold text-slate-500">Earn stars and visit the shop — your stickers will live here!</p>
        )}
        {stickers.map((st) => (
          <DraggableSticker key={st.id} st={st} onMove={onMove} size={size} />
        ))}
      </div>
      <p className="mt-2 text-center text-xs font-semibold text-slate-500">Drag stickers to move them.{layout ? ' Arranged the way you saved it on your sticker wall.' : ''}</p>
    </section>
  )
}

function DraggableSticker({ st, onMove, size, badge, selected, onSelect }: {
  st: PlacedSticker; onMove: MoveFn; size: number; badge?: string | null; selected?: boolean; onSelect?: () => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null)

  // Positions are a percentage of whatever the sticker sits in (the screen, or the board).
  const toPct = (clientX: number, clientY: number) => {
    const d = drag.current!
    const box = el.current?.parentElement?.getBoundingClientRect() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
    const x = Math.max(0, Math.min(92, ((clientX - d.dx - box.left) / Math.max(box.width - 40, 1)) * 100))
    const y = Math.max(0, Math.min(90, ((clientY - d.dy - box.top) / Math.max(box.height - 40, 1)) * 100))
    return { x, y }
  }

  return (
    <div
      ref={el}
      className={`placed-sticker ${selected ? 'rounded-xl outline-4 outline-offset-2 outline-fuchsia-500 outline-dashed' : ''}`}
      title={`${st.label} • Level ${stickerLevel(st)} • drag to move`}
      style={{ left: `${st.x}%`, top: `${st.y}%`, fontSize: `${Math.min(MAX_STICKER_PX, Math.round(42 * stickerScale(st) * size))}px`, transform: `rotate(${st.rot}deg)`, filter: RARITY[rarityOfPlaced(st)].glow || undefined }}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: st.x, y: st.y, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!drag.current || !el.current) return
        const { x, y } = toPct(e.clientX, e.clientY)
        drag.current.x = x
        drag.current.y = y
        drag.current.moved = true
        el.current.style.left = `${x}%`
        el.current.style.top = `${y}%`
      }}
      onPointerUp={() => {
        const d = drag.current
        drag.current = null
        if (d && (d.x !== st.x || d.y !== st.y)) onMove(st.id, d.x, d.y)
        else onSelect?.()
      }}
      onPointerCancel={() => { drag.current = null }}
    >
      {st.emoji}
      {badge && (
        <span className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-fuchsia-600 px-1.5 py-px font-sans font-black text-white shadow ring-2 ring-white"
          style={{ fontSize: '10px', lineHeight: '14px', transform: `rotate(${-st.rot}deg)` }} aria-hidden="true">{badge}</span>
      )}
    </div>
  )
}

/**
 * A learner's sticker wall (no microphone): every sticker on one screen, with a zoom so giant ones
 * fit, each sticker's level, a list to find, grow or move any sticker, the shop, and "Save view" so
 * practice shows the stickers the same way.
 */
export function StickerWall({ learner, onChange, onClose }: {
  learner: Learner
  onChange: (l: Learner) => void
  onClose: () => void
}) {
  const [l, setL] = useState(learner)
  const board = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const saved = learner.rewards?.wall
  const [zoom, setZoom] = useState<number | null>(saved?.zoom ?? null) // null = fit automatically
  const [dirty, setDirty] = useState(false)
  const [note, setNote] = useState('')
  const [levels, setLevels] = useState(true)
  const [picked, setPicked] = useState<string | null>(null)
  const [shopOpen, setShopOpen] = useState(false)
  const biggest = Math.max(1, ...l.stickers.map((st) => stickerScale(st)))

  // "Fit": the biggest sticker takes at most about half the board's height.
  useEffect(() => {
    const measure = () => {
      const h = board.current?.clientHeight ?? 600
      setFit(Math.max(0.1, Math.min(1, (h * 0.5) / (42 * biggest))))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [biggest])

  const size = zoom ?? fit
  const apply = (next: Learner) => { setL(next); onChange(next) }
  const changeView = (z: number | null) => { setZoom(z); setDirty(true); setNote('') }
  // Lay everything out side by side at the current zoom, zooming out if they don't all fit.
  const tidy = () => {
    const el = board.current
    const { zoom: z, ...next } = tidyStickers(l, { width: el?.clientWidth ?? 1000, height: el?.clientHeight ?? 700, px: 42 * size })
    changeView(z < 1 ? size * z : size)
    apply(next)
  }
  // Keep this view: practice draws the stickers at this size on a board of this shape.
  const saveView = (cur: Learner = l) => {
    const el = board.current
    const wall = { zoom: +size.toFixed(3), w: Math.round(el?.clientWidth ?? 1000), h: Math.round(el?.clientHeight ?? 700) }
    apply({ ...cur, rewards: { ...cur.rewards, wall } })
    setDirty(false)
    setNote('Saved ✓ Practice shows your stickers this way.')
  }
  const done = () => {
    if (dirty) saveView()
    onClose()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !shopOpen) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, shopOpen])

  const scene = sceneOf(l)
  const [scenesOpen, setScenesOpen] = useState(false)
  const sel = l.stickers.find((st) => st.id === picked) ?? null

  return (
    <div className="print-wall-root fixed inset-0 z-[60] flex flex-col bg-gradient-to-br from-fuchsia-50 via-white to-indigo-50" role="dialog" aria-modal="true" aria-labelledby="wall-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fuchsia-100 bg-white/90 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div>
          <h2 id="wall-title" className="font-kids text-xl font-bold text-indigo-900">🖼️ {l.display_name}'s stickers</h2>
          <p className="text-xs text-slate-500">{l.stickers.length} sticker{l.stickers.length === 1 ? '' : 's'} · {l.spendable_stars} ⭐ to spend · drag to move, tap one to grow it</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            🔍 Zoom
            <input type="range" min={0.1} max={1} step={0.05} value={size} aria-label="Sticker zoom"
              onChange={(e) => changeView(Number(e.target.value))} className="w-28 accent-fuchsia-600" />
          </label>
          <button type="button" className="pill pill-slate" onClick={() => changeView(null)} disabled={zoom === null}>Fit</button>
          <button type="button" className="pill pill-fuchsia" onClick={tidy} disabled={l.stickers.length === 0}>🧹 Tidy up</button>
          <button type="button" className={`pill ${dirty ? 'pill-indigo ring-2 ring-indigo-300' : 'pill-slate'}`} onClick={() => saveView()}
            title="Practice will show your stickers at this size and in these spots">💾 Save view</button>
          <button type="button" className="pill pill-slate" aria-pressed={levels} onClick={() => setLevels((v) => !v)}>🔢 Levels</button>
          <button type="button" className="pill pill-indigo" aria-expanded={scenesOpen} onClick={() => setScenesOpen((o) => !o)}>{scene.icon} Scene</button>
          <button type="button" className="pill pill-fuchsia" onClick={() => setShopOpen(true)}>🏪 Shop</button>
          <button type="button" className="pill pill-slate" onClick={() => window.print()} title="Print the wall as a poster">🖨️ Print</button>
          <button type="button" className="btn-primary btn-sm" onClick={done}>Done</button>
        </div>
        {(note || dirty) && (
          <p className={`no-print w-full text-xs font-semibold ${note ? 'text-emerald-700' : 'text-indigo-700'}`} role="status">
            {note || 'Like this view? Tap 💾 Save view so practice looks the same (Done saves it too).'}
          </p>
        )}
      </div>
      {scenesOpen && (
        <div className="no-print border-b border-indigo-100 bg-white/95 px-4 py-2" role="group" aria-label="Choose a scene">
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {SCENES.map((s) => {
              const open = s.unlocked(l)
              const on = s.id === scene.id
              return (
                <li key={s.id} className="shrink-0">
                  <button type="button" disabled={!open} aria-pressed={on} title={open ? s.name : `Locked: ${s.how}`}
                    onClick={() => apply({ ...l, rewards: { ...l.rewards, scene: s.id } })}
                    className={`flex w-28 flex-col items-center rounded-2xl border-2 p-1.5 text-center ${on ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200'} ${open ? '' : 'opacity-60'}`}>
                    <span className="block h-12 w-full rounded-xl" style={s.style} aria-hidden="true" />
                    <span className="mt-1 text-[11px] font-bold text-slate-800">{open ? '' : '🔒 '}{s.icon} {s.name}</span>
                    {!open && <span className="text-[10px] leading-tight text-slate-500">{s.how}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div ref={board} className="print-wall relative min-h-0 flex-1 overflow-hidden" style={scene.style}>
        <SceneDecor scene={scene} />
        {l.stickers.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-semibold text-slate-500">No stickers yet. Earn stars while practicing and buy some in the 🏪 Shop!</p>
        )}
        {l.stickers.map((st) => (
          <DraggableSticker key={st.id} st={st} size={size} badge={levels ? `Lv ${stickerLevel(st)}` : null} selected={st.id === picked}
            onSelect={() => setPicked(st.id)} onMove={(id, x, y) => apply(moveSticker(l, id, x, y))} />
        ))}
      </div>

      {l.stickers.length > 0 && (
        <div className="no-print border-t border-fuchsia-100 bg-white/90 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {sel ? <StickerActions learner={l} st={sel} onApply={apply} onClose={() => setPicked(null)} /> : (
            <p className="mb-1 text-[11px] font-semibold text-slate-500">Tap a sticker to see its level, grow it or find it:</p>
          )}
          <ul className="flex gap-1.5 overflow-x-auto pb-1" aria-label="All stickers">
            {l.stickers.map((st) => (
              <li key={st.id} className="shrink-0">
                <button type="button" onClick={() => setPicked(st.id)} aria-pressed={st.id === picked}
                  title={`${st.label}: Level ${stickerLevel(st)} (×${+stickerScale(st).toFixed(2)})`} aria-label={`${st.label}, level ${stickerLevel(st)}`}
                  className={`flex shrink-0 items-center gap-1 rounded-xl px-2 py-1 text-xs font-bold ring-1 ${st.id === picked ? 'bg-fuchsia-600 text-white ring-fuchsia-600' : 'bg-fuchsia-50 text-fuchsia-900 ring-fuchsia-100 hover:bg-fuchsia-100'}`}>
                  <span className="text-xl">{st.emoji}</span>Lv {stickerLevel(st)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {shopOpen && <StickerShop learner={l} reason="Buy, grow or sell stickers for your wall" onChange={apply} onClose={() => setShopOpen(false)} closeLabel="Back to my wall" />}
    </div>
  )
}

/** The picked sticker on the wall: its level and size, grow-up stage, and Grow / Bring to the middle. */
function StickerActions({ learner, st, onApply, onClose }: { learner: Learner; st: PlacedSticker; onApply: (l: Learner) => void; onClose: () => void }) {
  const lvl = stickerLevel(st)
  const g = lvl - 1
  const cost = growCost(g)
  const maxed = g >= MAX_GROW
  const can = !maxed && learner.spendable_stars >= cost
  const stage = st.evo ? growStage(learner, st) : null
  const toNext = st.evo ? levelsToNextStage(learner, st) : null
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-fuchsia-50 px-3 py-2 ring-1 ring-fuchsia-100" role="group" aria-label={`${st.label} sticker`}>
      <span className="text-3xl" aria-hidden="true">{st.emoji}</span>
      <div className="min-w-0 flex-1 text-xs">
        <div className="font-kids text-sm font-bold text-fuchsia-900">{st.label} · Level {lvl}{maxed ? ' (biggest!)' : ''}</div>
        <div className="text-slate-600">
          Size ×{+stickerScale(st).toFixed(2)}
          {stage !== null && <> · Grow-up stage {stage + 1} of {GROW_STEPS.length}{toNext !== null ? ` (changes after ${toNext} more ${subject(st.evo!.subject).shortLabel} level${toNext === 1 ? '' : 's'})` : ' (fully grown)'}</>}
        </div>
      </div>
      <button type="button" disabled={!can} onClick={() => { onApply(growSticker(learner, st.id) ?? learner); playChime() }}
        className={`rounded-xl px-3 py-1.5 text-xs font-bold ${can ? 'bg-purple-600 text-white hover:bg-purple-700' : 'cursor-not-allowed bg-slate-200 text-slate-500'}`}
        title={maxed ? 'This sticker is as big as it gets' : can ? undefined : `Needs ${cost} ⭐ (you have ${learner.spendable_stars})`}>
        {maxed ? 'Biggest level' : `⬆️ Grow to Level ${lvl + 1} · ${cost} ⭐`}
      </button>
      <button type="button" onClick={() => onApply(bringStickerForward(learner, st.id))} aria-label={`Bring ${st.label} to the middle`}
        className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-fuchsia-900 ring-1 ring-fuchsia-200 hover:bg-fuchsia-100">🎯 Bring to the middle</button>
      <button type="button" onClick={onClose} className="rounded-lg px-2 text-xs font-bold text-slate-500 hover:bg-white" aria-label="Close sticker details">✕</button>
    </div>
  )
}

export function StickerShop({ learner, reason, onChange, onClose, onSignOut, closeLabel = 'Keep Reading ➡️' }: {
  learner: Learner
  reason: string
  onChange: (l: Learner) => void
  onClose: () => void
  /** Practice only: switch to another learner. */
  onSignOut?: () => void
  closeLabel?: string
}) {
  // The learner picks a themed pack (remembered on this device); "New Pack" reshuffles within it.
  const [pack, setPack] = useState(() => loadPackChoice(learner.id))
  const [catalog, setCatalog] = useState<CatalogItem[]>(() => makeCatalog(learner, Math.random, pack))
  const choosePack = (id: string) => {
    setPack(id)
    savePackChoice(learner.id, id)
    setCatalog(makeCatalog(learner, Math.random, id))
  }

  // Esc or a click outside the shop closes it, the same as Keep Reading.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const apply = (next: Learner | null) => {
    if (!next) return
    onChange(next)
    playChime()
  }
  const owned = ownedIds(learner)

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="shop-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border-4 border-fuchsia-200 bg-white/95 p-6 shadow-2xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="shop-title" className="font-kids text-2xl font-bold">🏪 Sticker Shop</h2>
            <p className="text-xs font-semibold text-fuchsia-700">{reason}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-1.5 font-kids text-sm font-bold text-amber-800">
              Balance: {learner.spendable_stars} ⭐
            </div>
            <button type="button" className="pill pill-indigo" onClick={() => setCatalog(makeCatalog(learner, Math.random, pack))}>
              🎲 New Pack
            </button>
          </div>
        </div>

        <div className="mb-3">
          <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-fuchsia-700">Pick your pack</div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Sticker pack">
            {[{ id: FOR_YOU, name: 'For You', icon: '✨' }, ...STICKER_PACKS].map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={pack === p.id} onClick={() => choosePack(p.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-xs font-bold transition ${pack === p.id ? 'border-fuchsia-500 bg-fuchsia-600 text-white shadow' : 'border-fuchsia-200 bg-white text-fuchsia-800 hover:bg-fuchsia-50'}`}>
                <span className="text-base">{p.icon}</span>{p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {catalog.map((item) => {
            const can = learner.spendable_stars >= item.cost
            const r = rarityOf(item.cost)
            const isNew = !owned.has(item.id)
            return (
              <button key={item.uid} type="button" disabled={!can} onClick={() => apply(buySticker(learner, item))}
                className={`relative flex flex-col items-center justify-between gap-1.5 rounded-2xl border-2 p-3 transition ${can ? `cursor-pointer ${r === 'common' ? 'border-fuchsia-200' : RARITY[r].ring} bg-fuchsia-50/50 hover:-translate-y-0.5 hover:bg-fuchsia-100/70` : 'cursor-not-allowed border-slate-200 bg-slate-100 opacity-60'}`}>
                {isNew && <span className="absolute -top-2 -left-1 rounded-full bg-emerald-500 px-1.5 text-[10px] font-black text-white shadow">NEW for your album</span>}
                <span className="text-4xl" style={{ transform: `rotate(${item.rot}deg)`, filter: RARITY[r].glow || undefined }}>{item.emoji}</span>
                <span className={`rounded-full px-1.5 text-[10px] font-bold ${RARITY[r].chip}`}>{RARITY[r].label}</span>
                <span className="font-kids text-sm font-bold">{item.label}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${can ? 'bg-amber-400 text-slate-900' : 'bg-slate-300 text-slate-600'}`}>{item.cost} ⭐</span>
              </button>
            )
          })}
        </div>

        <div className="mb-4 border-t border-slate-200 pt-3">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-purple-700">🔍 Grow or sell your stickers (growing costs 1, 2, 3, 5, 8… stars and each grow is bigger than the last; selling refunds what you spent)</div>
          <div className="flex flex-wrap gap-2">
            {learner.stickers.length === 0 && <span className="text-xs text-slate-500">Buy a sticker above to place it on your screen, grow it, or sell it for stars!</span>}
            {learner.stickers.map((st) => {
              const g = Number(st.growCount) || 0
              const cost = growCost(g)
              const maxed = g >= MAX_GROW
              const can = !maxed && learner.spendable_stars >= cost
              return (
                <div key={st.id} className="flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50/70 px-2.5 py-1.5 text-xs font-bold">
                  <button type="button" disabled={!can} onClick={() => apply(growSticker(learner, st.id))}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${can ? 'bg-purple-600 text-white hover:bg-purple-700' : 'cursor-not-allowed bg-slate-200 text-slate-400'}`}>
                    <span>{st.emoji}</span><span>{st.label} · Lv {stickerLevel(st)}</span><span className="rounded bg-amber-300 px-1.5 text-slate-900">{maxed ? 'Max' : `→ Lv ${stickerLevel(st) + 1} · ${cost}⭐`}</span>
                  </button>
                  <button type="button" title={sellValue(st) ? `Sell ${st.label} for ${sellValue(st)} stars` : `Take ${st.label} off your wall (you can put it back from your album)`} onClick={() => apply(sellSticker(learner, st.id))}
                    className="rounded-lg bg-rose-100 px-2 py-1 text-rose-800 transition hover:bg-rose-200">
                    {sellValue(st) ? `Sell +${sellValue(st)}⭐` : 'Remove'}
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          {onSignOut ? <button type="button" className="btn-danger" onClick={onSignOut}>🚪 Switch learner</button> : <span />}
          <button type="button" className="btn bg-gradient-to-r from-emerald-500 to-teal-600 font-kids text-base text-white shadow-md hover:from-emerald-600 hover:to-teal-700" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Confetti({ pieces }: { pieces: ConfettiPiece[] }) {
  if (pieces.length === 0) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <div key={p.key} className="animate-confetti absolute -top-6 rounded-sm"
          style={{ left: `${p.left}vw`, width: p.w, height: p.h, backgroundColor: p.color, animationDuration: `${p.dur}s` }} />
      ))}
    </div>
  )
}

/** Big faded pictures behind the stickers for the chosen scene. */
function SceneDecor({ scene }: { scene: Scene }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {scene.decor.map((d, i) => (
        <span key={i} className="absolute select-none opacity-60" style={{ left: `${d.x}%`, top: `${d.y}%`, fontSize: `${d.size}px` }}>{d.emoji}</span>
      ))}
    </div>
  )
}
