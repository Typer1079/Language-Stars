/**
 * Sound boxes (Elkonin boxes) for the Reading card: a word split into the sounds a child blends,
 * one box per sound, with letter teams ("sh", "ee", "igh") kept together in one box.
 *
 * Longer words split into the parts you clap instead. A few "heart words" don't follow the usual
 * pattern (of, to, said): they stay whole and are learned by heart.
 *
 * `say` is what Iris says for each box. A speech voice can't say a lone sound exactly, so these
 * are the closest spellings it reads well ("mmm", "sss", "ah"), held for continuous sounds and kept
 * short for stop sounds ("buh", "tuh").
 */
import { syllableSay, syllables } from './phonics'

export interface SoundBox {
  /** The letters in this box. */
  letters: string
  /** What Iris says for it (empty for a silent letter). */
  say: string
  /** A silent letter (the e in cake): shown faded, nothing said. */
  silent?: boolean
}

export interface SoundPlan {
  kind: 'sounds' | 'parts' | 'heart'
  boxes: SoundBox[]
}

/** Words that don't sound out the usual way: learned by heart. */
const HEART_WORDS = new Set([
  'of', 'to', 'the', 'was', 'said', 'you', 'your', 'are', 'one', 'two', 'do', 'does', 'have', 'some', 'come',
  'what', 'where', 'there', 'they', 'were', 'who', 'could', 'would', 'should', 'once', 'give', 'live', 'love',
  'done', 'gone', 'eye', 'friend', 'again', 'says', 'want', 'four', 'many', 'any', 'only', 'very', 'put', 'pull',
])

/** Words whose letters say something other than the usual pattern. */
const OVERRIDES: Record<string, [string, string][]> = {
  bear: [['b', 'buh'], ['ear', 'air']],
  heart: [['h', 'huh'], ['ear', 'ar'], ['t', 'tuh']],
  bread: [['b', 'buh'], ['r', 'rrr'], ['ea', 'eh'], ['d', 'duh']],
  is: [['i', 'ih'], ['s', 'zzz']],
  his: [['h', 'huh'], ['i', 'ih'], ['s', 'zzz']],
  as: [['a', 'ah'], ['s', 'zzz']],
  has: [['h', 'huh'], ['a', 'ah'], ['s', 'zzz']],
  wind: [['w', 'wuh'], ['i', 'ih'], ['n', 'nnn'], ['d', 'duh']],
  milk: [['m', 'mmm'], ['i', 'ih'], ['l', 'lll'], ['k', 'kuh']],
  long: [['l', 'lll'], ['o', 'aw'], ['ng', 'ng']],
  song: [['s', 'sss'], ['o', 'aw'], ['ng', 'ng']],
  cloud: [['c', 'kuh'], ['l', 'lll'], ['ou', 'ow'], ['d', 'duh']],
  house: [['h', 'huh'], ['ou', 'ow'], ['s', 'sss'], ['e', '']],
}

/** Letter teams, longest first. */
const TEAMS = ['tch', 'dge', 'igh', 'air', 'ear', 'sh', 'ch', 'th', 'wh', 'ck', 'ng', 'ph', 'qu',
  'ee', 'ea', 'ai', 'ay', 'oa', 'oo', 'ou', 'oi', 'oy', 'ow', 'aw', 'au', 'ew',
  'ar', 'or', 'er', 'ir', 'ur', 'll', 'ss', 'ff', 'zz']

const TEAM_SAY: Record<string, string> = {
  tch: 'chuh', dge: 'juh', igh: 'eye', air: 'air', ear: 'ear', sh: 'shh', ch: 'chuh', th: 'thh', wh: 'wuh', ck: 'kuh',
  ng: 'ng', ph: 'fff', qu: 'kwuh', ee: 'ee', ea: 'ee', ai: 'ay', ay: 'ay', oa: 'oh', oo: 'oo', ou: 'ow', oi: 'oy',
  oy: 'oy', ow: 'oh', aw: 'aw', au: 'aw', ew: 'yoo', ar: 'ar', or: 'or', er: 'er', ir: 'er', ur: 'er',
  ll: 'lll', ss: 'sss', ff: 'fff', zz: 'zzz',
}

const CONSONANT_SAY: Record<string, string> = {
  b: 'buh', c: 'kuh', d: 'duh', f: 'fff', g: 'guh', h: 'huh', j: 'juh', k: 'kuh', l: 'lll', m: 'mmm', n: 'nnn',
  p: 'puh', r: 'rrr', s: 'sss', t: 'tuh', v: 'vvv', w: 'wuh', x: 'ks', y: 'yuh', z: 'zzz',
}

const SHORT: Record<string, string> = { a: 'ah', e: 'eh', i: 'ih', o: 'aw', u: 'uh' }
const LONG: Record<string, string> = { a: 'ay', e: 'ee', i: 'eye', o: 'oh', u: 'yoo' }
const isVowel = (c: string) => 'aeiou'.includes(c)

/** Split a one-syllable word into its sounds. */
function sounds(w: string): SoundBox[] {
  if (OVERRIDES[w]) return OVERRIDES[w].map(([letters, say]) => ({ letters, say, ...(say ? {} : { silent: true }) }))
  const boxes: SoundBox[] = []
  // Vowel-consonant-e (cake, smile, home): the e is silent and the vowel says its name.
  const magic = /[aeiou][^aeiou]e$/.test(w) && w.length >= 4 && !/[aeiou]{2}[^aeiou]e$/.test(w)
  const body = magic ? w.slice(0, -1) : w
  let i = 0
  while (i < body.length) {
    const team = TEAMS.find((t) => body.startsWith(t, i))
    if (team) {
      boxes.push({ letters: team, say: TEAM_SAY[team] })
      i += team.length
      continue
    }
    const c = body[i]
    if (isVowel(c)) {
      const last = i === body.length - 1
      // Long when it ends the word (go, he, hi) or before consonant-silent-e (cake).
      const long = (last && body.length <= 3) || (magic && i === body.length - 2)
      boxes.push({ letters: c, say: long ? LONG[c] : SHORT[c] })
    } else if (c === 'y' && i > 0) {
      // y as a vowel: "eye" at the end of a short word (my, by, fly), "ee" otherwise (happy).
      boxes.push({ letters: 'y', say: body.length <= 3 ? 'eye' : 'ee' })
    } else if (c === 'c' && 'eiy'.includes(body[i + 1] ?? '')) {
      boxes.push({ letters: 'c', say: 'sss' })
    } else {
      boxes.push({ letters: c, say: CONSONANT_SAY[c] ?? c })
    }
    i++
  }
  if (magic) boxes.push({ letters: 'e', say: '', silent: true })
  // Any other e at the end of a longer word is silent too (horse, nurse).
  const end = boxes[boxes.length - 1]
  if (!magic && w.length >= 4 && end.letters === 'e' && boxes.slice(0, -1).some((b) => /[aeiouy]/.test(b.letters))) {
    end.say = ''
    end.silent = true
  }
  return boxes
}

/** How a word is shown and said when a child sounds it out. */
export function soundPlan(word: string): SoundPlan {
  const w = word.toLowerCase().trim()
  if (!/^[a-z]+$/.test(w)) return { kind: 'heart', boxes: [{ letters: word, say: word }] }
  if (HEART_WORDS.has(w)) return { kind: 'heart', boxes: [{ letters: word, say: word }] }
  const parts = syllables(w)
  if (parts.length > 1 && !OVERRIDES[w]) {
    // Keep the word's own capitals in what's shown.
    let at = 0
    const said = syllableSay(w)
    const boxes = parts.map((p, i) => {
      const letters = word.slice(at, at + p.length)
      at += p.length
      return { letters, say: said?.[i] ?? p }
    })
    return { kind: 'parts', boxes }
  }
  const boxes = sounds(w)
  // Restore capitals (a name at the start).
  let at = 0
  for (const b of boxes) {
    b.letters = word.slice(at, at + b.letters.length)
    at += b.letters.length
  }
  return { kind: 'sounds', boxes }
}

/** What Iris says for the sounds, slowly, one at a time. */
export function soundsSpoken(plan: SoundPlan): string[] {
  return plan.boxes.filter((b) => !b.silent && b.say).map((b) => b.say)
}
