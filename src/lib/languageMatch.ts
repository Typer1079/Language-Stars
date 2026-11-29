import { answerScore, editDistance, isSpanishMatch } from './match'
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
    if (s || !it.spanish || !/[a-z]/i.test(heard)) return s
    const roman = [it.spanish.es, ...(it.spanish.variants ?? [])].filter((a) => /[a-z]/i.test(a))
    // Short answers ("oo", "po") only on their own, so they can't hide inside longer English words.
    const words = heard.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
    const short = (a: string) => a.replace(/[^a-z]/gi, '').length < 4
    if (roman.some((a) => (short(a) ? words.includes(a.toLowerCase()) || words.join('') === a.toLowerCase() : isSpanishMatch(heard, a)))) return 0.25
    return roman.some((a) => !short(a) && sameConsonants(heard, a)) ? 0.2 : 0
  }
  return baseScore(heard, it, lang)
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
  return h === a || (a.length >= 6 && Math.abs(h.length - a.length) <= 1 && editDistance(h, a) <= 1)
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
