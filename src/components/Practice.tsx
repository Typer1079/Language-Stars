import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PracticeEngine, type MicState, type Pace, type Tone } from '../lib/practiceEngine'
import { stageName } from '../lib/curriculum'
import { activeLevel, levelOf, bestLevel, CHALLENGE_JUMP, CHALLENGE_PASS, CHALLENGE_SIZE, endRound, levelProgress, maxLevel, newMilestone, pickChallenge, pickRound, ROUND_SIZE, seedReview, solveWord, STRETCH_STEPS, type PracticeItem } from '../lib/progress'
import { reviewed } from '../lib/review'
import { SaveGuest } from './SaveGuest'
import { playChime, playFanfare } from '../lib/sfx'
import { moveSticker } from '../lib/stickers'
import { recognitionSupported, speakSegments } from '../lib/speech'
import { COMPREHENSION_FROM, questionFor, type Question } from '../lib/comprehension'
import { ADVANCED_FROM } from '../lib/readingAdvanced'
import { type Learner, type Mode } from '../lib/types'
import { makeConfetti, type ConfettiPiece } from '../lib/confetti'
import { Confetti, StickerBoard, StickerCanvas, StickerShop, StickerWall } from './Stickers'
import { useWideScreen } from '../lib/useWideScreen'
import { ProgressView } from './Progress'
import { HelpGuide } from './HelpGuide'
import { Feedback } from './Feedback'
import { MicHelp, type MicHelpReason } from './MicHelp'
import { micBlocked } from '../lib/mic'
import { gradeFor } from '../lib/levelGuide'
import { setThemeChoice } from '../lib/theme'
import { familyGoal, listRounds, logRound, rewardsAvailable, type FamilyGoal, type RoundRecord } from '../lib/learnersApi'
import { settleGoals } from '../lib/goals'
import { growUpStickers } from '../lib/growups'
import { sceneOf } from '../lib/scenes'
import { avatarFor } from '../lib/avatars'
import { reportProblem, type ProblemKind } from '../lib/problems'
import { subject, withSubjectLevel } from '../lib/subjects'
import { SubjectTabs } from './practice/SubjectTabs'
import { useBackgroundMic } from './practice/useBackgroundMic'
import { QuizCard } from './practice/QuizCard'
import { meaningOf } from '../lib/readingMeanings'
import { ReadingWord } from './practice/ReadingWord'
import { ReadyGate, type GateState } from './practice/ReadyGate'
import { PhraseCard, SpanishCard } from './practice/SpanishCard'
import { SpellingCard } from './practice/SpellingCard'
import { RoundCelebration, type Celebration } from './practice/RoundCelebration'
import { Album, type AlbumTab } from './Album'
import { local } from '../lib/storage'
import { alwaysAllowSteps, micPermission } from '../lib/micPermission'
import { newlyEarned } from '../lib/album'

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'error'

interface Props {
  learner: Learner
  onChange: (l: Learner) => void
  onExit: () => void
  saveStatus: SaveStatus
  /** Something happened (a word was read); counts as activity for the idle timer. */
  onActivity: () => void
  /** On a learner's own linked device: no switching learners. */
  deviceMode?: boolean
  /** Playing as a guest ("Start" without an account): save, try any level, exit. */
  guest?: { accountId: string; onSignOut: () => void }
  /** Sign out (signed-in families; guests use guest.onSignOut). */
  onSignOut?: () => void
}

/**
 * Coaching pace: adults and experienced or confident learners get the brisk coach (no chatter,
 * faster voice, quick hand-back to the mic). Young or new learners get the guided coach.
 * A strong last round (8+ of 10 without help) switches to brisk; a rough one switches back.
 */
function paceFor(l: Learner, lastRound: { clean: number; attempts: number } | null): Pace {
  if (l.age_group === 'adult') return 'brisk'
  if (lastRound && lastRound.attempts >= 5) return lastRound.clean / lastRound.attempts >= 0.8 ? 'brisk' : 'guided'
  if (bestLevel(l) >= 10 || l.lifetime_stars >= 150) return 'brisk'
  return 'guided'
}


/** Guests: slide (or tap − / +) to see any level; let go and a round at that level starts. */
function LevelBar({ level, top, onPick }: { level: number; top: number; onPick: (n: number) => void }) {
  // The slider shows the level until it's moved; while sliding, the number being picked.
  const [moving, setMoving] = useState<number | null>(null)
  const draft = moving ?? level
  const commit = () => {
    if (moving !== null && moving !== level) onPick(moving)
    setMoving(null)
  }
  return (
    <div className="flex items-center gap-2 rounded-xl bg-indigo-50 px-2 py-1.5" data-testid="level-bar">
      <span className="shrink-0 text-xs font-bold text-indigo-900">Try a level</span>
      <button type="button" className="chip h-8 w-8 justify-center px-0" aria-label="Easier level" disabled={level <= 1} onClick={() => onPick(level - 1)}>−</button>
      <input type="range" min={1} max={top} step={1} value={draft} aria-label="Level" aria-valuetext={`Level ${draft} of ${top}`}
        className="min-w-0 flex-1 accent-indigo-600" onChange={(e) => setMoving(Number(e.target.value))}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <button type="button" className="chip h-8 w-8 justify-center px-0" aria-label="Harder level" disabled={level >= top} onClick={() => onPick(level + 1)}>+</button>
      <span className="w-9 shrink-0 text-right font-kids text-sm font-bold text-indigo-900">{draft}</span>
    </div>
  )
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent)

/** Clean answers in a row before each one earns a bonus star. */
const COMBO_DOUBLE = 5

export default function Practice({ learner, onChange, onExit, saveStatus, onActivity, deviceMode = false, guest, onSignOut }: Props) {
  const [round, setRound] = useState<PracticeItem[]>([])
  const [index, setIndex] = useState(0)
  const [feedback, setFeedback] = useState<{ title: string; sub: string; tone: Tone }>({ title: 'Say the word out loud!', sub: `Press ${isMac ? 'Return' : 'Enter'} or tap Listen Now`, tone: 'neutral' })
  const [mic, setMic] = useState<{ state: MicState; label: string }>({ state: 'idle', label: 'Listen Now' })
  // The word stays covered while the microphone opens, then shows with "Go!" (never longer than 4 s).
  const [gate, setGate] = useState<GateState>('off')
  const gateTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const onMicState = (state: MicState) => {
    if (state === 'warming') {
      clearTimeout(gateTimer.current)
      setGate('waiting')
      gateTimer.current = setTimeout(() => setGate('off'), 4000)
    } else if (state === 'listening') {
      // Started; sound usually follows a moment later (audioLive). If the browser never says so, go anyway.
      setGate((g) => {
        if (g === 'waiting') {
          clearTimeout(gateTimer.current)
          gateTimer.current = setTimeout(() => goNow(), 700)
        }
        return g
      })
    } else {
      clearTimeout(gateTimer.current)
      setGate('off')
    }
  }
  const goNow = () => {
    clearTimeout(gateTimer.current)
    setGate((g) => (g === 'waiting' ? 'go' : g))
    gateTimer.current = setTimeout(() => setGate((g) => (g === 'go' ? 'off' : g)), 1300)
  }
  // On-device listening getting ready (first time for a language: downloading its model).
  const [listenLoad, setListenLoad] = useState<{ mb: number; name: string; saved: boolean; total: number } | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [soundHint, setSoundHint] = useState<string | null>(null)
  // Reading: the help step Iris has reached for this word, and the sound box she's saying.
  const [readStep, setReadStep] = useState(0)
  const [soundAt, setSoundAt] = useState<number | null>(null)
  const [asks, setAsks] = useState(0)
  const [phraseShown, setPhraseShown] = useState(false)
  const [success, setSuccess] = useState(false)
  const [shop, setShop] = useState<string | null>(null)
  const wide = useWideScreen()
  const [roundDone, setRoundDone] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [wallOpen, setWallOpen] = useState(false)
  const [albumOpen, setAlbumOpen] = useState<AlbumTab | null>(null)
  // Clean answers in a row (said without help). From COMBO_DOUBLE on, each one earns a bonus star.
  const combo = useRef(0)
  const bestCombo = useRef(0)
  const lastItemClean = useRef(false)
  const [comboShown, setComboShown] = useState(0)
  const roundStartLearner = useRef<Learner | null>(null)
  // Practice history for quests and badges: loaded once, then each finished round is added.
  const history = useRef<RoundRecord[]>([])
  // The family goal as it was when practice started, plus the learner's stars at that moment.
  const family = useRef<{ goal: FamilyGoal; base: number } | null>(null)
  const startLifetime = useRef(learner.lifetime_stars)
  useEffect(() => {
    let live = true
    listRounds(learner.id, 3650).then((r) => { if (live) history.current = [...r, ...history.current] }).catch(() => {})
    void familyGoal().then((g) => { if (live && g) family.current = { goal: g, base: startLifetime.current } })
    return () => { live = false }
  }, [learner.id])
  const [micHelp, setMicHelp] = useState<MicHelpReason | null>(null)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // Spelling Bee: letters heard so far, a wrong spelling to show, help Iris gave, and typing.
  const [spelled, setSpelled] = useState<string[]>([])
  const [spellMiss, setSpellMiss] = useState<string[] | null>(null)
  const [beeInfo, setBeeInfo] = useState<{ label: string; text: string }[]>([])
  const [typing, setTyping] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [logLines, setLogLines] = useState<string[]>([])
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([])
  const [celebration, setCelebration] = useState<Celebration | null>(null)
  // Level and lifetime stars when the round started, so the celebration can say what changed.
  const roundStart = useRef({ level: 1, stars: 0 })
  // What "Next" does on a level-up celebration (a challenge or the next round).
  const celebrateNext = useRef<(() => void) | null>(null)
  const levelUpBonus = useRef(0)
  const [challenge, setChallenge] = useState<number | null>(null)
  // Reading comprehension: a multiple-choice question after reading a phrase or sentence (Level 31+).
  const [quiz, setQuiz] = useState<{ q: Question; picked: number | null } | null>(null)
  // Stretch (higher-level) items said without help this round, by level.
  const stretchClearedRef = useRef<number[]>([])
  const challengeRef = useRef<number | null>(null)
  // This round's results: words said without help vs. all words tried (skips and give-ups count as tried).
  const cleanRef = useRef(0)
  const attemptsRef = useRef(0)
  const levelUpPending = useRef(false)
  const lastRoundRef = useRef<{ clean: number; attempts: number } | null>(null)
  // Stars earned since the last Round Complete screen; brisk learners only stop every 10.
  const starsSinceStop = useRef(0)
  const paceRef = useRef<Pace>(paceFor(learner, null))

  const learnerRef = useRef(learner)
  // Saves a learner change without making callbacks that use it change (the engine starts once).
  const saveRef = useRef(onChange)
  useEffect(() => { saveRef.current = onChange }, [onChange])
  const roundRef = useRef<PracticeItem[]>([])
  const indexRef = useRef(0)
  const shopRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    learnerRef.current = learner
    shopRef.current = shop
  })
  const solvedRef = useRef(false)
  // This round's record for the progress graphs (counts and time only).
  const roundLog = useRef({ start: 0, level: 1, mode: learner.mode, items: 0, clean: 0, coached: 0, skipped: 0, stars0: learner.lifetime_stars, questions: 0, questionsRight: 0 })
  const beginLog = useCallback(() => {
    const l = learnerRef.current
    roundLog.current = { start: Date.now(), level: activeLevel(l), mode: l.mode, items: 0, clean: 0, coached: 0, skipped: 0, stars0: l.lifetime_stars, questions: 0, questionsRight: 0 }
  }, [])
  const flushLog = useCallback(() => {
    const r = roundLog.current
    const l = learnerRef.current
    if (r.items > 0 || r.questions > 0) {
      const rec: RoundRecord = {
        learner_id: l.id, mode: r.mode, level: r.level,
        level_after: levelOf(l, r.mode),
        items: r.items, clean: r.clean, coached: r.coached, skipped: r.skipped,
        stars: Math.max(0, l.lifetime_stars - r.stars0),
        questions: r.questions, questions_right: r.questionsRight,
        // Counted time per round is capped, so a learner who walks away doesn't inflate it.
        seconds: Math.min(Math.round((Date.now() - r.start) / 1000), 20 * 60),
      }
      history.current = [...history.current, { ...rec, created_at: new Date().toISOString() }]
      void logRound(rec).catch(() => { /* graphs are best effort; practice never waits on them */ })
    }
    r.items = r.clean = r.coached = r.skipped = r.questions = r.questionsRight = 0
  }, [])
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const engineRef = useRef<PracticeEngine | null>(null)
  // Noisy rooms: only listen while the 🎤 button (or Enter) is held. Remembered on this device.
  // Saved under a new name in 1.17.1, so everyone starts with normal listening again.
  const [holdToTalk, setHoldToTalk] = useState(() => local.get('hold-to-talk-v2') === '1')
  const [holding, setHolding] = useState(false)
  const [noisyOffer, setNoisyOffer] = useState(false)
  // English listening for Tagalog / Farsi: after a few close tries, the learner can say "I said it".
  const [selfCheck, setSelfCheck] = useState(false)
  // After a few missed tries Hold to talk turns on for the rest of that word (the engine says when).
  const [askHold, setAskHold] = useState(false)
  const holdOn = holdToTalk || askHold
  const holdRef = useRef(holdOn)
  useEffect(() => { holdRef.current = holdOn }, [holdOn])
  const chooseHold = (on: boolean) => { setHoldToTalk(on); setAskHold(false); local.set('hold-to-talk-v2', on ? '1' : '0'); setNoisyOffer(false); engineRef.current?.setHoldToTalk(on) }
  const holdStart = () => { setHolding(true); engineRef.current?.holdStart() }
  const holdEnd = () => { setHolding(false); engineRef.current?.holdEnd() }
  // Once the microphone works: if the browser will ask again next visit, show how to always allow it.
  const [micTip, setMicTip] = useState<ReturnType<typeof alwaysAllowSteps> | null>(null)
  const micTipChecked = useRef(false)

  // Problem reports: the log lines for the current item go along with a report, so the admin can
  // see what the microphone heard. See src/lib/problems.ts.
  const logBuf = useRef<string[]>([])
  const logTotal = useRef(0)
  const itemMark = useRef(0)
  const itemSecs = useRef(0)
  const stuckSent = useRef(false)
  const micSent = useRef(false)
  const problemRef = useRef<(kind: ProblemKind, detail?: string) => void>(() => {})
  /** What the microphone heard for the current item (from the HEARD log lines). */
  const itemHeard = () => {
    const n = Math.max(0, logTotal.current - itemMark.current)
    const out: string[] = []
    for (const line of logBuf.current.slice(-Math.min(n, 300))) {
      const m = /\] HEARD — (.*?) target=/.exec(line)
      if (m) out.push(...[...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1].trim()).filter(Boolean))
    }
    return [...new Set(out)].slice(-12)
  }

  const log = useCallback((tag: string, detail = '') => {
    const ts = new Date().toISOString().split('T')[1].slice(0, 11)
    const line = `[${ts}] ${tag}${detail ? ' — ' + detail : ''}`
    logBuf.current = [...logBuf.current.slice(-299), line]
    logTotal.current += 1
    setLogLines((lines) => [...lines.slice(-249), line])
    // Microphone trouble worth a report (once per screen visit).
    const micTrouble = tag === 'MIC_START_FAILED' || tag === 'MIC_UNSUPPORTED' || (tag === 'MIC_NO_START' && detail !== 'attempt=1') ||
      (tag === 'MIC_ERR' && /not-allowed|service-not-allowed|audio-capture|network/.test(detail))
    if (micTrouble && !micSent.current) {
      micSent.current = true
      problemRef.current('mic', `${tag}${detail ? ` ${detail}` : ''}`)
    }
  }, [])

  const item = round[index]
  const lang = subject(learner.mode).language
  const spanish = Boolean(lang)
  const top = maxLevel(learner.mode)
  const spellingMode = learner.mode === 'spelling'
  const reading = learner.mode === 'reading'
  const level = activeLevel(learner)

  // ---- word flow ----------------------------------------------------------------------------

  const loadWord = useCallback((i: number, opts: { autoBegin: boolean; promptType?: 'quick_listen' | 'gentle_callout' }) => {
    // A word that wasn't said cleanly (help, Next, misspelled) ends the combo.
    if (!lastItemClean.current) { combo.current = 0; setComboShown(0) }
    lastItemClean.current = false
    const items = roundRef.current
    const it = items[i]
    if (!it) return
    clearTimeout(advanceTimer.current)
    indexRef.current = i
    solvedRef.current = false
    itemMark.current = logTotal.current
    itemSecs.current = 0
    stuckSent.current = false
    setIndex(i)
    setRevealed(false)
    setPhraseShown(false)
    setSuccess(false)
    setSpelled([])
    setSpellMiss(null)
    setBeeInfo([])
    setTyping(null)
    const l = learnerRef.current
    const engine = engineRef.current!
    engine.load(it, l.mode, l.display_name, paceRef.current, it.reviewLevel ?? it.stretchLevel ?? activeLevel(l))
    if (opts.autoBegin) {
      engine.setPaused(false)
      engine.begin(opts.promptType ?? 'quick_listen')
    }
    else if (l.mode === 'spelling') setFeedback({ title: 'Spell the word out loud!', sub: 'Tap 🎤 Listen to hear your word', tone: 'neutral' })
    else if (subject(l.mode).language && it.spanish) setFeedback({ title: `Say "${it.spanish.en}" in ${subject(l.mode).language?.name}!`, sub: 'Shift shows the word • Space asks Iris • Return to listen', tone: 'neutral' })
    else setFeedback({ title: 'Say the word out loud!', sub: `Press ${isMac ? 'Return' : 'Enter'} or tap Listen Now`, tone: 'neutral' })
  }, [])

  const startRound = useCallback((opts: { autoBegin: boolean; welcome?: boolean; challengeLevel?: number | null }) => {
    paceRef.current = paceFor(learnerRef.current, lastRoundRef.current)
    flushLog()
    beginLog()
    setRoundDone(false)
    setCelebration(null)
    celebrateNext.current = null
    levelUpBonus.current = 0
    roundStart.current = { level: activeLevel(learnerRef.current), stars: learnerRef.current.lifetime_stars }
    roundStartLearner.current = learnerRef.current
    combo.current = 0
    bestCombo.current = 0
    setComboShown(0)
    cleanRef.current = 0
    attemptsRef.current = 0
    stretchClearedRef.current = []
    levelUpPending.current = false
    challengeRef.current = opts.challengeLevel ?? null
    setChallenge(challengeRef.current)
    // Learners from before words came back for review: add their last few levels' words once.
    const seeded = seedReview(learnerRef.current)
    if (seeded !== learnerRef.current) {
      learnerRef.current = seeded
      saveRef.current(seeded)
    }
    const items = challengeRef.current ? pickChallenge(learnerRef.current, challengeRef.current) : pickRound(learnerRef.current)
    roundRef.current = items
    setRound(items)
    loadWord(0, { autoBegin: opts.autoBegin })
    if (opts.welcome) {
      engineRef.current?.setPaused(false)
      engineRef.current?.welcome()
    }
  }, [loadWord, flushLog, beginLog])

  /** Perfect round: say so, then start a short challenge a few levels up. */
  const startChallenge = useCallback((target: number, headline: string) => {
    setConfetti(makeConfetti(26))
    setFeedback({ title: headline, sub: `Challenge: ${CHALLENGE_SIZE} items from Level ${target}. Get ${CHALLENGE_PASS} to jump ahead!`, tone: 'success' })
    log('CHALLENGE', `to L${target}`)
    advanceTimer.current = setTimeout(() => startRound({ autoBegin: true, challengeLevel: target }), 1800)
  }, [log, startRound])

  /** Full-screen celebration at the end of a round (or on graduating to the next level). */
  const showCelebration = useCallback((c: Celebration) => {
    // Quests, badges and the day streak: paid once each (only when the database can remember it).
    if (rewardsAvailable()) {
      const g = settleGoals(learnerRef.current, history.current)
      learnerRef.current = g.learner
      onChange(g.learner)
      c = { ...c, goals: g.events }
    }
    // Grow-up stickers take their next form after level-ups.
    const grown = growUpStickers(learnerRef.current)
    if (grown.grew.length) {
      learnerRef.current = grown.learner
      onChange(grown.learner)
    }
    const start = roundStartLearner.current
    const earned = start ? newlyEarned(start, learnerRef.current) : { stamps: [], legends: [] }
    const fam = family.current
    c = {
      ...c, stamps: earned.stamps, legends: earned.legends, bestCombo: bestCombo.current, grew: grown.grew,
      family: fam ? { ...fam.goal, progress: fam.goal.progress + Math.max(0, learnerRef.current.lifetime_stars - fam.base) } : undefined,
    }
    setCelebration(c)
    setRoundDone(true)
    setConfetti(makeConfetti(c.kind === 'levelup' ? 90 : 60))
    playFanfare()
    log('CELEBRATE', `${c.kind} L${c.fromLevel}->L${c.toLevel} clean=${c.clean}/${c.attempts} +${c.starsEarned}`)
  }, [log, onChange])

  const finishRound = useCallback(() => {
    engineRef.current?.stopAll()
    const clean = cleanRef.current
    const attempts = attemptsRef.current
    const wasChallenge = challengeRef.current
    const r = endRound(learnerRef.current, clean, attempts, { challengeLevel: wasChallenge, stretchCleared: stretchClearedRef.current })
    lastRoundRef.current = { clean, attempts }
    if (r.learner !== learnerRef.current) {
      learnerRef.current = r.learner
      onChange(r.learner)
      starsSinceStop.current += r.bonus ?? 0
    }
    flushLog()
    if (r.challengeAt) {
      startChallenge(r.challengeAt, `Perfect round! Up to Level ${r.movedUpTo}${r.bonus ? ` +${r.bonus} ⭐` : ''}`)
      return
    }
    let note = ''
    if (r.jumped) {
      setConfetti(makeConfetti(30))
      note = `Those harder ones were easy! Jumped to Level ${r.movedUpTo}${r.bonus ? ` +${r.bonus} ⭐` : ''}`
      log('JUMPED', `to L${r.movedUpTo} stretch=${stretchClearedRef.current.join(',')}`)
    } else if (r.challenge === 'passed') {
      setConfetti(makeConfetti(30))
      note = `Challenge passed! Jumped to Level ${r.movedUpTo}${r.bonus ? ` +${r.bonus} ⭐` : ''}`
    } else if (r.challenge === 'missed') {
      note = `Good try! ${clean} of ${attempts}. Keep going at Level ${activeLevel(learnerRef.current)}.`
    }
    if (r.movedDownTo) log('MOVED_DOWN', `to L${r.movedDownTo} clean=${clean}/${attempts}`)
    // Learners flying through: roll straight into the next round until 10 new stars are earned.
    if (paceRef.current === 'brisk' && !r.movedDownTo && starsSinceStop.current < 10) {
      setFeedback({ title: note || `Round done: ${clean} of ${attempts} ⭐`, sub: 'Next round starting…', tone: 'success' })
      log('ROUND_CONTINUE', `clean=${clean}/${attempts} starsSinceStop=${starsSinceStop.current}`)
      advanceTimer.current = setTimeout(() => startRound({ autoBegin: true }), note ? 1800 : 900)
      return
    }
    starsSinceStop.current = 0
    const l = learnerRef.current
    const toLevel = activeLevel(l)
    showCelebration({
      kind: toLevel > roundStart.current.level && !r.movedDownTo ? 'levelup' : 'round',
      fromLevel: roundStart.current.level, toLevel, clean, attempts,
      starsEarned: Math.max(0, l.lifetime_stars - roundStart.current.stars),
      bonus: r.bonus ?? 0, note: note || undefined, movedDownTo: r.movedDownTo,
    })
  }, [log, onChange, startRound, startChallenge, flushLog, showCelebration])

  const advance = useCallback((afterCoach: boolean) => {
    if (shopRef.current) return
    // Just moved up a level by mastering it.
    if (levelUpPending.current) {
      const perfect = attemptsRef.current >= ROUND_SIZE - STRETCH_STEPS.length && cleanRef.current === attemptsRef.current
      const now = activeLevel(learnerRef.current)
      const target = Math.min(now - 1 + CHALLENGE_JUMP, maxLevel(learnerRef.current.mode))
      lastRoundRef.current = { clean: cleanRef.current, attempts: attemptsRef.current }
      levelUpPending.current = false
      engineRef.current?.stopAll()
      flushLog()
      celebrateNext.current = perfect && target > now
        ? () => startChallenge(target, `Perfect round! Up to Level ${now}`)
        : () => startRound({ autoBegin: true })
      starsSinceStop.current = 0
      const l = learnerRef.current
      showCelebration({
        kind: 'levelup', fromLevel: roundStart.current.level, toLevel: now,
        clean: cleanRef.current, attempts: attemptsRef.current,
        starsEarned: Math.max(0, l.lifetime_stars - roundStart.current.stars),
        bonus: levelUpBonus.current, movedDownTo: null,
      })
      return
    }
    const next = indexRef.current + 1
    if (next < roundRef.current.length) loadWord(next, { autoBegin: true, promptType: afterCoach ? 'gentle_callout' : 'quick_listen' })
    else finishRound()
  }, [loadWord, finishRound, startRound, startChallenge, flushLog, showCelebration])

  /** A review word went by without being said: it comes back next round. */
  const missedReview = useCallback((it: PracticeItem) => {
    const next = reviewed(learnerRef.current, it.key, false)
    if (next === learnerRef.current) return
    learnerRef.current = next
    onChange(next)
  }, [onChange])
  const missedReviewRef = useRef(missedReview)
  useEffect(() => { missedReviewRef.current = missedReview }, [missedReview])

  const handleSolved = useCallback((heard: string, coached: boolean) => {
    const it = roundRef.current[indexRef.current]
    if (!it || solvedRef.current) return
    solvedRef.current = true
    onActivity()
    const before = learnerRef.current
    const r = solveWord(before, it, coached, { challenge: Boolean(challengeRef.current) })
    // Combos: clean answers in a row. From COMBO_DOUBLE on, each earns a bonus star (double stars).
    let comboNote = ''
    if (coached) combo.current = 0
    else {
      combo.current += 1
      lastItemClean.current = true
      bestCombo.current = Math.max(bestCombo.current, combo.current)
      if (combo.current >= COMBO_DOUBLE) {
        r.learner = { ...r.learner, lifetime_stars: r.learner.lifetime_stars + 1, spendable_stars: r.learner.spendable_stars + 1 }
        comboNote = combo.current === COMBO_DOUBLE ? ` • ⚡ ${COMBO_DOUBLE} in a row: double stars!` : ` • ⚡ ${combo.current} in a row: +1 bonus ⭐`
      } else if (combo.current === 3) comboNote = ' • 🔥 3 in a row!'
    }
    setComboShown(combo.current)
    roundLog.current.items += 1
    if (coached) roundLog.current.coached += 1
    else roundLog.current.clean += 1
    // Stretch and review items don't count for or against this level's round score.
    if (it.stretchLevel || it.reviewLevel) {
      if (!coached && it.stretchLevel) stretchClearedRef.current.push(it.stretchLevel)
    } else {
      attemptsRef.current += 1
      if (!coached) cleanRef.current += 1
    }
    starsSinceStop.current += r.learner.lifetime_stars - before.lifetime_stars
    if (r.leveledUpTo) { levelUpPending.current = true; levelUpBonus.current += r.bonus ?? 0 }
    learnerRef.current = r.learner
    onChange(r.learner)
    playChime()
    setConfetti(makeConfetti(coached ? 14 : 22))
    setSuccess(true)
    const shown = subject(before.mode).language && it.spanish ? `${it.spanish.en} → ${it.spanish.es}` : before.mode === 'spelling' ? it.target.toUpperCase().split('').join('-') : it.target
    const bonus = r.leveledUpTo ? ` • Level up to ${r.leveledUpTo}!${r.bonus ? ` +${r.bonus} bonus ⭐` : ''}` : ''
    setFeedback({ title: `⭐ ${shown}!`, sub: `Heard "${heard}"${bonus}${comboNote}`, tone: 'success' })
    log('SOLVED', `word="${shown}" coached=${coached} bonus=${r.bonus}`)

    const m = newMilestone(before.lifetime_stars, r.learner.lifetime_stars)
    if (m) {
      setShop(`🎉 Milestone! You reached ${m} lifetime ${m === 1 ? 'star' : 'stars'}! Pick a sticker!`)
      return
    }
    // Reading phrases and sentences: every other one, ask what it means (every one from Level 56).
    const itemLevel = it.stretchLevel ?? it.reviewLevel ?? activeLevel(before)
    if (before.mode === 'reading' && itemLevel >= COMPREHENSION_FROM && (itemLevel >= ADVANCED_FROM || indexRef.current % 2 === 1)) {
      const q = questionFor(it.target)
      if (q) {
        log('QUESTION', q.prompt)
        advanceTimer.current = setTimeout(() => { if (!shopRef.current) setQuiz({ q, picked: null }) }, 700)
        return
      }
    }
    // A Reading word with a picture and sentence: leave a moment to look at them (they're the reward,
    // and the check that the word means something).
    const meaningHold = before.mode === 'reading' && !it.target.includes(' ') && meaningOf(it.target) ? (paceRef.current === 'brisk' ? 900 : 1700) : 0
    if (coached) engineRef.current?.praiseThen(() => { if (!shopRef.current) advanceTimer.current = setTimeout(() => advance(false), Math.max(150, meaningHold - 1000)) })
    else advanceTimer.current = setTimeout(() => advance(false), before.mode === 'spelling' ? 1600 : meaningHold || (paceRef.current === 'brisk' ? 250 : 550))
  }, [advance, log, onActivity, onChange])

  // Latest callbacks for the engine (created once).
  /** Spelling Bee: the word was spelled wrong. Show the right spelling; the learner can say the mic misheard. */
  const handleSpellWrong = useCallback((letters: string[]) => {
    const it = roundRef.current[indexRef.current]
    if (!it || solvedRef.current) return
    solvedRef.current = true
    setSpellMiss(letters)
    setRevealed(true)
    setFeedback({ title: `It’s spelled ${it.target.toUpperCase().split('').join('-')}`, sub: letters.length ? `Heard ${letters.join('-').toUpperCase()}` : '', tone: 'coach' })
    log('SPELL_MISS', `heard=${letters.join('')} target=${it.target}`)
    if (!it.stretchLevel) attemptsRef.current += 1
    roundLog.current.items += 1
    roundLog.current.skipped += 1
    engineRef.current?.announce(`That's not quite it. ${it.target} is spelled ${it.target.toUpperCase().split('').join('. ')}.`)
    advanceTimer.current = setTimeout(() => advance(false), 4500)
  }, [advance, log])

  /** "The mic misheard me": undo the miss and spell the same word again. */
  const misheard = () => {
    const it = roundRef.current[indexRef.current]
    if (!it || !spellMiss) return
    clearTimeout(advanceTimer.current)
    if (!it.stretchLevel) attemptsRef.current = Math.max(0, attemptsRef.current - 1)
    roundLog.current.items = Math.max(0, roundLog.current.items - 1)
    roundLog.current.skipped = Math.max(0, roundLog.current.skipped - 1)
    solvedRef.current = false
    setSpellMiss(null)
    setRevealed(false)
    log('SPELL_RETRY', it.target)
    engineRef.current?.retryWord()
  }

  /** Spelling Bee: typed instead of spoken (when the microphone struggles). */
  const submitTyped = (text: string) => {
    const it = roundRef.current[indexRef.current]
    if (!it || solvedRef.current) return
    const letters = text.toLowerCase().replace(/[^a-z]/g, '').split('')
    setTyping(null)
    setSpelled(letters)
    engineRef.current?.stopAll()
    if (letters.join('') === it.target.toLowerCase()) handleSolved(letters.join('-').toUpperCase(), Boolean(engineRef.current?.usedHelp))
    else handleSpellWrong(letters)
  }

  /** Spelling Bee help, as the National Spelling Bee allows: no penalty. */
  const askBee = (kind: 'repeat' | 'definition' | 'pos' | 'sentence' | 'origin') => {
    const it = roundRef.current[indexRef.current]
    const e = it?.spell
    if (!e || solvedRef.current) return
    const info: Record<typeof kind, { label: string; text: string; say: string }> = {
      repeat: { label: '🔊 Word', text: '', say: `${e.word}. ${e.word}.` },
      definition: { label: '📖 Definition', text: e.definition, say: `Definition: ${e.definition}.` },
      pos: { label: '🏷️ Part of speech', text: e.pos, say: `It's ${/^[aeiou]/.test(e.pos) ? 'an' : 'a'} ${e.pos}.` },
      sentence: { label: '🗣️ Sentence', text: e.sentence.replace(new RegExp(e.word, 'ig'), '_____'), say: e.sentence },
      origin: { label: '🌍 Origin', text: e.origin, say: `It comes from ${e.origin}.` },
    }
    const x = info[kind]
    if (x.text) setBeeInfo((list) => [...list.filter((b) => b.label !== x.label), { label: x.label, text: x.text }])
    log('BEE_ASK', kind)
    engineRef.current?.sayInfo(x.say, kind === 'repeat')
  }

  const solvedCb = useRef(handleSolved)
  const spellWrongCb = useRef(handleSpellWrong)
  const askBeeCb = useRef(askBee)
  const advanceCb = useRef(advance)
  useLayoutEffect(() => {
    solvedCb.current = handleSolved
    advanceCb.current = advance
    spellWrongCb.current = handleSpellWrong
    askBeeCb.current = askBee
  })

  useEffect(() => {
    const engine = new PracticeEngine({
      feedback: (title, sub, tone) => setFeedback({ title, sub, tone }),
      mic: (state, label) => { setMic({ state, label: label ?? (state === 'listening' ? 'Listening...' : 'Listen Now') }); onMicState(state) },
      solved: (heard, coached) => solvedCb.current(heard, coached),
      advance: (afterCoach) => {
        // The coach gave up on this word: it counts as tried, not said (stretch items don't count).
        problemRef.current('gave_up')
        const gaveUp = roundRef.current[indexRef.current]
        if (!gaveUp?.stretchLevel && !gaveUp?.reviewLevel) attemptsRef.current += 1
        if (gaveUp?.reviewLevel) missedReviewRef.current(gaveUp)
        roundLog.current.items += 1
        roundLog.current.skipped += 1
        advanceCb.current(afterCoach)
      },
      revealSpanish: () => setRevealed(true),
      soundHint: (h) => setSoundHint(h),
      readHelp: (n) => setReadStep(n),
      soundAt: (i) => setSoundAt(i),
      asks: (n) => setAsks(n),
      spelling: (letters) => setSpelled(letters),
      spellWrong: (letters) => spellWrongCb.current(letters),
      beeAsk: (kind) => askBeeCb.current(kind),
      micBlocked: (reason) => {
        log('MIC_BLOCKED', reason)
        setMicHelp(reason)
      },
      showPhrase: () => setPhraseShown(true),
      noisy: () => { if (local.get('hold-to-talk-offer') !== 'no') setNoisyOffer(true) },
      selfCheck: (on) => setSelfCheck(on),
      audioLive: () => goNow(),
      holdChanged: (on) => { setAskHold(on); if (!on) setHolding(false) },
      listenerLoading: (mb, name, saved, total) => {
        if (mb === null) {
          setListenLoad(null)
          return
        }
        setListenLoad({ mb, name, saved, total })
        // Keep the word covered until Iris can actually hear.
        clearTimeout(gateTimer.current)
        setGate('waiting')
      },
      micTrouble: (kind) => setMicHelp((cur) => cur ?? kind),
      log,
    }, { holdToTalk: local.get('hold-to-talk-v2') === '1' })
    engineRef.current = engine
    // Starts the speech engine (an external system) and the first round for this learner.
    // eslint-disable-next-line react/set-state-in-effect
    startRound({ autoBegin: false, welcome: true })
    return () => {
      clearTimeout(advanceTimer.current)
      flushLog()
      engine.dispose()
      engineRef.current = null
    }
    // Start once per learner.
  }, [learner.id, log, startRound, flushLog])

  // ---- controls ------------------------------------------------------------------------------

  const anyModal = Boolean(shop) || roundDone || logOpen || Boolean(quiz) || progressOpen || helpOpen || feedbackOpen || Boolean(micHelp) || wallOpen || Boolean(albumOpen) || saveOpen

  const answerQuiz = (i: number) => {
    if (!quiz || quiz.picked !== null) return
    const right = i === quiz.q.answer
    setQuiz({ ...quiz, picked: i })
    cancelQuizVoice.current?.()
    log('ANSWER', `${right ? 'right' : 'wrong'}: ${quiz.q.choices[i]}`)
    roundLog.current.questions += 1
    if (right) roundLog.current.questionsRight += 1
    if (right) {
      const l = learnerRef.current
      const next = { ...l, lifetime_stars: l.lifetime_stars + 1, spendable_stars: l.spendable_stars + 1 }
      learnerRef.current = next
      onChange(next)
      starsSinceStop.current += 1
      playChime()
      setConfetti(makeConfetti(18))
    } else if (paceRef.current === 'guided') {
      cancelQuizVoice.current = speakSegments([{ text: `It was ${quiz.q.choices[quiz.q.answer]}.`, lang: 'en-US' }], () => {})
    }
    advanceTimer.current = setTimeout(() => {
      setQuiz(null)
      advance(false)
    }, right ? 1000 : 2200)
  }

  const closeShop = useCallback(() => {
    setShop(null)
    shopRef.current = null
    if (roundDone) return
    if (solvedRef.current) advance(false)
    else engineRef.current?.resume()
  }, [advance, roundDone])

  // Iris reads the question and choices to younger learners.
  const cancelQuizVoice = useRef<(() => void) | null>(null)
  const quizQ = quiz?.q
  useEffect(() => {
    if (!quizQ || paceRef.current !== 'guided') return
    const t = setTimeout(() => {
      cancelQuizVoice.current = speakSegments([{ text: `${quizQ.prompt} ${quizQ.choices.join(', or ')}?`, lang: 'en-US' }], () => {})
    }, 250)
    return () => clearTimeout(t)
  }, [quizQ])

  /** Reading or Spanish today: progress in each is kept separately. */
  const switchMode = (m: Mode) => {
    if (m === learnerRef.current.mode) return
    engineRef.current?.stopAll()
    clearTimeout(advanceTimer.current)
    flushLog()
    setQuiz(null)
    const next = { ...learnerRef.current, mode: m }
    learnerRef.current = next
    onChange(next)
    log('MODE', m)
    startRound({ autoBegin: false })
  }

  const openShop = (reason: string) => {
    engineRef.current?.setPaused(true)
    setShop(reason)
  }

  useEffect(() => {
    engineRef.current?.setPaused(anyModal)
  }, [anyModal])

  // Leaving the app (home button, switching apps, locking the phone) turns the microphone off at once.
  const anyModalRef = useRef(anyModal)
  useEffect(() => { anyModalRef.current = anyModal }, [anyModal])

  // ---- problem reports -------------------------------------------------------------------------
  useEffect(() => {
    problemRef.current = (kind, detail) => {
      const it = roundRef.current[indexRef.current]
      const l = learnerRef.current
      const lines = logBuf.current.slice(-Math.min(60, Math.max(1, logTotal.current - itemMark.current)))
      reportProblem({
        kind, detail: detail ?? null,
        learner_id: l.id, mode: l.mode, level: activeLevel(l),
        item: it ? (it.spanish ? `${it.spanish.en} → ${it.spanish.es}${it.spanish.say ? ` (${it.spanish.say})` : ''}` : it.target) + (it.stretchLevel ? ` (stretch from L${it.stretchLevel})` : '') + (it.reviewLevel ? ` (review from L${it.reviewLevel})` : '') : null,
        heard: itemHeard(), seconds: itemSecs.current,
        log: lines.join('\n'),
      })
      log('REPORTED', kind)
    }
  })
  // Time on the current item, counting only while the app is on screen and nothing is covering it.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible' || anyModalRef.current || solvedRef.current || !roundRef.current[indexRef.current]) return
      itemSecs.current += 5
      const limit = subject(learnerRef.current.mode).stuckAfterSeconds
      if (itemSecs.current >= limit && !stuckSent.current) {
        stuckSent.current = true
        problemRef.current('stuck', `No match after ${itemSecs.current}s on screen`)
      }
    }, 5000)
    return () => clearInterval(t)
  }, [])
  useBackgroundMic(engineRef, anyModalRef, log)

  /**
   * Guests: note when they leave in the middle of a round (Admin › Problems, "Guest left"), with the
   * round's log, so it's clear where people stop and whether the microphone was hearing them.
   */
  const leftNoted = useRef<PracticeItem[] | null>(null)
  const noteLeft = (how: string) => {
    if (!guest || roundDone) return
    const n = roundRef.current.length
    // Once a round: switching windows on a computer hides the page again and again.
    if (!n || leftNoted.current === roundRef.current) return
    leftNoted.current = roundRef.current
    problemRef.current('left', `${how} at word ${indexRef.current + 1} of ${n} · ${roundLog.current.clean} said this round · ${learnerRef.current.lifetime_stars} stars so far`)
  }
  const noteLeftRef = useRef(noteLeft)
  useEffect(() => { noteLeftRef.current = noteLeft })
  useEffect(() => {
    if (!guest) return
    const hidden = () => { if (document.visibilityState === 'hidden') noteLeftRef.current('Left the app (screen hidden)') }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  }, [guest])
  const leave = () => {
    noteLeft('Went home')
    onExit()
  }

  /** Guests: try any level between words (starts a fresh round there). */
  const tryLevel = (n: number) => {
    const to = Math.max(1, Math.min(maxLevel(learnerRef.current.mode), Math.round(n)))
    if (to === activeLevel(learnerRef.current)) return
    engineRef.current?.stopAll()
    clearTimeout(advanceTimer.current)
    flushLog()
    setQuiz(null)
    const next = withSubjectLevel(learnerRef.current, learnerRef.current.mode, to)
    learnerRef.current = next
    onChange(next)
    log('LEVEL', `guest tried level ${to}`)
    startRound({ autoBegin: false })
  }

  const skip = () => {
    if (anyModal) return
    const cur = roundRef.current[indexRef.current]
    if (!solvedRef.current && !cur?.stretchLevel && !cur?.reviewLevel) attemptsRef.current += 1
    if (!solvedRef.current && cur?.reviewLevel) missedReview(cur)
    if (!solvedRef.current && (itemSecs.current >= 20 || (itemSecs.current >= 5 && itemHeard().length > 0))) problemRef.current('skipped')
    if (!solvedRef.current) {
      roundLog.current.items += 1
      roundLog.current.skipped += 1
    }
    engineRef.current?.stopAll()
    advance(false)
  }

  useEffect(() => {
    // Shift on its own reveals the answer; Shift as part of a browser shortcut (⌘⇧R, ⌘⇧T …) doesn't.
    let shiftAlone = false
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return
      if (e.key === 'Shift') {
        shiftAlone = !e.metaKey && !e.ctrlKey && !e.altKey
        return
      }
      shiftAlone = false
      // Browser and system shortcuts (⌘R, Ctrl+R, ⌥…) always go to the browser, never to the app.
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (anyModal) return
      if (e.code === 'Space') {
        e.preventDefault()
        engineRef.current?.coach()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        if (holdRef.current) { if (!e.repeat) holdStart() } else engineRef.current?.listenNow()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && holdRef.current) { holdEnd(); return }
      if (e.key !== 'Shift') return
      if (shiftAlone && subject(learnerRef.current.mode).language && !anyModal) setRevealed(true)
      shiftAlone = false
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('keyup', onKeyUp)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp) }
  }, [anyModal])

  useEffect(() => {
    if (mic.state !== 'listening' || micTipChecked.current || local.get('mic-always-tip') === 'done') return
    micTipChecked.current = true
    void micPermission().then((state) => {
      const safari = /Safari\//.test(navigator.userAgent) && !/Chrome\/|Edg\//.test(navigator.userAgent)
      if (state === 'prompt' || (state === 'unknown' && safari)) setMicTip(alwaysAllowSteps())
    })
  }, [mic.state])

  // ---- view ----------------------------------------------------------------------------------

  const toneClass: Record<Tone, string> = {
    neutral: 'bg-slate-100 border-slate-200 text-slate-800',
    listening: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    success: 'bg-amber-50 border-amber-300 text-amber-900',
    coach: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  }
  const moveOne = (id: string, x: number, y: number) => onChange(moveSticker(learnerRef.current, id, x, y))
  const saveLabel = { saved: '✓ Saved', saving: 'Saving…', offline: 'Offline – will retry', error: 'Not saved' }[saveStatus]

  return (
    <div className="flex min-h-dvh flex-col">
      {wide && <StickerCanvas stickers={learner.stickers} onMove={moveOne} layout={learner.rewards?.wall} />}
      <Confetti pieces={confetti} />
      {progressOpen && <ProgressView learner={learner} onClose={() => setProgressOpen(false)} />}
      {micHelp && <MicHelp reason={micHelp} language={lang?.name} onClose={() => setMicHelp(null)}
        onHoldToTalk={() => { setMicHelp(null); chooseHold(true) }}
        onGranted={() => { setMicHelp(null); log('MIC', 'allowed after help'); setTimeout(() => engineRef.current?.listenNow(), 300) }} />}
      {wallOpen && <StickerWall learner={learner} onChange={onChange} onClose={() => setWallOpen(false)} />}
      {albumOpen && <Album learner={learner} start={albumOpen} onChange={(l) => { learnerRef.current = l; onChange(l) }} onClose={() => setAlbumOpen(null)} />}
      {feedbackOpen && <Feedback page={`practice · ${learner.mode} L${level}`} onClose={() => setFeedbackOpen(false)} />}
      {saveOpen && guest && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="save-title">
          <div className="w-full max-w-md space-y-3 rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h2 id="save-title" className="font-kids text-xl font-bold">Save {learner.display_name}’s stars</h2>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setSaveOpen(false)}>Close</button>
            </div>
            <SaveGuest accountId={guest.accountId} />
            <p className="text-xs text-slate-500">This creates your account. Later, sign in with a link sent to this email, then add Face ID if you like.</p>
          </div>
        </div>
      )}
      {helpOpen && <HelpGuide start={learner.mode} highlight={{ mode: learner.mode, level }} onClose={() => setHelpOpen(false)} />}

      <header className="relative z-30 mx-auto w-full max-w-5xl px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-xl shadow-md sm:h-11 sm:w-11 sm:text-2xl">⭐</div>
            <div className="min-w-0">
              <h1 className="hidden font-kids text-2xl font-bold leading-tight sm:block">Language Stars</h1>
              <button type="button" onClick={leave} title="Switch learner"
                className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-sm font-bold text-indigo-700 hover:bg-indigo-100">
                {avatarFor(learner)} {learner.display_name} <span className="text-indigo-400">▾</span>
              </button>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {guest && (
              <button type="button" onClick={() => setSaveOpen(true)} className="rounded-2xl bg-indigo-600 px-3 py-1.5 text-sm font-bold text-white shadow-md hover:bg-indigo-700" data-testid="guest-save">
                💾 Save<span className="hidden sm:inline"> &amp; create account</span>
              </button>
            )}
            <div className="flex items-center gap-1 rounded-2xl border-2 border-amber-300 bg-white/95 px-2.5 py-1 shadow-sm" title="Lifetime stars">
              <span className="text-base">🌟</span>
              <span className="font-kids text-base font-bold sm:text-lg">{learner.lifetime_stars}</span>
            </div>
            <button type="button" onClick={() => openShop('Pick a sticker for your screen!')} aria-label={`Stickers, ${learner.spendable_stars} stars to spend`}
              className="flex items-center gap-1 rounded-2xl bg-gradient-to-r from-fuchsia-500 to-purple-600 px-2.5 py-1.5 font-kids text-sm font-bold text-white shadow-md hover:from-fuchsia-600 hover:to-purple-700">
              🏪<span className="hidden sm:inline"> Stickers</span> <span className="rounded-full bg-white/25 px-1.5 text-xs">{learner.spendable_stars}⭐</span>
            </button>
            {(guest || onSignOut) && (
              <button type="button" className="chip h-9 w-9 justify-center px-0" aria-label="Sign out" title="Sign out" data-testid="sign-out"
                onClick={() => { noteLeft('Signed out'); if (guest) guest.onSignOut(); else onSignOut?.() }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 3v8" /><path d="M6.3 6.6a8 8 0 1 0 11.4 0" /></svg>
              </button>
            )}
            <div className="relative">
              <button type="button" className="chip h-9 w-9 justify-center px-0 text-base" aria-label="More" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>⋯</button>
              {menuOpen && <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setMenuOpen(false)} />}
              {menuOpen && (
                <div className="absolute right-0 z-50 mt-2 max-h-[80dvh] w-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white text-sm font-semibold shadow-xl" onClick={() => setMenuOpen(false)} data-testid="practice-menu">
                  <p className="px-4 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Home</p>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={leave}>{deviceMode || guest ? '🏠 Home' : '🏠 Home (switch learner)'}</button>
                  {guest && <button type="button" className="block w-full px-4 py-2.5 text-left text-rose-700 hover:bg-rose-50" onClick={() => { noteLeft('Signed out'); guest.onSignOut() }}>🚪 Exit (sign out)</button>}
                  {guest && <button type="button" className="block w-full bg-indigo-50 px-4 py-2.5 text-left text-indigo-900 hover:bg-indigo-100" onClick={() => setSaveOpen(true)}>💾 Save &amp; create account</button>}
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setProgressOpen(true)}>📈 My progress</button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" aria-pressed={holdToTalk} onClick={() => { chooseHold(!holdToTalk); setMenuOpen(false) }}>🗣️ Hold to talk (noisy room): {holdToTalk ? 'on' : 'off'}</button>
                  <p className="border-t border-slate-100 px-4 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Stickers &amp; rewards</p>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setWallOpen(true)}>🖼️ Arrange my stickers</button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setAlbumOpen('stickers')}>📒 My sticker album</button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setAlbumOpen('passport')}>🛂 My passport</button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setAlbumOpen('goals')}>🎯 Quests &amp; badges</button>
                  <p className="border-t border-slate-100 px-4 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Help</p>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setHelpOpen(true)}>❓ How levels work</button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => { setFeedbackOpen(true); setMenuOpen(false) }}>💬 Send feedback or a problem</button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50" onClick={() => setLogOpen(true)}>📊 Speech log</button>
                  <p className="border-t border-slate-100 px-4 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Screen</p>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50"
                    onClick={() => { const dark = document.documentElement.classList.contains('dark'); setThemeChoice(dark ? 'light' : 'dark'); setMenuOpen(false) }}>
                    {typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? '☀️ Light mode' : '🌙 Dark mode'}
                  </button>
                  <button type="button" className="block w-full px-4 py-2.5 text-left hover:bg-slate-50"
                    onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>⛶ Full screen</button>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="mt-1.5 flex items-center gap-2 pl-[3.1rem] sm:pl-[3.4rem]">
          <span className={`text-[11px] font-semibold ${saveStatus === 'saved' ? 'text-emerald-700' : saveStatus === 'saving' ? 'text-slate-500' : 'text-rose-700'}`}>{saveLabel}</span>
        </div>
      </header>

      <main className="pointer-events-none relative z-20 mx-auto [&>*]:pointer-events-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-start gap-4 px-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:justify-center sm:px-6">
        {!recognitionSupported() && (
          <p className="w-full max-w-2xl rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            This browser can’t listen to speech. Use Chrome, Edge or Safari for the microphone. Ask Iris and Next still work.
          </p>
        )}
        <SubjectTabs learner={learner} onSwitch={switchMode} />
        <div className="flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-indigo-100 bg-white/90 p-3 shadow-sm backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2" title="Master every word in a level to move up">
              <span className="rounded-xl bg-indigo-600 px-3 py-1 font-kids text-sm font-bold text-white shadow-sm">Level {level} <span className="font-sans text-xs font-semibold opacity-80">of {top}</span></span>
              <button type="button" onClick={() => setHelpOpen(true)} title="What this level means"
                className="rounded-xl bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-200">
                {stageName(level, learner.mode)} · {gradeFor(level, learner.mode)} <span className="opacity-60">ⓘ</span>
              </button>
              {challenge && <span className="rounded-xl bg-fuchsia-600 px-2.5 py-1 text-xs font-bold text-white">🚀 Challenge: Level {challenge}</span>}
              {!challenge && item?.stretchLevel && <span className="rounded-xl bg-fuchsia-100 px-2.5 py-1 text-xs font-bold text-fuchsia-800">🚀 Bonus: Level {item.stretchLevel}</span>}
              {!challenge && item?.reviewLevel && <span data-testid="review-tag" className="rounded-xl bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">🔁 Remember this one? Level {item.reviewLevel}</span>}
            </div>
            <span className="text-xs font-bold text-indigo-700">Word {Math.min(index + 1, round.length || 1)} of {round.length || 10}</span>
          </div>
          {guest && !challenge && <LevelBar level={level} top={top} onPick={tryLevel} />}
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-indigo-100" aria-label="This round">
            <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-400 transition-all duration-300"
              style={{ width: `${Math.round(((index + 1) / (round.length || 10)) * 100)}%` }} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
            {level < top && !challenge && (() => {
              const p = levelProgress(learner)
              const toGo = Math.max(0, p.needed - p.done)
              return <span className="font-bold text-indigo-700">🎯 {toGo === 0 ? `Level ${level + 1} next!` : `${toGo} more ${toGo === 1 ? 'word' : 'words'} to Level ${level + 1}`}</span>
            })()}
            <span className="ml-auto">Road to {top}</span>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 sm:w-40">
              <div className="h-full rounded-full bg-amber-400" style={{ width: `${(level / top) * 100}%` }} />
            </div>
            <span>{Math.round((level / top) * 100)}%</span>
            {comboShown >= 2 && (
              <span key={comboShown} className={`celebrate-pop rounded-full px-2 py-0.5 text-xs font-black ${comboShown >= COMBO_DOUBLE ? 'bg-gradient-to-r from-amber-400 to-fuchsia-500 text-white' : 'bg-orange-100 text-orange-700'}`}
                aria-label={`${comboShown} in a row${comboShown >= COMBO_DOUBLE ? ', double stars' : ''}`}>
                {comboShown >= COMBO_DOUBLE ? '⚡' : '🔥'} {comboShown} in a row{comboShown >= COMBO_DOUBLE ? ' · 2× ⭐' : ''}
              </span>
            )}
          </div>
        </div>

        <section className={`relative flex w-full max-w-2xl flex-col items-center justify-center rounded-3xl border-4 bg-white/95 p-6 text-center shadow-xl backdrop-blur-md transition-all duration-300 sm:p-8 ${success ? 'border-emerald-400' : 'border-indigo-100'}`}>
          {item && reading && <ReadyGate state={holdOn ? 'off' : gate}><ReadingWord item={item} tileKey={`${learner.id}-${index}-${item.key}`} step={readStep} soundAt={soundAt} success={success}
            onSoundOut={() => engineRef.current?.coach()} /></ReadyGate>}

          {item?.spell && spellingMode && (
            <SpellingCard item={item} revealed={revealed} spelled={spelled} spellMiss={spellMiss} success={success} beeInfo={beeInfo}
              typing={typing} setTyping={setTyping} askBee={askBee} misheard={misheard} submitTyped={submitTyped}
              keyboardActive={!anyModal} onStartOver={() => engineRef.current?.retryWord()} onTypeInstead={() => { engineRef.current?.startTyping(); setTyping('') }} />
          )}

          {item?.spanish && spanish && <ReadyGate state={holdOn ? 'off' : gate}><SpanishCard language={lang?.name ?? 'Spanish'} spanish={item.spanish} revealed={revealed} onReveal={() => setRevealed(true)} soundHint={soundHint} /></ReadyGate>}

          {/* The example sentence sits right under the word. */}
          {item?.spanish && spanish && phraseShown && item.spanish.phraseEs && !quiz && <PhraseCard phrase={item.spanish.phraseEs} meaning={item.spanish.phraseEn} />}

          {quiz && <QuizCard quiz={quiz} onAnswer={answerQuiz} />}

          <div className={`mx-auto mt-2 grid w-full max-w-lg grid-cols-2 gap-2.5 sm:gap-3 ${quiz ? 'hidden' : ''}`}>
            {micTip && (
              <div className="col-span-2 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950" role="status" data-testid="mic-always-tip">
                <div className="font-bold">🎤 Stop the “allow microphone?” question</div>
                <p className="text-xs">To have {micTip.where} remember it:</p>
                <ol className="mt-1 list-decimal pl-5 text-xs">{micTip.steps.map((x) => <li key={x}>{x}</li>)}</ol>
                <div className="mt-1.5 flex gap-3 text-xs font-bold">
                  <button type="button" className="text-sky-800 underline" onClick={() => { setMicTip(null); local.set('mic-always-tip', 'done') }}>Done, don’t show again</button>
                  <button type="button" className="text-slate-500 underline" onClick={() => setMicTip(null)}>Later</button>
                </div>
              </div>
            )}
            {noisyOffer && !holdOn && (
              <div className="col-span-2 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="status">
                <span className="flex-1">🗣️ Other people are talking nearby. Want Iris to listen only while you hold the button?</span>
                <button type="button" className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white" onClick={() => chooseHold(true)}>Turn on Hold to talk</button>
                <button type="button" className="text-xs font-bold text-amber-800 underline" onClick={() => setMicHelp('noisy')}>More tips</button>
                <button type="button" className="text-xs font-bold text-amber-800 underline" onClick={() => { setNoisyOffer(false); local.set('hold-to-talk-offer', 'no') }}>No thanks</button>
              </div>
            )}
            {/* One box for the microphone: what to do (and what Iris heard), then the button. */}
            <div className={`col-span-2 rounded-2xl border p-2.5 transition-colors ${toneClass[feedback.tone]}`} data-testid="mic-panel">
            <div role="status" aria-live="polite" className="px-2 pt-1 pb-3">
              {listenLoad && !quiz ? (
                <div data-testid="listener-loading">
                  <div className="font-kids text-lg font-bold sm:text-xl">{listenLoad.saved ? '🎧' : '📥'} Getting Iris ready to hear {listenLoad.name}…</div>
                  <div className="mt-0.5 text-xs opacity-80 sm:text-sm">
                    {listenLoad.saved
                      ? 'Opening it on this device. Just a moment.'
                      : `First time only: about ${listenLoad.total} MB${listenLoad.mb >= 1 ? ` (${Math.min(Math.round(listenLoad.mb), listenLoad.total)} MB so far)` : ''}. It stays on this device, and your voice never leaves it.`}
                  </div>
                </div>
              ) : gate === 'waiting' && !holdOn && (reading || spanish) && feedback.tone === 'listening' ? (
                // The word stays hidden here too until Iris is listening.
                <>
                  <div className="font-kids text-lg font-bold sm:text-xl">🎤 Get ready…</div>
                  <div className="mt-0.5 text-xs opacity-80 sm:text-sm">The word appears as soon as Iris is listening.</div>
                </>
              ) : (
                <>
                  <div className="font-kids text-lg font-bold sm:text-xl">{feedback.title}</div>
                  <div className="mt-0.5 text-xs opacity-80 sm:text-sm">{feedback.sub}</div>
                </>
              )}
            </div>
            {holdOn ? (
              <button type="button" aria-pressed={holding} data-testid="hold-to-talk"
                onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); holdStart() }}
                onPointerUp={holdEnd} onPointerCancel={holdEnd} onContextMenu={(e) => e.preventDefault()}
                className={`flex w-full touch-none select-none items-center justify-center gap-2 rounded-2xl px-6 py-5 font-kids text-lg font-bold text-white shadow-lg transition ${holding ? 'scale-[0.98] bg-rose-600 animate-pulse-ring' : 'bg-gradient-to-r from-emerald-500 to-teal-600'}`}>
                <span className={`h-3 w-3 rounded-full ${holding ? 'animate-ping bg-white' : 'bg-white/90'}`} />
                <span>{holding ? 'Listening… let go when done' : '🎤 Hold to talk'}</span>
                <span className="hidden rounded-full bg-black/15 px-2 py-0.5 font-sans text-xs [@media(pointer:fine)]:inline">hold {isMac ? 'Return' : 'Enter'}</span>
              </button>
            ) : null}
            {holdOn && !holding && (
              <button type="button" data-testid="back-to-listening" onClick={() => chooseHold(false)}
                className="mt-2 w-full rounded-xl border border-emerald-300 bg-white/70 px-4 py-2 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50 active:scale-95">
                🎧 Back to listening (no holding)
              </button>
            )}
            {holdOn ? null : (
            <button type="button" onClick={async () => { if (micHelp === null && (await micBlocked())) setMicHelp('blocked'); else engineRef.current?.listenNow() }}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 px-6 py-4 font-kids text-lg font-bold text-white shadow-lg transition hover:from-emerald-600 hover:to-teal-700 active:scale-95 ${mic.state === 'listening' ? 'animate-pulse-ring' : ''}`}>
              <span className={`h-3 w-3 rounded-full ${mic.state === 'listening' ? 'animate-ping bg-emerald-200' : mic.state === 'warming' ? 'bg-amber-200' : 'bg-white/90'}`} />
              <span>{mic.label === 'Listen Now' ? '🎤 Listen' : mic.label}</span>
              <span className="hidden rounded-full bg-black/15 px-2 py-0.5 font-sans text-xs [@media(pointer:fine)]:inline">{isMac ? 'Return' : 'Enter'}</span>
            </button>
            )}
            </div>
            <button type="button" onClick={() => engineRef.current?.coach()}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-blue-600 px-4 py-3.5 font-kids text-base font-bold text-white shadow-md transition hover:from-indigo-600 hover:to-blue-700 active:scale-95 sm:text-lg">
              {lang && asks === 1 ? '🐢 Slower, please' : lang && asks >= 2 ? '🧩 Piece by piece' : '💬 Ask Iris'} <span className="hidden rounded-full bg-black/15 px-2 py-0.5 font-sans text-xs [@media(pointer:fine)]:inline">Space</span>
            </button>
            <button type="button" onClick={skip} className="rounded-2xl bg-slate-100 px-4 py-3.5 font-kids text-base font-bold text-slate-700 transition hover:bg-slate-200 active:scale-95 sm:text-lg">Next ➡️</button>
            {selfCheck && (
              <div className="col-span-2 flex flex-wrap items-center gap-2 rounded-2xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-950" role="status">
                <span className="flex-1">This browser hears {lang?.name ?? 'this language'} through English, so it can miss it. Said it the way Iris does?</span>
                <button type="button" className="rounded-xl bg-violet-600 px-3 py-2 text-sm font-bold text-white" onClick={() => engineRef.current?.selfCheck()}>🗣️ I said it</button>
              </div>
            )}
          </div>
        </section>

        {!wide && learner.stickers.length > 0 && (
          <a href="#sticker-board" className="text-xs font-bold text-fuchsia-700 underline-offset-2 hover:underline">
            👇 Scroll down to see your {learner.stickers.length} sticker{learner.stickers.length === 1 ? '' : 's'}
          </a>
        )}
      </main>

      {!wide && <StickerBoard name={learner.display_name} stickers={learner.stickers} onMove={moveOne} onShop={() => openShop('Pick a sticker for your board!')} scene={sceneOf(learner)} layout={learner.rewards?.wall} />}

      {roundDone && celebration && !shop && (
        <RoundCelebration
          c={celebration}
          name={learner.display_name}
          mode={learner.mode}
          balance={learner.spendable_stars}
          lifetime={learner.lifetime_stars}
          progress={levelProgress(learner)}
          onAlbum={(tab) => setAlbumOpen(tab)}
          onShop={() => setShop(`Spend your ${learner.spendable_stars} ⭐ in the Sticker Shop!`)}
          onNext={() => {
            const next = celebrateNext.current
            celebrateNext.current = null
            setRoundDone(false)
            setCelebration(null)
            if (next) next()
            else startRound({ autoBegin: true })
          }}
          onExit={onExit}
          exitLabel={deviceMode ? '🏠 Home' : '🚪 Switch learner'}
        />
      )}

      {shop && <StickerShop learner={learner} reason={shop} onChange={(l) => { learnerRef.current = l; onChange(l) }} onClose={closeShop} onSignOut={onExit} />}

      {logOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setLogOpen(false) }}>
          <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-kids text-lg font-bold">📊 Speech & session log</h3>
              <div className="flex gap-2">
                <button type="button" className="rounded-xl bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700" onClick={() => navigator.clipboard?.writeText(logLines.join('\n')).catch(() => {})}>Copy</button>
                <button type="button" className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700" onClick={() => setLogOpen(false)}>Close</button>
              </div>
            </div>
            <pre className="h-64 w-full overflow-y-auto whitespace-pre-wrap rounded-2xl bg-slate-900 p-3 font-mono text-xs text-emerald-300">{logLines.join('\n') || 'Nothing yet.'}</pre>
            <p className="mt-2 text-[11px] text-slate-500">This log stays on this device and clears when you leave the page.</p>
          </div>
        </div>
      )}
    </div>
  )
}
