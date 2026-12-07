/**
 * Release notes for families, shown in Help → What's new. Plain language: what changed for the
 * people using the app. (CHANGELOG.md has the technical details for whoever runs the app.)
 * Newest first. Keep the top entry's version equal to package.json.
 */
export interface ReleaseNote {
  version: string
  date: string
  title: string
  items: string[]
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '1.21.0',
    date: '2026-12-06',
    title: 'A new Reading card that teaches sounding words out',
    items: [
      '📖 Reading words now show on a card, like the language cards: just the word first, so your child looks at the letters instead of guessing.',
      '🔊 “Sound it out” splits the word into sound boxes, one per sound, with letter teams like sh, ee and igh kept together. A silent e is shown faded. Longer words split into parts to clap.',
      '🪜 Asking Iris now helps a step at a time: first the sound boxes, then Iris says each sound as its box lights up so your child can blend them, then Iris blends it and says the word.',
      '❤️ Words that don’t sound out the usual way (of, to) are “heart words”, learned by heart.',
      '🖼️ After reading a word, a picture and a short sentence show what it means. They come only after reading, never as a clue first.',
    ],
  },
  {
    version: '1.20.6',
    date: '2026-12-06',
    title: 'Small words are easier to get right',
    items: [
      '✅ Reading: very small words count when the computer writes down a close neighbour — one letter off (am → an, it → at, we → me) or a word that rhymes the same way (wing → swim, sing; it → bit).',
    ],
  },
  {
    version: '1.20.5',
    date: '2026-12-06',
    title: 'Short words switch to Hold to talk when others are talking',
    items: [
      '🗣️ Levels 1–10: when the word is two letters or one syllable (am, it, hi, lock) and other voices are heard instead, it switches to Hold to talk for that word right away, and Iris says why: “I’m hearing other voices nearby. Hold the microphone button while you say it.” The next word listens normally again; after three words in a row it stays on Hold to talk until “Back to listening”.',
    ],
  },
  {
    version: '1.20.4',
    date: '2026-12-06',
    title: 'Sign out from any learner screen',
    items: [
      '⏻ A sign-out button sits next to ⋯ on every practice screen.',
      '🗣️ When a TV or other people are being picked up instead of the learner, Hold to talk is offered sooner.',
    ],
  },
  {
    version: '1.20.3',
    date: '2026-12-06',
    title: 'A microphone that hears nothing gets fixed by itself',
    items: [
      '🎤 Reading on a computer: if the microphone is on but no words come back for 12 seconds, Iris now notices (before, Iris stepping in kept resetting the check) and switches to the plain microphone, which this device then keeps using.',
      '📋 “Guest left” is noted once a round, not every time the window is switched.',
    ],
  },
  {
    version: '1.20.2',
    date: '2026-12-06',
    title: 'The microphone listens again from the first word',
    items: [
      '🛠️ At the start of a round, the microphone could turn on, then off again while Iris said hello, so the first word flashed twice and listening felt slow. Iris now finishes hello first, even when her voice takes a few seconds to load.',
      '🗣️ Iris says “reading” and “let’s read” the US way.',
      '✋ Hold to talk is in the ⋯ menu’s Home section, and in a language it hears you the instant you press: the microphone stays ready between holds and listens only to the closest, loudest voice.',
    ],
  },
  {
    version: '1.20.1',
    date: '2026-12-06',
    title: 'The ⋯ menu starts with the basics',
    items: [
      '🏠 The ⋯ menu starts with Home: Home, Exit (when trying it without an account), Save & create account, and My progress. How levels work moved to Help.',
    ],
  },
  {
    version: '1.20.0',
    date: '2026-12-06',
    title: 'Guests can look around, save, and exit',
    items: [
      '🎚️ Trying it without an account? Slide the level bar (or tap − and +) between words to see any level.',
      '💾 Save & create account is always at the top while you try it, and in the ⋯ menu.',
      '🚪 Exit (sign out) is at the bottom of the ⋯ menu, and Exit on Who’s learning?.',
      '📋 The ⋯ menu is in order: practice first, then stickers, help, the screen, and leaving.',
    ],
  },
  {
    version: '1.19.2',
    date: '2026-12-06',
    title: 'Listening starts after Start',
    items: [
      '🛠️ After tapping Start on a new device, the microphone could wait and never listen: on some phones Iris’s voice was blocked, and the microphone waited for her to finish. Start now lets Iris talk, and if a phone still keeps her quiet, listening begins anyway after a moment.',
    ],
  },
  {
    version: '1.19.1',
    date: '2026-12-06',
    title: 'One name, one button',
    items: [
      '✨ Starting is simpler: type the learner’s name and tap Start. Reading, ages 5–6, can be changed on the learner’s card.',
      '🔑 Sign in is simpler: a passkey, or email and password, with “Email me a link instead”. Creating an account with a password, linking a learner’s device and installing the app are under More options.',
    ],
  },
  {
    version: '1.19.0',
    date: '2026-12-06',
    title: 'Try it now, safety checklist, and words that come back',
    items: [
      '🚀 Try it now: a new phone or computer starts with a name, a subject and an age, and the first round begins. No email, password or confirm step first.',
      '🛡️ Keep your stars safe: after trying it, a checklist on Who’s learning? saves the progress with your email, then adds Face ID, a backup code app, and a lock for kids’ profiles.',
      '✉️ No password? The sign-in page can email you a sign-in link.',
      '🔁 Reading: words learned at earlier levels come back for review (after 1, 3, 7, 14 and 30 days), marked “Remember this one?”. A missed one comes back sooner.',
      '📬 Tips by email: a short note with the next step (round 2, a level that’s close, keeping stars safe). At most one every 2 days; turn them off in Account or from any tip.',
    ],
  },
  {
    version: '1.18.0',
    date: '2026-12-05',
    title: 'Iris listens for the answer itself',
    items: [
      '🎯 When Iris writes down a right answer a little differently (a short word, a young voice, an accent), she now plays back what was said against the answer itself before calling it a miss. More right answers count; a different word still doesn’t.',
      '⏳ That extra check takes a second or two on a phone, while “Checking what you said…” shows.',
      '🛠️ “Checking what you said…” no longer stays on the screen when nothing came of it (for example when Iris started talking or the word changed).',
      '✋ With Hold to talk, after a try that didn’t match, Iris says to hold the button and try again.',
    ],
  },
  {
    version: '1.17.3',
    date: '2026-12-05',
    title: 'Only the learner’s answer counts',
    items: [
      '🔇 On a computer, Iris’s own voice (from the speakers) could be heard as the learner saying the answer, and earn the star. Now the microphone is ignored while she talks.',
      '🎧 After you speak, Iris shows “Checking what you said…” while she listens back, so there’s no need to say it again.',
      '🇨🇳 Chinese answers count when Iris writes them in Traditional characters (謝謝 for 谢谢), and a filler or a repeat (“嗯，你好”, “はい、はい”, “네, 네”) no longer gets in the way in Chinese, Japanese and Korean.',
      '🗣️ Saying the English word isn’t an answer anymore (“sorry” for pasensya na, “hello” for kumusta). Words that are the same in both languages, like taxi or computer, still count.',
    ],
  },
  {
    version: '1.17.2',
    date: '2026-12-03',
    title: 'Version number where you can see it',
    items: [
      '🔢 The version (like v1.17.2) now shows at the bottom of the sign-in page and under “Who’s learning?”, so it’s easy to check a device has the latest. Tap or hover it for the build details.',
    ],
  },
  {
    version: '1.17.1',
    date: '2026-12-03',
    title: 'Hold to talk counts again, and only when needed',
    items: [
      '🛠️ With Hold to talk, what you said is now checked after you let go. Iris needs about a second and a half to write it down on the device, and the app used to stop waiting too soon, so no answer counted.',
      '🎧 Iris listens normally by default. After three tries that don’t match, she switches to Hold to talk for that word; the next word starts with normal listening again.',
      '↩️ “Back to listening” under the Hold to talk button switches back any time.',
    ],
  },
  {
    version: '1.17.0',
    date: '2026-12-03',
    title: 'Iris listens on your device with Whisper',
    items: [
      '🎧 Languages are now heard on the device by Whisper, a free speech model that knows Spanish, Tagalog, Japanese, Korean and Mandarin. It works the same in every browser, including the iPhone Home Screen app, and your voice never leaves the device.',
      '📥 The first time, Iris downloads it once (about 80 MB, for all the languages). The word stays covered until she’s ready. After that it opens in a moment.',
      '⏱️ Whisper listens for you to finish, then checks what you said, usually within a second or two. With Hold to talk, she checks as soon as you let go.',
      '⚙️ Account → Iris’s voice can switch languages back to the browser’s own listening. If Whisper can’t run on a device, Iris switches by herself.',
    ],
  },
  {
    version: '1.16.2',
    date: '2026-12-03',
    title: 'On-device listening paused',
    items: [
      '⏸️ The on-device listening from 1.16.0 is off for now. Moonshine’s web version can’t open its new language models yet, so on iPhone it downloaded the model, failed, and left the browser’s listening hearing nothing. Iris is back to the browser’s listening, as in 1.15.6.',
    ],
  },
  {
    version: '1.16.1',
    date: '2026-12-02',
    title: 'Iris says the words herself, and a clearer practice screen',
    items: [
      '🎤 After you ask Iris, Hold to talk turns on for that word: hold the button, say it, let go. The next word goes back to normal listening (unless Hold to talk is on in the menu).',
      '🔤 When the answer is shown, the word in the language and how to say it are big, right under the English word. The example sentence sits under the card, smaller.',
      '📦 The microphone box now has everything in one place: what to do, what Iris heard, and the button. The word card is centred over the buttons.',
      '🗣️ When you ask for help in a language, Iris now says the word in her own voice, at the same volume as everything else, and a little slower so it’s easy to hear. Before, the device’s voice for that language said it, which could sound quicker, quieter and like someone else.',
      '⚙️ Prefer a native accent? Account → Iris’s voice → “A native speaker voice” brings the language voice back (if the device has one).',
    ],
  },
  {
    version: '1.16.0',
    date: '2026-12-01',
    title: 'Iris listens on your device',
    items: [
      '🎧 Languages now listen on the device itself, with free Moonshine speech models made for each language. It doesn’t depend on the browser’s listening, so Tagalog should be heard properly on iPhone, in Safari and in the Home Screen app.',
      '📥 The first time you practice a language, Iris downloads its listening (about 50 MB, once; Korean about 70 MB). The word stays covered until she’s ready. After that it opens in a moment, even offline, and your voice never leaves the device.',
      '🌍 The languages are now Spanish, Tagalog, Japanese, Korean and Mandarin. French, Portuguese and Farsi were taken out because there’s no on-device listening for them yet. A learner who was on one of them starts on Reading.',
      '↩️ On a device that can’t run it (an older phone or browser), Iris uses the browser’s listening, as before.',
    ],
  },
  {
    version: '1.15.6',
    date: '2026-11-29',
    title: 'iPhone microphone that goes quiet',
    items: [
      '🎤 If the microphone is on but no words come back for 12 seconds (seen in the iPhone Home Screen app), Iris starts the listening fresh. For Tagalog it moves from Philippine English to US English. If it still hears nothing, a help screen suggests Hold to talk or opening Language Stars in Safari.',
      '📖 Reading: 6-letter words the phone writes with another vowel now count (“proxies” for praxis).',
    ],
  },
  {
    version: '1.15.5',
    date: '2026-11-29',
    title: 'Read when Iris is ready',
    items: [
      '🎤 The word stays covered (“Getting the microphone ready…”) until the microphone is really listening, then shows with “Go! Iris is listening”, so the first thing you say isn’t missed. It never waits more than 4 seconds, and Hold to talk shows the word right away.',
    ],
  },
  {
    version: '1.15.4',
    date: '2026-11-29',
    title: 'Help when the microphone struggles',
    items: [
      '🎤 When the microphone is busy, won’t turn on, or hears nothing, Iris now opens a short help screen with what to change and an “Ask for the microphone again” button.',
      '🔊 When it’s noisy, “More tips” explains what helps and can turn on Hold to talk in one tap.',
      '🇵🇭 On iPhone, Tagalog now listens with Philippine English before US English, which is closer to how Tagalog sounds.',
    ],
  },
  {
    version: '1.15.3',
    date: '2026-11-29',
    title: 'Tagalog in Safari, and a busy microphone',
    items: [
      '🗣️ When Safari listens to Tagalog or Farsi through English and still misses it after 3 tries, an “I said it” button lets you move on (it counts like getting help from Iris).',
      '🇵🇭 More of what Safari writes now counts, word by word (“my god dang … Gabby” for magandang gabi, “poem” for paalam).',
      '🎤 If the microphone is busy (another app, a call, or the Home Screen app losing it), Iris stops retrying and says what to do instead of failing over and over.',
    ],
  },
  {
    version: '1.15.2',
    date: '2026-11-29',
    title: 'A roomier language button',
    items: [
      '🌍 On every screen size, the language button is now a full-width row under Reading and Spelling, with the flag, language name, level and “8 languages ▾”, the same as on phones.',
    ],
  },
  {
    version: '1.15.1',
    date: '2026-11-29',
    title: 'One collection button',
    items: [
      '🎒 The sticker album, passport stamps and sticker wall buttons on each learner card are now one Collection button that shows both counts.',
      '🛂 Adults open their collection on the passport, with quests next; children open on the sticker album. Every tab is still one tap away, and My wall and Shop are at the top.',
    ],
  },
  {
    version: '1.15.0',
    date: '2026-11-29',
    title: 'Easier sign-up, and listening in busy rooms',
    items: [
      '✉️ After creating an account, a clean “Check your email” screen says exactly what to do, with Open Gmail (or Outlook, Yahoo, iCloud), Send the email again, and “I’ve confirmed: sign in”.',
      '🔑 Getting started now asks for the passkey before you add your learners.',
      '🖼️ 🏪 My wall and Shop buttons at the top of the collection, and “Only show what I can get” in the sticker album.',
      '🗣️ Hold to talk (⋯ menu): in a noisy room Iris only listens while you hold the 🎤 button (or Return/Enter), so other people aren’t heard. Iris offers it when she hears others talking.',
      '👂 A word said right after someone else was talking now counts.',
      '🎤 The microphone stays on through short pop-ups (so the browser doesn’t ask again), and if your browser will ask every visit, it shows once how to set it to Allow.',
    ],
  },
  {
    version: '1.14.3',
    date: '2026-11-29',
    title: 'A star map you can actually read',
    items: [
      '🌌 The star map is always a dark night sky now, also in dark mode, with solid gold stars for passed levels, a filling gold ring for the level you’re learning, and hollow circles for levels still to come.',
      '⭐ Big “18 of 100 stars lit” count with a progress bar, a key to what the stars mean, and a count on every constellation (“8/10 ⭐”).',
      '📍 “You are here” marks your current level.',
    ],
  },
  {
    version: '1.14.2',
    date: '2026-11-29',
    title: 'Tagalog in Safari hears you better',
    items: [
      '🇵🇭 When Safari listens in English for Tagalog, more of what it writes now counts: an extra word (“put alarm” for paalam), an English-sounding “r” (“alarm”), a look-alike word (“Poinciana” for pasensya na) and “00” for oo.',
    ],
  },
  {
    version: '1.14.1',
    date: '2026-11-29',
    title: 'Browser shortcuts left alone',
    items: [
      '⌨️ Browser shortcuts like ⌘R, ⌥⌘R, ⌘⇧R and Ctrl+R now always go to the browser. Before, Spelling Bee caught the letter as typing, and ⌘⇧ could reveal a language answer.',
      '⇧ Shift on its own still reveals the answer in a language.',
    ],
  },
  {
    version: '1.14.0',
    date: '2026-11-29',
    title: 'A guided start for new families',
    items: [
      '📝 Creating an account shows the three steps up front (create, confirm your email, sign in and add learners).',
      '✉️ After you create the account, a “What’s next” box explains the confirmation email and offers to save Language Stars to your Home Screen right then.',
      '🚀 New accounts get a “Getting started” list on the learner list: add a learner, save a passkey, save it to your Home Screen (now offered after you sign in, too) and play your first round. Optional steps can be skipped, and Hide puts it away.',
    ],
  },
  {
    version: '1.13.3',
    date: '2026-11-29',
    title: 'One-tap install, and an easier language button',
    items: [
      '📲 Chrome and Edge (Android, Windows, Mac, Chromebook): the Install button now opens the browser’s own install window. After you sign in, an “📲 Install app” button also appears on the learner list.',
      '🍎 iPhone and iPad: Safari doesn’t let websites install themselves, so “Show me” points at the right Safari button and walks you through the steps (updated for iOS 26, where Share is under ⋯).',
      '⚙️ Save as an app is also in Account.',
      '👆 On phones the language button is a big full-width row (“🌍 8 languages”), and the language list has larger buttons that are easy to tap.',
    ],
  },
  {
    version: '1.13.2',
    date: '2026-11-29',
    title: 'Clearer passkey sign-in',
    items: [
      '🔑 “Sign in with a passkey” replaces “Sign in with Face ID”, and it says how this device confirms it: Face ID on iPhone, Touch ID or your Mac password on a Mac, Windows Hello on a PC, your fingerprint or screen lock on Android.',
      '❓ “What’s a passkey?” explains it in one line, and tells you what to do if this device has no passkey yet.',
      '⚙️ Account and the kids’ profile setup use the same words.',
    ],
  },
  {
    version: '1.13.1',
    date: '2026-11-29',
    title: 'Tagalog listening fix',
    items: [
      '🇵🇭 Tagalog and Farsi in Safari: when Iris listens in English, a dropped first sound is forgiven, so “Since Yana” counts for “pasensya na”.',
    ],
  },
  {
    version: '1.13.0',
    date: '2026-11-29',
    title: 'Sticker levels and a wall that stays put',
    items: [
      '🔢 Every sticker shows its level (Lv 1 when you buy it, one more each time you grow it) on your sticker wall and in the shop. Turn the labels off with 🔢 Levels.',
      '⬆️ Tap a sticker on your wall to see its level and size, grow it to the next level, or bring it to the middle. Grow-ups also say how many levels until they change.',
      '🏪 The Sticker Shop opens right from your sticker wall.',
      '💾 Save view: after 🧹 Tidy up or zooming, save the view and practice shows your stickers exactly that way (Done saves it too).',
      '🎯 Reading, Spelling Bee and Languages are now clear buttons, with a ✓ on the one you’re practicing.',
      '🇵🇭 Tagalog: if the browser can’t listen in Tagalog (it hears you but no words come back), Iris now switches to listening in English instead of hearing nothing.',
    ],
  },
  {
    version: '1.12.0',
    date: '2026-11-29',
    title: 'Tell us what you think',
    items: [
      '💬 Send feedback from the learner list, from Help, or from the ⋯ menu while practicing. Type it, or tap 🎤 Speak and just say it.',
      '📧 Tick “You can email me back” and we can answer you by email.',
      '🇵🇭 Tagalog and 🇮🇷 Farsi now work in Safari (Mac, iPhone and iPad): Safari can’t listen in those languages, so Iris listens in English and checks how it sounds, instead of saying the microphone is off.',
      '📖 Reading: two-word items like “tan van” are easier to get when the phone writes a near-sounding word (“can van”, “ten van”).',
    ],
  },
  {
    version: '1.11.0',
    date: '2026-11-29',
    title: 'Fill your sky!',
    items: [
      '🌌 Star map: every 10 levels make a constellation and every level is a star that lights up as you learn. Find it in the new Star map tab.',
      '🐣 Grow-up stickers: a new shop pack of stickers that change form as you level up (egg → chick → bird → eagle, seed → sprout → plant → tree, and more).',
      '🏖️ Wall scenes: unlock backgrounds for your sticker wall (Meadow, Beach, Outer space, Night city, Castle, Around the world) by collecting, and 🖨️ print your wall as a poster.',
      '👨‍👩‍👧 Family goal: parents pick a reward and how many stars it takes; every star anyone in the family earns counts toward it.',
      '🎁 On the parent\'s screen, give a sticker to a brother or sister from the sticker album.',
    ],
  },
  {
    version: '1.10.0',
    date: '2026-11-29',
    title: 'Quests, badges and streaks',
    items: [
      '🎯 Daily quests: three new ones every day, like "Get 15 words on your own" or "Do a round of Korean", for 3–5 ⭐ each.',
      '📅 Weekly quest: practice on 4 different days for 15 ⭐ and a free surprise sticker for your album.',
      '🏅 Badges: 11 badges with Bronze, Silver and Gold tiers (+10, +25 and +50 ⭐), each with a progress bar. Three are secret until you find them!',
      '🔥 Day streaks: practice every day to grow your streak. Every 7 days in a row earns a 🛡️ shield (up to 2) that covers one missed day.',
      'Find it all in the new 🎯 Quests & badges tab, from the 🔥 chip on each learner card. The round celebration shows finished quests and new badges.',
    ],
  },
  {
    version: '1.9.0',
    date: '2026-11-29',
    title: 'Say it. Star it. Collect it!',
    items: [
      '📒 Sticker album: every shop pack is a set to complete. Missing stickers show as shadows, and you can fill a gap right from the album.',
      'Stickers now have rarity: Common, Rare and Epic. Legendary stickers can\'t be bought; earn them by finishing a set, reaching big levels or star milestones, then put them on your wall for free.',
      '🎁 Mystery sticker: 2 ⭐ for a surprise from a set, always one you don\'t have yet.',
      '🛂 Passport: collect a stamp at milestone levels in every subject and language.',
      '🔥 Streaks: 3 in a row on your own gets a cheer, and from 5 in a row every word earns double stars.',
      'Practice shows how many more words to the next level, and the round celebration shows new stamps and legendary stickers.',
      'The shop shows stickers you don\'t have yet first, marked "NEW for your album".',
    ],
  },
  {
    version: '1.8.3',
    date: '2026-11-26',
    title: 'Languages everywhere: cards, progress and saving',
    items: [
      'Fixed: levels in French, Portuguese, Tagalog, Japanese, Korean, Mandarin and Farsi weren\'t being saved, so they started over at Level 1 and the language could disappear from the list. They now save like Reading and Spanish.',
      'Learner cards have a full-width 🌍 language bar showing the language, its level and the flags of all eight languages, so it\'s easy to see they\'re there.',
      'Progress shows every subject a learner uses: pick one subject or all of them, see languages on their own Level chart (they go to 30), and compare subjects in a "By subject" table.',
    ],
  },
  {
    version: '1.8.2',
    date: '2026-11-26',
    title: 'Easier language choice and more help saying words',
    items: [
      'Choosing a language is easier: tap the 🌍 language tile to see all eight languages, with your level in each, and tap one to switch.',
      'Switching subjects on a learner card shows the change right away.',
      'In a language, each time you ask Iris for help she helps a bit more: first she says it, then slowly and piece by piece, then she goes through it together with you. A "sounds like" guide (kon-ni-chi-wa) appears on the card, and the Ask Iris button shows what\'s next (🐢 Slower, 🧩 Piece by piece).',
    ],
  },
  {
    version: '1.8.1',
    date: '2026-11-26',
    title: 'Fixes for the new languages',
    items: [
      'Beginners are no longer asked for harder bonus words they haven\'t learned yet. Bonus words come back once half of a level is learned.',
      'Stuck on a word? At the guided pace Iris now says the answer by herself after a short pause, then keeps listening.',
      'Answers are checked more carefully: saying a different word from the same level (six for five, grandfather for father, "I don\'t like it" for "I like it") no longer counts.',
      'World ranks now work for every language, and each learner only sees ranks for the languages they\'ve started.',
    ],
  },
  {
    version: '1.8.0',
    date: '2026-11-25',
    title: 'Seven new languages',
    items: [
      'New learning paths (Beta): French, Tagalog (Filipino), Japanese, Korean, Mandarin Chinese, Farsi (Persian) and Portuguese (Portugal). Each has 30 levels, from hello and thank you up to everyday sentences.',
      'Japanese, Korean, Mandarin and Farsi are shown in English letters (konnichiwa, annyeonghaseyo, nǐ hǎo, salâm), so no new alphabet is needed. Just say it out loud.',
      'Pick a language on the learner card or when adding a learner. Each language keeps its own level.',
      'New "What\'s new" tab in Help with these release notes and the full version history.',
    ],
  },
  {
    version: '1.7.0',
    date: '2026-11-25',
    title: 'A real celebration',
    items: [
      'Finishing a round now fills the screen with confetti and a fanfare.',
      'Moving up shows "🎓 graduated!" with your new level, its stage and grade, and your graduation bonus stars. Otherwise you see how many more words until you graduate.',
      'The Sticker Shop is a button on the celebration instead of popping up by itself.',
      'Spelling Bee: while typing, you can still say "sentence", "definition", "part of speech", "origin" or "repeat" and Iris answers.',
    ],
  },
  {
    version: '1.6.0',
    date: '2026-11-25',
    title: 'Sticker wall',
    items: [
      'See all of a learner\'s stickers on one screen, outside practice: 🖼️ on the learner card, or "Arrange my stickers" in the practice menu.',
      'Drag stickers around, zoom out to fit giant ones, or tap "Tidy up" to lay them all out side by side.',
    ],
  },
  {
    version: '1.5.1',
    date: '2026-11-25',
    title: 'Faster spelling by keyboard',
    items: ['Spelling Bee: on a keyboard, just start typing as soon as the word is said. Enter checks it.'],
  },
  {
    version: '1.5.0',
    date: '2026-11-25',
    title: 'Typing, passwords and bigger stickers',
    items: [
      'Spelling Bee: say the letters or type the word.',
      'Creating a password shows every requirement and ticks each one off as you type, with Show/Hide and a Caps Lock warning.',
      'Paid accounts are never paused for being inactive. Free accounts get reminder emails before a pause.',
      'Stickers can keep growing much bigger.',
      'The old app name is gone everywhere, including authenticator apps.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-11-25',
    title: 'Levels saved per subject',
    items: [
      'Each subject\'s level is saved on its own, so switching subjects never mixes them up.',
      'The add/edit learner form has a starting level for every subject.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-11-25',
    title: 'Behind-the-scenes checks',
    items: ['Every update is now tested automatically in a real browser before it goes live: reading, Spanish, spelling, stars, settings and more.'],
  },
  {
    version: '1.2.0',
    date: '2026-11-25',
    title: 'One list of subjects',
    items: ['Reading, Spanish and Spelling Bee look and behave the same way on every screen, which makes adding new subjects easier.'],
  },
  {
    version: '1.1.0',
    date: '2026-11-25',
    title: 'Language Stars',
    items: [
      'New name: Language Stars. Your settings moved over automatically.',
      'Delete my account, in Account.',
      'Privacy, Terms and Support pages.',
      'The version number is shown in Account and Help.',
      'The microphone turns off when the app leaves the screen.',
      'Better recognition of long words and same-sounding words on iPhone.',
    ],
  },
  {
    version: '1.0.0',
    date: '',
    title: 'First release',
    items: [
      'Reading, Spanish and Spelling Bee, each to Level 100.',
      'Stars, stickers, world ranks and progress graphs.',
      'Parent accounts with Face ID or two-step sign-in, linked learner devices, and an admin dashboard.',
    ],
  },
]
