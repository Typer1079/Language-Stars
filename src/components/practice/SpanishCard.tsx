import type { PracticeItem } from '../../lib/progress'
import { soundsLike } from '../../lib/pronounce'

/**
 * A language word: the English prompt, a Reveal button, and once revealed the word in the language
 * with how to say it, both big enough to read at a glance.
 */
export function SpanishCard({ language, spanish, revealed, onReveal, soundHint }: {
  language: string
  /** Shown after asking Iris more than once: "kon-ni-chi-wa". */
  soundHint?: string | null
  spanish: NonNullable<PracticeItem['spanish']>
  revealed: boolean
  onReveal: () => void
}) {
  const es = spanish.es
  // How to say it: the written pronunciation where there is one, otherwise the word in syllables.
  const sound = spanish.phonetic || soundsLike(es)
  return (
    <div className="mx-auto my-3 flex w-full max-w-lg flex-col items-center justify-center rounded-3xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50 via-sky-50 to-amber-50 p-5">
      <span className="mb-1 text-xs font-bold uppercase tracking-widest text-indigo-500">Say this English word in {language}</span>
      <div className={`font-kids font-bold tracking-tight ${spanish.en.length <= 14 ? 'text-4xl sm:text-6xl' : spanish.en.length <= 30 ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'}`}>{spanish.en}</div>
      {revealed ? (
        <div className="mt-3 flex w-full flex-col items-center border-t-2 border-dashed border-indigo-200 pt-3" data-testid="answer" aria-label={`${language}: ${es}, said ${sound}`}>
          <span className="text-xs font-bold uppercase tracking-widest text-indigo-500">In {language}</span>
          <span className={`font-kids font-bold text-indigo-800 ${es.length <= 14 ? 'text-3xl sm:text-5xl' : es.length <= 30 ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-2xl'}`} data-testid="answer-word">{es}</span>
          {sound && (sound !== es || soundHint === sound) && <span className="mt-1 font-kids text-xl font-semibold tracking-wide text-indigo-700 sm:text-2xl" data-testid="answer-sound">{soundHint === sound ? '🐢 Sounds like: ' : '🔊 '}{sound}</span>}
          {soundHint && soundHint !== sound && (
            <span className="mt-2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-900" aria-live="polite">
              🐢 Sounds like: <span className="font-kids text-base tracking-wide">{soundHint}</span>
            </span>
          )}
        </div>
      ) : (
        <div className="mt-2.5 flex w-full flex-col items-center gap-2 text-xs sm:text-sm">
          <span className="rounded-full border border-indigo-200 bg-white px-3 py-1 font-semibold text-indigo-700">Stuck? Tap Reveal (or press Shift)</span>
          <button type="button" onClick={onReveal}
            className="mt-1 w-full max-w-xs rounded-2xl border-2 border-indigo-300 bg-white px-6 py-3 font-kids text-lg font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50 active:scale-95">
            👀 Reveal the {language}
          </button>
        </div>
      )}
    </div>
  )
}

/** The example sentence, under the word card: smaller than the word, so the word stays the star. */
export function PhraseCard({ phrase, meaning }: { phrase: string; meaning?: string }) {
  return (
    <div className="mx-auto mb-1 w-full max-w-lg rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-2 text-center text-amber-950" data-testid="phrase">
      <div className="text-sm font-semibold sm:text-base">💬 “{phrase}”</div>
      {meaning && <div className="mt-0.5 text-xs text-amber-800">({meaning})</div>}
    </div>
  )
}
