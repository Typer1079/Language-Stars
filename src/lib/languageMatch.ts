import { answerScore, editDistance, isSpanishMatch, spanishKey } from './match'
import type { PracticeItem } from './progress'
import type { LanguageInfo } from './subjects'

const answers = (it: PracticeItem) => [it.target, ...(it.spanish?.variants ?? [])]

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
  if (lang.name === 'Spanish') {
    // Spanish keeps its accent-forgiving sound-alike check (built for English speakers).
    return isSpanishMatch(heard, it.target, it.spanish?.variants) ? Math.max(answerScore(heard, answers(it), 'latin'), 0.25) : 0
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
