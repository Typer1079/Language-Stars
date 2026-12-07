import { isWordMatch } from './match'
import { answersFor, closeness, fitsAnswer, isLanguageAnswer } from './languageMatch'
import { levelItems, type PracticeItem } from './progress'
import { soundPieces, soundsLike } from './pronounce'
import { canFilterNoise, createRecognition, getCleanMicTrack, releaseCleanMic, speakSegments, cancelSpeech, hasVoice, IS_IOS, languageVoice, type RecognitionLike, type VoiceSegment } from './speech'
import type { Mode } from './types'
import { ENCOURAGING_NICKNAMES } from './wordBanks'
import { wordHelp } from './phonics'
import { soundPlan } from './soundBoxes'
import { beeRequest, extractLetters, judgeSpelling, sayLetters, wantsRestart, type BeeRequest } from './spelling'
import { subject } from './subjects'
import { DOWNLOAD_MB, isLocal, lastMs, lastScoreMs, localFor, LocalRecognition, modelSaved, releaseLocalMic, scorePhrase } from './localListening'

export type Tone = 'neutral' | 'listening' | 'success' | 'coach'
/**
 * guided: young or new learners. Spoken welcome, "your turn" prompts, sound-it-out coaching.
 * brisk: adults and learners who are doing well. No chatter: listen right away, the coach just says
 *        the answer, faster voice, quicker move to the next item.
 */
export type Pace = 'guided' | 'brisk'

// iPhone/iPad can't listen while speaking, so the mic pauses for the coach there.
// Elsewhere it stays on (the coach's own voice is ignored), which makes the hand-back instant.
const IOS = IS_IOS

/**
 * Speech languages this browser said it can't listen in ("service-not-allowed" for that language only:
 * Safari has no Tagalog or Farsi). Those subjects listen in English instead, for the rest of the visit.
 */
const UNSUPPORTED_SPEECH = new Set<string>()
/** For tests. */
export function resetSpeechFallbacks() { UNSUPPORTED_SPEECH.clear() }
/**
 * What to listen in when a language isn't available: Philippine English first for Tagalog (closer
 * to how Tagalog sounds), then US English.
 */
const NEXT_SPEECH: Record<string, string> = { 'fil-PH': 'en-PH', 'tl-PH': 'en-PH', 'en-PH': 'en-US' }
export function listeningLang(want: string): string {
  let lang = want
  for (let i = 0; i < 4 && UNSUPPORTED_SPEECH.has(lang); i++) lang = NEXT_SPEECH[lang] ?? 'en-US'
  return lang
}
export type MicState = 'idle' | 'listening' | 'warming'

export interface EngineHooks {
  feedback(title: string, subtitle: string, tone: Tone): void
  mic(state: MicState, label?: string): void
  /** The learner said the word. */
  solved(heard: string, coached: boolean): void
  /** The coach gave up on this word; move to the next one. */
  advance(afterCoach: boolean): void
  revealSpanish(): void
  showPhrase(): void
  log(tag: string, detail?: string): void
  /** Spelling Bee: the letters heard so far for this word. */
  spelling?(letters: string[]): void
  /** Spelling Bee: the word was spelled wrong (these letters were heard). */
  spellWrong?(letters: string[]): void
  /** Spelling Bee: the speller asked out loud for the definition, a sentence, etc. */
  beeAsk?(kind: BeeRequest): void
  /** The microphone (or iOS Dictation) is switched off for this site. */
  micBlocked?(reason: 'blocked' | 'dictation'): void
  /** Languages: an easy "sounds like" guide for the current item (null to hide it). */
  soundHint?(hint: string | null): void
  /** Languages: how many times Iris has helped with this item (0 for a new item). */
  asks?(n: number): void
  /** Lots of other talking was heard: offer "hold to talk". */
  noisy?(): void
  /**
   * Listening in English for a language the browser can't hear (Safari: Tagalog, Farsi), after
   * several tries that came close: offer "I said it" so the learner isn't stuck.
   */
  selfCheck?(on: boolean): void
  /**
   * Microphone trouble worth helping with: busy (another app has it), nostart (won't turn on),
   * quiet (on, but nothing is heard). Each is raised once per practice session.
   */
  micTrouble?(kind: 'busy' | 'nostart' | 'quiet'): void
  /** Sound is actually coming in from the microphone now (not just "starting"). */
  audioLive?(): void
  /**
   * Reading: how far Iris's help has gone for this word. 0 none; 1 sound boxes shown (the child
   * sounds it out); 2 Iris says each sound (the child blends); 3 Iris says the word.
   */
  readHelp?(step: number): void
  /** Reading: the sound box Iris is saying now (its index), -1 for the blend sweep, null for none. */
  soundAt?(i: number | null): void
  /** Hold to talk turned on (by Ask Iris, for this word) or back off (next word). */
  holdChanged?(on: boolean): void
  /**
   * On-device listening is getting ready: MB downloaded so far (0 at the start), then null when it's
   * ready. saved: the model was already on this device (opening it, no download).
   */
  listenerLoading?(mb: number | null, language: string, saved: boolean, totalMb: number): void
}

const LISTEN_MS = 5200

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

/**
 * Runs one practice word: opens the microphone, listens for the word, and brings in the
 * Iris (word chunks and rhymes / Spanish example) when the learner needs help.
 * Ported from the original app's turn logic; UI updates go through `hooks`.
 */
/** Lower levels (1–10) and a word of two letters or one syllable: easily lost under other voices. */
export const SHORT_WORD_MAX_LEVEL = 10
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-záéíóúüñ]/g, '')
  if (!w) return 0
  if (w.length <= 3) return 1
  const trimmed = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, (m) => m[0]).replace(/^y/, '')
  return Math.max(1, (trimmed.match(/[aeiouyáéíóúü]+/g) ?? []).length)
}
export function shortWordLevel(target: string, level: number): boolean {
  if (level > SHORT_WORD_MAX_LEVEL) return false
  const t = target.trim()
  if (!t || /\s/.test(t)) return false
  // Scripts without Latin letters (kana, hangul, hanzi): two characters or fewer.
  if (!/[a-z]/i.test(t)) return [...t].length <= 2
  return t.replace(/[^a-z]/gi, '').length <= 2 || syllables(t) <= 1
}
/** Two or more words that don't include the word itself: someone else talking. */
export function otherVoices(heard: string, target: string): boolean {
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  const said = norm(heard)
  const want = norm(target)
  return said.length >= 2 && !want.every((w) => said.includes(w))
}

export class PracticeEngine {
  private hooks: EngineHooks
  private item: PracticeItem | null = null
  private mode: Mode = 'reading'
  private name = ''
  private pace: Pace = 'guided'

  private solved = false
  private usedCoach = false
  /** Spelling Bee: the learner is typing the word, so spoken letters are ignored (spoken requests still work). */
  private typingMode = false
  /** Languages: how many times Iris has been asked about this item (each time helps a bit more). */
  private asks = 0
  /** Reading: the help step reached for this word (see readHelp). */
  private readStep = 0
  private lastAsk = 0
  private listening = false
  private coachSpeaking = false
  private coachingActive = false
  private paused = false
  private gen = 0
  private lastCoachEnd = 0

  private recognition: RecognitionLike | null = null
  private recActive = false
  /** The browser confirmed the mic is on (onstart fired) for the current session. */
  private micOn = false
  private startWatchdog: ReturnType<typeof setTimeout> | undefined
  private noStartCount = 0
  // Noise-suppressed microphone (where the browser supports it) and a count of noisy misses.
  private cleanTrack: MediaStreamTrack | null = null
  private cleanMicTried = false
  private noisyMisses: number[] = []
  private seenResults = 0
  /** Times a voice was detected in a language session, and whether that language ever returned words. */
  private silentSpeech = 0
  private langResults = false
  /** "Hold to talk": the microphone only listens while the learner holds the button (noisy rooms). */
  private pauseMicTimer: ReturnType<typeof setTimeout> | undefined
  /** Finished things heard for this item while listening in English for another language. */
  private englishTries = 0
  /** When "audio-capture" errors happened (the microphone is busy elsewhere). */
  private captureErrors: number[] = []
  /** "no-speech" endings in a row without hearing anything. */
  private quietEnds = 0
  private troubleShown = new Set<string>()
  /** Sound is coming in but no words at all (iPhone Home Screen app after Iris talks, or a silent language). */
  private silentTimer: ReturnType<typeof setTimeout> | undefined
  /** The no-words timer is running; it keeps running across the many short listening sessions. */
  private silentArmed = false
  private silentRuns = 0
  private holdMode = false
  /** Hold to talk was turned on after missed tries, for this word only. */
  private askHold = false
  /** Level of the current word (for the short-word background rule). */
  private itemLevel = 1
  /** Words in a row switched to Hold to talk because of other voices; at 3 it stays on. */
  private bgRun = 0
  private bgThisWord = false
  /** Hold to talk let go with on-device listening: waiting for it to write down what was said. */
  /** "🎧 Checking what you said…" is in the status box (anything else shown there clears this). */
  private checkingShown = false
  private holdFlush = false
  /** Tries on this word that were heard but didn't match. */
  private misses = 0
  /** The browser's listening was stopped on purpose while Iris talks (its "aborted" isn't a problem). */
  private quietForIris = false
  private holding = false
  private releaseTimer: ReturnType<typeof setTimeout> | undefined
  /** Everything heard for this item so far, across microphone sessions (iPhone restarts the mic after each pause). */
  private heardSoFar = ''
  private appendedIdx = -1
  private baseline = 0
  private cancelVoice: (() => void) | null = null
  private turnTimer: ReturnType<typeof setTimeout> | undefined
  private micTimer: ReturnType<typeof setTimeout> | undefined
  private voiceWatchdog: ReturnType<typeof setTimeout> | undefined

  constructor(hooks: EngineHooks, opts: { holdToTalk?: boolean } = {}) {
    this.hooks = {
      ...hooks,
      feedback: (title, sub, tone) => {
        this.checkingShown = false
        hooks.feedback(title, sub, tone)
      },
    }
    this.holdMode = Boolean(opts.holdToTalk)
  }

  /**
   * Reading mode brings in the coach automatically and moves on after a few tries.
   * Languages keep listening until the word is said correctly or Skip is pressed. At the guided
   * pace Iris says the answer once by herself after a pause (a beginner may never have heard it);
   * otherwise she only speaks when asked (Ask Iris / Space).
   */
  private get autoCoach(): boolean {
    return this.mode === 'reading' || (Boolean(this.lang) && this.pace === 'guided' && !this.usedCoach)
  }

  /** What happens when a listening window ends without the word (reading mode only). */
  private onSilence(gen: number): (() => void) | undefined {
    if (!this.autoCoach) return undefined
    return () => gen === this.gen && !this.solved && !this.paused && this.coach()
  }

  /** How long to wait in Reading before the coach steps in: longer for longer phrases and for brisk learners. */
  private get listenMs(): number {
    const words = this.item ? this.item.target.split(' ').length : 1
    // Languages: a longer think before Iris helps (she only steps in by herself at the guided pace).
    if (this.lang) return 9000 + (words - 1) * 700
    return this.pace === 'brisk' ? LISTEN_MS + 2800 + (words - 1) * 500 : LISTEN_MS + (words - 1) * 700
  }

  /** Iris spelled or said the answer for this item. */
  get usedHelp(): boolean {
    return this.usedCoach
  }

  get isCoaching(): boolean {
    return this.coachingActive || this.coachSpeaking
  }

  /** Show a new word (does not start listening). */
  load(item: PracticeItem, mode: Mode, name: string, pace: Pace = 'guided', level = 1) {
    this.stopAll()
    this.item = item
    this.itemLevel = level
    this.bgRun = this.bgThisWord ? this.bgRun + 1 : this.askHold ? this.bgRun : 0
    this.bgThisWord = false
    this.mode = mode
    this.name = name
    this.pace = pace
    this.solved = false
    this.usedCoach = false
    this.heardSoFar = ''
    this.typingMode = false
    this.asks = 0
    this.readStep = 0
    this.englishTries = 0
    this.misses = 0
    this.holdFlush = false
    // Hold to talk for one word goes back to listening on the next, unless other voices made it
    // switch three words in a row: then it stays on until "Back to listening".
    if (this.askHold && this.bgRun < 3) {
      this.askHold = false
      this.holdMode = false
      this.holding = false
      this.hooks.holdChanged?.(false)
    }
    this.hooks.selfCheck?.(false)
    this.hooks.soundHint?.(null)
    this.hooks.asks?.(0)
    this.hooks.readHelp?.(0)
    this.hooks.soundAt?.(null)
  }

  /**
   * Spelling Bee: the learner started typing. The microphone keeps listening so "definition",
   * "sentence", "part of speech", "origin" and "repeat" still work, but spoken letters (and the
   * sound of the keyboard) no longer count.
   */
  startTyping() {
    if (this.solved || !this.item) return
    this.typingMode = true
    this.baseline = this.seenResults
    this.heardSoFar = ''
    this.hooks.spelling?.([])
    this.hooks.feedback('Type the word, then press Enter', 'You can still ask out loud: “definition”, “sentence”, “part of speech”, “origin” or “repeat”.', 'listening')
    if (!this.listening && !this.coachSpeaking && !this.paused) this.listenWindow(this.listenMs)
  }

  setPaused(paused: boolean) {
    this.paused = paused
    clearTimeout(this.pauseMicTimer)
    if (paused) {
      this.stopAll()
      this.stopListening(true, true)
      // Keep the microphone (muted) through short pop-ups, so the browser doesn't ask again
      // when practice continues; let it go after 2 minutes.
      if (this.cleanTrack) this.cleanTrack.enabled = false
      this.pauseMicTimer = setTimeout(() => { if (this.paused) this.dropCleanMic() }, 120_000)
    } else if (this.cleanTrack) {
      this.cleanTrack.enabled = true
    }
  }

  /**
   * The app went to the background (home button, app switch, phone locked): switch the
   * microphone and the voice fully off right away. Nothing restarts until the learner taps 🎤.
   */
  sleep() {
    this.paused = true
    this.gen++
    this.stopAll()
    this.listening = false
    clearTimeout(this.micTimer)
    clearTimeout(this.startWatchdog)
    if (this.recognition) {
      try { this.recognition.abort() } catch { /* not running */ }
    }
    this.recActive = false
    this.micOn = false
    this.dropCleanMic()
    try { window.speechSynthesis?.cancel() } catch { /* no voice */ }
    this.hooks.mic('idle', 'Tap to listen')
  }

  /** Back in the app: ready again, but the microphone stays off until the learner taps 🎤. */
  wake(stillPaused: boolean) {
    this.paused = stillPaused
    if (stillPaused || this.solved || !this.item) return
    this.noStartCount = 0
    this.hooks.mic('idle', 'Tap to listen')
    this.hooks.feedback('Welcome back!', 'Tap 🎤 when you’re ready to keep going.', 'neutral')
  }

  /** Coming back from the sticker shop: listen again, then coach. */
  resume() {
    this.paused = false
    if (!this.solved) this.listenWindow(5000, this.onSilence(this.gen))
  }

  welcome() {
    const gen = ++this.gen
    this.stopAll()
    this.gen = gen
    const spanish = Boolean(this.lang)
    if (this.mode === 'spelling') {
      if (this.pace === 'brisk') return this.pronounce(gen)
      this.hooks.feedback(`Hi ${this.name}! Spelling Bee time`, 'Iris is your pronouncer…', 'coach')
      this.say([{ text: `Hi ${this.name}! I'm Iris, your pronouncer. I'll say a word, and you spell it out loud, one letter at a time. You can ask for the definition, a sentence, or where the word comes from.`, lang: 'en-US' }], () => {
        if (gen !== this.gen || this.solved) return
        this.pronounce(gen)
      })
      return
    }
    if (this.pace === 'brisk') {
      // No spoken welcome: straight to the first item.
      this.listenWindow(this.listenMs, this.onSilence(gen))
      return
    }
    this.hooks.feedback(spanish ? `Hi ${this.name}! Let's practice ${this.lang?.name}` : `Hi ${this.name}! Let's read together`, 'Iris is saying hello…', 'coach')
    const text = spanish
      ? `Hi ${this.name}! It's Iris. Say each word in ${this.lang?.name}, and ask me if you need help.`
      : `Hi ${this.name}! It's Iris. Let's read together! Read the word out loud.`
    this.say([{ text, lang: 'en-US' }], () => {
      if (gen !== this.gen || this.solved) return
      this.listenWindow(this.listenMs, this.onSilence(gen))
    })
  }

  begin(promptType: 'quick_listen' | 'gentle_callout' = 'quick_listen') {
    const gen = ++this.gen
    this.stopAll()
    this.gen = gen
    if (this.mode === 'spelling') return this.pronounce(gen)
    if (promptType === 'quick_listen' || this.pace === 'brisk') {
      this.listenWindow(this.listenMs, this.onSilence(gen))
      return
    }
    const callout = this.callout()
    const line =
      this.lang && this.item?.spanish
        ? `How do you say ${this.item.spanish.en}, ${callout}?`
        : `Your turn, ${callout}!`
    this.say([{ text: line, lang: 'en-US' }], () => {
      if (gen !== this.gen || this.solved) return
      this.listenWindow(this.listenMs, this.onSilence(gen))
    })
  }

  /** Spelling Bee: Iris says the word (twice for younger spellers), then listens. */
  private pronounce(gen: number) {
    const w = this.item?.target ?? ''
    this.hooks.spelling?.([])
    this.say([
      { text: 'Your word is:', lang: 'en-US' },
      { text: `${w}.`, lang: 'en-US', rate: 0.72 },
      { text: `${w}.`, lang: 'en-US', rate: 0.72 },
    ], () => {
      if (gen !== this.gen || this.solved) return
      this.listenWindow(this.listenMs)
    })
  }

  /** Spelling Bee help (say it again, definition, sentence, origin): Iris answers, then listens again. No penalty. */
  sayInfo(text: string, slow = false) {
    if (this.solved || this.paused || !this.item) return
    const gen = ++this.gen
    this.stopListening(true)
    this.stopVoice()
    this.gen = gen
    this.say([{ text, lang: 'en-US', ...(slow ? { rate: 0.72 } : {}) }], () => {
      if (gen !== this.gen || this.solved) return
      this.listenWindow(this.listenMs)
    })
  }

  /** Iris says something without listening afterwards (e.g. the right spelling after a miss). */
  announce(text: string) {
    const gen = ++this.gen
    this.stopListening(true)
    this.stopVoice()
    this.gen = gen
    this.say([{ text, lang: 'en-US' }])
  }

  /** Spelling Bee: clear the letters and spell this word again (start over, or the mic misheard). */
  retryWord() {
    if (this.paused || !this.item) return
    const gen = ++this.gen
    this.stopAll()
    this.gen = gen
    this.solved = false
    this.baseline = this.seenResults
    this.heardSoFar = ''
    this.hooks.spelling?.([])
    this.listenWindow(this.listenMs)
  }

  private trouble(kind: 'busy' | 'nostart' | 'quiet') {
    if (this.troubleShown.has(kind)) return
    this.troubleShown.add(kind)
    this.hooks.log('MIC_HELP', kind)
    this.hooks.micTrouble?.(kind)
  }

  private onSilentMic(r: RecognitionLike) {
    if (!this.listening || this.solved || this.paused || this.coachSpeaking || r !== this.recognition) return
    this.silentRuns += 1
    this.hooks.log('MIC_SILENT', `no words for 12s (lang=${r.lang}, time ${this.silentRuns})`)
    if (this.lang && r.lang !== 'en-US' && !this.langResults && !isLocal(r)) {
      this.languageUnavailable(r, 'no words for 12 s')
      return
    }
    // Listening through the noise-filtered microphone and nothing comes back: try the plain
    // microphone for the rest of this visit (not remembered: a quiet learner looks the same).
    if (this.cleanTrack && !isLocal(r)) {
      this.hooks.log('MIC_FILTER', 'off (no words came back through it)')
      this.dropCleanMic()
      this.cleanMicTried = true
    } else if (this.silentRuns >= 2) this.trouble('quiet')
    // A fresh recognizer often fixes a stuck one (iPhone).
    r.onend = null
    try { r.abort() } catch { /* not running */ }
    this.recognition = null
    this.recActive = false
    this.micOn = false
    clearTimeout(this.micTimer)
    this.micTimer = setTimeout(() => { if (this.listening && !this.solved && !this.paused) this.startRecognition() }, 300)
  }

  /** "I said it": the learner says they said it (English listening can't hear this language well). Counts as helped. */
  selfCheck() {
    if (this.solved || !this.item) return
    this.hooks.log('SELF_CHECK', 'used')
    this.solved = true
    this.usedCoach = true
    this.stopAll()
    this.hooks.selfCheck?.(false)
    this.hooks.solved('(said it)', true)
  }

  /** Turn "hold to talk" on or off (noisy rooms: only listen while the button is held). */
  setHoldToTalk(on: boolean) {
    this.askHold = false
    this.misses = 0
    this.bgRun = 0
    this.bgThisWord = false
    if (this.holdMode === on) return
    this.holdMode = on
    this.holding = false
    this.hooks.log('HOLD_TO_TALK', on ? 'on' : 'off')
    if (this.paused || this.solved || this.coachSpeaking) return
    if (on) { this.stopListening(true, true); this.listenWindow(this.listenMs) }
    else this.listenWindow(this.listenMs, this.onSilence(this.gen))
  }

  /** Hold to talk: the button is pressed — listen now. */
  holdStart() {
    if (!this.holdMode || this.paused || this.solved) return
    clearTimeout(this.releaseTimer)
    this.holding = true
    this.noStartCount = 0
    const ready = this.recognition
    if (isLocal(ready)) ready.hold()
    this.stopVoice()
    this.coachingActive = false
    if (!this.listening) this.listenWindow(60_000)
  }

  /** Hold to talk: let go — give the last words a moment to arrive, then stop listening. */
  holdEnd() {
    if (!this.holdMode || !this.holding) return
    this.holding = false
    clearTimeout(this.releaseTimer)
    const r = this.recognition
    if (isLocal(r) && this.recActive) {
      // On-device listening writes down what was said after it stops (about a second and a half),
      // so keep the turn open until it has: the recognizer ends once it's done (see onend).
      this.holdFlush = true
      try { r.stop() } catch { /* not running */ }
      return
    }
    this.releaseTimer = setTimeout(() => {
      if (this.holding || this.solved) return
      this.stopListening(true, true)
      if (!this.paused) this.listenWindow(this.listenMs)
    }, 1200)
  }

  /** Listen Now / Return key. */
  listenNow() {
    if (this.holdMode) return
    if (this.paused || this.solved) return
    this.noStartCount = 0
    this.stopVoice()
    this.coachingActive = false
    this.listenWindow(this.listenMs, this.onSilence(this.gen))
  }

  /** AI Coach / Space key. */
  coach() {
    // Asking Iris mid-greeting or mid-cheer interrupts it. Asking again while she's helping does
    // nothing, except in a language, where it moves on to the next, more detailed kind of help.
    const langItem = Boolean(this.lang && this.item?.spanish)
    // A single Reading word: each ask is the next step of help (sound boxes → sounds → the word).
    const stepped = this.mode === 'reading' && Boolean(this.item) && !this.item!.target.includes(' ')
    if (this.solved || this.paused || !this.item) return
    if (this.coachingActive && (!(langItem || stepped) || Date.now() - this.lastAsk < 700)) return
    this.lastAsk = Date.now()
    const gen = ++this.gen
    this.stopListening(true)
    this.stopVoice()
    this.gen = gen
    this.coachingActive = true
    this.usedCoach = true
    const callout = this.callout()
    const item = this.item

    if (this.lang && item.spanish) {
      this.asks += 1
      this.hooks.asks?.(this.asks)
      const intro = this.languageHelp(item, callout)
      // Say it, then keep listening for as long as it takes (no retries, no auto-advance).
      this.say(intro, () => {
        // Asked again while Iris was talking: the newer help is in charge now.
        if (gen !== this.gen) return
        this.coachingActive = false
        if (this.solved) return
        this.listenWindow(this.listenMs)
      })
      return
    }

    const word = item.target
    if (this.mode === 'spelling') {
      this.hooks.revealSpanish()
      this.hooks.spelling?.([])
      this.hooks.feedback(`Iris: ${word.toUpperCase().split('').join('-')}`, 'Listen, then spell it yourself', 'coach')
      this.baseline = this.seenResults
      this.coachSequence(gen,
        [{ text: `${word}. ${sayLetters(word)} ${word}. Now you spell it, ${callout}.`, lang: 'en-US' }],
        [{ text: `Spell ${word}.`, lang: 'en-US' }],
        'Next word coming up!', word)
      return
    }
    if (stepped) return this.readingHelp(gen, word, callout)
    if (this.pace === 'brisk') {
      this.hooks.feedback(`Iris: "${word}"`, 'Listen, then say it', 'coach')
      this.coachSequence(gen, [{ text: word, lang: 'en-US' }], [{ text: word, lang: 'en-US' }], 'Next one!', word)
      return
    }
    if (word.includes(' ')) {
      // Phrases and sentences: read it together instead of sounding out letters.
      this.hooks.feedback('Iris: let’s read it together', word, 'coach')
      this.coachSequence(
        gen,
        [{ text: `Let's read it together. ${word} Now you try, ${callout}!`, lang: 'en-US' }],
        [{ text: `You've got this. ${word}`, lang: 'en-US' }],
        'Next one coming up!',
        word,
      )
      return
    }
    const help = wordHelp(word, callout)
    const shown = help.kind === 'rhyme' ? `${help.chunks.join(' · ')} — rhymes with ${help.rhymes.join(', ')}` : help.chunks.join(' · ')
    this.hooks.feedback(`Iris: "${word}"`, help.kind === 'whole' ? word : `${shown} → ${word}`, 'coach')
    this.coachSequence(
      gen,
      [{ text: help.speech, lang: 'en-US' }],
      [{ text: `Almost! Say ${word}.`, lang: 'en-US' }],
      'Next word coming up!',
      `Target: "${word}"`,
    )
  }

  /**
   * Reading help in three steps, each a bit more (research: teach children to decode, don't just
   * give the answer). 1) The sound boxes appear and the child sounds it out. 2) Iris says each
   * sound, lighting its box, and the child blends. 3) Iris blends it and says the word; the child
   * says it back. Heart words (of, to, said) don't sound out, so they go straight to step 3.
   * Brisk learners get the word right away, as before.
   */
  private readingHelp(gen: number, word: string, callout: string) {
    const plan = soundPlan(word)
    const parts = plan.kind === 'parts'
    const en = (text: string, rate?: number): VoiceSegment => ({ text, lang: 'en-US', ...(rate ? { rate } : {}) })
    this.readStep = this.pace === 'brisk' || plan.kind === 'heart' ? 3 : Math.min(3, this.readStep + 1)
    const step = this.readStep
    this.hooks.readHelp?.(step)
    this.hooks.soundAt?.(null)
    this.hooks.log('HELP', `step ${step}: ${word}`)
    const thenListen = () => {
      if (gen !== this.gen || this.solved) {
        this.coachingActive = false
        return
      }
      this.coachingActive = false
      this.listenWindow(this.listenMs, this.onSilence(gen))
    }

    if (step === 1) {
      this.hooks.feedback(parts ? '👏 Clap it out' : '🔊 Sound it out', parts ? 'Say each part, then put them together' : 'Say each sound, then blend them together', 'coach')
      this.say([en(parts ? `Let's clap it out. Say each part, then put them together, ${callout}.` : `Let's sound it out. Say each sound, then blend them together, ${callout}.`)], thenListen)
      return
    }

    if (step === 2) {
      const spoken = plan.boxes.map((b, i) => ({ b, i })).filter((x) => !x.b.silent && x.b.say)
      this.hooks.feedback(parts ? 'Listen to each part' : 'Listen to each sound', 'Then put them together: what word is it?', 'coach')
      const next = (k: number) => {
        if (gen !== this.gen || this.solved) {
          this.hooks.soundAt?.(null)
          this.coachingActive = false
          return
        }
        if (k >= spoken.length) {
          this.hooks.soundAt?.(null)
          this.say([en(parts ? 'Now put the parts together. What word is it?' : 'Now blend them together. What word is it?')], thenListen)
          return
        }
        this.hooks.soundAt?.(spoken[k].i)
        this.say([en(spoken[k].b.say, 0.75)], () => {
          this.turnTimer = setTimeout(() => next(k + 1), 220)
        })
      }
      this.say([en(parts ? 'Listen to the parts.' : 'Listen to the sounds.')], () => next(0))
      return
    }

    // Step 3: Iris blends it (the sweep under the boxes) and says the word.
    const sounds = plan.boxes.filter((b) => !b.silent && b.say).map((b) => b.say)
    this.hooks.feedback(`Iris: "${word}"`, plan.kind === 'heart' ? '❤️ A heart word: learn it by heart' : `${plan.boxes.filter((b) => !b.silent).map((b) => b.letters).join(' · ')} → ${word}`, 'coach')
    this.hooks.soundAt?.(-1)
    const intro: VoiceSegment[] = this.pace === 'brisk'
      ? [en(word)]
      : plan.kind === 'heart'
        ? [en(`This is a heart word. It doesn't sound out the usual way. It says ${word}. ${word}! Now you say it, ${callout}.`)]
        : [en(sounds.join('... '), 0.8), en(`${word}! Now you say ${word}, ${callout}.`)]
    this.coachSequence(gen, intro, [en(`Almost! Say ${word}.`)], 'Next word coming up!', `Target: "${word}"`)
  }

  /** After a coached success: praise, then continue. */
  /** After a word said with Iris's help: a quick cheer, then straight on (never waits long on the voice). */
  praiseThen(next: () => void) {
    if (this.pace === 'brisk') return next()
    let done = false
    const go = () => {
      if (done) return
      done = true
      clearTimeout(cap)
      next()
    }
    const cap = setTimeout(go, 1500)
    this.say([{ text: pick(['Yes! Great job!', 'You got it!', 'Nice work!', 'That’s it!']), lang: 'en-US' }], go)
  }

  stopAll() {
    clearTimeout(this.turnTimer)
    this.stopListening(true)
    this.stopVoice()
    this.coachingActive = false
  }

  dispose() {
    this.stopAll()
    this.gen++
    clearTimeout(this.pauseMicTimer)
    clearTimeout(this.releaseTimer)
    clearTimeout(this.silentTimer)
    this.silentArmed = false
    this.dropCleanMic()
    if (this.recognition) {
      this.recognition.onend = null
      try {
        this.recognition.abort()
      } catch {
        // ignore
      }
    }
    this.recognition = null
    releaseLocalMic()
  }

  // ---------------------------------------------------------------------------

  private coachSequence(gen: number, intro: VoiceSegment[], retry: VoiceSegment[], giveUpTitle: string, giveUpSub: string) {
    this.say(intro, () => {
      if (gen !== this.gen || this.solved) {
        this.coachingActive = false
        return
      }
      this.listenWindow(this.listenMs, () => {
        if (gen !== this.gen || this.solved) {
          this.coachingActive = false
          return
        }
        this.say(retry, () => {
          this.coachingActive = false
          if (gen !== this.gen || this.solved) return
          this.listenWindow(this.listenMs, () => {
            if (gen === this.gen && !this.solved) {
              this.hooks.feedback(giveUpTitle, giveUpSub, 'coach')
              this.turnTimer = setTimeout(() => this.hooks.advance(true), 800)
            }
          })
        })
      })
    })
  }

  /** The language being practiced (Spanish, French …), if any. */
  private get lang() {
    return subject(this.mode).language
  }

  /** The device's voice for this language says its words (chosen in Account, and only if it has one). */
  private nativeVoice(): boolean {
    return languageVoice() === 'native' && hasVoice(this.lang!.voiceLang)
  }

  /**
   * A word in the language. Normally Iris says it herself, in her own voice and volume, a little
   * slower so it's easy to catch (English letters for Japanese, Korean and Chinese). With "native
   * speaker" chosen, the device's voice for the language says it.
   */
  private foreign(native: string, romanized: string): VoiceSegment {
    const l = this.lang!
    return this.nativeVoice() ? { text: native, lang: l.voiceLang } : { text: romanized, lang: 'en-US', rate: 0.85 }
  }

  /**
   * Iris's help for a language item. Each ask goes further: 1) say it (with an example);
   * 2) say it slowly, then piece by piece; 3+) piece by piece slowly, then the whole thing twice,
   * with a "sounds like" guide on screen.
   */
  private languageHelp(item: PracticeItem, callout: string): VoiceSegment[] {
    const lang = this.lang!
    const e = item.spanish!
    const { en, es, phraseEs, phraseEn } = e
    const native = e.say ?? es
    const voiced = this.nativeVoice()
    const word = this.foreign(native, es)
    const slow = (rate: number): VoiceSegment => ({ ...word, rate })
    const hint = soundsLike(es)
    this.hooks.revealSpanish()
    if (this.asks === 1) {
      this.hooks.showPhrase()
      this.hooks.feedback(`Iris: "${es}"`, phraseEs ? `"${phraseEs}" (${phraseEn})` : `“${en}”`, 'coach')
      if (this.pace === 'brisk') return [word]
      return phraseEs
        ? [{ text: `${en} is`, lang: 'en-US' }, word, { text: 'Like this:', lang: 'en-US' }, this.foreign(phraseEs, phraseEs), { text: `Now you try, ${callout}!`, lang: 'en-US' }]
        : [{ text: `In ${lang.name}, you'd say:`, lang: 'en-US' }, word, { text: `Now you try, ${callout}!`, lang: 'en-US' }]
    }
    // Pieces in the language's voice, or English-letter syllables when the device has no voice for it.
    const pieces: VoiceSegment[] = voiced
      ? soundPieces(e, lang.name).map((t) => ({ text: t, lang: lang.voiceLang, rate: 0.7 }))
      : hint.split(/[\s-]+/).filter(Boolean).map((t) => ({ text: t, lang: 'en-US', rate: 0.8 }))
    this.hooks.soundHint?.(hint)
    if (this.asks === 2) {
      this.hooks.feedback(`🐢 Slowly: "${es}"`, `Sounds like: ${hint}`, 'coach')
      return [
        { text: "Let's slow it down.", lang: 'en-US' }, slow(0.6),
        ...(pieces.length ? [{ text: 'Piece by piece:', lang: 'en-US' }, ...pieces] : [slow(0.5)]),
        { text: 'Now you try.', lang: 'en-US' },
      ]
    }
    this.hooks.feedback(`🐢 Piece by piece: "${hint}"`, 'Copy each part after Iris, then say it all together. Take your time!', 'coach')
    return [
      { text: "No rush. Let's do it together.", lang: 'en-US' },
      ...(pieces.length ? pieces.map((p) => ({ ...p, rate: 0.6 })) : [slow(0.45)]),
      { text: 'All together:', lang: 'en-US' }, slow(0.55),
      { text: 'One more time:', lang: 'en-US' }, slow(0.75),
      { text: `You can do it, ${callout}!`, lang: 'en-US' },
    ]
  }

  /** Does what was heard count as this item? */
  private matches(heard: string, it: PracticeItem): boolean {
    const e = it.spanish
    if (!this.lang || !e) return isWordMatch(heard, it.target)
    return isLanguageAnswer(heard, it, it.level ? levelItems(it.level, this.mode) : [], this.lang, UNSUPPORTED_SPEECH.has(subject(this.mode).speechLang))
  }

  /** How the coach addresses the learner: usually by name; kid nicknames only in Reading mode. */
  private callout(): string {
    if (this.name && (this.lang || Math.random() < 0.6)) return this.name
    return ENCOURAGING_NICKNAMES[Math.floor(Math.random() * ENCOURAGING_NICKNAMES.length)]
  }

  private say(segments: VoiceSegment[], onEnd?: () => void) {
    this.stopListening(true, IOS)
    this.stopVoice()
    this.coachSpeaking = true
    // Iris's voice comes out of the speakers and goes straight back into the microphone (a computer
    // can't always cancel that echo), and it would count as the learner's answer. So while she talks,
    // on-device listening ignores the microphone, and the browser's listening is stopped (it starts
    // again when she's done). On iPhone and iPad it's already stopped above.
    const r = this.recognition
    if (isLocal(r)) r.mute(true)
    else if (!IOS && r && this.recActive) {
      this.quietForIris = true
      try { r.abort() } catch { /* not running */ }
    }
    this.hooks.mic('warming', 'Iris is talking…')
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(this.voiceWatchdog)
      this.coachSpeaking = false
      this.cancelVoice = null
      this.lastCoachEnd = Date.now()
      this.unmute()
      this.hooks.mic('idle')
      if (onEnd) setTimeout(onEnd, IOS ? 60 : 0)
    }
    // Slow parts (spelling words) take longer to say, so give the watchdog more time for them.
    // Languages without spaces (Japanese, Chinese, Korean blocks) count about two characters per word.
    const units = (t: string) => (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(t) ? Math.ceil(t.replace(/\s/g, '').length / 2) : t.split(/\s+/).length)
    const words = segments.reduce((n, sgm) => n + units(sgm.text) / (sgm.rate ?? 1), 0)
    const speed = this.pace === 'brisk' ? 1.12 : 1
    this.voiceWatchdog = setTimeout(finish, Math.min(25000, Math.max(2500, (words * 420) / speed + 1200)))
    this.cancelVoice = speakSegments(segments, finish, this.pace === 'brisk' ? 1.12 : 1)
  }

  private stopVoice() {
    clearTimeout(this.voiceWatchdog)
    const cancel = this.cancelVoice
    this.cancelVoice = null
    this.coachSpeaking = false
    if (cancel) cancel()
    else cancelSpeech()
    this.unmute()
  }

  /** Iris stopped talking: on-device listening hears the microphone again (after a short tail). */
  private unmute() {
    const r = this.recognition
    // Hold to talk, not held: the ready microphone stays muted until the button goes down.
    if (this.holdMode && !this.holding) return
    if (isLocal(r)) r.mute(false)
  }

  /**
   * Hold to talk with on-device listening: between holds, keep the microphone open but muted, so a
   * press starts listening at once instead of after the microphone opens (half a second or more).
   */
  private readyForHold() {
    if (!this.holdMode || this.holding || this.recActive || this.paused || this.solved || !this.localLang()) return
    const r = this.ensureRecognition()
    if (!isLocal(r)) return
    r.lang = subject(this.mode).speechLang
    r.mute(true)
    try { r.start() } catch { /* already starting */ }
  }

  /** What to do now, in the status box: hold-to-talk instructions or "Say … in …!". */
  private promptFeedback() {
    const it = this.item
    if (!it) return
    if (this.holdMode && !this.holding) {
      const why = this.bgThisWord ? 'Background voices detected. Hold 🎤 while you say it, so only you are heard.' : 'Let go when you’re done. Only you are heard while you hold it.'
      if (this.mode === 'spelling') this.hooks.feedback('Hold 🎤 and spell the word', 'Let go when you’re done. Only you are heard while you hold it.', 'neutral')
      else if (this.lang && it.spanish) this.hooks.feedback(`Hold 🎤 and say "${it.spanish.en}" in ${this.lang.name}`, why, 'neutral')
      else this.hooks.feedback(`Hold 🎤 and say "${it.target}"`, why, 'neutral')
    } else if (this.mode === 'spelling') {
      this.hooks.feedback('Spell the word out loud!', 'One letter at a time • or say “definition”, “sentence”, “part of speech”, “origin” or “repeat”', 'listening')
    } else if (this.lang && it.spanish) {
      this.hooks.feedback(`Say "${it.spanish.en}" in ${this.lang.name}!`, 'Listening until you say it • Shift shows the word • Space asks Iris • Next to move on', 'listening')
    } else {
      this.hooks.feedback(`Say "${it.target}"!`, 'Listening for the word...', 'listening')
    }
  }

  /**
   * On-device listening said "Checking what you said…" but nothing came of it (the phrase was
   * empty, arrived while Iris talked, or the word changed meanwhile): back to the prompt. Only that
   * message is replaced, never anything shown since.
   */
  private clearChecking() {
    if (!this.checkingShown) return
    this.checkingShown = false
    if (this.solved || this.paused || !this.item) return
    this.promptFeedback()
  }

  private listenWindow(durationMs: number, onTimeout?: () => void) {
    if (this.solved || this.paused || !this.item) return
    if (this.holdMode && !this.holding) {
      // Noisy room: nothing is heard until the learner holds the button.
      this.listening = false
      clearTimeout(this.turnTimer)
      this.hooks.mic('idle', 'Hold to talk')
      this.promptFeedback()
      this.readyForHold()
      return
    }
    this.listening = true
    this.hooks.mic('warming', 'Opening microphone...')
    this.promptFeedback()
    this.startRecognition()
    if (onTimeout) {
      clearTimeout(this.turnTimer)
      this.turnTimer = setTimeout(() => {
        if (this.listening && !this.solved && !this.paused) onTimeout()
      }, durationMs)
    }
  }

  /** Spelling Bee: show letters as they're said; judge once the word is complete. */
  private onSpelling(results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>, from: number) {
    const item = this.item!
    const tops: string[] = []
    for (let i = from; i < results.length; i++) tops.push(results[i][0]?.transcript ?? '')
    const all = tops.join(' ')
    this.hooks.log('HEARD', `"${all.trim()}" target="${item.target}"`)
    // Asking for help out loud ("definition", "use it in a sentence", "repeat"): answer it, and
    // don't count those words as letters.
    const ask = beeRequest(tops[tops.length - 1] ?? '')
    if (ask) {
      this.baseline = this.seenResults
      this.hooks.spelling?.([])
      this.hooks.beeAsk?.(ask)
      return
    }
    // Typing the word: only spoken requests count, never spoken letters.
    if (this.typingMode) return
    if (wantsRestart(all)) {
      this.baseline = this.seenResults
      this.hooks.spelling?.([])
      this.hooks.feedback('Starting over', 'Spell the word from the beginning.', 'listening')
      return
    }
    // The recognizer's other guesses for the newest part, too ("bee" vs "dee").
    const last = results[results.length - 1]
    const prefix = tops.slice(0, -1).join(' ')
    const options = [all]
    for (let a = 1; a < (last?.length ?? 0); a++) if (last[a]?.transcript) options.push(`${prefix} ${last[a].transcript}`)
    for (const o of options) {
      if (judgeSpelling(extractLetters(o, item.target), item.target) === 'correct') {
        this.solved = true
        const coached = this.usedCoach
        this.hooks.spelling?.(item.target.toLowerCase().split(''))
        this.stopAll()
        this.hooks.solved(item.target.toUpperCase().split('').join('-'), coached)
        return
      }
    }
    const letters = extractLetters(all, item.target)
    const j = judgeSpelling(letters, item.target)
    this.hooks.spelling?.(letters)
    const final = Boolean(last?.isFinal)
    if (j === 'wrong' && final) {
      this.solved = true
      this.stopAll()
      this.hooks.spellWrong?.(letters)
    } else if (j === 'empty' && final) {
      this.hooks.feedback('Spell it one letter at a time', 'Say each letter clearly, like “C… A… T…”', 'listening')
    }
  }

  /**
   * Something was heard that isn't the answer: count the miss and say what was heard. After three,
   * Hold to talk for the rest of this word (only the learner's own words, from press to let go);
   * "Back to listening" or the next word ends it.
   */
  private missed(top: string, final: boolean) {
    const item = this.item
    if (!item || !final) return
    const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length
    if (this.lang && item.spanish && UNSUPPORTED_SPEECH.has(subject(this.mode).speechLang)) {
      this.englishTries += 1
      if (this.englishTries === 3) {
        this.hooks.log('SELF_CHECK', 'offered')
        this.hooks.selfCheck?.(true)
      }
    }
    const prompt = this.lang && item.spanish ? `Say "${item.spanish.en}" in ${this.lang.name}!` : `Say "${item.target}"!`
    // Short words at the lower levels get lost under other voices (a TV, people talking): the first
    // time someone else is heard, switch to Hold to talk for this word and say why.
    if (!this.holdMode && this.mode !== 'spelling' && shortWordLevel(item.target, this.itemLevel) && otherVoices(top, item.target)) {
      this.bgThisWord = true
      this.hooks.log('BACKGROUND', `"${top.slice(0, 60)}" while waiting for "${item.target}": Hold to talk`)
      this.switchToHold(prompt.replace('!', ''), 'Background voices detected. Hold 🎤 while you say it, so only you are heard.')
      this.say([{ text: 'I’m hearing other voices nearby. Hold the microphone button while you say it, so I only hear you.', lang: 'en-US' }], () => this.listenWindow(this.listenMs))
      return
    }
    this.misses += 1
    if (this.misses >= 3 && !this.holdMode) {
      this.hooks.log('HOLD_TO_TALK', `on after ${this.misses} tries`)
      this.switchToHold('', `Heard “${top}”. Let’s try Hold to talk: press, say it, let go.`)
      this.listenWindow(this.listenMs)
      return
    }
    const now = Date.now()
    // Three or more words beyond the target is someone else talking (a TV, people nearby).
    const noisy = words(top) >= words(item.target) + 3
    if (noisy) this.noisyMisses = [...this.noisyMisses.filter((t) => now - t < 15000), now]
    if (noisy && this.noisyMisses.length >= 2) {
      this.hooks.log('NOISY', `"${top.slice(0, 60)}"`)
      if (!this.holdMode) this.hooks.noisy?.()
      this.hooks.feedback(prompt, 'It’s noisy here. Hold the device close and say it clearly.', 'listening')
    } else if (!noisy && this.holdMode && !this.holding) {
      // Hold to talk, let go: what was heard was checked after the microphone stopped.
      this.hooks.feedback(this.lang && item.spanish ? `Hold 🎤 and say "${item.spanish.en}" in ${this.lang.name}` : `Hold 🎤 and say "${item.target}"`,
        `Heard “${top}”. Hold 🎤 and try again.`, 'neutral')
    } else if (!noisy) {
      this.hooks.feedback(prompt, `Heard “${top}”. Try again, still listening…`, 'listening')
    }
  }

  /** Hold to talk for this word (the learner can go "Back to listening"). */
  private switchToHold(_why: string, sub: string) {
    const item = this.item
    if (!item) return
    this.holdMode = true
    this.askHold = true
    this.holding = false
    this.hooks.holdChanged?.(true)
    this.stopListening(true, true)
    this.hooks.feedback(this.lang && item.spanish ? `Hold 🎤 and say "${item.spanish.en}" in ${this.lang.name}` : `Hold 🎤 and say "${item.target}"`, sub, 'neutral')
  }

  /**
   * On-device listening: does the recording itself fit this item's answer? Whisper scores how well
   * the answer, a few of the level's other words, and its own spelling fit what was said (see
   * whisperWorker.ts). It counts when the answer fits best among the level's words, nearly as well as
   * Whisper's own spelling, and well enough on its own. Measured on 25 recorded Tagalog words (adult
   * speakers): the word said always beat the other words, was within 2 of Whisper's spelling in 23
   * of 25, and a word that wasn't said was always at least 3.2 below it.
   */
  private async verify(r: LocalRecognition, phrase: number, it: PracticeItem, heard: string): Promise<boolean> {
    const lang = this.lang!
    const targets = answersFor(it).slice(0, 2)
    const rivals = (it.level ? levelItems(it.level, this.mode) : [])
      .filter((o) => o.key !== it.key && o.target !== it.target)
      .map((o) => o.target)
      .sort((a, b) => closeness(heard, a) - closeness(heard, b))
      .slice(0, 5)
    const texts = [...targets, ...rivals, heard]
    const scores = await scorePhrase(phrase, r.language, texts)
    if (!scores || scores.length !== texts.length) return false
    const t = Math.max(...scores.slice(0, targets.length))
    const rival = rivals.length ? Math.max(...scores.slice(targets.length, targets.length + rivals.length)) : -Infinity
    const free = scores[scores.length - 1]
    const ok = fitsAnswer(t, rival, free)
    this.hooks.log('VERIFY', `${ok ? 'yes' : 'no'}: answer ${t.toFixed(2)}, other words ${Number.isFinite(rival) ? rival.toFixed(2) : '–'}, heard "${heard}" ${free.toFixed(2)} (${lastScoreMs} ms, ${lang.name})`)
    return ok
  }

  /** Whisper's language for this subject on this device (null: the browser's own listening). */
  private localLang(): string | null {
    return this.mode === 'reading' || this.mode === 'spelling' ? null : localFor(this.mode)
  }

  private ensureRecognition(): RecognitionLike | null {
    if (this.recognition) return this.recognition
    const local = this.localLang()
    const r: RecognitionLike | null = local ? new LocalRecognition(local) : createRecognition()
    if (r && isLocal(r)) {
      const name = this.lang?.name ?? 'this language'
      const saved = modelSaved()
      r.onloading = (mb) => {
        this.hooks.listenerLoading?.(mb, name, saved, DOWNLOAD_MB)
        if (mb === 0) this.hooks.log('LISTEN_LOCAL', `whisper ${saved ? 'opening' : 'downloading'} (${r.language})`)
        if (mb === null && !r.lastError) this.hooks.log('LISTEN_LOCAL', 'whisper ready')
      }
      // Whisper takes a moment to write down what was said: say so, so the learner doesn't repeat it.
      r.onchecking = (on) => {
        if (!on) return this.clearChecking()
        if (this.coachSpeaking || this.solved || this.paused || !this.item) return
        if (!this.listening && !this.holdFlush) return
        const it = this.item
        const title = this.lang && it.spanish ? `Say "${it.spanish.en}" in ${this.lang.name}!` : `Say "${it.target}"!`
        this.hooks.feedback(title, '🎧 Checking what you said…', 'listening')
        this.checkingShown = true
      }
    }
    if (!r) {
      this.hooks.log('MIC_UNSUPPORTED')
      return null
    }
    r.onstart = () => {
      clearTimeout(this.micTimer)
      clearTimeout(this.startWatchdog)
      this.micOn = true
      this.noStartCount = 0
      this.recActive = true
      this.quietForIris = false
      this.seenResults = 0
      this.baseline = 0
      this.appendedIdx = -1
      if (!this.listening || this.coachSpeaking) return
      this.hooks.mic('listening', 'Listening...')
      this.hooks.log('MIC_STARTED', `lang=${r.lang}${isLocal(r) ? ' (on this device)' : ''}`)
    }
    r.onaudiostart = () => {
      this.hooks.log('MIC_AUDIO')
      if (this.listening && !this.coachSpeaking) this.hooks.audioLive?.()
      // If 12 s of listening bring back no words at all, the recognizer is stuck: start a fresh one
      // (or move on to the next fallback language); the second time, show microphone help. Reading
      // restarts listening every few seconds (Iris steps in), so the timer isn't restarted with each
      // session: before 1.20.3 it never ran out there, and a deaf microphone went unnoticed.
      if (!this.silentArmed) {
        this.silentArmed = true
        this.silentTimer = setTimeout(() => {
          this.silentArmed = false
          this.onSilentMic(this.recognition ?? r)
        }, (globalThis as { __silentMs?: number }).__silentMs ?? 12_000)
      }
    }
    r.onnomatch = () => this.hooks.log('MIC_NOMATCH')
    r.onspeechstart = () => {
      // Voice heard but this language never returns any words (some browsers just stay silent for a
      // language they can't do): after 3 tries, switch to listening in English.
      if (this.lang && this.listening && !this.coachSpeaking && r.lang !== 'en-US' && !isLocal(r)) {
        this.silentSpeech += 1
        if (this.silentSpeech >= 3 && !this.langResults) this.languageUnavailable(r, 'no words came back')
      }
      if (this.listening && !this.coachSpeaking) this.hooks.mic('listening', 'Hearing voice...')
    }
    r.onresult = (event) => {
      clearTimeout(this.silentTimer)
      this.silentArmed = false
      this.silentRuns = 0
      if (isLocal(r)) this.hooks.log('LISTEN_LOCAL', `wrote down in ${lastMs} ms`)
      this.seenResults = event.results.length
      this.langResults = true
      this.quietEnds = 0
      if (!this.listening || this.coachSpeaking || this.solved || this.paused || !this.item) return this.clearChecking()
      if (Date.now() - this.lastCoachEnd < 450) return this.clearChecking() // the coach's own voice echoing
      // Only speech from this word's turn (the microphone stays on between words).
      const from = Math.max(event.resultIndex, this.baseline)
      const candidates: string[] = []
      let top = ''
      for (let i = from; i < event.results.length; i++) {
        const res = event.results[i]
        top += ' ' + (res[0]?.transcript ?? '')
        // The recognizer's other guesses: "son" / "sun", "pin" / "pen" for short words.
        for (let a = 0; a < res.length; a++) if (res[a]?.transcript) candidates.push(res[a].transcript)
      }
      top = top.trim()
      if (!top) return this.clearChecking()
      if (this.mode === 'spelling') {
        this.onSpelling(event.results, from)
        return
      }
      // Single words: a long run of words is background talk (TV, other people), not the learner,
      // so it can't count as a match — but a short result inside it still can.
      const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length
      const single = !this.item.target.trim().includes(' ')
      // Sentences read with a pause in the middle arrive in pieces (on iPhone, in separate mic
      // sessions), so also try everything heard for this item put together.
      const prior = this.heardSoFar
      for (let i = from; i < event.results.length; i++) {
        if (event.results[i]?.isFinal && i > this.appendedIdx) {
          this.heardSoFar = `${this.heardSoFar} ${event.results[i][0]?.transcript ?? ''}`.trim().split(/\s+/).slice(-80).join(' ')
          this.appendedIdx = i
        }
      }
      if (!single && prior) candidates.push(`${prior} ${top}`)
      // Someone else talking can run into the learner's word: also try its last two words on their own.
      const tails = single ? [top, ...candidates].filter((c) => words(c) > 6).map((c) => c.trim().split(/\s+/).slice(-2).join(' ')) : []
      const all = [top, ...candidates.filter((c) => c.trim() !== top), ...tails].filter((c) => !single || words(c) <= 6)
      this.hooks.log('HEARD', `${all.map((c) => `"${c.trim()}"`).join(' / ')} target="${this.item.target}"`)
      const it = this.item
      const hit = all.find((c) => this.matches(c, it))
      if (hit) {
        this.solved = true
        const coached = this.usedCoach
        this.stopAll()
        this.hooks.solved(hit.trim(), coached)
        return
      }
      const final = Boolean(event.results[event.results.length - 1]?.isFinal)
      // On-device listening: Whisper's spelling didn't match, so check the recording against the
      // answer itself (and the level's other words) before calling it a miss.
      const phrase = (event as { phrase?: number | null }).phrase
      if (final && isLocal(r) && phrase != null && it.spanish && this.lang) {
        void this.verify(r, phrase, it, top).catch(() => false).then((ok) => {
          // Moved on meanwhile (next word, paused, already counted): only the status is left to tidy.
          if (this.item !== it || this.solved || this.paused) return this.clearChecking()
          if (ok) {
            // Said right before Iris started helping still counts (and stops her).
            this.solved = true
            const coached = this.usedCoach
            this.stopAll()
            this.hooks.solved(it.target, coached)
          } else if (this.coachSpeaking) this.clearChecking()
          else this.missed(top, true)
        })
        return
      }
      this.missed(top, final)
    }
    r.onerror = (e) => {
      // On-device listening couldn't start (old device, download failed): use the browser's own from
      // now on. onend starts it.
      if (e.error === 'local-failed') {
        this.hooks.log('LISTEN_LOCAL', `failed, using the browser's listening: ${isLocal(r) ? r.lastError : ''}`)
        if (this.recognition === r) this.recognition = null
        this.recActive = false
        return
      }
      // The microphone works but this language doesn't (Safari can't listen in Tagalog or Farsi):
      // listen in English and compare how it sounds, instead of calling the microphone blocked.
      // Chrome says "language-not-supported"; Safari says "service-not-allowed".
      if ((e.error === 'service-not-allowed' || e.error === 'language-not-supported') && this.lang && r.lang !== 'en-US' && !UNSUPPORTED_SPEECH.has(r.lang) && !isLocal(r)) {
        this.languageUnavailable(r, e.error)
        return // onend starts listening again in English
      }
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.listening = false
        this.hooks.mic('idle')
        this.hooks.feedback('Microphone is off', 'Tap 🎤 Listen to see how to turn it on.', 'neutral')
        // On iPhone, "service-not-allowed" usually means Dictation is turned off in Settings.
        this.hooks.micBlocked?.(e.error === 'service-not-allowed' && IS_IOS ? 'dictation' : 'blocked')
      }
      if (e.error === 'aborted' && this.quietForIris) {
        this.quietForIris = false
        return
      }
      this.hooks.log('MIC_ERR', e.error)
      if (e.error === 'no-speech' && this.listening) {
        this.quietEnds += 1
        if (this.quietEnds >= 3) this.trouble('quiet')
      }
      // "audio-capture": the microphone is busy (a call, another app, or the Home Screen app lost it).
      // Restarting over and over doesn't help: stop after the second time in a minute and say so.
      if (e.error === 'audio-capture') {
        const now = Date.now()
        this.captureErrors = [...this.captureErrors.filter((t) => now - t < 60_000), now]
        if (this.captureErrors.length >= 2) {
          this.captureErrors = []
          this.listening = false
          clearTimeout(this.turnTimer)
          this.hooks.mic('idle', 'Tap to listen')
          const standalone = IS_IOS && ((navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches)
          this.trouble('busy')
          this.hooks.feedback('The microphone is busy', standalone
            ? 'Another app or a call may be using it. Tap 🎤 to try again. If it keeps happening, close the app (swipe it away) and open it again, or use it in Safari.'
            : 'Another app or a call may be using it. Close that, then tap 🎤 to try again.', 'neutral')
          return
        }
      }
      // If the filtered microphone is the problem, the next restart uses the normal one.
      if (this.cleanTrack && !['no-speech', 'aborted', 'not-allowed', 'service-not-allowed'].includes(e.error)) {
        this.hooks.log('MIC_FILTER', `off (${e.error})`)
        releaseCleanMic()
        this.cleanTrack = null
      }
    }
    r.onend = () => {
      this.recActive = false
      this.micOn = false
      clearTimeout(this.startWatchdog)
      clearTimeout(this.micTimer)
      if (this.holdFlush) {
        // Hold to talk let go, and on-device listening has written down what was said.
        this.holdFlush = false
        if (this.holding || this.solved) return
        this.stopListening(true)
        if (!this.paused) this.listenWindow(this.listenMs)
        return
      }
      // The browser ends sessions on its own (silence, time limits); keep listening while it's our turn.
      if (this.listening && !this.coachSpeaking && !this.solved && !this.paused) {
        this.micTimer = setTimeout(() => this.startRecognition(), 150)
      } else if (!this.listening) {
        this.hooks.mic('idle')
      }
    }
    this.recognition = r
    return r
  }

  /** This browser can't listen in the language: listen in English (and compare by sound) from now on. */
  private languageUnavailable(r: RecognitionLike, why: string) {
    if (!this.lang || UNSUPPORTED_SPEECH.has(r.lang)) return
    UNSUPPORTED_SPEECH.add(r.lang)
    this.silentSpeech = 0 // give the next language its own 3 tries
    this.silentRuns = 0
    this.hooks.log('MIC_LANG', `${r.lang} not available here (${why}), listening in ${listeningLang(r.lang)}`)
    this.hooks.feedback(`Say "${this.item?.spanish?.en ?? ''}" in ${this.lang.name}!`,
      `This browser can’t listen in ${this.lang.name}, so Iris listens in English. Say it slowly and clearly.`, 'listening')
    try { r.stop() } catch { /* already stopped */ } // onend starts it again in English
  }

  /** Starts the microphone if it isn't already running. Safe to call any number of times. */
  private startRecognition(attempt = 0) {
    // Switching between on-device listening (languages) and the browser's (Reading, Spelling): swap.
    const cur = this.recognition
    const want = this.localLang()
    if (cur && (isLocal(cur) ? cur.language : null) !== want) {
      cur.onend = null
      cur.onerror = null
      cur.onresult = null
      try { cur.abort() } catch { /* not running */ }
      this.recognition = null
      this.recActive = false
      this.micOn = false
    }
    const r = this.ensureRecognition()
    if (!r || this.coachSpeaking || !this.listening || this.paused || this.solved) return
    // US Spanish recognition is more forgiving of an American accent than Spain's.
    const wantLang = subject(this.mode).speechLang
    const lang = isLocal(r) ? wantLang : listeningLang(wantLang)
    if (this.recActive) {
      if (r.lang === lang) {
        // Already listening: just ignore anything said before this turn.
        this.baseline = this.seenResults
        this.hooks.mic('listening', 'Listening...')
        this.hooks.audioLive?.()
        return
      }
      // Language changed (Reading <-> Spanish): restart; onend starts it again.
      try {
        r.stop()
      } catch {
        // already stopping
      }
      return
    }
    // First time: get the noise-suppressed microphone, then start (falls back to the normal mic).
    if (!isLocal(r) && canFilterNoise() && !this.cleanMicTried) {
      this.cleanMicTried = true
      void getCleanMicTrack().then((t) => {
        this.cleanTrack = t
        this.hooks.log('MIC_FILTER', t ? 'noise suppression on' : 'not available')
        this.startRecognition(attempt)
      })
      return
    }
    r.lang = lang
    try {
      if (isLocal(r)) {
        // It has its own (noise-filtered) microphone; the browser's filtered track isn't needed.
        if (this.cleanTrack) this.dropCleanMic()
        r.start()
      } else if (this.cleanTrack?.readyState === 'live') {
        // A pop-up mutes it; make sure it's on again (a muted track would feed the recognizer silence).
        this.cleanTrack.enabled = true
        r.start(this.cleanTrack)
      }
      else r.start()
      this.recActive = true
      // If the browser never confirms the mic is on (iPhones sometimes need a tap), say so
      // instead of showing "Listening" while nothing is heard.
      clearTimeout(this.startWatchdog)
      this.startWatchdog = setTimeout(() => {
        if (this.micOn || !this.listening || this.solved || this.paused) return
        // Still downloading the on-device model: that has its own progress note.
        if (r.loading) return
        this.noStartCount += 1
        this.hooks.log('MIC_NO_START', `attempt=${this.noStartCount}`)
        if (this.noStartCount === 1) {
          try { r.abort() } catch { /* not running */ }
          this.recActive = false
          this.micTimer = setTimeout(() => this.startRecognition(), 200)
          return
        }
        this.listening = false
        this.hooks.mic('idle', 'Tap to listen')
        this.hooks.feedback('Tap 🎤 to turn on the microphone', 'The phone needs a tap to start listening.', 'neutral')
        if (this.noStartCount >= 2) this.trouble('nostart')
      }, 2500)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        // The browser says it's still running from before; treat it as running.
        this.recActive = true
        this.baseline = this.seenResults
        return
      }
      if (this.cleanTrack) {
        // This browser won't take a microphone track after all: use the normal microphone.
        this.hooks.log('MIC_FILTER', `off (${err instanceof Error ? err.name : 'error'})`)
        releaseCleanMic()
        this.cleanTrack = null
      }
      clearTimeout(this.micTimer)
      if (attempt < 8) this.micTimer = setTimeout(() => this.startRecognition(attempt + 1), 300)
      else this.hooks.log('MIC_START_FAILED', String(err))
    }
  }

  private dropCleanMic() {
    releaseCleanMic()
    this.cleanTrack = null
    this.cleanMicTried = false
  }

  /** hard: also switch the microphone off (while the coach talks, or when leaving the screen). */
  private stopListening(silent: boolean, hard = false) {
    this.listening = false
    clearTimeout(this.micTimer)
    if (!silent) this.hooks.mic('idle')
    if (hard && this.recognition && this.recActive) {
      try {
        this.recognition.stop()
      } catch {
        // not running
      }
    }
  }

}
