/**
 * Words come back for review (Reading): once a word is learned, it returns after 1, 3, 7, 14 and
 * 30 days, then every 60. A word missed in review comes back the next round. Two of every ten
 * words in a round are review words from earlier levels, so new words still come first.
 *
 * Stored in learners.review (database update 023) as { reading: { word: [box, dueDay, level] } }.
 */
import type { Learner, Mode } from './types'

export type ReviewEntry = [box: number, due: number, level: number]
export type ReviewBook = Record<string, ReviewEntry>
export type ReviewStore = Partial<Record<Mode, ReviewBook>>

export const REVIEW_DAYS = [1, 3, 7, 14, 30]
/** After the last step, a word still comes back now and then. */
export const REVIEW_LATER = 60
export const REVIEW_PER_ROUND = 2
/** Most words remembered per subject (the oldest-learned well-known ones go first). */
export const REVIEW_MAX = 900

/** Subjects with review words (Reading for now). */
export const hasReview = (mode: Mode) => mode === 'reading'

/** Today as a whole number of days (local time), so "due tomorrow" means after midnight. */
export function dayNumber(d: Date = new Date()): number {
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / 86_400_000)
}

const bookOf = (l: Pick<Learner, 'review' | 'mode'>, mode: Mode = l.mode): ReviewBook => l.review?.[mode] ?? {}

function withBook(l: Learner, mode: Mode, book: ReviewBook): Learner {
  const keys = Object.keys(book)
  if (keys.length > REVIEW_MAX) {
    // Keep the words that most need practice: drop the best-known first, then the furthest due.
    const drop = keys.sort((a, b) => book[b][0] - book[a][0] || book[b][1] - book[a][1]).slice(0, keys.length - REVIEW_MAX)
    book = { ...book }
    for (const k of drop) delete book[k]
  }
  return { ...l, review: { ...(l.review ?? {}), [mode]: book } }
}

/** A word was learned at its level: first review tomorrow. Words already in the book are left alone. */
export function learned(l: Learner, word: string, level: number, today = dayNumber()): Learner {
  if (!hasReview(l.mode)) return l
  const key = word.toLowerCase()
  const book = bookOf(l)
  if (book[key]) return l
  return withBook(l, l.mode, { ...book, [key]: [0, today + REVIEW_DAYS[0], level] })
}

/** A review word was answered: right without help moves it a step further out; anything else brings it back next round. */
export function reviewed(l: Learner, word: string, ok: boolean, today = dayNumber()): Learner {
  const key = word.toLowerCase()
  const book = bookOf(l)
  const e = book[key]
  if (!e) return l
  const [box, , level] = e
  const next: ReviewEntry = ok
    ? [Math.min(box + 1, REVIEW_DAYS.length), today + (box + 1 < REVIEW_DAYS.length ? REVIEW_DAYS[box + 1] : REVIEW_LATER), level]
    : [0, today, level]
  return withBook(l, l.mode, { ...book, [key]: next })
}

/** Words due for review from levels below the current one: missed and most overdue first. */
export function dueReviews(l: Pick<Learner, 'review' | 'mode'>, currentLevel: number, today = dayNumber(), max = REVIEW_PER_ROUND): { word: string; level: number }[] {
  if (!hasReview(l.mode)) return []
  return Object.entries(bookOf(l))
    .filter(([, [, due, level]]) => due <= today && level < currentLevel)
    .sort(([, a], [, b]) => a[1] - b[1] || a[0] - b[0])
    .slice(0, max)
    .map(([word, [, , level]]) => ({ word, level }))
}

/** How many review words are waiting (for the progress screen). */
export function reviewCount(l: Pick<Learner, 'review' | 'mode'>, currentLevel: number, today = dayNumber()): number {
  return dueReviews(l, currentLevel, today, Infinity).length
}
