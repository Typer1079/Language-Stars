import { answerScore, editDistance, isSpanishMatch, spanishKey } from './match'
import { toSimplified } from './languages/hanzi'
import type { PracticeItem } from './progress'
import type { LanguageInfo } from './subjects'

/** Plain English words: lowercase letters only, without Tagalog's polite "po" / "opo". */
const plainEnglish = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' ]/g, ' ').replace(/\b(?:po|opo)\b/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * Saying the English prompt isn't an answer. "sorry" (pasensya na) and "hello" (kumusta) are listed
 * because people really mix English into Tagalog, but a learner who just repeats the English word
 * shouldn't get the star. Unless the word sounds the same in both languages (taksi, kompyuter).
 */
export function isEnglishPrompt(variant: string, it: PracticeItem): boolean {
  const en = it.spanish?.en
  if (!en || !it.spanish || !/[a-z]/i.test(variant)) return false
  const p = plainEnglish(en)
  if (![p, p.replace(/^(?:i'm|i am|the|a|an|to) /, '')].includes(plainEnglish(variant))) return false
  return !englishSoundScore(en, it.spanish.es)
}

/** The item's answers: its word and the other accepted ways to say it (not the English prompt). */
const variantsOf = (it: PracticeItem) => (it.spanish?.variants ?? []).filter((v) => !isEnglishPrompt(v, it))
const answers = (it: PracticeItem) => [it.target, ...variantsOf(it)]

/** The item's answers, without repeats (for checking a recording against them). */
export const answersFor = (it: PracticeItem) => [...new Set(answers(it).map((a) => a.trim()).filter(Boolean))]

/** How different two answers look (smaller = more alike), to pick the words most easily mixed up. */
export function closeness(a: string, b: string): number {
  const k = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\p{P}\p{S}\s]/gu, '')
  return editDistance(k(a), k(b))
}

/**
 * When a recording counts as the answer (scores from whisperWorker.ts, average log-probability per
 * word piece; closer to 0 fits better). The answer must fit nearly as well as Whisper's own spelling
 * of what it heard (within `free`), better than any of the level's other words (by `rival`), and
 * reasonably on its own (above `floor`). Set from 25 recorded Tagalog words: right answers were
 * within 2.0 of Whisper's spelling in 23 of 25; a word that wasn't said was always 3.2 or more below.
 */
export const VERIFY = { free: 2.0, rival: 0.5, floor: -3.5 }

/**
 * Whether a recording counts as the answer, from how well each fits it: the best of the answer's
 * ways to say it, the best of the level's other words (-Infinity if none), and Whisper's own spelling.
 */
export function fitsAnswer(answer: number, rival: number, heard: number): boolean {
  return answer >= heard - VERIFY.free && answer >= rival + VERIFY.rival && answer >= VERIFY.floor
}

/**
 * How well `heard` fits this item (0 = not at all). `englishLetters`: the browser can't listen in this
 * language (Safari has no Tagalog or Farsi), so it listens in English and writes what it hears in
 * English words ("pocky you sap" for "pakiusap"): compare how it sounds instead.
 */
function score(heard: string, it: PracticeItem, lang: LanguageInfo, englishLetters = false): number {
  if (englishLetters && lang.name !== 'Spanish') {
    const s = baseScore(heard, it, lang)
    if (s || !it.spanish || !/[a-z0]/i.test(heard)) return s // "0" can be the letter o ("00" = "oo")
    const roman = [it.spanish.es, ...(it.spanish.variants ?? [])].filter((a) => /[a-z]/i.test(a))
    return Math.max(0, ...roman.map((a) => englishSoundScore(heard, a)))
  }
  return baseScore(heard, it, lang)
}

/**
 * Words the English recognizer wrote for a Tagalog / Farsi answer, cleaned up: "0" is the letter o
 * ("00" = "oo"), long runs shrink ("oooo" = "oo"), and every run of 1–4 words is tried on its own,
 * since a stray word often rides along ("put alarm" for "paalam").
 */
function englishSpans(heard: string): { text: string; extra: number }[] {
  const words = heard.toLowerCase().replace(/0/g, 'o').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
    .map((w) => w.replace(/(.)\1{2,}/g, '$1$1'))
  const out: { text: string; extra: number }[] = []
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j <= Math.min(words.length, i + 4); j++) out.push({ text: words.slice(i, j).join(' '), extra: words.length - (j - i) })
  }
  return out
}

/**
 * How well English words sound like a romanized answer (0 = not at all). A short answer ("oo") must
 * be a word on its own; longer ones use the accent-forgiving sound key, then the consonant outline.
 * English adds an r after vowels that the answer doesn't have ("alarm" for "alam"), so it's dropped.
 * Spans with stray words around them score a little lower, and a span much longer than the answer
 * doesn't count ("poinciana" isn't "hindi").
 */
export function englishSoundScore(heard: string, answer: string): number {
  const a = answer.toLowerCase()
  const letters = a.replace(/[^a-z]/g, '')
  const noR = !a.includes('r')
  let best = 0
  for (const { text, extra } of englishSpans(heard)) {
    const t = noR ? text.replace(/([aeiou])r(?![aeiou])/g, '$1') : text
    let s = 0
    if (letters.length < 4) s = t === a || t.replace(/ /g, '') === letters ? 0.3 : 0
    else {
      const hk = spanishKey(t)
      const ak = spanishKey(a)
      if (hk.length <= ak.length * 1.4 + 1 && isSpanishMatch(t, a)) s = 0.25
      else if (sameConsonants(t, a)) s = 0.2
    }
    if (s) best = Math.max(best, s - 0.01 * extra)
  }
  if (best) return best
  // Word by word: each word of the answer, in order, sounds like a run of 1–3 heard words
  // ("my god dang … gabby" = magandang gabi, "Harlem" = paalam). Weakest kind of match.
  return wordByWord(heard, a) ? 0.15 : 0
}

const englishWords = (heard: string) => heard.toLowerCase().replace(/0/g, 'o').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)

/** One answer word vs. some heard words: same consonant outline, with a slip allowed for longer words. */
function wordSounds(heard: string, word: string): boolean {
  const w = word.replace(/[^a-z]/g, '')
  if (w.length < 3) return heard.replace(/ /g, '') === w
  const h = w.includes('r') ? heard : heard.replace(/([aeiou])r(?![aeiou])/g, '$1')
  const kw = consonantKey(w)
  const kh = consonantKey(h)
  if (!kh || !kw) return false
  const tol = kw.length >= 6 ? 2 : kw.length >= 2 ? 1 : 0
  return Math.abs(kh.length - kw.length) <= tol && editDistance(kh, kw) <= tol
}

function wordByWord(heard: string, answer: string): boolean {
  const hw = englishWords(heard)
  const aw = answer.toLowerCase().split(/[\s-]+/).filter(Boolean)
  if (!hw.length || !aw.length) return false
  let i = 0
  for (const word of aw) {
    let found = -1
    for (let start = i; start < hw.length && found < 0; start++) {
      for (let len = 1; len <= 3 && start + len <= hw.length; len++) {
        if (wordSounds(hw.slice(start, start + len).join(' '), word)) { found = start + len; break }
      }
    }
    if (found < 0) return false
    i = found
  }
  return true
}

/** Consonants only, as they sound: "pocky you sap" → "pksp", the same as "pakiusap". */
export function consonantKey(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's')
    .replace(/[aeiouyhw]/g, '').replace(/(.)\1+/g, '$1')
}

/** English words that sound like the answer: same consonants in order (one slip allowed in long ones). */
function sameConsonants(heard: string, answer: string): boolean {
  const a = consonantKey(answer)
  const h = consonantKey(heard)
  if (a.length < 3 || !h) return false
  return h === a || (a.length >= 5 && Math.abs(h.length - a.length) <= 1 && editDistance(h, a) <= 1)
}

function baseScore(heard: string, it: PracticeItem, lang: LanguageInfo): number {
  // Whisper often writes Mandarin in Traditional characters; the course is in Simplified.
  if (lang.name === 'Mandarin') heard = toSimplified(heard)
  if (lang.name === 'Spanish') {
    // Spanish keeps its accent-forgiving sound-alike check (built for English speakers).
    return isSpanishMatch(heard, it.target, variantsOf(it)) ? Math.max(answerScore(heard, answers(it), 'latin'), 0.25) : 0
  }
  const s = answerScore(heard, answers(it), lang.script)
  if (s || lang.script === 'latin' || !/[a-z]/i.test(heard) || !it.spanish) return s
  // Some recognizers write a short answer in English letters ("hai", "ok").
  return answerScore(heard, [it.spanish.es], 'latin')
}

/**
 * Does what was heard count as this language item? It must fit the item, and fit it at least as well
 * as any other item of the same level, so "grandfather" isn't taken for "father" and "I don't like
 * it" isn't taken for "I like it".
 */
export function isLanguageAnswer(heard: string, it: PracticeItem, rivals: PracticeItem[], lang: LanguageInfo, englishLetters = false): boolean {
  const mine = score(heard, it, lang, englishLetters)
  if (!mine) return false
  for (const r of rivals) {
    if (r.key === it.key || r.target === it.target) continue
    const theirs = lang.name === 'Spanish' ? answerScore(heard, answers(r), 'latin') : score(heard, r, lang, englishLetters)
    if (theirs > mine) return false
  }
  return true
}
