import { rhymesFor } from '../../lib/phonics'
import type { PracticeItem } from '../../lib/progress'
import { meaningOf } from '../../lib/readingMeanings'
import { soundPlan } from '../../lib/soundBoxes'

/**
 * Reading: a single word as a card (try it, then sound it out, then what it means), or a phrase /
 * sentence as word tiles.
 */
export function ReadingWord({ item, tileKey, step = 0, soundAt = null, success = false, onSoundOut }: {
  item: PracticeItem
  tileKey: string
  /** How far Iris's help has gone (0 none, 1 sound boxes, 2 Iris says the sounds, 3 Iris says the word). */
  step?: number
  /** The box Iris is saying now, -1 for the blend sweep. */
  soundAt?: number | null
  /** Read correctly: show the picture and sentence. */
  success?: boolean
  /** "Sound it out" on the card: the first step of help. */
  onSoundOut?: () => void
}) {
  return (
    <>
      {!item.target.includes(' ') && (
        <WordCard key={tileKey} word={item.target} step={step} soundAt={soundAt} success={success} onSoundOut={onSoundOut} />
      )}

      {item.target.includes(' ') && (
        <div key={tileKey} className="my-3 flex min-h-[120px] flex-wrap items-center justify-center gap-2 sm:min-h-[145px] sm:gap-3" aria-label={item.target}>
          {item.target.split(' ').map((w, i, all) => (
            <span key={i} className={`animate-tile-pop rounded-2xl border-2 border-indigo-200 bg-gradient-to-b from-indigo-50 to-white px-3 py-2 font-kids font-bold text-indigo-900 shadow-sm ${all.length <= 4 ? 'text-4xl sm:text-5xl' : all.length <= 8 ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-3xl'}`}
              style={{ animationDelay: `${i * 45}ms` }}>
              {w}
            </span>
          ))}
        </div>
      )}
    </>
  )
}

/**
 * One Reading word, in the same shape as the language card: the word on its own first (no
 * picture, no hints, so the child looks at the letters), a "Sound it out" button, then sound boxes
 * that light up as Iris says each sound, and the picture and sentence only once it's been read.
 */
function WordCard({ word, step, soundAt, success, onSoundOut }: {
  word: string
  step: number
  soundAt: number | null
  success: boolean
  onSoundOut?: () => void
}) {
  const plan = soundPlan(word)
  const meaning = success ? meaningOf(word) : null
  const heart = plan.kind === 'heart'
  const parts = plan.kind === 'parts'
  const rhymes = step >= 2 && plan.kind === 'sounds' ? rhymesFor(word) : []
  const size = word.length > 9 ? 'text-4xl sm:text-6xl' : 'text-5xl sm:text-7xl'
  return (
    <div className="mx-auto my-3 flex w-full max-w-lg flex-col items-center justify-center rounded-3xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50 via-sky-50 to-amber-50 p-5" data-testid="reading-card">
      <span className="mb-1 text-xs font-bold uppercase tracking-widest text-indigo-500">{success ? 'You read it!' : 'Read this word'}</span>
      <div className={`animate-tile-pop font-kids font-bold tracking-tight text-indigo-950 ${size}`} data-testid="reading-word">{word}</div>

      {step > 0 && !success && (
        <div className="mt-3 flex w-full flex-col items-center border-t-2 border-dashed border-indigo-200 pt-3" data-testid="sound-boxes" data-step={step}>
          <span className="text-xs font-bold uppercase tracking-widest text-indigo-500">
            {heart ? '❤️ Heart word' : parts ? '👏 Clap the parts' : '🔊 Sound it out'}
          </span>
          {heart ? (
            <p className="mt-1 max-w-xs text-sm font-semibold text-indigo-800">This one doesn’t sound out the usual way. Learn it by heart!</p>
          ) : (
            <div className="relative mt-2 flex flex-wrap items-end justify-center gap-1.5 pb-4 sm:gap-2" aria-label={plan.boxes.map((b) => b.letters).join(', ')}>
              {plan.boxes.map((b, i) => {
                const on = soundAt === i || soundAt === -1
                return (
                  <div key={i} data-testid="sound-box"
                    className={`flex min-w-[3rem] items-center justify-center rounded-xl border-2 px-2 py-2 font-kids text-3xl font-bold transition-all duration-200 sm:min-w-[3.75rem] sm:text-4xl ${
                      b.silent ? 'border-dashed border-slate-200 bg-white/60 text-slate-300'
                        : on ? 'scale-110 border-amber-400 bg-amber-100 text-amber-900 shadow-md'
                          : 'border-indigo-200 bg-white text-indigo-900'}`}
                    title={b.silent ? 'silent' : undefined}>
                    {b.letters}
                  </div>
                )
              })}
              {/* The blend: a sweep under the boxes while Iris runs the sounds together. */}
              <div className="absolute bottom-0 left-1 right-1 h-1.5 overflow-hidden rounded-full bg-indigo-100" aria-hidden>
                <div className={`h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 ${soundAt === -1 ? 'animate-blend-sweep' : 'w-0'}`} />
              </div>
            </div>
          )}
          {plan.boxes.some((b) => b.silent) && <span className="text-[11px] font-semibold text-slate-500">The faded letter is silent.</span>}
          {rhymes.length > 0 && <span className="mt-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">rhymes with {rhymes.join(' · ')}</span>}
          {step < 3 && <span className="mt-1.5 text-[11px] font-semibold text-indigo-600">{step === 1 ? (parts ? 'Say each part, then put them together.' : 'Say each sound, then blend them together.') : 'Still stuck? Ask Iris to say it.'}</span>}
        </div>
      )}

      {step === 0 && !success && onSoundOut && (
        <button type="button" onClick={onSoundOut} data-testid="sound-it-out"
          className="mt-3 w-full max-w-xs rounded-2xl border-2 border-indigo-300 bg-white px-6 py-2.5 font-kids text-lg font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50 active:scale-95">
          {heart ? '❤️ Help me with this one' : parts ? '👏 Clap it out' : '🔊 Sound it out'}
        </button>
      )}

      {success && meaning && (
        <div className="celebrate-pop mt-3 flex w-full flex-col items-center border-t-2 border-dashed border-emerald-200 pt-3" data-testid="reading-meaning">
          {meaning.picture && <span className="text-6xl leading-none sm:text-7xl" aria-hidden>{meaning.picture}</span>}
          <span className="mt-2 rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-1.5 text-base font-semibold text-amber-950 sm:text-lg">💬 {meaning.sentence}</span>
        </div>
      )}
    </div>
  )
}
