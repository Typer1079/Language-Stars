import { useEffect, useState } from 'react'
import {
  buyFromAlbum, buyMystery, GREETING, isLegend, LEGENDS, MYSTERY_COST, ownedIds, passportStamps, placeLegend, RARITY, rarityOf,
  SETS, setProgress, stampLevels, type StickerSet,
  startsWithPassport,
} from '../lib/album'
import { availableSubjects } from '../lib/learnersApi'
import { playChime } from '../lib/sfx'
import { MAX_STICKERS } from '../lib/stickers'
import type { StickerItem } from '../lib/stickerPool'
import type { Learner } from '../lib/types'
import { Goals } from './Goals'
import { StickerShop, StickerWall } from './Stickers'
import { StarMap } from './StarMap'

export type AlbumTab = 'stickers' | 'passport' | 'goals' | 'sky'

/**
 * "Say it. Star it. Collect it!" The sticker album (sets, rarity, legendary stickers, mystery
 * stickers) and the passport (a stamp for each milestone level). Outside practice, no microphone.
 */
export function Album({ learner, onChange, onClose, start, family = [], onGift }: {
  learner: Learner
  onChange: (l: Learner) => void
  onClose: () => void
  start?: AlbumTab
  /** Brothers and sisters (parents' screen): stickers can be given to them. */
  family?: Learner[]
  onGift?: (toId: string, stickerId: string) => boolean
}) {
  const l = learner
  // Grown-ups start with the passport and quests; younger children with stickers.
  const grown = startsWithPassport(l)
  const [tab, setTab] = useState<AlbumTab>(start ?? (grown ? 'passport' : 'stickers'))
  const [toast, setToast] = useState('')
  const [open, setOpen] = useState<'wall' | 'shop' | null>(null)
  const [canBuyOnly, setCanBuyOnly] = useState(false)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !open) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, open])

  const apply = (next: Learner | null, message: string) => {
    if (!next) return
    onChange(next)
    playChime()
    setToast(message)
  }

  const owned = ownedIds(l)
  const collected = SETS.reduce((n, s) => n + setProgress(l, s, owned).have, 0)
  const total = SETS.reduce((n, s) => n + s.items.length, 0)
  const setsDone = SETS.filter((s) => setProgress(l, s, owned).complete).length
  const legendsEarned = LEGENDS.filter((g) => g.earned(l)).length
  const stamps = passportStamps(l, availableSubjects())
  const stampsEarned = stamps.filter((s) => s.earned).length
  const wallFull = l.stickers.length >= MAX_STICKERS

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-gradient-to-br from-amber-50 via-white to-indigo-50" role="dialog" aria-modal="true" aria-labelledby="album-title">
      <div className="border-b border-amber-100 bg-white/90 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="album-title" className="font-kids text-xl font-bold text-indigo-900">📒 {l.display_name}'s collection</h2>
            <p className="text-xs font-semibold text-fuchsia-700">Say it. Star it. Collect it!</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-1 font-kids text-sm font-bold text-amber-800">{l.spendable_stars} ⭐ to spend</span>
            <button type="button" className="btn btn-sm bg-indigo-600 text-white" onClick={onClose}>Done</button>
          </div>
        </div>
        <div className="mx-auto mt-3 flex max-w-5xl gap-2 overflow-x-auto" role="tablist" aria-label="Collection">
          {(grown ? ['passport', 'goals', 'sky', 'stickers'] as const : ['stickers', 'passport', 'goals', 'sky'] as const).map((id) => (
            <Tab key={id} on={tab === id} onClick={() => setTab(id)}>
              {id === 'stickers' ? <>📒 Sticker album <span className="opacity-70">{collected}/{total}</span></>
                : id === 'passport' ? <>🛂 Passport <span className="opacity-70">{stampsEarned}/{stamps.length}</span></>
                : id === 'goals' ? <>🎯 Quests &amp; badges</> : <>🌌 Star map</>}
            </Tab>
          ))}
          <span className="mx-1 w-px shrink-0 self-stretch bg-slate-200" aria-hidden="true" />
          <button type="button" onClick={() => setOpen('wall')}
            className="shrink-0 whitespace-nowrap rounded-full border-2 border-fuchsia-300 bg-white px-3 py-1.5 text-sm font-bold text-fuchsia-800 hover:bg-fuchsia-50">🖼️ My wall</button>
          <button type="button" onClick={() => setOpen('shop')}
            className="shrink-0 whitespace-nowrap rounded-full border-2 border-amber-300 bg-white px-3 py-1.5 text-sm font-bold text-amber-800 hover:bg-amber-50">🏪 Shop</button>
        </div>
      </div>

      {toast && (
        <p role="status" className="fixed top-28 left-1/2 z-10 -translate-x-1/2 rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white shadow">{toast}</p>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-5xl">
          {tab === 'stickers' ? (
            <>
              <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                <Stat big={`${collected}/${total}`} small="stickers collected" />
                <Stat big={`${setsDone}/${SETS.length}`} small="sets complete" />
                <Stat big={`${legendsEarned}/${LEGENDS.length}`} small="legendary earned" />
              </div>
              <RarityKey />
              {(() => {
                const ready = wallFull ? 0 : SETS.flatMap((set) => set.items).filter((it) => !owned.has(it.id) && it.cost <= l.spendable_stars).length
                return (
                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                    <span className="flex-1">{ready > 0 ? <>🛒 You have <b>{l.spendable_stars} ⭐</b> to spend. Tap <b>Get</b> under a sticker you don’t have yet to add it to your album and wall.</> : <>Keep practicing to earn ⭐ for new stickers.</>}</span>
                    {ready > 0 && (
                      <label className="flex items-center gap-1.5 text-xs font-bold">
                        <input type="checkbox" checked={canBuyOnly} onChange={(e) => setCanBuyOnly(e.target.checked)} /> Only show what I can get
                      </label>
                    )}
                  </div>
                )
              })()}
              {wallFull && <p className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">Your wall is full ({MAX_STICKERS} stickers). Sell one in the shop to make room.</p>}

              <Legends learner={l} onPlace={(id, label) => apply(placeLegend(l, id), `🏆 ${label} is on your wall!`)} />

              {onGift && family.length > 0 && l.stickers.some((s) => !isLegend(s)) && (
                <Gift learner={l} family={family} onGift={(to, st, label) => { if (onGift(to, st)) { playChime(); setToast(label) } }} />
              )}

              {SETS.map((set) => (
                <SetPage key={set.id} set={set} learner={l} owned={owned} canBuyOnly={canBuyOnly}
                  onBuy={(item) => apply(buyFromAlbum(l, item), `${item.emoji} ${item.label} added to your album!`)}
                  onMystery={() => {
                    const r = buyMystery(l, set)
                    if (r) apply(r.learner, `🎁 Surprise! ${r.item.emoji} ${r.item.label} (${RARITY[rarityOf(r.item.cost)].label})`)
                  }} />
              ))}
            </>
          ) : tab === 'passport' ? (
            <Passport learner={l} />
          ) : tab === 'goals' ? (
            <Goals learner={l} />
          ) : (
            <StarMap learner={l} />
          )}
        </div>
      </div>
      {open === 'wall' && <StickerWall learner={l} onChange={onChange} onClose={() => setOpen(null)} />}
      {open === 'shop' && <StickerShop learner={l} reason="Buy, grow or sell stickers" onChange={onChange} onClose={() => setOpen(null)} closeLabel="Back to my album" />}
    </div>
  )
}

function Tab({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={on} onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold transition ${on ? 'bg-indigo-600 text-white shadow' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'}`}>
      {children}
    </button>
  )
}

function Stat({ big, small }: { big: string; small: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-2 py-2">
      <div className="font-kids text-lg font-bold text-indigo-700">{big}</div>
      <div className="text-[11px] text-slate-500">{small}</div>
    </div>
  )
}

function RarityKey() {
  return (
    <p className="mb-4 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
      {(['common', 'rare', 'epic', 'legendary'] as const).map((r) => (
        <span key={r} className={`rounded-full border-2 px-2 py-0.5 ${RARITY[r].ring} ${RARITY[r].chip}`}>{RARITY[r].label}{r === 'legendary' ? ' (earned, not sold)' : ''}</span>
      ))}
    </p>
  )
}

function SetPage({ set, learner, owned, onBuy, onMystery, canBuyOnly = false }: {
  canBuyOnly?: boolean
  set: StickerSet
  learner: Learner
  owned: Set<string>
  onBuy: (item: StickerItem) => void
  onMystery: () => void
}) {
  const p = setProgress(learner, set, owned)
  const full = learner.stickers.length >= MAX_STICKERS
  const canMystery = !p.complete && !full && learner.spendable_stars >= MYSTERY_COST
  const items = canBuyOnly ? set.items.filter((it) => !owned.has(it.id) && it.cost <= learner.spendable_stars) : set.items
  if (canBuyOnly && !items.length) return null
  return (
    <section aria-label={`${set.name} set`} className={`mb-4 rounded-3xl border-4 bg-white p-4 shadow-sm ${p.complete ? 'border-amber-400 ring-4 ring-amber-200' : 'border-slate-100'}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-kids text-lg font-bold text-slate-900">{set.icon} {set.name} {p.complete && <span className="ml-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs text-amber-950">✨ Set complete!</span>}</h3>
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-600">{p.have}/{p.total}</span>
          {!p.complete && (
            <button type="button" disabled={!canMystery} onClick={onMystery}
              title="A surprise sticker from this set that you don't have yet"
              className={`rounded-full px-3 py-1 text-xs font-bold ${canMystery ? 'bg-fuchsia-600 text-white hover:bg-fuchsia-700' : 'cursor-not-allowed bg-slate-200 text-slate-500'}`}>
              🎁 Mystery · {MYSTERY_COST} ⭐
            </button>
          )}
        </div>
      </div>
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.have} aria-label={`${set.name} collected`}>
        <div className={`h-full rounded-full ${p.complete ? 'bg-amber-400' : 'bg-gradient-to-r from-fuchsia-500 to-indigo-500'}`} style={{ width: `${(p.have / p.total) * 100}%` }} />
      </div>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {items.map((item) => {
          const have = owned.has(item.id)
          const r = RARITY[rarityOf(item.cost)]
          const can = !have && !full && learner.spendable_stars >= item.cost
          return (
            <li key={item.id} className={`flex flex-col items-center rounded-2xl border-2 px-1 py-2 text-center ${have ? `${r.ring} bg-white` : 'border-dashed border-slate-200 bg-slate-50'}`}>
              <span className="text-3xl" style={have ? { filter: r.glow || undefined } : { filter: 'brightness(0)', opacity: 0.18 }} aria-hidden="true">{item.emoji}</span>
              <span className={`mt-1 line-clamp-1 text-[11px] font-bold ${have ? 'text-slate-800' : 'text-slate-400'}`}>{have ? item.label : '???'}</span>
              <span className={`mt-0.5 rounded-full px-1.5 text-[10px] font-bold ${r.chip}`}>{r.label}</span>
              {!have && (
                <button type="button" disabled={!can} onClick={() => onBuy(item)} aria-label={`Get the ${rarityOf(item.cost)} ${set.name} sticker for ${item.cost} stars`}
                  className={`mt-1 rounded-full px-2.5 py-1 text-xs font-bold ${can ? 'bg-amber-400 text-slate-900 shadow ring-2 ring-amber-200 hover:bg-amber-300' : 'cursor-not-allowed bg-slate-200 text-slate-500'}`}>
                  Get · {item.cost} ⭐
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Legends({ learner, onPlace }: { learner: Learner; onPlace: (id: string, label: string) => void }) {
  const full = learner.stickers.length >= MAX_STICKERS
  return (
    <section aria-label="Legendary stickers" className="mb-4 rounded-3xl border-4 border-amber-300 bg-gradient-to-br from-amber-50 to-yellow-50 p-4 shadow-sm">
      <h3 className="mb-1 font-kids text-lg font-bold text-amber-900">🏆 Legendary stickers</h3>
      <p className="mb-3 text-xs text-amber-900/80">These can’t be bought. Earn them, then put them on your wall for free.</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        {LEGENDS.map((g) => {
          const earned = g.earned(learner)
          const placed = learner.stickers.some((s) => s.item === g.id)
          return (
            <li key={g.id} className={`flex flex-col items-center rounded-2xl border-2 px-2 py-2 text-center ${earned ? 'border-amber-400 bg-white' : 'border-dashed border-amber-200 bg-white/50'}`}>
              <span className="text-3xl" style={earned ? { filter: RARITY.legendary.glow } : { filter: 'brightness(0)', opacity: 0.18 }} aria-hidden="true">{g.emoji}</span>
              <span className={`mt-1 text-[11px] font-bold ${earned ? 'text-slate-900' : 'text-slate-500'}`}>{earned ? g.label : '???'}</span>
              <span className="text-[10px] text-slate-500">{g.how}</span>
              {earned && (placed
                ? <span className="mt-1 text-[11px] font-bold text-emerald-700">✓ On your wall</span>
                : <button type="button" disabled={full} onClick={() => onPlace(g.id, g.label)}
                    className="mt-1 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-slate-900 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50">
                    Put on my wall
                  </button>)}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Passport({ learner }: { learner: Learner }) {
  const subjects = availableSubjects()
  const stamps = passportStamps(learner, subjects)
  return (
    <>
      <p className="mb-4 text-sm text-slate-600">Earn a stamp at milestone levels in every subject. Languages: Levels 5, 10, 20 and 30. Reading and Spelling Bee: 10, 25, 50, 75 and 100.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {subjects.map((s) => {
          const mine = stamps.filter((x) => x.subject === s.id)
          const got = mine.filter((x) => x.earned).length
          return (
            <section key={s.id} aria-label={`${s.label} passport page`} className="rounded-3xl border-2 border-indigo-100 bg-[#fffdf5] p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-kids text-lg font-bold text-indigo-900">{s.icon} {s.label}</h3>
                <span className="text-xs font-bold text-slate-500">{got}/{stampLevels(s).length} · <span className="italic">{GREETING[s.id]}</span></span>
              </div>
              <ul className="flex flex-wrap gap-3">
                {mine.map((st, i) => (
                  <li key={st.key} aria-label={`${s.label} Level ${st.level} stamp${st.earned ? '' : ' (not yet)'}`}
                    className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-[3px] border-dashed text-center ${st.earned ? 'border-rose-500 bg-rose-50 text-rose-700' : 'border-slate-300 text-slate-400'}`}
                    style={{ transform: `rotate(${st.earned ? ((i * 37) % 24) - 12 : 0}deg)` }}>
                    <span className="text-2xl" style={st.earned ? undefined : { filter: 'grayscale(1)', opacity: 0.35 }} aria-hidden="true">{s.icon}</span>
                    <span className="text-[10px] font-black uppercase tracking-wide">Level {st.level}</span>
                    {st.earned && <span className="text-[9px] font-bold">✓ stamped</span>}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}

/** Give one of your stickers to a brother or sister. */
function Gift({ learner, family, onGift }: { learner: Learner; family: Learner[]; onGift: (toId: string, stickerId: string, message: string) => void }) {
  const mine = learner.stickers.filter((s) => !isLegend(s))
  const [st, setSt] = useState(mine[0]?.id ?? '')
  const [to, setTo] = useState(family[0]?.id ?? '')
  const chosen = mine.find((s) => s.id === st) ?? mine[0]
  const friend = family.find((f) => f.id === to) ?? family[0]
  if (!chosen || !friend) return null
  const full = friend.stickers.length >= MAX_STICKERS
  return (
    <section aria-label="Give a sticker" className="mb-4 rounded-3xl border-2 border-teal-200 bg-teal-50/50 p-4">
      <h3 className="mb-1 font-kids text-lg font-bold text-teal-900">🎁 Give a sticker</h3>
      <p className="mb-3 text-xs text-teal-900/80">Share one of {learner.display_name}’s stickers with family. Legendary stickers stay with whoever earned them.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-bold text-slate-700">Sticker
          <select className="mt-1 block rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-sm" value={chosen.id} onChange={(e) => setSt(e.target.value)}>
            {mine.map((s) => <option key={s.id} value={s.id}>{s.emoji} {s.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-700">To
          <select className="mt-1 block rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-sm" value={friend.id} onChange={(e) => setTo(e.target.value)}>
            {family.map((f) => <option key={f.id} value={f.id}>{f.display_name}</option>)}
          </select>
        </label>
        <button type="button" disabled={full} className="btn-primary btn-sm"
          onClick={() => onGift(friend.id, chosen.id, `🎁 ${chosen.emoji} ${chosen.label} is now on ${friend.display_name}’s wall!`)}>
          Give {chosen.emoji}
        </button>
        {full && <span className="text-xs text-rose-700">{friend.display_name}’s wall is full.</span>}
      </div>
    </section>
  )
}
