# Changelog

Versions follow major.minor.patch. The version shown in the app comes from `package.json`.

## 1.21.0 — 2026-12-06
No database update.
- **Reading card** (`ReadingWord.tsx` → `WordCard`): a single Reading word (levels 1–15) shows on its own
  in a card like the language card, with no chunk tiles, rhymes or claps up front (research: avoid
  cueing from anything but the letters). A "Sound it out" button starts help.
- **Sound boxes** (`src/lib/soundBoxes.ts`, `soundPlan`): one box per sound (letter teams `sh ch th ck ng
  qu igh ee ea ai ay oa ou ow ar or er ir ur air ear …` kept together; vowel-consonant-e and other final
  e silent and faded; open short words long: go/he/hi/my), clap parts for multi-syllable words (from
  `phonics.syllables`, said via the new `syllableSay`), and "heart words" (of, to, said …) kept whole.
  `say` is a speech-friendly spelling of each sound (mmm, sss, ah, buh). Overrides for bear, heart,
  bread, is/his/has/as, cloud, house, long/song, wind, milk.
- **Three-step help** (`practiceEngine.readingHelp`; hooks `readHelp(step)`, `soundAt(i | -1 | null)`):
  each Ask Iris (or the automatic coach after silence) goes one step further: 1) boxes shown, child
  sounds it out; 2) Iris says each sound slowly as its box lights, then asks what word it is; 3) the
  blend sweep and the word, then the usual retry and give-up. Heart words and the brisk pace go straight
  to step 3. Each step is logged as `HELP step N: word`. Phrases and sentences are unchanged.
- **Meaning after success** (`src/lib/readingMeanings.ts`): a picture and a short sentence for every
  word in levels 1–15, shown only after the word is read; the next word waits 1.7 s (0.9 s brisk) so it
  can be seen.
- Tests: `v121.test.ts` (boxes for every level 1–15 word, a sentence containing each word); e2e for the
  card steps. Round e2e tests: the "Say" prompt lookup now has a 1 s timeout (no prompt shows while the
  picture is up).

## 1.20.6 — 2026-12-06
No database update.
- Reading, broader acceptance for very small words (`isWordMatch` → `smallWordNear`): a one-syllable
  target of 2–5 letters now also matches a heard word that is one letter off (2–3 letter targets,
  e.g. am/an, it/at, we/me, is/us) or has the same rhyme (`rime`: vowel + ending, with m/n/ng, c/k/ck,
  s/z treated alike and a silent e dropped: wing/swim/sing, it/bit, lock/clock). Heard words must be one
  syllable and at most 2 letters longer. Checked against every alternative the recognizer sends.
  From the 1.20.5 report: "wing" was heard as "Sw", "Swim" and "Me".

## 1.20.5 — 2026-12-06
No database update.
- **Short words + other voices → Hold to talk at once** (`shortWordLevel`, `otherVoices`,
  `switchToHold` in `practiceEngine.ts`): levels 1–10 (`SHORT_WORD_MAX_LEVEL`; the item's own level for
  review/bonus words, passed to `load()`), a single word of ≤ 2 letters or one syllable (`syllables`: a
  vowel-group count with silent-e/-ed/-es; scripts without Latin letters: ≤ 2 characters), and a final
  transcript of 2+ words that doesn't contain the word. Then Hold to talk for this word, the status
  says "Background voices detected…", Iris says "I'm hearing other voices nearby. Hold the microphone
  button while you say it, so I only hear you.", logged as BACKGROUND. Not in Spelling.
- The next word goes back to listening; after 3 words in a row switched this way, Hold to talk stays on
  (`bgRun`) until "Back to listening". The 3-missed-tries switch shares `switchToHold`.

## 1.20.4 — 2026-12-06
No database update.
- Practice header: a sign-out (power) button next to ⋯ for everyone except linked learner devices
  (guests get the "exit without saving?" question first).
- Reports from 1.20.3 (Mac · Chrome, Reading): words do come back through the filtered microphone
  (the background: "Moments going to ask", "Back to each other"), so 1.20.3's switch to the plain
  microphone was a false lead; after it the plain microphone heard nothing either. The switch now
  lasts only for the visit, and the remembered setting is cleared. What's left is background speech
  being picked up instead of a quiet learner's single word: a transcript 3+ words longer than the
  target now counts as background talk (was 5+), so Hold to talk is offered after two of those.

## 1.20.3 — 2026-12-06
No database update (but run 024: without it, "Guest left" reports arrive as APP ERROR).
- From the reports of Dec 6 (Mac · Chrome, Reading, 1.19.1–1.20.2): every log shows MIC_STARTED and
  MIC_AUDIO and never a single HEARD, while Iris restarted listening every 7–10 s. The recognizer was
  getting sound in but sending no words back, and the 12 s no-words check never ran out because each
  restart reset it.
  - The no-words timer now runs across listening sessions (armed once, cleared only by a result).
  - When it runs out while listening through the noise-filtered microphone track
    (`recognition.start(track)`), the filtered track is dropped, the plain microphone is used, and the
    device remembers it (`language-stars.mic-filter-off`). Otherwise as before: a fresh recognizer, then
    microphone help the second time.
  - The filtered track is switched on (`enabled = true`) before every start, so a pop-up that muted it
    can't leave the recognizer fed with silence.
- "Guest left" is sent once per round (window switches on a computer hid the page again and again).

## 1.20.2 — 2026-12-06
No database update.
- Regression from 1.19.2: `speakSegments` gave up on a line that hadn't started after 2.5 s. Chrome's
  online voices are often still loading ("pending") that long for the first line of a visit (the
  hello), so listening began, then Iris started talking, which turns the microphone off (1.17.3) and
  covers the word, then back on after her: the first word flashed twice and the microphone seemed
  slow or deaf. Now a line that is `pending` is waited for (up to 8 s), and a line given up on is
  cancelled so it can't start late over listening. A browser that blocks speech outright (nothing
  speaking or pending) still moves on after 2.5 s.
- Pronunciation (`sayItRight`, spoken English only): "reading" → "reeding" (some voices say the town,
  "Redding"), "Let's read" / a sentence starting "Read the…" → "reed". Past tense ("You read it") is
  left alone.
- Hold to talk: in the ⋯ menu's Home section (after My progress). With on-device listening
  (languages), the microphone is kept open but muted between holds (`readyForHold`), so a press
  unmutes it at once (`LocalRecognition.hold()`) instead of opening the microphone first (0.5 s+).
  While held, the speech finder focuses on the closest voice: once the learner has spoken, sound
  under 30% of their loudest isn't counted as talking (`SpeechFinder.focus`). Iris finishing a line
  no longer unmutes the ready microphone. Reading and Spelling (the browser's listening) start on
  the press as before, with the browser's noise filter.

## 1.20.1 — 2026-12-06
No database update.
- ⋯ menu: a **Home** section first (🏠 Home, then for guests 🚪 Exit (sign out) and 💾 Save & create
  account, then 📈 My progress); Practice is Hold to talk; ❓ How levels work moved to Help. The
  separate leave block at the bottom is gone. Non-guests see "🏠 Home (switch learner)".

## 1.20.0 — 2026-12-06
**Database update 024** (`supabase/migrations/024_guest_insights.sql`).
- Guests, in practice: a **level bar** (`LevelBar`: − / slider / +; letting go starts a round at that
  level via `withSubjectLevel`), a **💾 Save & create account** button in the header (opens `SaveGuest`,
  shared with the safety card), and **🏠 Home / 🚪 Exit (sign out)** at the end of the ⋯ menu. Exit
  asks first, since an unsaved guest's stars can't come back. Who's learning? shows "🚪 Exit".
- ⋯ menu reordered by how often it's used, with headings: (guest) Save · Practice (Hold to talk,
  My progress, How levels work) · Stickers & rewards · Help (feedback or a problem, Speech log) ·
  Screen (dark mode, full screen) · Switch learner / Home / Exit.
- **Guest left** reports (kind `left`, update 024): a guest who goes home, exits, or leaves the app
  mid-round sends a report with where they stopped ("Went home at word 3 of 10 · 2 said this round")
  and the round's log. Guests' reports already went through `report_problem`; Admin › Problems now
  marks them **Guest** / **Guest · saved**.
- **Admin › 🧭 Guests** (`admin_guests`): a funnel (started → said a word → finished a round → came
  back → saved) and each guest, newest first: where they stopped, stars, rounds, minutes, reports,
  device. No names or emails.
- Tests: funnel and stop summary; the guest browser test covers the level bar, Save, the menu order
  and the "left" report; the admin test covers Guests.

## 1.19.2 — 2026-12-06
No database update.
- Guest start, microphone never listening: the first round begins a few seconds after the Start tap
  (sign-in, Terms, learner), too late for browsers that only allow speech right after a tap (Safari).
  `speechSynthesis.speak` then did nothing and fired no events, so the welcome never "ended" and
  listening (which waits for Iris) never began. Fixes: `unlockSpeech()` speaks a silent line inside the
  Start tap, and `speakSegments` now moves on from a line that hasn't started after 2.5 s (and isn't
  speaking), or that runs far past its length (`speechLimitMs`: 4 s + 120 ms a character).
- Unit test for the silent-voice fallback.

## 1.19.1 — 2026-12-06
No database update.
- `TryNow` is one field and one button: the learner's first name, then Start (Reading, 5–6, kind child;
  change on the card). The Terms tick became a line under the button ("By starting, you confirm you're
  18 or older and this learner's parent or guardian, and agree to…"), recorded with `accept_terms`
  as before. "Have an account? Sign in" at the bottom.
- Sign in: subtitle "Sign in"; passkey, or email + password; one row with "Email me a link instead" and
  "Forgot password?"; "New here? Start without an account"; Create account, link a learner's device and
  Install under a closed **More options**.
- Tests updated for the new screens (one field, no checkbox, More options).

## 1.19.0 — 2026-12-06
**Database update 023** (`supabase/migrations/023_guests_review_and_emails.sql`). Redeploy the
`inactivity-notices` function (now two files) for the tips and guest clean-up.
- **Try it now (guests).** New devices open on `TryNow`: first name, subject, age, one tick (18+,
  guardian, Terms) → `signInAnonymously({ data: { guest: true } })`; the app accepts the Terms
  (`pendingTerms` with email `guest`), makes the learner after the first list load and opens practice.
  Devices that signed in before (`language-stars.returning`) open on Sign in. Guests: one learner
  (trigger), no idle sign-out, no Account or Import, a warning before signing out.
  Database: `is_guest_session()` (anonymous + `user_metadata.guest` + not a linked device),
  `is_device_session()`; learner policies now block linked devices instead of every anonymous sign-in;
  `accept_terms` allows guests; `my_account_status` returns `guest`, `kids_locked`, `next_step_emails`;
  `cleanup_guests()` removes unsaved guests after 30 days.
- **Saving a guest:** `auth.updateUser({ email })` on the anonymous user (same id, nothing copied);
  Sign in gains **Email me a sign-in link** (`signInWithOtp`, `shouldCreateUser: false`).
- **Safety checklist** (`SafetyCard`, for accounts that started as guests): tried a round, saved with
  email, Face ID / passkey, backup code app, lock kids' profiles. Remind me later = 3 days.
- **Kids' lock.** `is_strong_session()` now means "two-step, or kids not locked" (new
  `account_settings.kids_locked`); the old meaning is `is_two_step_session()`, still required by
  `is_admin`, `create_pairing_code` and `delete_my_account`. Every account that existed before 023 is
  set to locked once, so nothing changes for them. `set_kids_locked` needs a two-step sign-in both ways.
  Account › Kids' profiles and emails has the switch.
- **Reading review** (`src/lib/review.ts`, `learners.review`): a word learned without help comes
  back after 1, 3, 7, 14, 30 days, then every 60; missed or helped = back the same day. Up to 2 due
  words from lower levels take spots 4 and 8 of a round (tag "Remember this one? Level N"); they earn
  a star but don't count for or against the level, like bonus words. Learners from before get their
  last 5 passed levels' words once, spread over a week (`seedReview`). Max 900 words remembered.
- **Admin › Accounts › ✉️ Email** (`admin_send_email`): templates, preview, send, history per account;
  replies go to the admin; 30 an hour. Sent through `private.send_family_email` (pg_net + the Resend
  key in Email alerts) and kept in `sent_emails` with Resend's answer.
- **Next-step tips** (`next_step_due`, `send_next_step`, `nextSteps.ts`): welcome, round 2 (one round,
  a day ago), safety (day 3, two-step or lock missing), 1–3 words from the next Reading level (no
  practice for 2 days), add a learner (day 7, one learner, 3+ rounds), come back (14–45 days). One per
  step, at most one every 2 days, accounts made after 023 only, unsubscribe link in each
  (`?unsubscribe=<token>`) and in Account. Admin › 📬 Emails shows counts and the last 30 days.
- Tests: review schedule and rounds, safety steps, email wording; browser tests for Try it now,
  the sign-in link, review words, admin email, unsubscribe + Account switches.

## 1.18.0 — 2026-12-05
No database update.
- **On-device listening checks the answer itself.** When Whisper's transcription doesn't match, the
  same recording is scored against the item's answers (the target and accepted variants, never the
  English prompt; up to 2), up to 5 of the level's other words that look most like what was heard
  (`closeness`: edit distance on normalized text), and Whisper's own transcription. A score is the
  average log-probability per token of the text, teacher-forced after Whisper's usual start
  (`<|startoftranscript|><|lang|><|transcribe|><|notimestamps|>` … `<|endoftext|>`), using the
  encoder output kept from the transcription (`whisperWorker.ts` keeps the last 3), so only the
  decoder runs again, 4 texts per batch.
- **When it counts** (`fitsAnswer`, `VERIFY = { free: 2.0, rival: 0.5, floor: -3.5 }`): the answer
  scores within 2.0 of the transcription, at least 0.5 above every other word of the level, and
  above −3.5. Calibrated on 25 recorded single Tagalog words (adult speakers): the word said beat
  the level's other words 25/25 and was within 2.0 of the transcription 23/25; a word not said was
  always 3.2 or more below it. English check (jfk.wav): right text −0.25, near misses −2.7 to −3.3,
  wrong text −3 to −6. A batch of 8 texts took about 1.6 s single-threaded on a Mac. Each check is
  logged in problem reports as `VERIFY yes/no: answer …, other words …, heard "…" … (ms, language)`
  so the thresholds can be tuned from real use.
- The worker now transcribes with the encoder session and `generate({ encoder_outputs })` so the
  encoding can be kept; if that ever fails (a library change), it falls back to the pipeline and the
  phrase isn't checked (`scorable: false`). Worker jobs run one at a time.
- **"Checking what you said…" never sticks.** The engine knows whether it's still on screen and puts
  the prompt back when a result is dropped (Iris talking, the echo guard, empty text), a check is
  discarded (the word changed, paused), or a phrase from a stopped session comes back
  (`LocalRecognition.end()` now resets the pending count). Nothing else on screen is replaced.
- A right answer confirmed by the check still counts if Iris started helping meanwhile (as coached,
  like any answer after Ask Iris); a failed check while she talks isn't counted as a miss.
- Hold to talk: a miss after letting go says "Hold 🎤 and try again" instead of "still listening".
- Known fixes: `whisper-answer-check` (1.18.0) covers reports where on-device listening heard words
  that didn't count.
- Tests: `fitsAnswer`, `answersFor`, `closeness`, the stopped-session checking state; browser tests
  for a misspelled right answer counting and a wrong word not, with normal listening and with Hold
  to talk. A reading-mode Hold to talk test's background sentence no longer ends with a word-list
  word (it could solve the first word by chance).

## 1.17.3 — 2026-12-05
No database update.
- **Iris's voice isn't the learner's answer.** On computers the microphone stayed open while Iris
  talked; her voice from the speakers (which echo cancellation doesn't reliably remove for the
  system's speech voice) could be written down and pass the item, confirmed in a browser test. Now
  `say()` mutes on-device listening (`LocalRecognition.mute()`: microphone sound ignored, the phrase
  in progress dropped, plus a 0.5 s tail after she stops) and aborts the browser's recognizer on
  computers (iPhone/iPad already stopped it). The deliberate "aborted" isn't logged as a microphone
  error.
- **"Checking what you said…"** while Whisper writes a phrase down (`onchecking`), so learners don't
  repeat themselves; back to the usual prompt if it came to nothing.
- **Chinese/Japanese/Korean matching**: Traditional characters are converted to Simplified before
  comparing (`languages/hanzi.ts`: every Traditional form of the course's 406 characters, 183
  entries, generated from OpenCC's tables via opencc-js; regenerate with a script that maps each
  CJK code point through opencc-js `tw/hk/t/twp → cn` and keeps those landing on a course
  character). Fillers at either end (嗯, えっと, 음 …) and repeats ("はいはい") are tried away, even for
  one- and two-character answers. Measured over all 300 items each: Traditional 48% → 100%; filler
  or repeat 30–53% → 100%; wrong-word rejection unchanged.
- **The English prompt isn't an answer** (`isEnglishPrompt`): 20 Tagalog variants that are just the
  English prompt ("sorry", "hello", "excuse me po", "you're welcome", "airport" …) no longer count,
  unless the Tagalog word sounds like the English one (taksi, tiket, kompyuter, sero, dyaket,
  restawran keep theirs).
- The sign-in page counts the languages ("five languages") instead of saying "eight".

## 1.17.2 — 2026-12-03
No database update.
- `VersionTag` (`v1.17.2`, full build in its title) on the sign-in page footer and under "Who's
  learning?".

## 1.17.1 — 2026-12-03
No database update.
- **Hold to talk with on-device listening**: letting go stopped listening after 1.2 s, before Whisper
  (about 1.4 s on iPhone) had written the words down, so every held answer was dropped. Now
  `holdEnd()` stops the local recognizer at once and keeps the turn open (`holdFlush`) until it ends,
  which is after its last result.
- **Hold to talk only when needed**: Ask Iris no longer turns it on. Three heard-but-wrong tries on a
  word turn it on for that word (`misses`, logged `HOLD_TO_TALK on after 3 tries`); the next word or
  "Back to listening" (new button under the Hold button) turns it off. The menu setting is stored
  under a new key (`hold-to-talk-v2`) so everyone starts with normal listening.

## 1.17.0 — 2026-12-03
On-device listening with Whisper. No database update.
- **Whisper base** (`onnx-community/whisper-base`, MIT; encoder and merged decoder 8-bit) run by
  Transformers.js 4.3.2 (Apache 2.0) in a module worker (`src/lib/whisperWorker.ts`), CPU/WebAssembly
  with up to 4 threads when cross-origin isolated. One model for all five languages; downloaded once
  from Hugging Face into the browser cache (`transformers-cache`). The ONNX Runtime WebAssembly build
  (`ort-wasm-simd-threaded`, the plain CPU one, about 14 MB) is served from `ort/<version>/` and saved by
  the service worker on first use. Page CSP `connect-src` adds Hugging Face; Moonshine removed.
- **`LocalRecognition`** (`src/lib/localListening.ts`) mimics SpeechRecognition. `SpeechFinder` finds
  phrases in the microphone sound (level above an adaptive noise floor, 0.3 s pre-roll, ends after a
  0.75 s pause, 9 s cap); each phrase is transcribed and passed on as a final result. `stop()` (Hold to
  talk let go) finishes the phrase in progress, or uses the whole session if something was said, and
  ends only after the transcription. Captions Whisper invents in silence ("[Music]", "Thank you.")
  are dropped. Logs `LISTEN_LOCAL` (download/open, ready, "wrote down in N ms").
- **Fallback**: no Worker/WebAssembly/AudioContext, or the model fails to load → the browser's
  listening for the rest of the visit; the model loads before the microphone opens, so a failure
  never touches it. Account → Iris's voice → "For languages, Iris listens: With the browser"
  (`localStorage['ls-listen-builtin']`).
- Tests: `localListening.test.ts` (speech finding, Hold to talk, captions, fallback); browser tests
  use a stand-in Whisper (`FAKE_WHISPER`) and default to the browser's listening otherwise.

## 1.16.2 — 2026-12-03
No database update.
- **On-device listening off** (`WEB_LIBRARY_READY = false` in `moonshine.ts`). The published
  `@moonshine-ai/moonshine-wasm` 0.1.6 rejects the `tiny-streaming-{tl,es,ja,zh}` models
  (`frontend.model.ort` + `frontend.weights.ort`) with "Invalid argument" in `loadTranscriber`; its
  catalog only has older models for English, Japanese and Korean. Reproduced in Chrome on the live
  site; Moonshine's current source reads the new files, so a newer web build should be all it takes.
  On iPhone the failed attempt also left Safari's own recognition hearing nothing.
- When on-device listening is used again: the stream is created before the microphone opens, and a
  failure shuts the audio engine down (`capture.shutdown()`), so the fallback starts clean.
- Known fix `moonshine-invalid-argument` closes reports from 1.16.0/1.16.1 that tried it.

## 1.16.1 — 2026-12-02
No database update.
- **Hold to talk after Ask Iris**: `coach()` turns hold mode on for the current word (not Spelling
  Bee); `load()` turns it back off unless the learner chose Hold to talk (`askHold`, hook
  `holdChanged`). Logged `HOLD_TO_TALK on after Ask Iris`.
- **Practice layout**: the revealed answer (`answer-word`) and its pronunciation (`answer-sound`:
  the item's phonetic, else `soundsLike()` syllables) are large inside the word card; the example
  sentence moved out of the card into `PhraseCard`, below it; the status text moved into one
  `mic-panel` box with the Listen / Hold to talk button. The language card is centred (`mx-auto`).
- **Language words in Iris's voice** (`languageVoice()` in `speech.ts`, default `'iris'`): help in a
  language says the word with Iris's English voice at rate 0.85 (romanized for Japanese, Korean,
  Chinese; English-letter "sounds like" pieces for the slow steps), instead of the device's voice for
  the language. Account → Iris's voice → "A native speaker voice" (`local['language-voice'] =
  'native'`) restores the old behavior where the device has that voice. Every utterance sets
  `volume = 1`.

## 1.16.0 — 2026-12-01
On-device listening for languages. No database update.
- **Moonshine** (`@moonshine-ai/moonshine-wasm` 0.1.6, MIT; `src/lib/moonshine.ts`): language subjects
  listen with Moonshine's tiny models in the browser. Streaming models (MIT) for Spanish, Tagalog,
  Japanese and Mandarin (`tiny-streaming-{es,tl,ja,zh}`); Korean only has the non-streaming `tiny-ko`
  (Moonshine Community License, free for non-commercial use and small organizations). Models come from
  `download.moonshine.ai` the first time (about 50 MB; Korean 72 MB) and stay in the Cache API
  (`moonshine-models-v1`). `MoonshineRecognition` mimics the browser's SpeechRecognition (sessions,
  interim/final results, start/audio/end events), so `PracticeEngine` treats both alike. It runs the
  model in the library's `SttWorkerHost` worker and feeds it 16 kHz mono from a noise-suppressed
  microphone through an AudioWorklet (`public/mic-capture-worklet.js`). Reading and Spelling Bee keep
  the browser's listening.
- **Fallback**: no cross-origin isolation, no WebAssembly/AudioContext, or a load error →
  `moonshine-failed`, logged `LISTEN_LOCAL`, and the browser's listening for the rest of the visit.
  `localStorage['ls-listen-builtin'] = '1'` forces the browser's listening on a device.
- **Service worker** now `injectManifest` (`src/sw.ts`): same precache, plus COOP/COEP/CORP headers on
  every response so the page is cross-origin isolated (needed for the WebAssembly threads; GitHub
  Pages can't send headers). First visit reloads once when the worker takes over (`main.tsx`). The
  library is served unchanged from `moonshine/<version>/` (Vite plugin `moonshine-lib`), cached by the
  worker on first use; its responses carry their own worker CSP allowing `'unsafe-eval'` (Emscripten's
  embind needs it), so the page CSP stays strict. Page CSP adds `'wasm-unsafe-eval'` and
  `connect-src https://download.moonshine.ai`.
- **Practice**: while a model downloads or opens, the word stays covered and the status box shows
  "Getting Iris ready to hear …" with MB so far (`listenerLoading` hook).
- **Languages removed**: French, Portuguese and Farsi (no Moonshine model). Learners whose saved mode
  is one of them load as Reading (`fromRow`); their level rows stay in the database untouched. Known
  fix `languages-removed` closes their open reports.
- Tests: `moonshine.test.ts`; browser tests for on-device Tagalog (download note, star, level saved)
  and the fallback. Browser tests block service workers.

## 1.15.6 — 2026-11-29
Problem reports of Nov 29, 9:32 PM. No database update.
- **Silent recognizer watchdog** (`onSilentMic`): 12 s after `onaudiostart` with no result at all
  (logged `MIC_SILENT`): a fallback language moves on (en-PH → en-US: the iPhone reports showed
  en-PH returning nothing for 40 s); otherwise the recognizer is thrown away and a fresh one started
  (the iPhone Home Screen app gets stuck after Iris speaks); the second time, the "Iris can't hear
  you" help opens, now with "Turn on Hold to talk" and a Home Screen app tip (use Safari, or Hold to
  talk, which starts the microphone fresh on each hold).
- **Reading**: 6-letter words match a heard word of similar length with the same first letter and the
  same sound outline (vowels can differ): "proxies" for praxis.
- **Known fixes**: `silent-recognizer`, `english-letters-refresh`, `six-letter-vowel-slip` (1.15.6).

## 1.15.5 — 2026-11-29
No database update.
- **Ready gate** (`practice/ReadyGate.tsx`): reading words and language prompts are blurred with
  "Getting the microphone ready…" while the microphone opens (mic state `warming`), and the status box
  says "Get ready…" instead of the word. New engine hook `audioLive` (on `onaudiostart`, or at once when
  the recognizer is already running) shows the word with "🎤 Go! Iris is listening" for 1.3 s. Falls
  back to showing it 0.7 s after `onstart` if the browser never reports audio, and after 4 s at most.
  Off for Hold to talk and Spelling Bee.

## 1.15.4 — 2026-11-29
No database update.
- **Microphone help** (`MicHelp` reasons `busy`, `nostart`, `quiet`, `noisy`, via the new engine hook
  `micTrouble`, each once per session, logged `MIC_HELP`): busy = "audio-capture" twice in a minute;
  nostart = the microphone didn't start after 2 tries; quiet = 3 "no-speech" endings in a row with
  nothing heard; noisy = "More tips" on the other-voices banner. Each lists what to change (device
  settings, distance, covered mic, quieter room, Dictation on, close and reopen the Home Screen app;
  iPhone language tip) with "🎤 Ask for the microphone again" (`getUserMedia`, then listens), Reload,
  and for noisy rooms "Turn on Hold to talk".
- **Tagalog listening fallback** (`listeningLang`): fil-PH → en-PH → en-US (each tried once when the
  browser refuses), so iPhones use Philippine English first. Silent-language detection restarts its
  count for each fallback.

## 1.15.3 — 2026-11-29
Problem reports of Nov 29, 7:07 PM. No database update.
- **Tagalog / Farsi through English (Safari)**: `englishSoundScore` falls back to word-by-word matching
  (each answer word, in order, against a run of 1–3 heard words by consonant outline; slips allowed by
  length; words under 3 letters must match exactly; score 0.15, the weakest). After 3 finished
  non-matching results on an item, "🗣️ I said it" appears (`PracticeEngine.selfCheck()`, solved as
  helped, logged `SELF_CHECK`).
- **audio-capture** (microphone busy; seen in the iPhone Home Screen app after repeated `aborted`):
  the second one within a minute stops the restart loop and shows "The microphone is busy" with what
  to do (close and reopen the Home Screen app, or use Safari).
- **"Script error."** with no file/line (another site's script) is no longer reported.
- **Known fixes**: `script-error` and `mic-needs-tap` (not app bugs), `audio-capture` and
  `english-letters-self-check` (1.15.3).

## 1.15.2 — 2026-11-29
- **Subject buttons** (`SubjectSwitch`): the phone layout is used at every width. Reading and Spelling
  share the first row; the Languages button is a full-width second row (56 px, flag, full language
  name, level, "🌍 8 languages ▾") on the learner card and the practice screen. The language list
  uses 2 columns on the card and 3 in practice, with larger names.

## 1.15.1 — 2026-11-29
- **Learner card**: the 📒 album chip, 🛂 stamps chip and 🖼️ stickers button are replaced by one
  collection button beside 📈 (aria-label "<name>'s collection: …") showing both counts. Adults
  (`age_group === 'adult'`, `startsWithPassport()`) see stamps first and open on the Passport tab;
  children see stickers first and open on the Sticker album. The wall opens from the collection
  (🖼️ My wall), so the picker no longer has its own wall dialog.
- **Collection tabs**: adults Passport → Quests & badges → Star map → Sticker album; children
  Sticker album → Passport → Quests & badges → Star map.

## 1.15.0 — 2026-11-29
No database update.
- **Sign-up**: after "Create account" the whole screen becomes "Check your email" (`CheckEmail` in
  `Auth.tsx`): the address, three steps, Open Gmail / Outlook / Yahoo Mail / iCloud Mail by domain,
  "I've confirmed: sign in" (email prefilled), "Send the email again" (`auth.resend`, 60 s wait) and
  "Wrong email? Start over". Kept through a reload (sessionStorage). The old green box is gone.
- **Getting started**: passkey step comes before adding a learner.
- **Collection**: 🖼️ My wall and 🏪 Shop chips next to the tabs (open over the album; "Back to my
  album"); a "you have n ⭐ to spend" banner with "Only show what I can get"; bigger Get buttons.
- **Hold to talk** (`PracticeEngine.setHoldToTalk/holdStart/holdEnd`, ⋯ menu, remembered per device):
  listening only while the button or Return/Enter is held, 1.2 s after letting go for the last words.
  Offered when 2 long non-matching transcripts arrive within 15 s ("Other people are talking nearby").
- **Background talk**: for single words, the last two words of a long transcript are also tried
  (long transcripts themselves still never count).
- **Microphone**: pop-ups mute the filtered microphone instead of releasing it (released after 2 min),
  so Chrome/Edge don't ask again mid-visit. After the first successful listen, if
  `permissions.query('microphone')` says it will ask again (or Safari can't say), a one-time tip shows
  how to set the site to Allow for this browser (Safari Mac/iOS, Home Screen app, Chrome/Edge, Firefox).

## 1.14.3 — 2026-11-29
- **Star map contrast**: dark mode remaps the theme's slate/indigo shades to light ones, which turned
  the night sky pale and hid the gold stars. The map now uses fixed hex colors (night gradient, gold
  #fbbf24 stars), the same in both themes. Passed levels: solid gold with a glow and gold lines;
  current level: a gold progress ring by words learned, "You are here" / "You 60%"; future levels:
  hollow outlines and dashed lines. Bigger, outlined level numbers. Header "⭐ n of N stars lit" with
  a progress bar, constellations complete, a legend; each constellation has an "n/10 ⭐" badge and bar.
  The subject pills above it use fixed colors too.

## 1.14.2 — 2026-11-29
- **Admin problems as a to-do list**: tabs To do / Sent to fix / Done (always loads fixed ones too, for
  the counts). "📋 Copy for Claude" (one, or "Copy all n") copies and moves reports to Sent to fix
  (remembered on the device). Sent to fix also holds reports whose fix is in a version that isn't live;
  they move to Done by themselves once it is (known fixes). Each card has a status pill (To do / Sent
  to fix / Done), a plain sentence for why, and verb buttons (Mark as fixed, Back to To do, Reopen).
  Kind chips, checkboxes and the "show fixed" box are gone.
- **Fix (problem reports, Tagalog in Safari)**: English-letters matching (`englishSoundScore`) tries
  every 1–4 word run of what was heard (stray words cost a little), drops an English r after a vowel
  when the answer has no r, reads 0 as o and shrinks long letter runs ("0000" = "oo"), and a run much
  longer than the answer can't match it ("Poinciana" no longer counts as hindi, so it's pasensya na).
  Known fix `english-letters-spans` (1.14.2) clears the four reports from 1.13.0 and 1.14.0.

## 1.14.1 — 2026-11-29
- **Keyboard**: app shortcuts ignore any key pressed with ⌘, Ctrl or ⌥, so browser shortcuts work
  (Spelling Bee's type-anywhere called `preventDefault()` on ⌘R / Ctrl+R; a language's Shift reveal
  fired on ⌘⇧R). Shift reveals only when pressed and released on its own (on key-up).

## 1.14.0 — 2026-11-29
Onboarding. No database update.
- **Sign-up**: the create-account form shows the three setup steps. After sign-up the sign-in page
  shows "Account created! What's next" (confirm the email sent to …, save to the Home Screen and sign
  in there, then the getting-started list) with the install card inside it.
- **Getting started** (`GettingStarted.tsx`, `src/lib/gettingStarted.ts`): on the learner list for
  accounts under 14 days old (or with no learners): account ✓ → add a learner → save a passkey
  (left out when passkeys are off) → save to the Home Screen (real install prompt on Chrome/Edge,
  "Show me how" guide on Safari; done when running as the installed app) → play the first round.
  One step open at a time with its button; optional steps can be skipped; Hide is remembered per
  account on the device. The separate passkey offer card stays out of the way while it shows.
- `InstallApp.tsx` split into a shared hook, guide and `InstallButton` for reuse.

## 1.13.3 — 2026-11-29
Install as an app. No database update.
- **Real install prompt** (`src/lib/installPrompt.ts`): `beforeinstallprompt` is caught at startup in
  `main.tsx` (it fires once, often before the sign-in card is on screen, so the old component-level
  listener usually missed it). Install buttons call `prompt()` and read `userChoice`; `appinstalled`
  shows "✓ installed". Chromium only (Android, Windows, macOS, ChromeOS), when the browser judges
  the app installable and it isn't installed yet.
- **Safari** has no install API (iOS, iPadOS, macOS): "Show me" opens a step-by-step guide with a
  bouncing pointer at Safari's own button (iOS 26: ⋯ at the bottom right, then Share; earlier iPhone:
  Share at the bottom; iPad: Share at the top right). New iOS 26 steps ("Open as Web App").
- Install card also in Account; "📲 Install app" chip on the learner list when the prompt is ready.
- **Language button on phones** (`SubjectSwitch`): below 640 px wide, Reading and Spelling share a row
  and the Languages button is its own full-width row (56 px tall, flag, name, level and a
  "🌍 8 languages ▾" pill). All subject buttons are at least 48 px tall; language choices in the list
  are 56 px tall with bigger names and a bigger ✕.

## 1.13.2 — 2026-11-29
Sign-in wording. No database update.
- **Passkey wording** (`src/lib/passkeyWords.ts`): the saved thing is called a passkey; the unlock is
  named for the device (iPhone/iPad Face ID, Mac Touch ID or Mac password, Windows Hello, Android
  fingerprint or screen lock, Chromebook PIN). The sign-in button is "🔑 Sign in with a passkey" with a
  line under it ("On this Mac you'll confirm with Touch ID or your Mac password"). When the device has
  no built-in authenticator (`isUserVerifyingPlatformAuthenticatorAvailable()` false) it says the
  browser will offer a phone (QR code) or a password manager. "What's a passkey?" explains where it's
  saved and how to add one. Same wording in the learner-list offer, Account, two-step setup and verify,
  reactivation and error messages.

## 1.13.1 — 2026-11-29
Problem list shows only pending problems. No database update.
- **Known fixes** (`src/lib/fixes.ts`): each release that fixes reported problems adds an entry
  (version, title, which reports it covers). When the admin page runs that version or later, open
  reports it covers that came from an older app version are marked fixed automatically (the note says
  what was auto-resolved). Reports sent from the fixed version or later stay open: the fix didn't cover
  them. Microphone-permission and Dictation-off reports are marked "not an app bug" right away.
  Reports a fix covers that isn't live yet show "⏳ Fixed in x.y.z" and aren't counted as pending.
  A report reopened by hand is never auto-resolved again (remembered on that device).
- **Admin**: "Pending problems (n)" with each resolved report's reason when "show fixed" is ticked.
- **Fix (problem report, Tagalog in Safari)**: in English listening, the consonant outline allows one
  slip from 5 consonants (was 6), so "Since Yana" counts for "pasensya na" (p dropped).

## 1.13.0 — 2026-11-29
Stickers, subject buttons and Tagalog listening. No database update.
- **Sticker levels**: `stickerLevel()` = grows + 1. Shown as a badge on each sticker on the wall
  (🔢 Levels toggles it), on the wall's sticker list and in the shop's grow list ("Lv 3 → Lv 4 · 3⭐").
- **Sticker wall**: tap a sticker (on the wall or in the list) for its level, size and grow-up stage
  (levels until the next form), ⬆️ Grow to the next level, 🎯 Bring to the middle. 🏪 Shop opens the
  Sticker Shop over the wall ("Back to my wall"; no "Switch learner" there).
- **Save view** (`rewards.wall = { zoom, w, h }`, validated): the wall's zoom and size. Practice draws
  stickers at the saved zoom scaled to its own width (`layoutSize()`), and the phone sticker board takes
  the wall's shape, so a tidied wall looks the same in practice. Tidy up / zoom marks the view unsaved;
  Done saves it.
- **Subject buttons** (`SubjectSwitch`): Reading, Spelling Bee and the Languages tile are separate
  bordered buttons (card and practice); the chosen one uses the subject's colors with a ✓.
- **Fix (Tagalog hears nothing)**: Chrome's `language-not-supported` error is handled like Safari's
  `service-not-allowed`, and a language that detects a voice 3 times without returning any words also
  switches to English listening (`MIC_LANG … no words came back` in the log).

## 1.12.0 — 2026-11-29
Feedback and email alerts. **Database update 022** (feedback, email alerts).
- **Feedback** (`Feedback.tsx`, `src/lib/feedback.ts`, `src/lib/dictation.ts`): kind (idea, problem,
  praise, question), text typed or dictated with 🎤 Speak (browser speech recognition, continuous on
  desktop, restarted per phrase on iPhone, 3-minute cap), optional "email me back". Opened from the
  learner list, Help and the practice ⋯ menu. `submit_feedback()` (10 an hour per sign-in); the reply
  address is read from the sign-in, never from the app, and never for linked learner devices.
- **Email alerts**: Postgres triggers on `auth.users` (new non-anonymous accounts) and `feedback` queue
  an email through Resend with `pg_net` (no server or edge function). Address, Resend API key and on/off
  switches are set in Admin → Email alerts and kept in a private schema (`private.alert_settings`; the key
  is never sent back). At most 60 alerts an hour. Feedback emails use the sender as Reply-To. The admin
  card shows the last 10 emails with Resend's response and has a "Send test email" button. A failed email
  never blocks a sign-up or feedback.
- **Admin**: 💬 Feedback list (new / read, reply link) and ✉️ Email alerts sections.
- **Fix (problem reports, Safari Tagalog)**: `service-not-allowed` for a language Safari can't listen in
  (Tagalog `fil-PH`, Farsi `fa-IR`) was treated as a blocked microphone. The engine now retries that
  subject in `en-US` for the rest of the visit (`MIC_LANG` in the log) and compares the English
  transcript by sound (`isLanguageAnswer(…, englishLetters)`: Spanish-style sound key, then the
  consonant outline, "pocky you sap" = "pakiusap"; answers under 4 letters must be a word on their own).
  If English is refused too, it is a real blocked microphone as before.
- **Fix (problem report, Reading "tan van")**: inside phrases, short words now get the same
  sound-alike forgiveness as single words: the CVC sound-alike list, a vowel slip (ten / tan), p / t / k
  at the start ("can van"), and digits ("10 van").

## 1.11.0 — 2026-11-29
Gamification phase 3. **Database update 021** (family goals).
- **Star map** (`src/lib/starmap.ts`, `StarMap.tsx`): per subject, a constellation per 10 levels (The
  Seedling, The Kite, The Owl …), one star per level: passed levels shine, the current level glows by the
  share of its words learned. New 🌌 Star map tab in the collection.
- **Grow-up stickers** (`src/lib/growups.ts`): new "Grow-ups" pack (8 stickers). Each remembers the
  subject and best level when bought (`evo` on the placed sticker) and takes its next form after 1, 3 and
  6 new levels; checked at the end of each round, shown in the celebration.
- **Wall scenes** (`src/lib/scenes.ts`): Polka dots, Meadow (any legendary), Beach (a full set), Outer
  space (1,000 stars), Night city (2 sets), Castle (a Gold badge), Around the world (10 stamps). Chosen
  on the sticker wall and saved in `rewards.scene`; also used on the phone sticker board. 🖨️ Print
  prints just the wall (print styles in `index.css`).
- **Family goal**: `family_goals` table and `family_goal()` / `set_family_goal()` (parents only; linked
  learner devices can see it). Progress = family lifetime stars since the goal was set. Card on the
  learner list (set / change / new goal), read-only on linked devices, and in the round celebration.
  Hidden before update 021.
- **Gifts**: on the parent's screen, the sticker album can give a sticker to another learner in the
  family (legendary stickers can't be given; grow-ups start again with their new owner).
- Help: "Star map, grow-ups, scenes and family".

## 1.10.0 — 2026-11-29
Gamification phase 2. **Database update 020** (adds `learners.rewards`).
- **Quests** (`src/lib/goals.ts`): three daily quests picked from five (words on your own, 2 rounds,
  10 minutes, 8 on your own in a round, a round of another started subject), the same all day on every
  device; one weekly quest (4 different days: 15 ⭐ and a free mystery sticker). Progress comes from
  practice rounds; payouts happen at the end of a round.
- **Badges**: 11 with Bronze/Silver/Gold (+10/+25/+50 ⭐): Word Power, Regular, On Fire, Perfectionist,
  Marathon, Explorer, Polyglot, Collector, and secret Early Bird, Night Owl, Comeback Kid.
- **Day streak and shields**: a 🛡️ shield every 7 days in a row (max 2); coming back the day after one
  missed day uses a shield to keep the streak. Nothing is ever taken away.
- `learners.rewards` remembers what has been paid (old quest ids drop after 3 weeks), the streak and
  shields. Without update 020, quests and badges show but nothing is paid (so nothing is paid twice).
- New 🎯 Quests & badges tab in the collection; 🔥 streak chip (or 🎯 Quests) on learner cards; practice
  menu item; the celebration lists the streak, shields, finished quests, weekly prize and new badges.
- Help: "Quests, badges and streaks".

## 1.9.0 — 2026-11-29
"Say it. Star it. Collect it!" — gamification phase 1. No database update.
- **Sticker album** (`src/lib/album.ts`, `src/components/Album.tsx`): the Classics and each shop pack are
  sets. A sticker counts while it's on the wall; missing ones show as silhouettes with "Get" buttons.
  Placed stickers now save which album item they are (`item`); older ones are matched by picture and
  name. Opened from the 📒 chip on learner cards, the practice menu and the round celebration.
- **Rarity**: Common (1 ⭐), Rare (2), Epic (3), with colored borders in the album and shop and a glow
  on the wall. **Legendary** stickers (21) can't be bought: a full set, Reading 25/50/100, Spelling
  25/50, any language Level 10, 3 languages started, 10 stamps, 30 different stickers, 3 sets, and 100 /
  1,000 / 10,000 lifetime stars. Placing one is free; removing one refunds only what was spent growing it.
- **Mystery sticker**: 2 ⭐, a random sticker from a set that the learner doesn't have yet (no repeats).
- **Passport**: stamps at Levels 5/10/20/30 for languages and 10/25/50/75/100 for Reading and Spelling,
  worked out from best levels (nothing new is stored). 🛂 chip on learner cards.
- **Combos**: 3 clean answers in a row show "🔥 3 in a row!"; from 5 in a row each clean answer earns a
  bonus star. A badge shows the streak, and the celebration shows the round's best streak.
- Practice shows "🎯 N more words to Level X", and "Road to" now shows the right percentage for
  30-level languages (it showed the level number).
- The round celebration lists new passport stamps and legendary stickers, with a "📒 My album & passport"
  button. The shop lists stickers the learner doesn't have first, tagged "NEW for your album".
- Help explains streaks, the album, rarity and the passport.

## 1.8.3 — 2026-11-26
- **Fix: levels in the newer languages weren't saved.** The app saves levels to `learner_subjects` with an
  upsert, which updates every column; update 015 only allowed updating `level` and `best`, so every
  save was refused and the app quietly fell back to the old learner columns. Reading, Spanish and Spelling
  Bee were fine (they have columns); French, Portuguese, Tagalog, Japanese, Korean, Mandarin and Farsi
  levels were lost, and after the first refused save the languages vanished from the subject list for the
  rest of the visit (the "picked Tagalog, the button didn't change" report).
  - **Database update 019**: allows that update (the guard trigger still stops a row moving to another
    learner or subject), adds a Level 1 row for learners on a subject without one, and extends
    `admin_subject_levels(days)` with practice per subject.
  - The app now sends only the subjects that changed, and on a database without 019 it adds missing
    rows and updates levels separately, so saves work either way. Languages no longer disappear when a
    save fails.
- **Learner cards**: Reading and Spelling Bee on one row, and a full-width 🌍 language bar below with the
  current language, its level, "Practicing now", the flags of the other languages and "8 languages ▾".
- **Progress for every subject**: a subject filter (All subjects or one), level charts split by scale
  (Reading/Spelling to 100, languages to 30), a "By subject" table (level of max, rounds, words, on
  their own, stars, time) and recent rounds for the chosen subject.
- **Admin**: "Practice by subject" table (learners, rounds, words, on their own, minutes, stars) for the
  chosen time range; the levels table and accounts list pick up every language once levels save.

## 1.8.2 — 2026-11-26
- **Language list**: the third subject tile is now a 🌍 Languages tile ("8 languages ▾") that opens a
  list of every language with its level and Beta tag; tap one to switch. Escape or a tap outside closes
  it. Replaces the small ▾ menu (`SubjectSwitch.tsx`).
- **Subject switch on learner cards shows at once**: it now updates the card immediately and saves in
  the background (same as practice), instead of waiting for the save before showing anything. If a
  save fails, the learner list shows "A change hasn't saved yet. Trying again…".
- **More pronunciation help when asking Iris again** (`src/lib/pronounce.ts`): in a language, the 1st ask
  says the word (as before); the 2nd says it slowly and then piece by piece (kana beats for Japanese,
  syllable blocks for Korean, characters for Mandarin, words for phrases); the 3rd and later go piece by
  piece slowly and then the whole thing twice. A "🐢 Sounds like: kon-ni-chi-wa" guide shows on the card,
  and the Ask Iris button says what comes next. Asking again while Iris is talking moves straight on to
  the next kind of help. Without a voice for the language, the pieces are the English-letter syllables.
- Iris's long Japanese, Korean and Chinese sentences are no longer cut short (talk time now counts characters).

## 1.8.1 — 2026-11-26
Bug fixes from the first Portuguese testers (problem reports: "three → três" and "here → aqui" skipped).
- **No untaught bonus items for beginners**: in a language, stretch items from higher levels only appear
  once 5 of the current level's 10 are mastered (or the learner has been higher before)
  (`LANGUAGE_STRETCH_AFTER`). Reading and Spelling Bee are unchanged.
- **Iris helps beginners**: in a language at the guided pace, Iris says the answer by herself once after
  9 s with no match (counts as help), then keeps listening. Brisk learners still ask with Ask Iris.
- **Stricter, fairer answer checking** (`src/lib/languageMatch.ts`, `answerScore` in `match.ts`): answers
  must line up with whole words; near misses only for longer words; and an answer only counts if no
  other item of the same level fits better. Fixes French "six" counting for "cinq", "la famille"
  counting for "ami", Korean "할아버지" for "아버지", "안 좋아해요" for "좋아해요", and similar (a test checks
  every item of every language). Spanish keeps its accent-forgiving check, plus the same-level rule.
- **Database update 018**: world ranks for the newer languages (they showed "Couldn't load this ranking");
  Admin → Accounts lists each learner's level in every subject; `admin_subject_levels()` for Admin.
- Admin: "Reading / Spelling / Languages" tile with learners per language; the levels table shows only
  subjects in use, so columns line up again.
- A learner's World ranks only list languages they've started.

## 1.8.0 — 2026-11-25
- **Seven new language paths (Beta)**: French, Portuguese (Portugal), Tagalog, Japanese, Korean, Mandarin
  (Simplified) and Farsi, 30 levels each (300 items), from greetings to everyday sentences. One shared
  English list (`src/lib/languages/concepts.ts`) is translated per language (`src/lib/languages/*.ts`).
- Japanese, Korean, Mandarin and Farsi are shown in English letters (romaji, Revised Romanization,
  pinyin, simple Persian romanization) but heard in their own script: answers are compared after
  folding katakana/hiragana, Arabic/Persian letter forms, joiners and digit styles, with one- and
  two-character answers matched only on their own and longer phrases forgiving ~20% (`isNativeMatch`).
- Iris speaks each language with a matching device voice; with none installed she says the English-letter
  form instead.
- Subjects now describe their language (`language` in `subjects.ts`): name, voice, number of levels,
  script. Practice, the answer card, level guide, stage names, charts and the level pickers read from it
  instead of checking for Spanish. Each subject has its own top level (`maxLevel`).
- The subject switch shows Reading, Spelling Bee and one language tile with a ▾ menu for the others.
  The add/edit form keeps the other languages' starting levels under "Starting levels for other languages".
- **Database update 017** adds the seven languages to `subjects`. The app only offers them once it has
  been run (it reads the `subjects` table).
- **Help → What's new**: release notes in plain language and the full version history
  (`src/lib/releaseNotes.ts`; a test keeps its newest entry equal to the app version).

## 1.7.0 — 2026-11-25
- **Round celebration**: the end of a round is now a full-screen party (confetti, fanfare) instead of a
  small box. Moving up shows "🎓 {name} graduated!" with the new level, its stage and grade, and the
  graduation bonus. Otherwise it shows a progress bar and how many more words to graduate. Stars this
  round, balance and lifetime stars are shown, and the Sticker Shop is a button there (it no longer pops
  up by itself); closing the shop returns to the celebration.
- Spelling Bee: while typing the word, asking out loud for "sentence", "definition", "part of speech",
  "origin" or "repeat" now works. Spoken letters are ignored while typing.

## 1.6.0 — 2026-11-25
- **Sticker wall**: 🖼️ on each learner card (and "Arrange my stickers" in the practice menu) opens all of a
  learner's stickers on one screen, outside practice: drag them around, zoom out so giant ones fit,
  "Tidy up" lays every sticker out side by side (zooming out if needed), and a list at the bottom brings
  any sticker back to the middle. Changes save by themselves.

## 1.5.1 — 2026-11-25
- Spelling Bee: on a keyboard, just start typing after the word is said (no need to click the box first); Enter checks it.

## 1.5.0 — 2026-11-25
- **Spelling Bee typing**: a "type it here" box is always under the letters, with instructions to say
  the letters or type the word. Typing turns the microphone off until 🎤 is tapped.
- **Password help**: sign-up and new-password screens list every requirement (12+ characters,
  lowercase, uppercase, number, symbol, no spaces at the ends) and tick each off while typing; Show/Hide;
  Caps Lock warning; a second "type it again" box; clear messages for server password errors.
- **Paid plans and inactivity** (database update 016): paying accounts are never paused for inactivity;
  free accounts get reminder emails at 60 and 83 days before the 90-day pause; an Edge Function
  (`supabase/functions/inactivity-notices`) sends them. Admin → Accounts shows FREE / PAID and the last
  reminder, and can give a plan by hand.
- **Stickers** keep growing along the Fibonacci sequence (×1, 1.25, 1.5, 2, 2.75, 4, 6, 9.25, 14.5 …).
- **Old name removed**: new authenticator codes are labeled Language Stars; old labels show as Language Stars.

## 1.4.0 — 2026-11-25
- **Levels are saved per subject** (database update 015): the app writes each subject's level to
  `learner_subjects`, with the same rules as before (parent; children's profiles only with Face ID /
  two-step; the learner's linked device). Best levels can only go up. Reading, Spanish and Spelling Bee
  are still copied to the old columns, so ranks, the admin dashboard and older app versions keep working.
  Before update 015 is run, the app keeps saving to the old columns.
- **Subjects list in the database** (`subjects`): learner subjects, practice history, problem reports and
  levels must name a listed subject, so adding one is a new row, not new columns.
- The add/edit learner form keeps one starting level per subject (from the subject list).
- Browser tests: a level change survives a reload; an older database still saves levels.

## 1.3.0 — 2026-11-25
- **Browser tests in the repo** (`tests/e2e`, Playwright): public pages, reading a word and saving the star,
  Spanish reveal and answer, Spelling Bee letters, meaning questions, subject switch, mic off in the
  background, delete my account, and the admin Problems copy. They run on every push before deploying.
- **Practice screen split up**: SubjectTabs, ReadingWord, SpanishCard, SpellingCard, QuizCard and the
  background-microphone hook now live in `src/components/practice/`.

## 1.2.0 — 2026-11-25
- **One subject list** (`src/lib/subjects.ts`): names, icons, colors, voice language, level columns and
  the "stuck" timer for Reading, Spanish and Spelling Bee are defined once. The subject switch, learner
  cards, add/edit form, progress graphs, Help, ranks, admin and backups all read from it.
- **Per-subject levels table** (database update 014): `learner_subjects` keeps one row per learner per
  subject, filled from current progress and kept in sync automatically. The admin Levels section shows
  whether it matches.

## 1.1.0 — 2026-11-25
- Renamed everything to **Language Stars** (package, docs, backups, on-device settings). Settings saved
  under the old name move over automatically.
- One set of words: Account, Learner, Subject (Reading, Spanish, Spelling Bee), Level, Round, Item, Iris.
- **Delete my account** in Account (database update 013).
- Public **Privacy**, **Terms** and **Support** pages at `#/privacy`, `#/terms`, `#/support`.
- Version number with build number shown in Account and Help and sent with problem reports.
- Shared design pieces: buttons, links, pills, panels, notices, page header and one date format.
- Admin: **Problems** list (database update 012), section shortcut chips, pinned header.
- Microphone turns off when the app leaves the screen.
- Better iPhone recognition of long words and same-sounding words.

## 1.0.0
- Reading, Spanish and Spelling Bee to level 100, stickers, ranks, graphs, parent accounts with
  Face ID / two-step, linked learner devices, admin dashboard.
