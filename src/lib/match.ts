import { HOMOPHONE_VARIANTS } from './wordBanks'

/**
 * Extra sound-alikes for the short CVC words in Reading Level 2, where speech-to-text most often
 * writes a different real word ("hen" -> "hand", "pen" -> "pin", "sun" -> "son").
 */
const SHORT_WORD_SOUNDALIKES: Record<string, string[]> = {
  bat: ['bad', 'bet', 'but', 'pat', 'bath', 'batt'],
  cat: ['cut', 'cap', 'kat', 'kit', 'cad', 'caught'],
  dog: ['dug', 'doug', 'dock', 'dawg', 'dogs'],
  sun: ['son', 'sum', 'some', 'sunny', 'sung'],
  pig: ['big', 'peg', 'pick', 'pigs'],
  hop: ['hope', 'hip', 'hot', 'hub', 'hops', 'hap'],
  map: ['mop', 'mapp', 'nap', 'mob', 'mat'],
  pen: ['pin', 'pan', 'penn', 'ben', 'pain', 'pens', 'pend'],
  cup: ['cop', 'cap', 'cub', 'cups'],
  red: ['read', 'rid', 'rad', 'wed', 'ret'],
  box: ['bucks', 'backs', 'bots', 'books', 'bok'],
  fan: ['van', 'fun', 'fin', 'phan', 'fans'],
  jet: ['jeff', 'get', 'yet', 'jett', 'jets', 'chet'],
  mug: ['mag', 'mud', 'mog', 'mugs', 'mook'],
  van: ['fan', 'von', 'vin', 'ben', 'vans'],
  fox: ['fax', 'folks', 'socks', 'fogs', 'fawks'],
  hen: ['hand', 'ken', 'then', 'when', 'ten', 'hem', 'henn', 'hin', 'hun', 'hens'],
  jam: ['jim', 'gem', 'jamb', 'jem', 'cham', 'jams'],
  bed: ['bad', 'bid', 'bet', 'bread', 'bud', 'beds'],
  top: ['stop', 'tap', 'tops', 'tub', 'tip', 'taup'],
}

/** Consonant outline of a word ("hand" -> "hnd"), used to forgive vowel slips in short words. */
function consonants(w: string): string {
  return w
    .replace(/ph/g, 'f')
    .replace(/ck|[cq]/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/[aeiouy']/g, '')
    .replace(/(.)\1+/g, '$1')
}

function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    }
  }
  return dp[a.length][b.length]
}

const SMALL: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const SCALE: Record<string, number> = { hundred: 100, thousand: 1000, million: 1000000, billion: 1000000000 }

/**
 * Turns runs of number words into digits, the way speech-to-text writes them:
 * "five thousand" → "5000", "two hundred and forty" → "240", "twenty one" → "21", "a hundred" → "100".
 */
export function numbersToDigits(words: string[]): string[] {
  const out: string[] = []
  let i = 0
  while (i < words.length) {
    const w = words[i]
    const startsNumber = w in SMALL || (w in SCALE && out.length > 0 && out[out.length - 1] === 'a')
    if (!startsNumber || (w === 'oh' && !(words[i + 1] in SMALL))) { out.push(w); i++; continue }
    if (w in SCALE) out.pop() // "a hundred"
    let total = 0
    let current = 0
    let used = 0
    while (i < words.length) {
      const x = words[i]
      if (x in SMALL) current += SMALL[x]
      else if (x in SCALE) {
        const sc = SCALE[x]
        current = (current || 1) * sc
        if (sc >= 1000) { total += current; current = 0 }
      } else if (x === 'and' && used > 0 && (words[i + 1] in SMALL)) { /* "two hundred and forty" */ }
      else break
      used++
      i++
    }
    out.push(String(total + current))
  }
  return out
}

/**
 * Words, normalized so speech-to-text spelling quirks don't matter: accents, apostrophes
 * ("it's" = "its"), hyphens ("well-known" = "well known"), "%" = percent, "&" = and,
 * "5,000" = "5000", and number words = digits ("five thousand" = "5000").
 */
function tokens(s: string): string[] {
  const words = fold(s)
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/%/g, ' percent ')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  return numbersToDigits(words)
}

/**
 * Two words count as the same if equal, the same apart from a plural or possessive ending
 * (city / city's / cities), a word ending away (run / runs / running), or a small
 * slip: one letter off for words of 4-7 letters, two for 8+ ("heteroskedasticity").
 */
/** Plural / possessive ending dropped: "cities", "city's", "citys" → "city". */
function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

const DIGIT_WORD = new Map(Object.entries(SMALL).filter(([w]) => w !== 'oh').map(([w, n]) => [String(n), w]))
const STOP_SOUNDS = new Set(['p', 't', 'k', 'c'])

/**
 * Short words inside a phrase the phone writes as a near-sounding word: "can van" / "pan van" / "10 van"
 * for "tan van". Same as single words get: the sound-alike list, a vowel slip (ten / tan), and the
 * stop sounds p, t and k, which speech-to-text mixes up at the start of a short word.
 */
function shortSoundAlike(a: string, b: string): boolean {
  a = DIGIT_WORD.get(a) ?? a
  b = DIGIT_WORD.get(b) ?? b
  if (a === b) return true
  if (a.length !== 3 || b.length !== 3 || !/^[a-z]{3}$/.test(a) || !/^[a-z]{3}$/.test(b)) return false
  if (SHORT_WORD_SOUNDALIKES[a]?.includes(b) || SHORT_WORD_SOUNDALIKES[b]?.includes(a)) return true
  if (a[0] === b[0] && a[2] === b[2] && !/[aeiou]/.test(a[0])) return true
  return a.slice(1) === b.slice(1) && STOP_SOUNDS.has(a[0]) && STOP_SOUNDS.has(b[0])
}

function sameWord(a: string, b: string): boolean {
  if (a === b || stem(a) === stem(b)) return true
  if (shortSoundAlike(a, b)) return true
  const [s, l] = a.length <= b.length ? [a, b] : [b, a]
  if (s.length >= 4 && l.startsWith(s) && l.length - s.length <= 3) return true
  if (SAME_SOUND.get(a) === b || SAME_SOUND.get(b) === a) return true
  if (s.length >= 8 && editDistance(a, b) <= 2) return true
  if (s.length >= 4 && editDistance(a, b) <= 1) return true
  // Long words the phone writes as a near-sounding word ("dissonance" → "dissidence").
  if (s.length >= 7 && a[0] === b[0]) {
    const ka = soundKey(a)
    const kb = soundKey(b)
    if (Math.min(ka.length, kb.length) >= 4 && editDistance(ka, kb) <= 1) return true
  }
  return false
}

// Words that sound the same; the phone picks one spelling at random.
const SAME_SOUND = new Map<string, string>([
  ['no', 'know'], ['knew', 'new'], ['there', 'their'], ['theyre', 'their'], ['write', 'right'], ['two', 'to'], ['too', 'to'],
  ['four', 'for'], ['hear', 'here'], ['sea', 'see'], ['buy', 'by'], ['bye', 'by'], ['won', 'one'],
  ['whole', 'hole'], ['weather', 'whether'], ['which', 'witch'], ['wear', 'where'], ['ate', 'eight'], ['peace', 'piece'],
])

/** Fraction of the target's words that were heard, in order (longest common subsequence). */
export function phraseScore(heard: string, target: string): number {
  const h = tokens(heard)
  const t = tokens(target)
  if (t.length === 0 || h.length === 0) return 0
  const dp = Array.from({ length: h.length + 1 }, () => new Array<number>(t.length + 1).fill(0))
  for (let i = 1; i <= h.length; i++) {
    for (let j = 1; j <= t.length; j++) {
      dp[i][j] = sameWord(h[i - 1], t[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }
  return dp[h.length][t.length] / t.length
}

// Spanish drops subject pronouns freely ("Ella quiere..." / "Quiere..."), so a leading one is optional.
const OPTIONAL_LEAD = new Set(['yo', 'el', 'ella', 'nosotros', 'ellos', 'ellas', 'usted'])

/**
 * How many of the target's words must be heard, in order. Long sentences get more room for the
 * odd word the microphone misses (background noise, a fast learner): all of up to 6 words (a
 * dropped little word aside, see isPhraseMatch), all but one for 7-12 words, about 4 in 5 for longer sentences.
 */
export function phraseNeed(wordCount: number): number {
  if (wordCount <= 6) return 1
  if (wordCount <= 12) return 0.85
  return 0.78
}

/** True when a multi-word phrase or sentence was read / said well enough (see phraseNeed). */
const LITTLE_WORDS = new Set(['the', 'a', 'an', 'and', 'el', 'la', 'los', 'las', 'un', 'una', 'y'])

export function isPhraseMatch(heard: string, target: string): boolean {
  const t = tokens(target)
  // Short phrases (up to 6 words): every real word must be there; only a dropped little word
  // (the, a, and) is forgiven, so "a hen and a cake" never passes for "a sun and a cake".
  if (t.length <= 6) {
    const content = t.filter((w) => !LITTLE_WORDS.has(w))
    const h = tokens(heard)
    if (content.length > 0 && phraseScore(h.join(' '), content.join(' ')) === 1 && phraseScore(heard, target) >= 0.6) return true
  }
  const need = phraseNeed(t.length)
  if (phraseScore(heard, target) >= need) return true
  if (t.length > 1 && OPTIONAL_LEAD.has(t[0])) return phraseScore(heard, t.slice(1).join(' ')) >= need
  return false
}

/**
 * True when what the microphone heard counts as the target word.
 * Accepts accents left off, sound-alike words, and one-letter slips for words of 3+ letters.
 * `variants` (Spanish mode) replaces the built-in English sound-alike list.
 */
export function isWordMatch(transcript: string, targetWord: string, variants?: string[]): boolean {
  if (!transcript || !targetWord) return false
  const target = fold(targetWord).trim()
  // Number words: the phone often writes "six" as "6".
  if (target in SMALL && new RegExp(`(^|\\D)${SMALL[target]}(\\D|$)`).test(transcript)) return true
  const cleaned = fold(transcript).replace(/[^a-z'\s]/g, ' ').trim()
  if (!cleaned) return false

  const tokens = cleaned.split(/\s+/)
  const joined = tokens.join('')
  const list = variants?.length ? variants.map(fold) : [...(HOMOPHONE_VARIANTS[target] ?? [target]), ...(SHORT_WORD_SOUNDALIKES[target] ?? [])]

  if (tokens.includes(target) || joined === target || cleaned.includes(target)) return true
  for (const v of list) {
    if (tokens.includes(v) || joined === v || (v.length >= 4 && cleaned.includes(v))) return true
  }
  for (const tok of tokens) {
    if (target.length >= 3 && editDistance(tok, target) <= 1) return true
  }
  // Very small words get lost or rewritten by speech-to-text ("am" → "an", "it" → "at", "wing" →
  // "swim"): accept a neighbour that is one letter off, or that rhymes with the same sound.
  if (!variants?.length && /^[a-z]{2,5}$/.test(target) && oneSyllable(target)) {
    if (tokens.some((tok) => smallWordNear(tok, target))) return true
  }
  // Short single words: same consonants, any vowel ("hen" / "hin" / "hand").
  if (!variants?.length && !target.includes(' ') && target.length >= 3 && target.length <= 5) {
    const key = consonants(target)
    if (key.length >= 2 && tokens.some((tok) => tok.length <= target.length + 1 && consonants(tok).startsWith(key))) return true
  }
  if (target.includes(' ')) return isPhraseMatch(transcript, targetWord)
  // Long, hard words ("heteroskedasticity"): speech-to-text often splits or slightly misspells them.
  if (target.length >= 8) {
    const t = target.replace(/[^a-z]/g, '')
    const j = joined.replace(/[^a-z]/g, '')
    if (editDistance(j, t) <= Math.floor(t.length * 0.2)) return true
  }
  // 6-letter words the phone doesn't know come back with a different vowel ("praxis" → "proxies").
  if (target.length === 6 && /^[a-z]+$/.test(target)) {
    const tk = soundKey(target)
    if (tk.length >= 4 && tokens.some((tok) => Math.abs(tok.length - target.length) <= 1 && tok[0] === target[0] && soundKey(tok) === tk)) return true
  }
  // Long words the phone doesn't know turn into look-alike words ("epistemology" → "a pistol mology").
  // Compare how they sound: the consonant outline, allowing about one slip in four.
  if (target.length >= 7) {
    const tk = soundKey(target)
    const hk = soundKey(joined)
    if (tk.length >= 6 && tk[0] === hk[0] && hk.length >= tk.length && hk.length <= tk.length + 2 &&
        editDistance(tk, hk) <= (tk.length >= 10 ? 2 : 1)) return true
  }
  return false
}

/** One vowel sound (a silent final e doesn't count): "am", "lock", "make", "wing". */
export function oneSyllable(word: string): boolean {
  const raw = word.toLowerCase().replace(/[^a-z]/g, '')
  const w = (raw.length > 3 ? raw.replace(/([^aeiouy])e$/, '$1') : raw).replace(/^y(?=.)/, '')
  return (w.match(/[aeiouy]+/g) ?? []).length <= 1
}

/**
 * The part of a one-syllable word that rhymes (vowel and ending), with endings speech-to-text mixes
 * up made the same: m/n/ng, c/k/ck, s/z, and a silent e dropped. "wing" and "swim" → "iN".
 */
export function rime(word: string): string {
  const raw = word.toLowerCase().replace(/[^a-z]/g, '')
  const w = raw.length > 3 ? raw.replace(/([^aeiouy])e$/, '$1') : raw
  const v = /[aeiou]|y(?!$)|y$/.exec(w.length > 1 && w[0] === 'y' ? w.slice(1) : w)
  if (!v) return ''
  const start = (w.length > 1 && w[0] === 'y' ? 1 : 0) + v.index
  return w.slice(start)
    .replace(/(.)\1+/g, '$1')
    .replace(/ng|n|m/g, 'N')
    .replace(/ck|c|k|q/g, 'K')
    .replace(/[sz]/g, 'S')
}

/** A word near a very small target: one letter off (2–3 letters), or the same rhyme (one syllable). */
export function smallWordNear(tok: string, target: string): boolean {
  if (!/^[a-z]+$/.test(tok) || tok.length < 2 || tok.length > target.length + 2) return false
  if (target.length <= 3 && Math.abs(tok.length - target.length) <= 1 && editDistance(tok, target) <= 1) return true
  if (!oneSyllable(tok)) return false
  const r = rime(target)
  return r.length >= 2 && rime(tok) === r
}

/**
 * A rough "how it sounds" outline of an English word: spellings that sound alike become the same
 * letters (ph=f, c/k/q, s/z, soft g=j, silent k/gh), vowels are dropped after the first sound, and
 * doubled letters collapse. "epistemology" → "apstmlj".
 */
export function soundKey(word: string): string {
  let w = fold(word).replace(/[^a-z]/g, '')
  if (!w) return ''
  w = w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^ps/, 's').replace(/^pn/, 'n')
    .replace(/ph/g, 'f').replace(/gh/g, '').replace(/ck/g, 'k').replace(/sch/g, 'sk').replace(/tch/g, 'ch')
    .replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's')
    .replace(/dg/g, 'j').replace(/g(?=[eiy])/g, 'j').replace(/wh/g, 'w')
  const first = /^[aeiouy]/.test(w) ? 'a' : w[0]
  const rest = w.slice(1).replace(/[aeiouyhw]/g, '')
  return (first + rest).replace(/(.)\1+/g, '$1')
}


// ---------------------------------------------------------------------------------------------
// Spanish: forgive an American accent
// ---------------------------------------------------------------------------------------------

/**
 * Spanish "sound key": spells a word the way it sounds, so spellings an English speaker's accent
 * produces in the transcript still line up ("baca" / "vaca", "ola" / "hola", "sapato" / "zapato",
 * "yamo" / "llamo", "kiero" / "quiero", "hente" / "gente").
 */
export function spanishKey(s: string): string {
  return fold(s)
    .replace(/[^a-z\s]/g, ' ')
    .replace(/ch/g, 'C')
    .replace(/ph/g, 'f')
    .replace(/h/g, '')
    .replace(/ll/g, 'y')
    .replace(/qu/g, 'k')
    .replace(/gu(?=[ei])/g, 'g')
    .replace(/g(?=[ei])/g, 'H')
    .replace(/j/g, 'H')
    .replace(/c(?=[ei])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/w/g, 'u')
    .replace(/x/g, 'ks')
    .replace(/y\b/g, 'i')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, '')
}

/** Smallest edit distance between `needle` and any stretch of `hay` (extra words around it are fine). */
function bestWindowDistance(needle: string, hay: string): number {
  const prev = new Array<number>(hay.length + 1).fill(0)
  for (let i = 1; i <= needle.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= hay.length; j++) {
      const up = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (needle[i - 1] === hay[j - 1] ? 0 : 1))
      diag = up
    }
  }
  return Math.min(...prev)
}

/** How many sound slips are forgiven: none for tiny words, about one in five for long ones. */
function spanishTolerance(len: number): number {
  if (len <= 3) return 0
  if (len <= 6) return 1
  if (len <= 10) return 2
  return Math.floor(len * 0.2)
}

/**
 * True when what was heard counts as the Spanish target, forgiving an English-speaking accent:
 * exact/variant matches first, then a sound-alike comparison of the whole thing.
 */
export function isSpanishMatch(transcript: string, target: string, variants?: string[]): boolean {
  if (isWordMatch(transcript, target, variants)) return true
  const t = spanishKey(target)
  const h = spanishKey(transcript)
  if (!t || !h) return false
  if (h === t || h.includes(t)) return true
  for (const v of variants ?? []) {
    const vk = spanishKey(v)
    if (vk.length >= 3 && (h === vk || h.includes(vk))) return true
  }
  // Too short to judge by sound (sí, no, tú): needs an exact match above.
  if (t.length <= 3) return false
  // Way too little was heard for a long target.
  if (h.length < t.length * 0.7) return false
  return bestWindowDistance(t, h) <= spanishTolerance(t.length)
}

/** Sounds people make while thinking, in Chinese, Japanese (in hiragana) and Korean. */
const FILLERS = ['那个', '就是', '嗯嗯', '嗯', '呃', '啊', '哦', '噢', '唔', 'えっと', 'ええと', 'えーと', 'えー', 'あのう', 'あの', 'うーん', '음', '어', '저기', '그']

/**
 * What was heard, plus the same with fillers taken off the start and end, and with a repeat
 * folded ("はいはい" → "はい"). Never empties it: a filler that is the whole answer stays.
 * Only adds ways to read it: what was heard is always tried as it is.
 */
function nativeForms(h: string): string[] {
  const out = new Set([h])
  // Every way of taking fillers off the ends ("음음식": "음식", "식"): an answer can start with a
  // sound that's also a filler (음식, 어제), so each step is kept.
  const queue = [h]
  while (queue.length) {
    const t = queue.pop()!
    for (const f of FILLERS) {
      for (const next of [t.startsWith(f) ? t.slice(f.length) : '', t.endsWith(f) ? t.slice(0, -f.length) : '']) {
        if (next && !out.has(next)) {
          out.add(next)
          queue.push(next)
        }
      }
    }
  }
  // Said more than once ("谢谢谢谢" → "谢谢", and "谢"): every repeating unit.
  for (const x of [...out]) {
    const chars = [...x]
    for (let d = 1; d <= chars.length / 2; d++) {
      if (chars.length % d) continue
      const unit = chars.slice(0, d).join('')
      if (unit.repeat(chars.length / d) === x) out.add(unit)
    }
  }
  return [...out]
}

/**
 * Japanese, Korean, Chinese and Persian are compared in their own script: case, spacing,
 * punctuation, katakana vs hiragana, Arabic vs Persian letter forms and digit styles don't matter.
 */
export function nativeKey(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)) // katakana → hiragana
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)) // Persian digits
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)) // Arabic digits
    .replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[أإ]/g, 'ا')
    .replace(/[ً-ٰٟـ‌‍]/g, '') // short vowels, tatweel, joiners
    .replace(/[\p{P}\p{S}\s]/gu, '')
}

/** True when what was heard counts as this item in a language written in its own script. */
export function isNativeMatch(transcript: string, target: string, variants: string[] = [], romanized = ''): boolean {
  const h = nativeKey(transcript)
  if (!h) return false
  for (const c of [target, ...variants].map(nativeKey).filter(Boolean)) {
    // One or two characters (猫, 네, نه): only on its own, so it can't hide inside a longer word.
    if (c.length <= 2 ? h === c : h.includes(c)) return true
    // Longer phrases: forgive a character or two the recognizer wrote differently.
    if (c.length >= 5 && h.length >= c.length * 0.7 && bestWindowDistance(c, h) <= Math.floor(c.length * 0.2)) return true
  }
  // Some recognizers write a short answer in English letters ("ok", "hai").
  return Boolean(romanized && /[a-z]/i.test(transcript) && fold(romanized).length >= 3 && isSpanishMatch(transcript, romanized))
}

// ---- Language answers: how well what was heard fits an item --------------------------------

const latinTokens = (s: string) => fold(s).replace(/[-‐–]/g, ' ').replace(/[^a-z0-9'\s]/g, ' ').replace(/'/g, '').split(/\s+/).filter(Boolean)
/** Light sound key for French, Portuguese and Tagalog: no h, no doubled letters. */
const lightKey = (s: string) => s.replace(/h/g, '').replace(/(.)\1+/g, '$1')
function latinTolerance(len: number): number {
  if (len <= 4) return 0
  if (len <= 8) return 1
  if (len <= 14) return 2
  return Math.floor(len * 0.15)
}

/**
 * How well `heard` fits any of `answers` (0 = not at all). An exact answer scores its length; a near
 * miss scores a little less. Answers must line up with whole words (Latin) or stand alone when they
 * are one or two characters (other scripts), so "la famille" never counts as "ami".
 */
export function answerScore(heard: string, answers: string[], script: 'latin' | 'cjk' | 'persian'): number {
  let best = 0
  if (script === 'latin') {
    const h = latinTokens(heard)
    if (!h.length) return 0
    for (const a of answers) {
      const at = latinTokens(a)
      if (!at.length) continue
      const key = lightKey(at.join(''))
      for (const n of new Set([at.length - 1, at.length, at.length + 1])) {
        if (n < 1 || n > h.length) continue
        for (let i = 0; i + n <= h.length; i++) {
          const w = lightKey(h.slice(i, i + n).join(''))
          if (w === key) best = Math.max(best, key.length)
          else if (Math.abs(w.length - key.length) <= latinTolerance(key.length)) {
            const d = editDistance(w, key)
            if (d <= latinTolerance(key.length)) best = Math.max(best, key.length - d - 0.5)
          }
        }
      }
    }
    return best
  }
  const h = nativeKey(heard)
  if (!h) return 0
  // A filler before or after ("嗯，你好", "えっと、はい") or the answer said twice ("はい、はい",
  // "네, 네") still counts, even for a one- or two-character answer.
  const forms = nativeForms(h)
  for (const a of answers) {
    const c = nativeKey(a)
    if (!c) continue
    if (c.length <= 2 ? forms.includes(c) : forms.some((f) => f.includes(c))) best = Math.max(best, c.length)
    else if (c.length >= 6 && h.length >= c.length * 0.7) {
      const d = bestWindowDistance(c, h)
      if (d <= Math.floor(c.length * 0.15)) best = Math.max(best, c.length - d - 0.5)
    }
  }
  return best
}
