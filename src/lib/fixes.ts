import type { ProblemReport } from './problems'

/**
 * Known fixes, so the admin's problem list only shows what still needs work. When the app running
 * the admin page is at (or past) a fix's version, open reports it covers, sent from an older app
 * version, are marked fixed automatically. A report from the fixed version or later stays open:
 * that means the fix didn't cover it. `version: null` means it isn't an app bug (a device setting).
 * Add an entry here with each release that fixes reported problems.
 */
export interface KnownFix {
  id: string
  version: string | null
  title: string
  match: (p: Pick<ProblemReport, 'kind' | 'mode' | 'item' | 'detail' | 'log' | 'device'>) => boolean
}

const SPEECHLESS = new Set(['tagalog', 'farsi']) // languages some browsers can't listen in
const struggle = (k: string) => k === 'skipped' || k === 'stuck' || k === 'gave_up'
const text = (p: Pick<ProblemReport, 'detail' | 'log'>) => `${p.detail ?? ''}\n${p.log ?? ''}`

export const KNOWN_FIXES: KnownFix[] = [
  {
    id: 'mic-permission', version: null,
    title: 'Microphone permission was off on that device (not an app bug; the app shows how to turn it on)',
    match: (p) => p.kind === 'mic' && /(?<!service-)not-allowed/.test(text(p)) && !/service-not-allowed/.test(text(p)),
  },
  {
    id: 'dictation-off', version: null,
    title: 'Dictation / Siri was off on that device (not an app bug; the app shows how to turn it on)',
    match: (p) => p.kind === 'mic' && /service-not-allowed/.test(text(p)) && !SPEECHLESS.has(p.mode ?? ''),
  },
  {
    id: 'script-error', version: null,
    title: '“Script error.” with no details comes from another site’s script (an extension or translator), not the app; these aren’t reported any more',
    match: (p) => p.kind === 'error' && /^Script error\.?(\s|$)/.test((p.detail ?? '').trim()) && !/\.(js|ts)x?:\d+/.test(p.detail ?? ''),
  },
  {
    id: 'mic-needs-tap', version: null,
    title: 'The phone needed a tap to start the microphone (normal on iPhone; the app shows “Tap 🎤”)',
    match: (p) => p.kind === 'mic' && /MIC_NO_START/.test(text(p)) && !/MIC_ERR/.test(text(p)),
  },
  {
    id: 'portuguese-matching', version: '1.8.1',
    title: 'Portuguese answers matched more fairly (1.8.1 bug round)',
    match: (p) => p.mode === 'portuguese' && struggle(p.kind),
  },
  {
    id: 'safari-language', version: '1.12.0',
    title: 'Safari can’t listen in Tagalog or Farsi: the app now listens in English instead of “microphone off”',
    match: (p) => SPEECHLESS.has(p.mode ?? '') && /Safari/.test(p.device ?? '') && !/MIC_LANG/.test(text(p)) && (p.kind === 'mic' || struggle(p.kind)),
  },
  {
    id: 'reading-short-phrase', version: '1.12.0',
    title: 'Reading: near-sounding short words inside a phrase now count (“can van” for “tan van”)',
    match: (p) => p.mode === 'reading' && struggle(p.kind) && /^[a-z]{2,3}( [a-z]{2,3})+$/i.test((p.item ?? '').replace(/\s*\(.*\)$/, '')),
  },
  {
    id: 'chrome-language', version: '1.13.0',
    title: 'Chrome “language not supported” or no words back: the app now switches to English listening',
    match: (p) => SPEECHLESS.has(p.mode ?? '') && /language-not-supported/.test(text(p)),
  },
  {
    id: 'english-letters-dropped-sound', version: '1.13.1',
    title: 'English listening for Tagalog/Farsi forgives a dropped first sound (“Since Yana” = pasensya na)',
    match: (p) => SPEECHLESS.has(p.mode ?? '') && /MIC_LANG/.test(text(p)) && struggle(p.kind),
  },
  {
    id: 'english-letters-spans', version: '1.14.2',
    title: 'English listening for Tagalog/Farsi: stray words, English “r”, 0 for o (“put alarm” = paalam, “Poinciana” = pasensya na, “00” = oo)',
    match: (p) => SPEECHLESS.has(p.mode ?? '') && (/Safari/.test(p.device ?? '') || /MIC_LANG/.test(text(p))) && struggle(p.kind),
  },
  {
    id: 'audio-capture', version: '1.15.3',
    title: 'Microphone busy (“audio-capture”, often in the iPhone Home Screen app): the app stops retrying and says what to do',
    match: (p) => p.kind === 'mic' && /audio-capture/.test(text(p)),
  },
  {
    id: 'english-letters-self-check', version: '1.15.3',
    title: 'Tagalog/Farsi in Safari: word-by-word sound matching (“my god dang … Gabby” = magandang gabi) and an “I said it” button after 3 close tries',
    match: (p) => SPEECHLESS.has(p.mode ?? '') && (/Safari/.test(p.device ?? '') || /MIC_LANG/.test(text(p))) && struggle(p.kind),
  },
  {
    id: 'silent-recognizer', version: '1.15.6',
    title: 'iPhone Home Screen app: microphone on but no words come back. After 12 s the app starts a fresh recognizer (and moves Tagalog from Philippine to US English), then shows help with Hold to talk',
    match: (p) => /iPhone|iPad/.test(p.device ?? '') && (struggle(p.kind) || (p.kind === 'mic' && /audio-capture/.test(text(p)))) && /MIC_AUDIO/.test(text(p)) && !/HEARD/.test(text(p).replace(/^Target.*$/m, '')),
  },
  {
    id: 'english-letters-refresh', version: '1.15.6',
    title: 'Tagalog/Farsi through English: a stuck recognizer is restarted after 12 s with no words, and help (Hold to talk, “I said it”) shows sooner',
    match: (p) => SPEECHLESS.has(p.mode ?? '') && (/Safari/.test(p.device ?? '') || /MIC_LANG/.test(text(p))) && struggle(p.kind),
  },
  {
    id: 'six-letter-vowel-slip', version: '1.15.6',
    title: 'Reading: 6-letter words the phone writes with another vowel now count (“proxies” for praxis)',
    match: (p) => p.mode === 'reading' && struggle(p.kind) && /^[a-z]{6}$/i.test((p.item ?? '').trim()),
  },
  {
    id: 'moonshine-invalid-argument', version: '1.16.2',
    title: 'On-device listening couldn’t open the language models ("Invalid argument") and is off until Moonshine’s web library catches up',
    match: (p) => /LISTEN_LOCAL — (?:failed, using the browser's listening: Error: Invalid argument|loading (?:tl|es|ja|zh|ko)\b)/.test(p.log ?? ''),
  },
  {
    id: 'whisper-answer-check', version: '1.18.0',
    title: 'On-device listening heard the learner but it didn’t count: the recording is now checked against the answer itself when Whisper spells it differently (and Iris’s own voice can’t pass it, 1.17.3)',
    match: (p) => /LISTEN_LOCAL/.test(text(p)) && /HEARD/.test(text(p)) && struggle(p.kind),
  },
  {
    id: 'languages-removed', version: '1.16.0',
    title: 'French, Portuguese and Farsi were taken out (no on-device listening for them), so their reports are closed',
    match: (p) => ['french', 'portuguese', 'farsi'].includes(p.mode ?? ''),
  },
]

/** "1.9.0 (build 63 · …)" → [1, 9, 0]; missing → [0, 0, 0]. */
export function versionParts(v: string | null | undefined): number[] {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(v ?? '')
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0]
}

export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const x = versionParts(a)
  const y = versionParts(b)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

export type FixStatus =
  | { state: 'fixed'; fix: KnownFix } // covered by an update that's live (or not an app bug)
  | { state: 'waiting'; fix: KnownFix } // fixed in a version that isn't live yet
  | null // still needs work

/** Whether a report is already dealt with by a known fix, given the app version that's live now. */
export function fixStatus(p: Pick<ProblemReport, 'kind' | 'mode' | 'item' | 'detail' | 'log' | 'device' | 'app_version'>, running: string): FixStatus {
  for (const fix of KNOWN_FIXES) {
    if (!fix.match(p)) continue
    if (fix.version === null) return { state: 'fixed', fix }
    // Sent from the fixed version or later: the fix didn't cover it, so it still needs work.
    if (compareVersions(p.app_version, fix.version) >= 0) continue
    return compareVersions(running, fix.version) >= 0 ? { state: 'fixed', fix } : { state: 'waiting', fix }
  }
  return null
}
