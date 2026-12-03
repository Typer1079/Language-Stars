import { useEffect, useState, type ReactNode } from 'react'
import { LEVEL_GUIDE } from '../lib/levelGuide'
import { CHALLENGE_JUMP, CHALLENGE_PASS, CHALLENGE_SIZE, LEVEL_UP_AT, MOVE_DOWN_BELOW, ROUND_SIZE, STRETCH_STEPS } from '../lib/progress'
import type { Mode } from '../lib/types'
import { SUBJECTS, subject } from '../lib/subjects'
import { RELEASE_NOTES } from '../lib/releaseNotes'
import { Feedback } from './Feedback'

type Tab = Mode | 'rules' | 'news'

const TABS: { id: Tab; label: string }[] = [
  { id: 'rules', label: '⚙️ How it works' },
  ...SUBJECTS.map((s) => ({ id: s.id, label: `${s.icon} ${s.shortLabel} levels` })),
  { id: 'news', label: '📝 What’s new' },
]

/** Plain-language help: exactly how levels, stars, ranks and the Spelling Bee work, and what every level range means. */
export function HelpGuide({ onClose, start = 'rules', highlight }: { onClose: () => void; start?: Tab; highlight?: { mode: Mode; level: number } }) {
  const [tab, setTab] = useState<Tab>(start)
  const [feedback, setFeedback] = useState(false)
  useEffect(() => {
    if (feedback) return // Escape closes the feedback box first
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, feedback])

  const stretch = STRETCH_STEPS.map((s) => `+${s}`).join(', ')
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-6" role="dialog" aria-modal="true" aria-labelledby="help-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="mx-auto w-full max-w-3xl rounded-3xl border-4 border-indigo-100 bg-white p-4 shadow-2xl sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="help-title" className="font-kids text-2xl font-bold">❓ How Language Stars works</h2>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setFeedback(true)}>💬 Feedback</button>
            <button type="button" className="btn-secondary btn-sm" onClick={onClose}>Close</button>
          </div>
        </div>
        <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${tab === t.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{t.label}</button>
          ))}
        </div>

        {tab !== 'rules' && tab !== 'news' && <p className="mb-2 text-xs text-slate-500">{subject(tab).language ? `Level (${subject(tab).scaleNote})` : 'Grade level of the words'} · stage · what you practice</p>}
        {tab === 'news' ? (
          <ReleaseNotes />
        ) : tab === 'rules' ? (
          <div className="space-y-4 text-sm leading-relaxed text-slate-700">
            <Section title="🎯 A round">
              <li>A round is {ROUND_SIZE} items: {ROUND_SIZE - STRETCH_STEPS.length} from your level (new ones first, then review) and {STRETCH_STEPS.length} <b>bonus items</b> from higher levels ({stretch}).</li>
              <li>Saying an item <b>on your own</b> means without Ask Iris and without Next. Those count toward mastering the level.</li>
              <li>Each level has 10 items. Each subject (Reading, Spelling Bee and every language) keeps its own level, so switching never loses progress.</li>
            </Section>
            <Section title="⬆️ Moving up">
              <li><b>Master {LEVEL_UP_AT} of the 10 items</b> in a level on your own and you move up a level.</li>
              <li><b>Jump ahead:</b> get 2 of the {STRETCH_STEPS.length} bonus items on your own in a round and you jump to the lower of those levels; get all {STRETCH_STEPS.length} and you jump to the highest.</li>
              <li><b>Perfect round</b> (every item on your own): up one level, then a {CHALLENGE_SIZE}-item challenge {CHALLENGE_JUMP} levels higher. Get {CHALLENGE_PASS} right to jump there.</li>
            </Section>
            <Section title="⬇️ Moving down">
              <li>If fewer than {Math.round(MOVE_DOWN_BELOW * 100)}% of a round (5 or more items) is on your own, you go back one level to practice it again.</li>
              <li>Stars and stickers are never taken away.</li>
            </Section>
            <Section title="⭐ Stars and stickers">
              <li>+1 star for each item you get, +1 for each meaning question you answer right.</li>
              <li>Reaching a new best level pays a bonus: the level number × 5 stars (moving back down and up again doesn’t pay twice).</li>
              <li>Spend stars on stickers. Making a sticker bigger costs 1, 2, 3, 5, 8, 13… stars (each step adds the two before it). Selling refunds exactly what you spent on it.</li>
              <li>🔥 Say 3 in a row on your own for a streak. From 5 in a row, every word earns double stars until you need help.</li>
            </Section>
            <Section title="📒 Collect them all!">
              <li><b>Collection button</b> (on each learner card, next to 📈): stickers, passport stamps, quests and the star map in one place. Adults start on the passport; children on the sticker album. 🖼️ My wall and 🏪 Shop are at the top.</li>
              <li><b>Sticker album:</b> every shop pack is a set. Missing stickers show as shadows; fill the gaps from the album or try a 🎁 Mystery sticker ({'2'} ⭐, always one you don’t have yet).</li>
              <li><b>Rarity:</b> Common (1 ⭐), Rare (2 ⭐), Epic (3 ⭐). <b>Legendary</b> stickers can’t be bought: earn them by finishing a set, reaching big levels or star milestones, then put them on your wall for free.</li>
              <li><b>Passport:</b> a stamp at Levels 5, 10, 20 and 30 in every language, and 10, 25, 50, 75 and 100 in Reading and Spelling Bee.</li>
            </Section>
            <Section title="🎯 Quests, badges and streaks">
              <li><b>Quests:</b> three new ones every day (3–5 ⭐ each) and one a week: practice on 4 different days for 15 ⭐ and a free surprise sticker.</li>
              <li><b>Badges:</b> each has Bronze (+10 ⭐), Silver (+25 ⭐) and Gold (+50 ⭐). A few are secret until you earn them.</li>
              <li><b>Day streak:</b> practice every day to grow it. Every 7 days in a row earns a 🛡️ shield (up to 2) that covers one missed day. A streak never takes away stars or stickers.</li>
              <li>Stars for quests and badges are added at the end of the round.</li>
            </Section>
            <Section title="🌌 Star map, grow-ups, scenes and family">
              <li><b>Star map:</b> every 10 levels make a constellation, one star per level. A star glows brighter as you learn its words and shines once you pass the level. Fill your sky!</li>
              <li><b>Grow-ups</b> (in the shop): they change form as you level up in the subject you bought them in: after 1, 3 and 6 new levels (🥚 → 🐣 → 🐥 → 🦅).</li>
              <li><b>Scenes:</b> backgrounds for your sticker wall, unlocked by collecting. 🖨️ Print turns your wall into a poster.</li>
              <li><b>Sticker levels:</b> a sticker is Lv 1 when you buy it and goes up a level each time you grow it. On your sticker wall, tap a sticker to grow it; 🏪 Shop opens the shop. After 🧹 Tidy up, tap 💾 Save view and practice shows your stickers the same way.</li>
              <li><b>Family goal:</b> a parent picks a reward and how many stars it takes. Every star anyone in the family earns counts. On the parent’s screen, stickers can also be given to a brother or sister.</li>
            </Section>
            <Section title="🚀 Getting started">
              <li>New accounts see a “Getting started” list on the learner list: add a learner, save a passkey, save Language Stars to your Home Screen, then play the first round. Skip any optional step, or tap Hide.</li>
              <li>To save it as an app later: ⚙️ Account → Save Language Stars as an app.</li>
            </Section>
            <Section title="🗣️ Noisy room">
              <li>Other people talking nearby? Turn on <b>Hold to talk</b> in the ⋯ menu. Iris only listens while you hold the 🎤 button (or Return / Enter), then let go.</li>
              <li>Tired of the browser asking for the microphone? After the first round, Iris shows how to set your browser to always allow it.</li>
            </Section>
            <Section title="💬 Feedback">
              <li>Tap <b>💬 Feedback</b> (on the learner list, at the top of Help, or in the ⋯ menu while practicing). Type your message, or tap <b>🎤 Speak</b> and say it.</li>
              <li>Tick “You can email me back” if you’d like an answer by email.</li>
              <li>For languages, Iris listens on the device with Whisper, a free speech model. The first time, she downloads it once (about 80 MB, for every language), and your voice never leaves the device. She waits for you to finish, then checks what you said, usually within a second or two. Account → Iris’s voice can switch back to the browser’s own listening.</li>
            </Section>
            <Section title="🧠 Meaning questions (Reading)">
              <li>From Level 31, after every other phrase or sentence, Iris asks what it means (3 choices).</li>
              <li>From Level 56, every word and sentence gets a meaning question.</li>
            </Section>
            <Section title="🐝 Spelling Bee rules">
              <li>Iris is the pronouncer: she says the word slowly, twice. Spell it out loud, one letter at a time (letters appear as you say them), <b>or type the word</b>: on a keyboard just start typing (or tap the box under the letters), then press Enter or tap Check. While you type, Iris still listens for “definition”, “sentence”, “part of speech”, “origin” and “repeat”.</li>
              <li>Like the National Spelling Bee, you may ask, by tapping or by saying it: <b>“repeat”</b>, <b>“definition”</b>, <b>“sentence”</b>, <b>“part of speech”</b> or <b>“origin”</b>. Asking never counts against you. Say “start over” to begin the word again.</li>
              <li>A wrong spelling counts as a miss and shows the right one. If the microphone misheard you, tap “The mic misheard me” to try again.</li>
              <li>Asking Iris to spell it for you counts as help (not on your own).</li>
            </Section>
            <Section title="🏆 World ranks">
              <li>Your <b>overall</b> rank is by lifetime stars. There are also ranks for each level, stars this week, words, meanings, minutes, days practiced and stickers.</li>
              <li>Names are never shared: everyone else appears under a made-up codename (like “Brave Otter 47”). Only you see your own name.</li>
            </Section>
            <Section title="🗣️ Pace">
              <li>Young or new learners get the <b>guided</b> pace: Iris greets you and helps after a pause.</li>
              <li>Adults, and learners on a strong streak (8 of 10 on their own, or past Level 10), get the <b>brisk</b> pace: less talking and faster turns. A rough round switches back.</li>
            </Section>
            <p className="text-xs text-slate-500">Grades are a guide to how hard the words are, based on typical U.S. school word lists. Languages use the European CEFR scale (A1 beginner → B1 intermediate).</p>
          </div>
        ) : (
          <ol className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
            {LEVEL_GUIDE[tab].map((r) => {
              const here = highlight && highlight.mode === tab && highlight.level >= r.from && highlight.level <= r.to
              return (
                <li key={r.from} className={`flex gap-3 px-3 py-2.5 ${here ? 'bg-amber-50' : ''}`}>
                  <div className="w-16 shrink-0 font-kids text-base font-bold text-indigo-700">{r.from === r.to ? r.from : `${r.from}–${r.to}`}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900">
                      {r.grade} <span className="font-semibold text-slate-500">· {r.stage}</span>
                      {here && <span className="ml-1.5 rounded-full bg-amber-300 px-2 py-0.5 text-[11px] text-amber-950">⭐ you are here</span>}
                    </div>
                    <div className="text-xs text-slate-600">{r.what}</div>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        <p className="mt-6 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
          Version {__APP_VERSION__} · <a className="underline" href="#/support">Support</a> · <a className="underline" href="#/privacy">Privacy</a> · <a className="underline" href="#/terms">Terms</a>
        </p>
      </div>
      {feedback && <Feedback page={highlight ? `practice · ${highlight.mode} L${highlight.level}` : 'help'} onClose={() => setFeedback(false)} />}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 font-kids text-lg font-bold text-slate-900">{title}</h3>
      <ul className="list-disc space-y-1 pl-5">{children}</ul>
    </section>
  )
}

/** Release notes and version history, newest first. */
function ReleaseNotes() {
  const [latest, ...older] = RELEASE_NOTES
  return (
    <div className="space-y-4 text-sm leading-relaxed text-slate-700">
      <p className="text-xs text-slate-500">You’re on version <b>{__APP_VERSION__}</b>.</p>
      <Release note={latest} current />
      <h3 className="font-kids text-lg font-bold text-slate-900">Version history</h3>
      <ol className="space-y-3">
        {older.map((n) => <li key={n.version}><Release note={n} /></li>)}
      </ol>
    </div>
  )
}

function Release({ note, current }: { note: (typeof RELEASE_NOTES)[number]; current?: boolean }) {
  return (
    <section className={`rounded-2xl border p-3 ${current ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`} aria-label={`Version ${note.version}`}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-kids text-base font-bold text-indigo-700">{note.version}</span>
        <span className="font-bold text-slate-900">{note.title}</span>
        {current && <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-950">Latest</span>}
        {note.date && <span className="ml-auto text-xs text-slate-500">{new Date(`${note.date}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>}
      </div>
      <ul className="mt-1 list-disc space-y-1 pl-5">{note.items.map((i) => <li key={i}>{i}</li>)}</ul>
    </section>
  )
}
