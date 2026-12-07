import { expect, test } from '@playwright/test'
import { FAKE_SPEECH, FAKE_WHISPER, learner, mockSupabase, signIn } from './mockSupabase'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FAKE_SPEECH)
})

test('public pages open without signing in', async ({ page }) => {
  await mockSupabase(page)
  await page.goto('./#/privacy')
  await expect(page.locator('h1')).toContainText('Privacy Policy')
  await page.getByRole('link', { name: 'Support' }).click()
  await expect(page.locator('h1')).toHaveText('Support')
  await expect(page).toHaveTitle(/Support · Language Stars/)
  await page.getByRole('link', { name: /Language Stars/ }).click()
  await expect(page.locator('#email')).toBeVisible()
})

test('a learner reads a word, earns a star, and it is saved', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 41 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  // The prompt says which word to read: Say "red"!
  const prompt = page.getByRole('status').filter({ hasText: /Say ".+"!/ }).first()
  await expect(prompt).toBeVisible()
  const word = /Say "(.+?)"!/.exec(await prompt.innerText())?.[1] ?? ''
  // Say it (again if the app wasn't listening yet) until the star is saved.
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), word)
    return state.learners[0].lifetime_stars
  }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(41)
  expect(state.patches).toBeGreaterThan(0)
})

test('switching the subject on a learner card saves it', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'reading', spanish_level: 6 })] })
  await signIn(page)
  const card = page.getByRole('group', { name: 'What Olivia practices today' })
  await expect(card).toContainText('Spanish L6')
  await card.getByRole('button', { name: /Languages: Spanish/ }).click()
  await page.getByRole('group', { name: 'Choose a language' }).getByRole('button', { name: /Spanish/ }).click()
  await expect(card.getByRole('button', { name: /Languages: Spanish \(practicing now\)/ })).toBeVisible()
  await expect.poll(() => state.learners[0].mode, { timeout: 5000 }).toBe('spanish')
})

test('the microphone turns off when the app goes to the background', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __rec: { running: boolean } }).__rec?.running)).toBe(true)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => page.evaluate(() => (window as unknown as { __rec: { running: boolean } }).__rec.running)).toBe(false)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByText('Welcome back!')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __rec: { running: boolean } }).__rec.running)).toBe(false)
})

test('delete my account needs DELETE typed, then calls the database', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: /Account/ }).click()
  await page.getByRole('button', { name: 'Delete my account…' }).click()
  const confirm = page.locator('button.btn-danger', { hasText: 'Delete my account' })
  await expect(confirm).toBeDisabled()
  await page.fill('#confirm-close', 'DELETE')
  await confirm.click()
  await expect.poll(() => state.rpcCalls.find((c) => c.name === 'delete_my_account')?.body).toEqual({ confirm: 'DELETE' })
  await expect(page.locator('#email')).toBeVisible()
})

test('admin sees problem reports and can copy them', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const state = await mockSupabase(page, { admin: true, learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  state.problems.push({ id: 'p1', kind: 'stuck', mode: 'reading', level: 79, item: 'The hurricane damaged the city’s infrastructure.', heard: ['the hurricane damage the cities'], seconds: 96, detail: null, log: '[00:00] HEARD', device: 'iPhone · iOS 18.1 · Safari', app_version: '1.2.0', created_at: new Date().toISOString(), resolved_at: null, learner: 'l1', learner_kind: 'child', reporter: 'abc' })
  await signIn(page, 'admin@example.com')
  await page.getByRole('button', { name: /Admin/ }).click()
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: /Problems/ }).click()
  const problems = page.locator('#problems')
  await expect(problems).toContainText('infrastructure')
  await problems.getByRole('button', { name: /Copy all/ }).click()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Target: The hurricane damaged')
  expect(text).toContain('Heard: "the hurricane damage the cities"')
  await expect(page.getByText(/Per-subject table: 3 rows, in sync/)).toBeVisible()
})

test('Spanish: reveal the answer, say it, earn a star', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'spanish', age_group: 'adult', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await page.getByRole('button', { name: '👀 Reveal the Spanish' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  expect(answer).not.toBe('')
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), answer)
    return state.learners[0].lifetime_stars
  }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(20)
})

test('Spelling Bee: letters appear as they are said', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'spelling', lifetime_stars: 30 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await expect(page.getByRole('button', { name: '🔊 Hear the word' })).toBeVisible()
  await page.getByRole('button', { name: '📖 Definition' }).click()
  await expect(page.locator('dl')).toContainText('Definition')
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  // Say letters (again if the app wasn't listening yet) until they show up as tiles.
  // ("cat" is wrong unless the word is cat, so the card then shows what was spelled.)
  const card = page.getByText('🐝 Spelling Bee • listen, then spell it').locator('..')
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('c a t'))
    return card.innerText()
  }, { timeout: 15000, intervals: [700] }).toMatch(/You spelled: CAT|Correct|⭐/i)
  expect(state.learners[0].mode).toBe('spelling')
})

test('Reading from level 31: a meaning question follows some items', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 40, reading_best: 40 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  const question = page.getByRole('group', { name: 'Question' })
  // Read items until a question appears (every other item at this level).
  await expect.poll(async () => {
    if (await question.isVisible()) return true
    const prompt = await page.getByRole('status').filter({ hasText: /Say ".+"!/ }).first().innerText({ timeout: 1000 }).catch(() => '')
    const target = /Say "(.+?)"!/.exec(prompt)?.[1]
    if (target) await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), target)
    return question.isVisible()
  }, { timeout: 25000, intervals: [800] }).toBe(true)
  await question.getByRole('button').first().click()
  await expect(question).toContainText(/Yes! \+1 ⭐|Good try/)
})

test('a level change is saved per subject and is still there after reloading', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', reading_level: 4, reading_best: 9 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Edit Olivia' }).click()
  await page.getByRole('button', { name: '📖 Reading level up' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect.poll(() => state.learners[0].reading_level).toBe(5)
  expect(state.levelUpserts).toBeGreaterThan(0)
  expect(state.learners[0].reading_best).toBe(9)
  await page.reload()
  await expect(page.getByRole('group', { name: 'What Olivia practices today' })).toContainText('Reading L5')
})

test('an older database (before update 015) still saves levels', async ({ page }) => {
  const state = await mockSupabase(page, { levelRowsTable: false, learners: [learner({ id: 'l1', display_name: 'Olivia', spanish_level: 2 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Edit Olivia' }).click()
  await page.getByRole('button', { name: '🇪🇸 Spanish level up' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect.poll(() => state.learners[0].spanish_level).toBe(3)
  expect(state.levelUpserts).toBe(0)
})

test('Spelling Bee: the word can be typed instead of spoken', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'spelling' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await expect(page.getByText(/Say the letters out loud/)).toBeVisible()
  // Just start typing: no need to click the box first.
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.type('zzzz')
  const box = page.getByLabel('⌨️ Or type it here')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('zzzz')
  await page.keyboard.press('Enter')
  await expect(page.getByText('You spelled: ZZZZ')).toBeVisible()
})

test('sign-up lists the password requirements and checks them before sending', async ({ page }) => {
  const state = await mockSupabase(page)
  await page.goto('./')
  await page.getByText('More options').click()
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.fill('#email', 'new@example.com')
  const rules = page.getByRole('list', { name: 'Password requirements' })
  await expect(rules).toContainText('At least 12 characters')
  await page.fill('#password', 'bluekite')
  await expect(rules.getByText('A lowercase letter (a–z)')).toHaveClass(/emerald/)
  await expect(rules.getByText('An uppercase letter (A–Z)')).toHaveClass(/rose/)
  await page.getByRole('button', { name: 'Show' }).click()
  await expect(page.locator('#password')).toHaveAttribute('type', 'text')
  for (const box of await page.getByRole('checkbox').all()) await box.check()
  await page.getByRole('button', { name: 'Create account' }).last().click()
  await expect(page.getByRole('alert')).toContainText('Your password still needs')
  await page.fill('#password', 'Blue-Kite-2026')
  await page.fill('#password-again', 'Blue-Kite-2025')
  await expect(page.getByText('The two passwords don’t match yet.')).toBeVisible()
  await page.fill('#password-again', 'Blue-Kite-2026')
  await page.getByRole('button', { name: 'Create account' }).last().click()
  await expect.poll(() => state.signups).toBe(1)
  // One clear job: go to your email and tap the link.
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await expect(page.getByText('new@example.com')).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /Send the email again/ }).click()
  await expect(page.getByText('Sent again ✓', { exact: false })).toBeVisible()
  expect(state.resends).toBe(1)
  await expect(page.getByRole('button', { name: /Send the email again \(\d+s\)/ })).toBeDisabled()
  // A reload keeps the screen; "I've confirmed" goes to sign-in with the email filled in.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await page.getByRole('button', { name: 'I’ve confirmed: sign in' }).click()
  await expect(page.locator('#email')).toHaveValue('new@example.com')
})

test('check-your-email offers a Gmail button for Gmail addresses, and “start over” goes back', async ({ page }) => {
  await mockSupabase(page)
  await page.addInitScript(() => sessionStorage.setItem('ls-signed-up', 'kid.mom@gmail.com'))
  await page.goto('./')
  await expect(page.getByRole('link', { name: 'Open Gmail' })).toHaveAttribute('href', /mail\.google\.com/)
  await page.getByRole('button', { name: 'Wrong email? Start over' }).click()
  await expect(page.getByRole('button', { name: 'Create account' }).last()).toBeVisible()
})

test('admin can give a free account a plan, so it is never paused for inactivity', async ({ page }) => {
  const state = await mockSupabase(page, { admin: true })
  state.users.push({ id: 'u2', email: 'family@example.com', created_at: '2026-01-01T00:00:00Z', last_sign_in_at: null, archived_at: null, archive_reason: null, is_admin: false, terms_version: null, last_active: null, paying: false, plan_status: null, last_notice: 'free_60', devices: 0, learners: [] })
  await signIn(page, 'admin@example.com')
  await page.getByRole('button', { name: /Admin/ }).click()
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: /Accounts/ }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'family@example.com' })
  await expect(row).toContainText('FREE')
  await expect(row).toContainText('60-day reminder sent')
  await row.getByRole('button', { name: '🎁 Give plan' }).click()
  await expect(row).toContainText('PAID')
  expect(state.rpcCalls.find((c) => c.name === 'admin_set_plan')?.body).toMatchObject({ target: 'u2', new_status: 'active' })
})

test('stickers can be seen and arranged from the learner card, outside practice', async ({ page }) => {
  const stickers = [0, 4, 8].map((g, i) => ({ id: `s${i}`, emoji: '🦄', label: 'Unicorn', x: 90, y: 88, rot: 0, growCount: g }))
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', stickers })] })
  await signIn(page)
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  await page.getByRole('dialog', { name: /Ethan's collection/ }).getByRole('button', { name: '🖼️ My wall' }).click()
  const wall = page.getByRole('dialog', { name: /Ethan's stickers/ })
  await expect(wall).toContainText('3 stickers')
  await wall.getByRole('button', { name: '🧹 Tidy up' }).click()
  await expect.poll(() => (state.learners[0].stickers as { x: number }[]).map((s) => s.x).sort((a, b) => a - b)[0]).toBeLessThan(10)
  await wall.getByRole('button', { name: 'Unicorn, level 1' }).click()
  await wall.getByRole('button', { name: 'Bring Unicorn to the middle' }).click()
  await expect.poll(() => (state.learners[0].stickers as { id: string; x: number }[]).at(-1)).toMatchObject({ id: 's0', x: 40 })
  await wall.getByRole('button', { name: 'Done' }).click()
  await expect(wall).toBeHidden()
})


test('Spelling Bee: while typing, asking out loud for a sentence still works', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'spelling' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.type('ab')
  await expect(page.getByLabel('⌨️ Or type it here')).toHaveValue('ab')
  await expect(page.getByText(/You can still ask out loud/)).toBeVisible()
  // Spoken letters are ignored while typing, but a spoken request is answered.
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('use it in a sentence'))
    return (await page.locator('dl').count()) ? page.locator('dl').innerText() : ''
  }, { timeout: 15000, intervals: [900] }).toMatch(/Sentence/i)
  await page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('c a t'))
  await expect(page.getByText('You spelled: CAT')).toHaveCount(0)
  await expect(page.getByLabel('⌨️ Or type it here')).toHaveValue('ab')
})

test('finishing a round shows a full-screen celebration with the level and the shop', async ({ page }) => {
  // Each Reading word holds a moment on its picture and sentence, so a full round takes longer.
  test.setTimeout(100_000)
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 41, spendable_stars: 3 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  const party = page.getByRole('dialog', { name: /Great round, Ethan!|Ethan graduated!/ })
  await expect.poll(async () => {
    if (await party.isVisible()) return true
    const keep = page.getByRole('button', { name: /Keep Reading/ })
    if (await keep.isVisible()) await keep.click()
    const prompt = await page.getByRole('status').filter({ hasText: /Say ".+"!/ }).first().innerText({ timeout: 1000 }).catch(() => '')
    const target = /Say "(.+?)"!/.exec(prompt)?.[1]
    if (target) await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), target)
    return party.isVisible()
  }, { timeout: 85000, intervals: [700] }).toBe(true)
  await expect(party).toContainText(/Level \d+/)
  await expect(party).toContainText(/this round/)
  await expect.poll(() => state.learners[0].lifetime_stars).toBeGreaterThan(41)
  await party.getByRole('button', { name: /Sticker Shop/ }).click()
  await page.getByRole('button', { name: /Keep Reading/ }).click()
  // Back to the celebration, then on to the next round.
  await expect(party).toBeVisible()
  await party.getByRole('button', { name: /Next Round|Start Level/ }).click()
  await expect(party).toHaveCount(0)
})

test('a language listens on the device: pick Tagalog, the model gets ready, say a word, earn a star, and its level is saved', async ({ page }) => {
  await page.addInitScript(FAKE_WHISPER)
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', lifetime_stars: 20 })] })
  await signIn(page)
  const card = page.getByRole('group', { name: 'What Olivia practices today' })
  await card.getByRole('button', { name: /Languages:/ }).click()
  await page.getByRole('group', { name: 'Choose a language' }).getByRole('button', { name: /Tagalog/ }).click()
  await expect(card.getByRole('button', { name: /Languages: Tagalog/ })).toBeVisible()
  await expect.poll(() => state.learners[0].mode).toBe('tagalog')
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  // First time: the word stays covered while Iris's listening downloads.
  const loading = page.getByTestId('listener-loading')
  await expect(loading).toContainText('Getting Iris ready to hear Tagalog')
  await expect(loading).toContainText(/First time only: about 80 MB \(21 MB so far\)/)
  await expect(page.getByTestId('mic-getting-ready')).toBeVisible()
  await page.evaluate(() => (window as unknown as { __localReady: () => void }).__localReady())
  await expect(loading).toHaveCount(0)
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  expect(answer).not.toBe('')
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __localSay: (t: string) => boolean }).__localSay(w), answer)
    return state.learners[0].lifetime_stars
  }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(20)
  await expect.poll(() => state.extraLevels.l1?.tagalog?.level).toBe(1)
  expect(await page.evaluate(() => (window as unknown as { __localHeard: string[] }).__localHeard)).toContain('tagalog')
  // The browser's own recognizer was never needed for Tagalog.
  expect(await page.evaluate(() => (window as unknown as { __rec: { lang: string } | null }).__rec?.lang ?? null)).not.toBe('fil-PH')
})

test('if on-device listening can’t load, the language uses the browser’s listening instead', async ({ page }) => {
  await page.addInitScript(FAKE_WHISPER)
  await page.addInitScript(() => {
    const w = window as unknown as { __whisperFake: { load: () => Promise<void> } }
    w.__whisperFake.load = async () => { throw new Error('no WebAssembly here') }
  })
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'tagalog', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __rec: { lang: string } | null }).__rec?.lang ?? null)).toBe('fil-PH')
  await expect(page.getByTestId('listener-loading')).toHaveCount(0)
  await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), answer)
    return state.learners[0].lifetime_stars
  }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(20)
})

test('a learner on a language that was taken away opens on Reading', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Maius', mode: 'portuguese' })] })
  await signIn(page)
  await expect(page.getByRole('group', { name: 'What Maius practices today' }).getByRole('button', { name: /Reading/ }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Play as Maius' }).click()
  await expect(page.getByText(/Read|Say/).first()).toBeVisible()
})

test('Japanese is shown in English letters and heard in Japanese script', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'japanese', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: '👀 Reveal the Japanese' }).click()
  const shown = await page.getByTestId('answer-word').innerText()
  expect(shown).toMatch(/^[a-z' ]+$/)
  const native: Record<string, string> = { konnichiwa: 'こんにちは', arigatou: 'ありがとう', onegaishimasu: 'お願いします', hai: 'はい', iie: 'いいえ',
    sayounara: 'さようなら', 'ohayou gozaimasu': 'おはようございます', oyasuminasai: 'おやすみなさい', sumimasen: 'すみません', gomennasai: 'ごめんなさい' }
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), native[shown] ?? shown)
    return state.learners[0].lifetime_stars
  }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(20)
})

test('an older database (before update 017) only offers the first three subjects', async ({ page }) => {
  await mockSupabase(page, { subjects: ['reading', 'spanish', 'spelling'], learners: [learner({ id: 'l1', display_name: 'Olivia' })] })
  await signIn(page)
  const card = page.getByRole('group', { name: 'What Olivia practices today' })
  await expect(card).toContainText('Spanish')
  await card.getByRole('button', { name: /Languages:/ }).click()
  await expect(page.getByRole('group', { name: 'Choose a language' }).getByRole('button', { name: /Level/ })).toHaveText([/Spanish/])
})

test('Help has release notes and the version history', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia' })] })
  await signIn(page)
  await page.getByRole('button', { name: /Help/ }).click()
  await page.getByRole('tab', { name: /What’s new/ }).click()
  await expect(page.getByRole('region', { name: `Version ${pkg.version}` })).toContainText('Latest')
  await expect(page.getByRole('region', { name: 'Version 1.0.0' })).toContainText('First release')
})

test('admin counts learners on every language and shows only the subjects in use', async ({ page }) => {
  const state = await mockSupabase(page, { admin: true, learners: [learner({ id: 'l1', display_name: 'Ethan' }), learner({ id: 'l2', display_name: 'Maius', mode: 'tagalog' })] })
  state.extraLevels.l2 = { tagalog: { level: 4, best: 4 } }
  await signIn(page, 'admin@example.com')
  await page.getByRole('button', { name: /Admin/ }).click()
  await expect(page.getByText('Reading / Spelling / Languages')).toBeVisible()
  await expect(page.getByText('🇵🇭 1')).toBeVisible()
  const table = page.locator('table').filter({ hasText: 'Levels' })
  await expect(table.locator('th')).toContainText(['Levels', '📖 Reading', '🇪🇸 Spanish', '🐝 Spelling', '🇵🇭 Tagalog'])
  await expect(table.locator('th', { hasText: 'Korean' })).toHaveCount(0)
})

test('the language list: open it, pick Tagalog, and the tile shows Tagalog right away (card and practice)', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', spanish_level: 11 })] })
  await signIn(page)
  const card = page.getByRole('group', { name: 'What Ethan practices today' })
  await expect(card.getByRole('button', { name: /Languages: Spanish/ })).toContainText('5 languages')
  await card.getByRole('button', { name: /Languages:/ }).click()
  const list = page.getByRole('group', { name: 'Choose a language' })
  await expect(list.getByRole('button', { name: /Level/ })).toHaveCount(5)
  await list.getByRole('button', { name: /Tagalog/ }).click()
  await expect(list).toHaveCount(0)
  await expect(card.getByRole('button', { name: /Languages: Tagalog \(practicing now\)/ })).toBeVisible()
  await expect.poll(() => state.learners[0].mode, { timeout: 8000 }).toBe('tagalog')
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  const tabs = page.getByRole('group', { name: 'What to practice today' })
  await tabs.getByRole('button', { name: /Languages:/ }).click()
  await page.getByRole('group', { name: 'Choose a language' }).getByRole('button', { name: /Japanese/ }).click()
  await expect(tabs.getByRole('button', { name: /Languages: Japanese \(practicing now\)/ })).toBeVisible()
  await expect(page.getByText('Say this English word in Japanese')).toBeVisible()
  // Escape closes the list without choosing.
  await tabs.getByRole('button', { name: /Languages:/ }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('group', { name: 'Choose a language' })).toHaveCount(0)
})

test('Iris says language words in her own voice, slower, at full volume; Account can switch to a native voice', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog' })] })
  await page.addInitScript(() => {
    const said: string[] = []
    ;(window as unknown as { __said: string[] }).__said = said
    const synth = window.speechSynthesis
    synth.speak = (u: SpeechSynthesisUtterance) => { said.push(`${u.lang}|${u.rate.toFixed(2)}|${u.volume}|${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 5) }
    synth.getVoices = () => []
  })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  const said = () => page.evaluate(() => (window as unknown as { __said: string[] }).__said)
  // "<English> is" or "In Tagalog, you'd say:", then the word itself.
  const word = async () => {
    const all = await said()
    const i = all.findIndex((x) => / is$|you'd say:$/.test(x))
    return i >= 0 ? all[i + 1] ?? null : null
  }
  await expect.poll(async () => {
    if (!(await word())) await page.getByRole('button', { name: /Ask Iris/ }).click()
    return word()
  }, { timeout: 10000, intervals: [1000] }).toMatch(/^en-US\|0\.85\|1\|\S/)
  expect((await said()).every((x) => x.startsWith('en-US|') && x.split('|')[2] === '1')).toBe(true)
  // Account: a native speaker voice instead.
  await page.goto('/Language-Stars/')
  await page.getByRole('button', { name: /Account/ }).click()
  const choice = page.getByTestId('language-voice')
  await expect(choice.getByRole('radio', { name: /^Iris/ })).toBeChecked()
  await choice.getByRole('radio', { name: /native speaker/ }).check()
  expect(await page.evaluate(() => localStorage.getItem('language-stars.language-voice'))).toBe('native')
})

test('Ask Iris: the answer and how to say it show big, the sentence sits under the card, the word card is centred', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'spanish', spanish_level: 11 })] })
  await page.setViewportSize({ width: 700, height: 900 })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await expect(page.getByText('Say this English word in Spanish')).toBeVisible()
  await expect(page.getByTestId('hold-to-talk')).toHaveCount(0)
  await page.getByRole('button', { name: /Ask Iris/ }).click()
  await expect(page.getByTestId('answer-word')).toBeVisible()
  await expect(page.getByTestId('answer-sound')).toBeVisible()
  // Asking Iris doesn't switch to Hold to talk.
  await expect(page.getByTestId('hold-to-talk')).toHaveCount(0)
  const panel = page.getByTestId('mic-panel')
  // The sentence is under the word card, not inside it, and smaller than the word.
  const phrase = page.getByTestId('phrase')
  if (await phrase.count()) {
    const card = (await page.getByTestId('answer').boundingBox())!
    const p = (await phrase.boundingBox())!
    expect(p.y).toBeGreaterThan(card.y + card.height)
  }
  // The word card is centred over the buttons.
  const cardBox = (await page.getByText('Say this English word in Spanish').locator('xpath=..').boundingBox())!
  const panelBox = (await panel.boundingBox())!
  expect(Math.abs(cardBox.x + cardBox.width / 2 - (panelBox.x + panelBox.width / 2))).toBeLessThan(3)
})

test('three missed tries switch to Hold to talk for that word; Back to listening and the next word switch back', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'spanish', spanish_level: 1 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await expect(page.getByText('Say this English word in Spanish')).toBeVisible()
  const hold = page.getByTestId('hold-to-talk')
  const say = (t: string) => page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), t)
  await expect(hold).toHaveCount(0)
  await expect.poll(async () => { await say('banana'); return hold.count() }, { timeout: 10000, intervals: [700] }).toBe(1)
  const panel = page.getByTestId('mic-panel')
  await expect(panel.getByRole('status')).toContainText('Hold 🎤 and say')
  // Back to listening: no holding needed.
  await panel.getByTestId('back-to-listening').click()
  await expect(hold).toHaveCount(0)
  // Three more misses: Hold to talk again; the next word starts with normal listening.
  await expect.poll(async () => { await say('banana'); return hold.count() }, { timeout: 10000, intervals: [700] }).toBe(1)
  await page.getByRole('button', { name: /Next/ }).click()
  await expect(hold).toHaveCount(0)
})

test('Hold to talk with on-device listening: what was said is written down after letting go, and counts', async ({ page }) => {
  await page.addInitScript(FAKE_WHISPER)
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'tagalog', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await page.evaluate(() => { const w = window as unknown as { __localReady: () => void; __whisperDelay: number }; w.__localReady(); w.__whisperDelay = 1500 })
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  const localSay = (t: string, pause = true) => page.evaluate(([w, p]) => (window as unknown as { __localSay: (t: string, p: boolean) => boolean }).__localSay(w as string, p as boolean), [t, pause] as const)
  const hold = page.getByTestId('hold-to-talk')
  // Three wrong tries: Hold to talk.
  await expect.poll(async () => { await localSay('saging'); return hold.count() }, { timeout: 20000, intervals: [2200] }).toBe(1)
  await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  await page.waitForTimeout(500)
  await hold.hover()
  await page.mouse.down()
  await expect(hold).toContainText('Listening… let go when done')
  await expect.poll(() => localSay(answer, false)).toBe(true)
  await page.mouse.up()
  // Whisper needs 1.5 s after letting go: the answer still counts.
  await expect.poll(() => state.learners[0].lifetime_stars, { timeout: 8000 }).toBeGreaterThan(20)
})

test('Hold to talk with on-device listening: a misspelled right answer is checked after letting go, and counts', async ({ page }) => {
  await page.addInitScript(FAKE_WHISPER)
  await page.addInitScript(() => localStorage.setItem('language-stars.hold-to-talk-v2', '1'))
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'tagalog', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await page.evaluate(() => { const w = window as unknown as { __localReady: () => void; __whisperDelay: number }; w.__localReady(); w.__whisperDelay = 800 })
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  const localSay = (t: string, pause = true) => page.evaluate(([w, p]) => (window as unknown as { __localSay: (t: string, p: boolean) => boolean }).__localSay(w as string, p as boolean), [t, pause] as const)
  const hold = page.getByTestId('hold-to-talk')
  await expect(hold).toBeVisible()
  await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  await page.evaluate((a) => {
    ;(window as unknown as { __scoreFor: (t: string[]) => number[] }).__scoreFor = (texts) => texts.map((t, i) => (i === texts.length - 1 ? -0.8 : t === a ? -1.5 : -5.0))
  }, answer)
  await page.waitForTimeout(700)
  await hold.hover()
  await page.mouse.down()
  await expect(hold).toContainText('Listening… let go when done')
  await expect.poll(() => localSay('Dao?', false)).toBe(true)
  await page.mouse.up()
  // Written down after letting go ("Dao?" isn't the answer as spelled), then checked: it counts.
  await expect.poll(() => state.learners[0].lifetime_stars, { timeout: 8000 }).toBeGreaterThan(20)
  const scored = await page.evaluate(() => (window as unknown as { __scored: string[][] }).__scored)
  expect(scored.at(-1)![0]).toBe(answer)
})

test('asking Iris again and again gives more pronunciation help', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'japanese' })] })
  await page.addInitScript(() => {
    localStorage.setItem('language-stars.language-voice', 'native')
    const said: string[] = []
    ;(window as unknown as { __said: string[] }).__said = said
    const synth = window.speechSynthesis
    synth.speak = (u: SpeechSynthesisUtterance) => { said.push(`${u.lang}|${u.rate.toFixed(2)}|${u.text}`); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 5) }
    synth.getVoices = () => []
  })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  const ask = page.getByRole('button', { name: /Ask Iris|Slower|Piece by piece/ })
  await ask.click()
  await expect(ask).toContainText('Slower, please')
  await page.waitForTimeout(800) // presses closer than 0.7 s apart count as one
  await ask.click()
  await expect(page.getByText(/🐢 Sounds like:/)).toBeVisible()
  await expect(ask).toContainText('Piece by piece')
  await page.waitForTimeout(800)
  await ask.click()
  await expect(page.getByRole('status').filter({ hasText: 'Piece by piece' })).toBeVisible()
  // Slow Japanese, and single pieces (kana beats) said on their own. Iris says them after her
  // introduction, so wait for them rather than checking at once (slower machines lag behind).
  const said = () => page.evaluate(() => (window as unknown as { __said: string[] }).__said)
  await expect.poll(async () => (await said()).some((x) => x.startsWith('ja-JP|0.6')), { timeout: 10000 }).toBe(true)
  await expect.poll(async () => (await said()).filter((x) => x.startsWith('ja-JP|0.60|')).some((x) => [...x.split('|')[2]].length <= 2), { timeout: 10000 }).toBe(true)
})

test('progress handles every language: subject filter, level charts per scale, and a table by subject', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'korean', reading_level: 12, reading_best: 12 })] })
  state.extraLevels.l1 = { korean: { level: 3, best: 3 }, french: { level: 2, best: 2 } }
  const at = (d: number) => new Date(Date.now() - d * 86400000).toISOString()
  const round = (mode: string, d: number, level: number) => ({ learner_id: 'l1', mode, level, level_after: level, items: 10, clean: 8, coached: 1, skipped: 1, questions: 0, questions_right: 0, stars: 8, seconds: 240, created_at: at(d) })
  state.rounds.push(round('reading', 5, 12), round('korean', 3, 2), round('korean', 1, 3), round('french', 2, 2))
  await signIn(page)
  await page.getByRole('button', { name: "Olivia's progress" }).click()
  const dialog = page.getByRole('dialog', { name: /Olivia’s progress/ })
  const filter = dialog.getByRole('group', { name: 'Show subject' })
  // French rounds from before it was taken away don't get a filter of their own.
  await expect(filter.getByRole('button')).toHaveText(['🌈 All subjects', '📖 Reading', '🇰🇷 Korean'])
  await expect(dialog.getByText('Language level', { exact: true })).toBeVisible()
  const table = dialog.locator('table').filter({ hasText: 'By subject' })
  await expect(table).toContainText('Korean')
  await expect(table.locator('tr', { hasText: 'Korean' })).toContainText('3 / 30')
  await filter.getByRole('button', { name: '🇰🇷 Korean' }).click()
  await expect(dialog.locator('table').filter({ hasText: 'Recent rounds' }).locator('tbody tr')).toHaveCount(2)
  await expect(table).toHaveCount(0)
})

test('admin shows practice by subject', async ({ page }) => {
  const state = await mockSupabase(page, { admin: true, learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog' })] })
  state.rounds.push({ learner_id: 'l1', mode: 'tagalog', level: 1, level_after: 1, items: 10, clean: 6, stars: 6, seconds: 300, created_at: new Date().toISOString() })
  await signIn(page, 'admin@example.com')
  await page.getByRole('button', { name: /Admin/ }).click()
  const t = page.locator('table').filter({ hasText: 'Practice by subject' })
  await expect(t.locator('tr', { hasText: 'Tagalog' })).toContainText('60%')
})

test('language levels still save on a database that refuses "insert or update" (before update 019)', async ({ page }) => {
  const state = await mockSupabase(page, { upsertDenied: true, learners: [learner({ id: 'l1', display_name: 'Daniel', mode: 'tagalog' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Edit Daniel' }).click()
  await page.getByRole('button', { name: '🇵🇭 Tagalog level up' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect.poll(() => state.extraLevels.l1?.tagalog?.level).toBe(2)
  // The language is still offered afterwards.
  await page.getByRole('group', { name: 'What Daniel practices today' }).getByRole('button', { name: /Languages: Tagalog/ }).click()
  await expect(page.getByRole('group', { name: 'Choose a language' }).getByRole('button', { name: /Level/ })).toHaveCount(5)
})

test('collect them all: album from the card, fill a gap, a mystery sticker, a legend on the wall, passport stamps', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', age_group: '7-8', lifetime_stars: 150, spendable_stars: 20, reading_level: 26, reading_best: 26 })] })
  await signIn(page)
  // Children: one collection button, stickers first, stamps underneath.
  await expect(page.getByRole('button', { name: /Ethan's collection/ })).toContainText('0 stickers')
  await expect(page.getByRole('button', { name: /Ethan's collection/ })).toContainText('2 stamps')
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  const album = page.getByRole('dialog', { name: /Ethan's collection/ })
  await expect(album).toContainText('Say it. Star it. Collect it!')
  const treats = album.getByRole('region', { name: 'Cute Treats set' })
  await expect(treats).toContainText('0/14')
  await treats.getByRole('button', { name: /Get the common Cute Treats sticker/ }).first().click()
  await expect(treats).toContainText('1/14')
  await treats.getByRole('button', { name: /Mystery/ }).click()
  await expect(album.getByRole('status')).toContainText('Surprise!')
  await expect(treats).toContainText('2/14')
  const legends = album.getByRole('region', { name: 'Legendary stickers' })
  await legends.getByRole('button', { name: 'Put on my wall' }).first().click()
  await expect(legends).toContainText('✓ On your wall')
  await expect.poll(() => state.learners[0].stickers.length).toBe(3)
  await expect.poll(() => (state.learners[0].stickers as { item?: string }[]).map((s) => s.item ?? '').filter((i) => i.startsWith('legend-')).length).toBe(1)
  await album.getByRole('tab', { name: /Passport/ }).click()
  const reading = album.getByRole('region', { name: 'Reading passport page' })
  await expect(reading.getByRole('listitem', { name: 'Reading Level 25 stamp' })).toBeVisible()
  await expect(reading.getByRole('listitem', { name: 'Reading Level 50 stamp (not yet)' })).toBeVisible()
})

test('combos: five clean answers in a row earn double stars', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 41, spendable_stars: 3 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  const badge = page.getByLabel(/5 in a row, double stars/)
  await expect.poll(async () => {
    if (await badge.isVisible()) return true
    const keep = page.getByRole('button', { name: /Keep Reading/ })
    if (await keep.isVisible()) await keep.click()
    const prompt = await page.getByRole('status').filter({ hasText: /Say ".+"!/ }).first().innerText({ timeout: 1000 }).catch(() => '')
    const target = /Say "(.+?)"!/.exec(prompt)?.[1]
    if (target) await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), target)
    return badge.isVisible()
  }, { timeout: 60000, intervals: [700] }).toBe(true)
  // Five words and one bonus star.
  await expect.poll(() => state.learners[0].lifetime_stars).toBeGreaterThanOrEqual(41 + 6)
})

const pastRound = (daysAgo: number, over: Record<string, unknown> = {}) => ({
  learner_id: 'l1', mode: 'reading', level: 1, level_after: 1, items: 10, clean: 9, coached: 1, skipped: 0, stars: 9,
  questions: 0, questions_right: 0, seconds: 240, created_at: new Date(Date.now() - daysAgo * 86400000).toISOString(), ...over,
})

test('quests & badges tab: streak, today’s quests, weekly quest and badges with progress', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', rewards: { streak: 3, streakDay: new Date().toISOString().slice(0, 10), shields: 1 } })] })
  state.rounds.push(pastRound(2), pastRound(1), pastRound(0))
  await signIn(page)
  const chip = page.getByRole('button', { name: "Olivia's quests and badges" })
  await chip.click()
  const album = page.getByRole('dialog', { name: /Olivia's collection/ })
  await expect(album.getByRole('tab', { name: /Quests/ })).toHaveAttribute('aria-selected', 'true')
  await expect(album.getByRole('region', { name: 'Streak' })).toContainText('1/2 shields')
  const quests = album.getByRole('region', { name: "Today's quests" })
  await expect(quests.getByRole('listitem')).toHaveCount(4)
  const badges = album.getByRole('region', { name: 'Badges' })
  await expect(badges.getByRole('listitem', { name: 'Word Power' })).toContainText('27/100')
  await expect(badges.getByRole('listitem', { name: 'Secret badge' }).first()).toBeVisible()
})

test('finishing a round pays a new badge once and shows it in the celebration', async ({ page }) => {
  // Each Reading word holds a moment on its picture and sentence, so a full round takes longer.
  test.setTimeout(100_000)
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 41, spendable_stars: 3 })] })
  for (let i = 0; i < 11; i++) state.rounds.push(pastRound(20 + i))
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  const party = page.getByRole('dialog', { name: /Great round, Ethan!|Ethan graduated!/ })
  await expect.poll(async () => {
    if (await party.isVisible()) return true
    const keep = page.getByRole('button', { name: /Keep Reading/ })
    if (await keep.isVisible()) await keep.click()
    const prompt = await page.getByRole('status').filter({ hasText: /Say ".+"!/ }).first().innerText({ timeout: 1000 }).catch(() => '')
    const target = /Say "(.+?)"!/.exec(prompt)?.[1]
    if (target) await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), target)
    return party.isVisible()
  }, { timeout: 85000, intervals: [700] }).toBe(true)
  await expect(party).toContainText('Bronze badge: Word Power')
  await expect.poll(() => ((state.learners[0].rewards?.claimed as string[] | undefined) ?? []).includes('b:words:bronze')).toBe(true)
})

test('before update 020, quests and badges show but nothing is paid', async ({ page }) => {
  const state = await mockSupabase(page, { noRewards: true, learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  for (let i = 0; i < 12; i++) state.rounds.push(pastRound(20 + i))
  await signIn(page)
  await page.getByRole('button', { name: "Ethan's quests and badges" }).click()
  await expect(page.getByText(/paid once database update 020/)).toBeVisible()
})

test('star map: a sky per subject with constellations that light up', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 14, reading_best: 14 })] })
  await signIn(page)
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  const album = page.getByRole('dialog', { name: /Ethan's collection/ })
  await album.getByRole('tab', { name: /Star map/ }).click()
  await expect(album.getByTestId('sky-count')).toHaveText('⭐ 13 of 100 stars lit')
  await expect(album).toContainText('1 of 10 constellations complete')
  await expect(album.getByTestId('constellation-count').nth(0)).toHaveText('10/10 ⭐')
  await expect(album.getByTestId('constellation-count').nth(1)).toHaveText('3/10 ⭐')
  await expect(album.getByText('Lit: level passed')).toBeVisible()
  await expect(album.getByRole('img', { name: /The Seedling: levels 1 to 10, 10 of 10 stars lit/ })).toBeVisible()
  await expect(album.getByRole('img', { name: /The Kite: levels 11 to 20, 3 of 10 stars lit/ })).toBeVisible()
})

test('wall scenes: locked ones say how to unlock them; an unlocked one is saved', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 1500 })] })
  await signIn(page)
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  await page.getByRole('dialog', { name: /Ethan's collection/ }).getByRole('button', { name: '🖼️ My wall' }).click()
  await page.getByRole('button', { name: /Scene/ }).click()
  const scenes = page.getByRole('group', { name: 'Choose a scene' })
  await expect(scenes.getByRole('button', { name: /Beach/ })).toBeDisabled()
  await expect(scenes).toContainText('Complete any sticker set')
  await scenes.getByRole('button', { name: /Outer space/ }).click()
  await expect.poll(() => (state.learners[0].rewards as { scene?: string } | undefined)?.scene).toBe('space')
  await expect(page.getByRole('button', { name: /Print/ })).toBeVisible()
})

test('family goal: a parent sets it on the learner list, and stickers can be given to a sibling', async ({ page }) => {
  const state = await mockSupabase(page, { family: null, learners: [
    learner({ id: 'l1', display_name: 'Ethan', stickers: [{ id: 's1', emoji: '🧁', label: 'Cupcake Cutie', item: 'treats-cupcake-cutie', x: 10, y: 10, rot: 0, spent: 1 }] }),
    learner({ id: 'l2', display_name: 'Olivia' }),
  ] })
  await signIn(page)
  await page.getByRole('button', { name: /Set a family goal/ }).click()
  await page.getByRole('button', { name: '2,000 ⭐' }).click()
  await page.getByRole('button', { name: 'Start the goal' }).click()
  const goal = page.getByRole('region', { name: 'Family goal' })
  await expect(goal).toContainText('Family movie night')
  await expect(goal).toContainText('0 of 2,000 ⭐')
  expect(state.family?.target).toBe(2000)

  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  const gift = page.getByRole('region', { name: 'Give a sticker' })
  await gift.getByRole('button', { name: /Give/ }).click()
  await expect(page.getByRole('status')).toContainText('now on Olivia')
  await expect.poll(() => state.learners[1].stickers.length).toBe(1)
  await expect.poll(() => state.learners[0].stickers.length).toBe(0)
})

test('before update 021 there is no family goal card', async ({ page }) => {
  await mockSupabase(page, { familyGoals: false, learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await expect(page.getByRole('button', { name: 'Play as Ethan' })).toBeVisible()
  await expect(page.getByText(/family goal/i)).toHaveCount(0)
})

test('feedback can be typed or spoken, and is sent with a reply address', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: '💬 Feedback' }).click()
  const dialog = page.getByRole('dialog', { name: /Send feedback/ })
  await dialog.getByRole('radio', { name: /Problem/ }).click()
  await dialog.locator('#fb-text').fill('The tiger sticker')
  await dialog.getByTestId('fb-speak').click()
  await expect(dialog.getByText('Listening… say your feedback.')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('is missing from my album'))).toBe(true)
  await expect(dialog.locator('#fb-text')).toHaveValue('The tiger sticker is missing from my album')
  await dialog.getByTestId('fb-stop').click()
  await expect(dialog.getByRole('checkbox', { name: /email me back/ })).toBeChecked()
  await dialog.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(dialog.getByText('Thank you!')).toBeVisible()
  expect(state.feedback[0]).toMatchObject({ kind: 'problem', message: 'The tiger sticker is missing from my album', spoken: true, reply_to: 'parent@example.com', page: 'learner list' })
})

test('feedback can also be sent from Help during practice', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByTitle('What this level means').click()
  await page.getByRole('dialog', { name: /How Language Stars works/ }).getByRole('button', { name: '💬 Feedback' }).click()
  const dialog = page.getByRole('dialog', { name: /Send feedback/ })
  await dialog.locator('#fb-text').fill('More dinosaur words please')
  await dialog.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(dialog.getByText('Thank you!')).toBeVisible()
  expect(state.feedback[0]).toMatchObject({ kind: 'idea', spoken: false })
  expect(String(state.feedback[0].page)).toMatch(/^practice · reading L1/)
})

test('a language the browser can’t listen in falls back to English listening instead of "microphone blocked"', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog', lifetime_stars: 20 })] })
  await page.addInitScript(() => { (window as unknown as { __noLangs: string[] }).__noLangs = ['fil-PH'] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  expect(answer).not.toBe('')
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), answer)
    return state.learners[0].lifetime_stars
  }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(20)
  expect(await page.evaluate(() => (window as unknown as { __rec: { lang: string } }).__rec.lang)).toBe('en-PH')
  await expect(page.getByText(/Microphone is off/)).toHaveCount(0)
  expect(state.problems.filter((p) => p.kind === 'mic')).toHaveLength(0)
})

test('admin: read feedback and set up email alerts', async ({ page }) => {
  const state = await mockSupabase(page, { admin: true, learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  state.feedback.push({ id: 'f1', kind: 'idea', message: 'Add Italian please', spoken: true, reply_to: 'mom@example.com', page: 'learner list',
    device: 'iPhone · Safari', app_version: '1.12.0', created_at: new Date().toISOString(), read_at: null, user: 'abc123' })
  await signIn(page)
  await page.getByRole('button', { name: /Admin/ }).click()
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: /Feedback/ }).click()
  const list = page.getByRole('list', { name: 'Feedback messages' })
  await expect(list).toContainText('Add Italian please')
  await expect(list.getByRole('link', { name: 'mom@example.com' })).toBeVisible()
  await list.getByRole('button', { name: 'Mark read' }).click()
  await expect.poll(() => state.feedback[0].read_at).not.toBeNull()

  await expect(page.getByLabel('Send alerts to')).toHaveValue('parent@example.com')
  await page.getByLabel(/Resend API key/).fill('sk_wrong')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/starts with re_/)).toBeVisible()
  await page.getByLabel(/Resend API key/).fill('re_123456789abc')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('saved ✓')).toBeVisible()
  expect(state.alerts).toMatchObject({ to_email: 'parent@example.com', has_key: true })
  await page.getByRole('button', { name: 'Send test email' }).click()
  await expect(page.getByText(/Test email sent to parent@example.com/)).toBeVisible()
  await expect(page.getByText('Language Stars: test email')).toBeVisible()
})

test('sticker wall: each sticker shows its level, can be grown, and the shop opens from the wall', async ({ page }) => {
  const stickers = [0, 4].map((g, i) => ({ id: `s${i}`, emoji: '🦄', label: 'Unicorn', x: 20 + i * 30, y: 30, rot: 0, growCount: g }))
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', stickers, spendable_stars: 9 })] })
  await signIn(page)
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  await page.getByRole('dialog', { name: /Ethan's collection/ }).getByRole('button', { name: '🖼️ My wall' }).click()
  const wall = page.getByRole('dialog', { name: /Ethan's stickers/ })
  await expect(wall.locator('.placed-sticker', { hasText: 'Lv 1' })).toHaveCount(1)
  await expect(wall.locator('.placed-sticker', { hasText: 'Lv 5' })).toHaveCount(1)
  await wall.getByRole('button', { name: 'Unicorn, level 1' }).click()
  await wall.getByRole('button', { name: /Grow to Level 2 · 1 ⭐/ }).click()
  await expect(wall.getByRole('button', { name: 'Unicorn, level 2' })).toBeVisible()
  await expect.poll(() => (state.learners[0].stickers as { id: string; growCount: number }[]).find((x) => x.id === 's0')?.growCount).toBe(1)
  await wall.getByRole('button', { name: '🔢 Levels' }).click()
  await expect(wall.locator('.placed-sticker', { hasText: 'Lv' })).toHaveCount(0)

  await wall.getByRole('button', { name: '🏪 Shop' }).click()
  const shop = page.getByRole('dialog', { name: /Sticker Shop/ })
  await expect(shop).toBeVisible()
  await expect(shop).toContainText('Lv 2')
  await expect(shop.getByRole('button', { name: /Switch learner/ })).toHaveCount(0)
  await shop.getByRole('button', { name: 'Back to my wall' }).click()
  await expect(shop).toBeHidden()
  await expect(wall).toBeVisible()
})

test('sticker wall: the saved view is how practice shows the stickers', async ({ page }) => {
  const stickers = [{ id: 's0', emoji: '🦄', label: 'Unicorn', x: 50, y: 50, rot: 0, growCount: 0 }]
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', stickers })] })
  await signIn(page)
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  await page.getByRole('dialog', { name: /Ethan's collection/ }).getByRole('button', { name: '🖼️ My wall' }).click()
  const wall = page.getByRole('dialog', { name: /Ethan's stickers/ })
  await wall.getByLabel('Sticker zoom').fill('0.3')
  await expect(wall.getByText(/Tap 💾 Save view/)).toBeVisible()
  await wall.getByRole('button', { name: '💾 Save view' }).click()
  await expect(wall.getByText(/Saved ✓/)).toBeVisible()
  await expect.poll(() => (state.learners[0].rewards as { wall?: { zoom: number } } | undefined)?.wall?.zoom).toBe(0.3)
  await wall.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('dialog', { name: /Ethan's collection/ }).getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  const sticker = page.locator('.placed-sticker').first()
  await expect(sticker).toBeVisible()
  const px = await sticker.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  expect(px).toBeLessThan(20)
})

for (const how of ['language-not-supported', 'silent'] as const) {
  test(`Tagalog in a browser that ${how === 'silent' ? 'hears a voice but returns no words' : 'says the language isn’t supported'} switches to English listening`, async ({ page }) => {
    const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog', lifetime_stars: 20 })] })
    if (how === 'language-not-supported') {
      await page.addInitScript(() => { Object.assign(window, { __noLangs: ['fil-PH'], __noLangsError: 'language-not-supported' }) })
    }
    await signIn(page)
    await page.getByRole('button', { name: 'Play as Ethan' }).click()
    await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
    const answer = await page.getByTestId('answer-word').innerText()
    if (how === 'silent') {
      await expect.poll(() => page.evaluate(() => (window as unknown as { __rec?: { lang: string; running: boolean } }).__rec?.running && (window as unknown as { __rec: { lang: string } }).__rec.lang)).toBe('fil-PH')
      for (let i = 0; i < 3; i++) await page.evaluate(() => (window as unknown as { __speechStart: () => boolean }).__speechStart())
    }
    await expect(page.getByText(/can’t listen in Tagalog/)).toBeVisible()
    await expect.poll(async () => {
      await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), answer)
      return state.learners[0].lifetime_stars
    }, { timeout: 15000, intervals: [700] }).toBeGreaterThan(20)
    expect(await page.evaluate(() => (window as unknown as { __rec: { lang: string } }).__rec.lang)).toBe('en-PH')
  })
}

test('admin: problems an update already fixed are resolved automatically; only pending ones show', async ({ page }) => {
  const state = await mockSupabase(page, { admin: true, learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  const base = { heard: [], seconds: 20, level: 1, log: null, created_at: new Date().toISOString(), resolved_at: null, learner: 'a9ea3f', learner_kind: 'self', reporter: 'abc' }
  state.problems.push(
    { ...base, id: 'old', kind: 'mic', mode: 'tagalog', item: 'yes → oo', detail: 'MIC_ERR service-not-allowed', device: 'Mac · Safari', app_version: '1.9.0 (build 63)' },
    { ...base, id: 'perm', kind: 'mic', mode: 'spanish', item: 'a bank → un banco', detail: 'MIC_ERR not-allowed', device: 'iPhone · Safari', app_version: '1.8.3' },
    { ...base, id: 'new', kind: 'error', mode: null, item: '#/', detail: 'TypeError: boom', device: 'Mac · Chrome', app_version: `${pkg.version} (build 70)` },
  )
  await signIn(page, 'admin@example.com')
  await page.getByRole('button', { name: /Admin/ }).click()
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: /Problems/ }).click()
  const problems = page.locator('#problems')
  await expect(problems.getByRole('tab', { name: /To do/ })).toContainText('1')
  await expect(problems).toContainText('TypeError: boom')
  await expect(problems).not.toContainText('yes → oo')
  await expect(problems).toContainText(/2 reports were already fixed by an update/)
  expect(state.problems.filter((p) => p.resolved_at).map((p) => p.id).sort()).toEqual(['old', 'perm'])
  // Copying for Claude moves it to "Sent to fix", so To do is empty.
  await problems.getByRole('button', { name: '📋 Copy for Claude' }).click()
  await expect(problems.getByText('Nothing to do 🎉', { exact: false })).toBeVisible()
  await problems.getByRole('tab', { name: /Sent to fix/ }).click()
  await expect(problems).toContainText('Sent to Claude')
  await expect(problems).toContainText('TypeError: boom')
  await problems.getByRole('button', { name: '✓ Mark as fixed' }).click()
  await problems.getByRole('tab', { name: /Done/ }).click()
  await expect(problems).toContainText('Fixed in 1.12.0')
  await expect(problems).toContainText('Not an app bug')
  await expect(problems).toContainText('Marked fixed')
})

test('sign-in says “passkey” and names how this device confirms it', async ({ browser }) => {
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15' })
  const page = await ctx.newPage()
  await page.addInitScript(FAKE_SPEECH)
  await page.addInitScript(() => { const P = (window as unknown as { PublicKeyCredential?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } }).PublicKeyCredential; if (P) P.isUserVerifyingPlatformAuthenticatorAvailable = async () => true })
  await mockSupabase(page)
  await page.goto('./')
  await expect(page.getByRole('button', { name: '🔑 Sign in with a passkey' })).toBeVisible()
  await expect(page.getByTestId('passkey-hint')).toContainText('On this Mac you’ll confirm with Touch ID or your Mac password.')
  await page.getByRole('button', { name: 'What’s a passkey?' }).click()
  await expect(page.getByText(/A passkey replaces your password/)).toContainText('Apple Passwords')
  await expect(page.getByText('Face ID', { exact: false })).toHaveCount(0)
  await ctx.close()
})

test('Chrome / Edge: Install opens the browser’s own install dialog (sign-in page and learner list)', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    w.__prompts = 0
    w.__fireInstall = (outcome: string) => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>
      e.prompt = async () => { w.__prompts = (w.__prompts as number) + 1 }
      e.userChoice = Promise.resolve({ outcome })
      window.dispatchEvent(e)
    }
  })
  await page.goto('./')
  await page.getByText('More options').click()
  const fire = (outcome: string) => page.evaluate((o) => (window as unknown as { __fireInstall: (o: string) => void }).__fireInstall(o), outcome)
  await expect(page.getByRole('button', { name: 'How?' })).toBeVisible()
  await fire('dismissed')
  await page.getByRole('button', { name: 'Install', exact: true }).click()
  await expect(page.getByText(/You can install it any time/)).toBeVisible()
  await fire('accepted')
  await page.getByRole('button', { name: 'Install', exact: true }).click()
  await expect(page.getByText('✓ Language Stars is installed.')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __prompts: number }).__prompts)).toBeGreaterThan(1)

  await page.reload()
  await signIn(page)
  await expect(page.getByRole('button', { name: 'Play as Ethan' })).toBeVisible()
  await expect(page.getByRole('button', { name: '📲 Install app' })).toHaveCount(0)
  await fire('accepted')
  await page.getByRole('button', { name: '📲 Install app' }).click()
  await expect(page.getByRole('button', { name: '📲 Install app' })).toHaveCount(0)
})

test('iPhone (iOS 26 Safari): “Show me” points at the ⋯ button and lists the steps', async ({ browser }) => {
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await page.addInitScript(FAKE_SPEECH)
  await mockSupabase(page)
  await page.goto('./')
  await page.getByText('More options').click()
  await page.getByRole('button', { name: 'Show me' }).click()
  const guide = page.getByRole('dialog', { name: /Home Screen/ })
  await expect(guide).toContainText('Tap ⋯ at the bottom right of Safari')
  await expect(guide).toContainText('Open as Web App')
  await expect(guide.getByText('Tap ⋯ down here, then Share')).toBeVisible()
  await guide.getByRole('button', { name: 'Got it' }).click()
  await expect(guide).toBeHidden()
  await ctx.close()
})

test('on a phone the language button is a full-width, easy-to-tap row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog' })] })
  await signIn(page)
  const lang = page.getByRole('group', { name: 'What Ethan practices today' }).getByRole('button', { name: /Languages:/ })
  const box = (await lang.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(52)
  expect(box.width).toBeGreaterThan(280)
  await expect(lang).toContainText('5 languages')
  await lang.click()
  const choice = (await page.getByRole('group', { name: 'Choose a language' }).getByRole('button', { name: /Tagalog/ }).boundingBox())!
  expect(choice.height).toBeGreaterThanOrEqual(52)
})

test('a new account gets “Getting started” steps on the learner list', async ({ page }) => {
  await mockSupabase(page)
  await signIn(page)
  const guide = page.getByRole('region', { name: '🚀 Getting started' })
  await expect(guide).toContainText(/1 of [45] done/)
  await expect(guide.locator('[aria-current="step"]')).toContainText('Add a learner')
  await guide.getByRole('button', { name: '+ Add learner' }).click()
  await expect(page.locator('#add-learner')).toBeAttached()
  await guide.getByRole('button', { name: 'Hide' }).click()
  await expect(guide).toBeHidden()
  await page.reload()
  await expect(page.getByRole('button', { name: /Add learner/ }).first()).toBeVisible()
  await expect(page.getByRole('region', { name: '🚀 Getting started' })).toHaveCount(0)
})

test('getting started: optional steps can be skipped, and the last step plays the first round', async ({ page }) => {
  await mockSupabase(page, { accountCreated: new Date().toISOString(), learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 0, mastered: {} })] })
  await signIn(page)
  const guide = page.getByRole('region', { name: '🚀 Getting started' })
  await expect(guide).toBeVisible()
  const current = guide.locator('[aria-current="step"]')
  for (let i = 0; i < 4 && !((await current.textContent()) ?? '').includes('Play your first round'); i++) {
    await current.getByRole('button', { name: /Skip for now|I did it, or skip/ }).click()
    await page.waitForTimeout(150)
  }
  await expect(current).toContainText('Play your first round')
  await current.getByRole('button', { name: '▶ Play as Ethan' }).click()
  await expect(page.getByText(/Let's read together|Say this|Hear the word|Listening/).first()).toBeVisible()
})

test('browser shortcuts (⌘R, ⌘⇧R, Ctrl+R) are left to the browser; Shift alone still reveals', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'spelling' }), learner({ id: 'l2', display_name: 'Olivia', mode: 'tagalog' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await expect(page.getByText('Hear the word')).toBeVisible()
  // Spelling: typing letters goes into the box, but ⌘ / Ctrl shortcuts don't.
  const prevented = await page.evaluate(() => {
    const out: boolean[] = []
    for (const init of [{ key: 'r', metaKey: true }, { key: 'R', metaKey: true, shiftKey: true }, { key: 'r', ctrlKey: true }]) {
      const e = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
      document.body.dispatchEvent(e)
      out.push(e.defaultPrevented)
    }
    return out
  })
  expect(prevented).toEqual([false, false, false])
  await expect(page.getByPlaceholder('SPELL IT')).toHaveValue('')
  await page.keyboard.press('c')
  await expect(page.getByPlaceholder('SPELL IT')).toHaveValue(/c/i)

  // A language: ⌘⇧ doesn't reveal the answer; Shift alone does.
  await page.goto('./')
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  await page.keyboard.down('Meta')
  await page.keyboard.press('Shift')
  await page.keyboard.up('Meta')
  await expect(page.getByTestId('answer-word')).toHaveCount(0)
  await page.keyboard.down('Shift')
  await page.keyboard.press('KeyR')
  await page.keyboard.up('Shift')
  await expect(page.getByTestId('answer-word')).toHaveCount(0)
  await page.keyboard.press('Shift')
  await expect(page.getByTestId('answer-word')).toBeVisible()
})

test('star map stays a dark night sky with bright stars in dark mode', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('language-stars.theme', 'dark'))
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 14, reading_best: 14 })] })
  await signIn(page)
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  const album = page.getByRole('dialog', { name: /Ethan's collection/ })
  await album.getByRole('tab', { name: /Star map/ }).click()
  const bg = await album.getByTestId('sky-count').evaluate((el) => getComputedStyle(el.closest('.rounded-3xl')!).backgroundImage)
  expect(bg).toContain('rgb(7, 11, 31)')
  const pressed = album.getByRole('group', { name: 'Whose sky' }).getByRole('button', { pressed: true })
  expect(await pressed.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(49, 46, 129)')
})

test('collection: My wall and Shop open from the album, and it can show only stickers you can get', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', age_group: 'adult', spendable_stars: 3 })] })
  await signIn(page)
  // Ethan is an adult learner here: the collection opens on the passport; stickers are a tab away.
  await expect(page.getByRole('button', { name: /Ethan's collection/ })).toContainText('stamps')
  await page.getByRole('button', { name: /Ethan's collection/ }).click()
  await expect(page.getByRole('tab', { name: /Passport/ })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: /Sticker album/ }).click()
  const album = page.getByRole('dialog', { name: /Ethan's collection/ })
  await expect(album).toContainText('You have 3 ⭐ to spend')
  await album.getByRole('checkbox', { name: 'Only show what I can get' }).check()
  const gets = album.getByRole('button', { name: /^Get the / })
  expect(await gets.count()).toBeGreaterThan(0)
  for (const b of await gets.all()) await expect(b).toBeEnabled()
  await album.getByRole('button', { name: '🖼️ My wall' }).click()
  const wall = page.getByRole('dialog', { name: /Ethan's stickers/ })
  await expect(wall).toBeVisible()
  await wall.getByRole('button', { name: 'Done' }).click()
  await expect(album).toBeVisible()
  await album.getByRole('button', { name: '🏪 Shop' }).click()
  const shop = page.getByRole('dialog', { name: /Sticker Shop/ })
  await expect(shop).toBeVisible()
  await shop.getByRole('button', { name: 'Back to my album' }).click()
  await expect(shop).toBeHidden()
  await expect(album).toBeVisible()
})

test('hold to talk: only what is said while holding counts, and it is offered when others talk', async ({ page }) => {
  // Above level 10 (lower levels switch short words to Hold to talk by themselves).
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 20, reading_level: 12, reading_best: 12 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  const say = (t: string) => page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), t)
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  // Other people talking (long sentences, twice): the app offers Hold to talk.
  await expect.poll(async () => { await say('mom said we are going to the store after lunch hmm okay'); return page.getByText(/Other people are talking nearby/).count() }, { timeout: 10000, intervals: [600] }).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Turn on Hold to talk' }).click()
  const hold = page.getByTestId('hold-to-talk')
  await expect(hold).toContainText('Hold to talk')
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __rec?: { running: boolean } }).__rec?.running))).toBe(false)
  // Holding: the microphone listens.
  const box = (await hold.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(hold).toContainText('Listening… let go when done')
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __rec?: { running: boolean } }).__rec?.running))).toBe(true)
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __rec?: { running: boolean } }).__rec?.running)), { timeout: 4000 }).toBe(false)
  expect(state.learners[0].lifetime_stars).toBe(20)
  // Say the word while holding: it counts.
  const word = /Hold 🎤 and say "(.+?)"/.exec(await page.getByRole('status').filter({ hasText: 'Hold 🎤 and say' }).innerText())?.[1] ?? ''
  expect(word).not.toBe('')
  await page.mouse.down()
  await expect.poll(async () => { await say(word); return state.learners[0].lifetime_stars }, { timeout: 8000, intervals: [500] }).toBeGreaterThan(20)
  await page.mouse.up()
})

test('a single word said right after other people talking still counts', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  const word = /Say "(.+?)"!/.exec(await page.getByRole('status').filter({ hasText: /Say "/ }).first().innerText())?.[1] ?? ''
  expect(word).not.toBe('')
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), `okay and then we can go outside after ${word}`)
    return state.learners[0].lifetime_stars
  }, { timeout: 10000, intervals: [700] }).toBeGreaterThan(20)
})

test('once the microphone works, a browser that will ask again gets “always allow” steps (once)', async ({ page }) => {
  await page.addInitScript(() => {
    const q = navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query = ((d: PermissionDescriptor) => (d.name === ('microphone' as PermissionName) ? Promise.resolve({ state: 'prompt' } as PermissionStatus) : q(d))) as typeof navigator.permissions.query
  })
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  const tip = page.getByTestId('mic-always-tip')
  await expect(tip).toContainText('Stop the “allow microphone?” question')
  await expect(tip).toContainText('Microphone')
  await tip.getByRole('button', { name: 'Done, don’t show again' }).click()
  await expect(tip).toBeHidden()
  await page.reload()
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  await page.waitForTimeout(1500)
  await expect(page.getByTestId('mic-always-tip')).toHaveCount(0)
})

test('Tagalog through English listening: after 3 close tries, “I said it” moves on (counts as helped)', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog', lifetime_stars: 20 })] })
  await page.addInitScript(() => { (window as unknown as { __noLangs: string[] }).__noLangs = ['fil-PH'] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __rec?: { lang: string; running: boolean } }).__rec?.running && (window as unknown as { __rec: { lang: string } }).__rec.lang)).toBe('en-PH')
  const offer = page.getByRole('button', { name: '🗣️ I said it' })
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('zebra'))
    return offer.count()
  }, { timeout: 12000, intervals: [700] }).toBeGreaterThan(0)
  await offer.click()
  await expect.poll(() => state.learners[0].lifetime_stars).toBeGreaterThan(20)
})

test('a busy microphone (“audio-capture” twice) stops retrying and says what to do', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  const fail = () => page.evaluate(() => (window as unknown as { __micError: (c: string) => boolean }).__micError('audio-capture'))
  await expect.poll(fail).toBe(true)
  await expect.poll(fail, { timeout: 5000 }).toBe(true)
  await expect(page.getByRole('heading', { name: 'The microphone is busy' })).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText('Ask for the microphone again')
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => (window as unknown as { __rec: { running: boolean } }).__rec.running)).toBe(false)
})

test('if Philippine English isn’t available either, Tagalog listens in US English', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog' })] })
  await page.addInitScript(() => { (window as unknown as { __noLangs: string[] }).__noLangs = ['fil-PH', 'en-PH'] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __rec?: { lang: string; running: boolean } }).__rec?.running && (window as unknown as { __rec: { lang: string } }).__rec.lang)).toBe('en-US')
})

test('a microphone that is on but hears nothing (3 silent tries) opens “Iris can’t hear you” tips', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  for (let i = 0; i < 3; i++) {
    // (Iris may be talking in between, with the microphone off: wait for it to be back.)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __micError: (c: string) => boolean }).__micError('no-speech')), { timeout: 15000 }).toBe(true)
  }
  const help = page.getByRole('dialog', { name: 'Iris can’t hear you' })
  await expect(help).toContainText('forearm’s length')
  await expect(help.getByRole('button', { name: '🎤 Ask for the microphone again' })).toBeVisible()
  await help.getByRole('button', { name: 'Got it' }).click()
  await expect(help).toBeHidden()
})

test('noisy room: “More tips” explains what to change and can turn on Hold to talk', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 12, reading_best: 12 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('mom said we are going to the store after lunch hmm okay'))
    return page.getByText(/Other people are talking nearby/).count()
  }, { timeout: 10000, intervals: [600] }).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'More tips' }).click()
  const help = page.getByRole('dialog', { name: 'It’s noisy here' })
  await expect(help).toContainText('Turn down the TV')
  await help.getByRole('button', { name: '🗣️ Turn on Hold to talk' }).click()
  await expect(page.getByTestId('hold-to-talk')).toBeVisible()
})

test('the word stays covered until the microphone is really listening, then “Go!”', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await page.addInitScript(() => {
    const w = window as unknown as { __audioDelay: number; __gates: string[] }
    w.__audioDelay = 400
    w.__gates = []
    new MutationObserver(() => {
      const g = document.querySelector('[data-gate]')?.getAttribute('data-gate')
      if (g && w.__gates[w.__gates.length - 1] !== g) w.__gates.push(g)
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-gate'] })
  })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  const gates = () => page.evaluate(() => (window as unknown as { __gates: string[] }).__gates.join(','))
  await expect.poll(gates, { timeout: 12000 }).toMatch(/waiting,go/)
  await expect(page.locator('[data-gate="off"]')).toHaveCount(1, { timeout: 4000 })
})

test('microphone on but no words at all: Tagalog moves from Philippine to US English, then a fresh recognizer, then help', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', mode: 'tagalog' })] })
  await page.addInitScript(() => { Object.assign(window, { __noLangs: ['fil-PH'], __silentMs: 900 }) })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  const lang = () => page.evaluate(() => (window as unknown as { __rec?: { lang: string } }).__rec?.lang ?? '')
  const recs = () => page.evaluate(() => (window as unknown as { __recs: number }).__recs)
  await expect.poll(lang).toBe('en-PH')
  await expect.poll(lang, { timeout: 6000 }).toBe('en-US')
  // US English hears nothing either: a fresh recognizer first, then help.
  await expect.poll(recs, { timeout: 6000 }).toBeGreaterThan(1)
  await expect(page.getByRole('dialog', { name: 'Iris can’t hear you' })).toBeVisible({ timeout: 8000 })
  await expect(page.getByRole('dialog', { name: 'Iris can’t hear you' }).getByRole('button', { name: '🗣️ Turn on Hold to talk' })).toBeVisible()
})

test('the version shows on the sign-in page and on Who’s learning?', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  const version = JSON.parse(await (await import('node:fs/promises')).readFile('package.json', 'utf8')).version as string
  await page.goto('/Language-Stars/')
  await expect(page.getByTestId('app-version')).toHaveText(`v${version}`)
  await signIn(page)
  await expect(page.getByText('Who’s learning?')).toBeVisible()
  await expect(page.getByTestId('app-version')).toHaveText(`v${version}`)
})

test('on a computer, Iris’s own voice through the speakers doesn’t count as the answer', async ({ page }) => {
  await page.addInitScript(FAKE_WHISPER)
  await page.addInitScript(() => {
    // Iris's voice takes 0.7 s per sentence, like a real voice.
    const w = window as unknown as { __speaking: number }
    w.__speaking = 0
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { w.__speaking++; setTimeout(() => { w.__speaking--; u.onend?.(new Event('end') as SpeechSynthesisEvent) }, 700) }
    window.speechSynthesis.getVoices = () => []
  })
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'tagalog', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await page.evaluate(() => { const w = window as unknown as { __localReady: () => void; __whisperDelay: number }; w.__localReady(); w.__whisperDelay = 1400 })
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  const speaking = () => page.evaluate(() => (window as unknown as { __speaking: number }).__speaking)
  await expect.poll(speaking, { timeout: 15000 }).toBe(0)
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: /Ask Iris/ }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  // The microphone hears Iris saying the answer, for as long as she talks. Nobody else says anything.
  await page.evaluate(async (a) => {
    const w = window as unknown as { __speaking: number; __feedLocal?: (p: Float32Array) => void; __localSay: (t: string, p: boolean) => boolean }
    await new Promise((r) => setTimeout(r, 100))
    w.__localSay(a, false)
    while (w.__speaking > 0) { w.__feedLocal?.(new Float32Array(1600).fill(0.1)); await new Promise((r) => setTimeout(r, 100)) }
    for (let i = 0; i < 12; i++) w.__feedLocal?.(new Float32Array(1600).fill(0.002))
  }, answer)
  await page.waitForTimeout(3000)
  expect(state.learners[0].lifetime_stars).toBe(20)
  // The learner says it: Iris checks (it takes a moment), and it counts.
  await page.evaluate((a) => (window as unknown as { __localSay: (t: string) => boolean }).__localSay(a), answer)
  await expect(page.getByTestId('mic-panel').getByRole('status')).toContainText('Checking what you said')
  await expect.poll(() => state.learners[0].lifetime_stars, { timeout: 8000 }).toBeGreaterThan(20)
})

test('on a computer, the browser’s listening is off while Iris talks, and back when she’s done', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __speaking: number }
    w.__speaking = 0
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { w.__speaking++; setTimeout(() => { w.__speaking--; u.onend?.(new Event('end') as SpeechSynthesisEvent) }, 900) }
    window.speechSynthesis.getVoices = () => []
  })
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  const say = (t: string) => page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), t)
  const speaking = () => page.evaluate(() => (window as unknown as { __speaking: number }).__speaking)
  await expect.poll(speaking, { timeout: 15000 }).toBe(0)
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __rec?: { running: boolean } }).__rec?.running)), { timeout: 8000 }).toBe(true)
  await page.getByRole('button', { name: /Ask Iris/ }).click()
  await expect.poll(speaking).toBeGreaterThan(0)
  const word = await page.evaluate(() => document.querySelector('[data-testid="reading-word"]')?.textContent ?? '')
  // While she talks (saying the word), nothing is listening.
  expect(await say(word || 'cat')).toBe(false)
  expect(state.learners[0].lifetime_stars).toBe(20)
  await expect.poll(speaking, { timeout: 15000 }).toBe(0)
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __rec?: { running: boolean } }).__rec?.running)), { timeout: 8000 }).toBe(true)
})

test('on-device listening checks the recording against the answer: a misspelled right answer counts, a wrong word doesn’t', async ({ page }) => {
  await page.addInitScript(FAKE_WHISPER)
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Olivia', mode: 'tagalog', lifetime_stars: 20 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Olivia' }).click()
  await page.evaluate(() => (window as unknown as { __localReady: () => void }).__localReady())
  await expect(page.getByText('Say this English word in Tagalog')).toBeVisible()
  await page.getByRole('button', { name: '👀 Reveal the Tagalog' }).click()
  const answer = await page.getByTestId('answer-word').innerText()
  const localSay = (t: string) => page.evaluate((w) => (window as unknown as { __localSay: (t: string) => boolean }).__localSay(w), t)
  const status = page.getByTestId('mic-panel').getByRole('status')
  await expect(status).toContainText('Listening until you say it', { timeout: 15000 })
  await page.waitForTimeout(700) // (right after Iris stops, the microphone could still be hearing her)
  // A wrong word: the answer fits the recording far worse than what Whisper heard.
  await page.evaluate((a) => {
    ;(window as unknown as { __scoreFor: (t: string[]) => number[] }).__scoreFor = (texts) => texts.map((t, i) => (i === texts.length - 1 ? -0.8 : t === a ? -5.2 : -4.5))
  }, answer)
  await expect.poll(() => localSay('saging')).toBe(true)
  await expect(page.getByTestId('mic-panel').getByRole('status')).toContainText('Heard “saging”')
  expect(state.learners[0].lifetime_stars).toBe(20)
  const scored = await page.evaluate(() => (window as unknown as { __scored: string[][] }).__scored)
  expect(scored.at(-1)![0]).toBe(answer) // the answer first…
  expect(scored.at(-1)!.at(-1)).toBe('saging') // …and what Whisper heard last
  // The right answer, spelled oddly by Whisper ("Dao?"): it fits the recording best, so it counts.
  await page.evaluate((a) => {
    ;(window as unknown as { __scoreFor: (t: string[]) => number[] }).__scoreFor = (texts) => texts.map((t, i) => (i === texts.length - 1 ? -0.8 : t === a ? -1.6 : -5.0))
  }, answer)
  await localSay('Dao?')
  await expect.poll(() => state.learners[0].lifetime_stars, { timeout: 8000 }).toBeGreaterThan(20)
})

test('a new device: type the learner’s name, tap Start, play as a guest, then save it with an email from the safety card', async ({ page }) => {
  const state = await mockSupabase(page, { newDevice: true, terms: '' })
  await page.goto('./')
  const tryNow = page.getByTestId('try-now')
  await expect(tryNow).toBeVisible()
  // One field and one button.
  await expect(tryNow.getByRole('textbox')).toHaveCount(1)
  await expect(tryNow.getByRole('checkbox')).toHaveCount(0)
  await tryNow.getByRole('button', { name: 'Start' }).click()
  await expect(tryNow.getByRole('alert')).toContainText('Type the learner’s first name')
  await page.getByLabel('Learner’s first name').fill('Olivia')
  await expect(tryNow).toContainText('By starting, you confirm you’re 18 or older')
  await page.keyboard.press('Enter')
  // Straight into practice: no email, no password, no confirm step.
  await expect(page.getByText(/Word 1 of 10/)).toBeVisible({ timeout: 10000 })
  expect(state.learners).toHaveLength(1)
  expect(state.learners[0]).toMatchObject({ display_name: 'Olivia', kind: 'child', age_group: '5-6', mode: 'reading' })
  expect(state.rpcCalls.find((c) => c.name === 'accept_terms')?.body).toMatchObject({ is_adult: true, is_guardian: true })
  // Guests: Save & create account is always in sight, any level can be tried between words, and the
  // menu starts with Save and ends with Exit.
  await expect(page.getByTestId('guest-save')).toBeVisible()
  const bar = page.getByTestId('level-bar')
  await bar.getByRole('button', { name: 'Harder level' }).click()
  await expect(page.getByText(/^Level 2/).first()).toBeVisible()
  await expect.poll(() => state.learners[0].reading_level).toBe(2)
  await bar.getByRole('slider', { name: 'Level' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(bar).toContainText('4')
  await expect.poll(() => state.learners[0].reading_level).toBe(4)
  await page.getByRole('button', { name: 'More' }).click()
  const menu = page.getByTestId('practice-menu')
  await expect(menu.getByRole('button').nth(0)).toHaveText('🏠 Home')
  await expect(menu.getByRole('button').nth(1)).toHaveText('🚪 Exit (sign out)')
  await expect(menu.getByRole('button').nth(2)).toHaveText('💾 Save & create account')
  await expect(menu.getByRole('button').nth(3)).toHaveText('📈 My progress')
  await expect(menu.getByRole('button').nth(4)).toHaveText(/Hold to talk/)
  await expect(menu.getByRole('button', { name: '❓ How levels work' })).toBeVisible()
  await menu.getByRole('button', { name: '💾 Save & create account' }).click()
  await expect(page.getByRole('dialog', { name: 'Save Olivia’s stars' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  // Leaving mid-round is noted for Admin (with the round's log).
  await page.getByTitle('Switch learner').click()
  await expect.poll(() => state.rpcCalls.find((c) => c.name === 'report_problem' && (c.body as { r: { kind: string } }).r.kind === 'left')?.body).toBeTruthy()
  // Back on Who's learning?: the safety card, starting with saving the progress.
  const card = page.getByTestId('safety-card')
  await expect(card).toContainText('Keep Olivia’s stars safe')
  await expect(card).toContainText('Save with your email')
  await expect(page.getByRole('button', { name: '⚙️ Account' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '🚪 Exit' })).toBeVisible()
  await card.getByLabel('Your email').fill('parent@example.com')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('tap the link to finish')
  expect(state.savedEmail).toBe('parent@example.com')
})

test('a device that signed in before opens on Sign in, which can email a sign-in link (no password needed)', async ({ page }) => {
  const state = await mockSupabase(page)
  await page.goto('./')
  await expect(page.getByTestId('try-now')).toHaveCount(0)
  await page.fill('#email', 'parent@example.com')
  await page.getByRole('button', { name: 'Email me a link instead' }).click()
  await expect(page.getByText('a sign-in link is on its way')).toBeVisible()
  expect(state.rpcCalls.find((c) => c.name === 'otp')?.body).toMatchObject({ email: 'parent@example.com', create_user: false })
  await page.getByRole('button', { name: 'Start without an account' }).click()
  await expect(page.getByTestId('try-now')).toBeVisible()
})

test('Reading: a word learned at an earlier level comes back for review, marked “Remember this one?”', async ({ page }) => {
  const state = await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 6, reading_best: 6, lifetime_stars: 80, review: { reading: { cat: [1, 0, 2], dog: [1, 0, 2] } } })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  const prompt = page.getByRole('status').filter({ hasText: /Say ".+"!/ }).first()
  // Skip to the 4th word (review words sit at spots 4 and 8).
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(`Word ${i} of 10`)).toBeVisible({ timeout: 15000 })
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  await expect(page.getByText('Word 4 of 10')).toBeVisible({ timeout: 15000 })
  await expect(page.getByTestId('review-tag')).toContainText('Remember this one? Level 2')
  await expect(prompt).toContainText(/Say "(cat|dog)"!/, { timeout: 10000 })
  const word = /Say "(.+?)"!/.exec(await prompt.innerText())?.[1] ?? ''
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), word)
    return (state.learners[0].review?.reading?.[word] ?? [0])[0]
  }, { timeout: 20000, intervals: [700] }).toBe(2)
})

test('admin can email one account, from a template, with a preview and a history', async ({ page }) => {
  const state = await mockSupabase(page, { admin: true })
  state.users.push({ id: 'u2', email: 'family@example.com', created_at: '2026-01-01T00:00:00Z', last_sign_in_at: null, archived_at: null, archive_reason: null, is_admin: false, terms_version: null, last_active: null, paying: false, plan_status: null, last_notice: null, devices: 0, learners: [] })
  await signIn(page, 'admin@example.com')
  await page.getByRole('button', { name: /Admin/ }).click()
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: /Accounts/ }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'family@example.com' })
  await row.getByRole('button', { name: '✉️ Email' }).click()
  const dialog = page.getByRole('dialog', { name: 'Email family@example.com' })
  await dialog.getByRole('button', { name: 'We fixed your problem' }).click()
  await dialog.getByRole('button', { name: 'Preview' }).click()
  await expect(dialog.getByTestId('email-preview')).toContainText('We fixed the problem you reported')
  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog).toContainText('Sent to family@example.com')
  await expect(dialog.getByTestId('email-history')).toContainText('We fixed the problem you reported')
  expect(state.rpcCalls.find((c) => c.name === 'admin_send_email')?.body).toMatchObject({ target: 'u2', subject: 'We fixed the problem you reported' })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByTestId('admin-emails')).toContainText('Welcome, here’s how a round works')
  // Guests: how far each got and where they stopped.
  const guests = page.getByTestId('admin-guests')
  await expect(guests.getByRole('list', { name: 'Guest funnel' })).toContainText('2Started')
  await expect(guests).toContainText('Went home at word 3 of 10')
  await expect(guests).toContainText('Saved with an email')
})

test('the unsubscribe link in a tips email turns tips off; Account can turn them back on and lock kids’ profiles', async ({ page }) => {
  const state = await mockSupabase(page, { kidsLocked: false })
  await page.goto('./?unsubscribe=tok-1')
  await expect(page.getByText('You won’t get tips by email any more')).toBeVisible()
  expect(state.nextStepEmails).toBe(false)
  await page.fill('#email', 'parent@example.com')
  await page.fill('#password', 'correct horse battery')
  await page.click('form button:has-text("Sign in")')
  await page.getByRole('button', { name: '⚙️ Account' }).click()
  const box = page.getByTestId('account-safety')
  await expect(box.getByRole('checkbox')).not.toBeChecked()
  await box.getByRole('checkbox').click()
  await expect(box.getByRole('checkbox')).toBeChecked()
  expect(state.nextStepEmails).toBe(true)
  await box.getByRole('button', { name: 'Lock' }).click()
  await expect(box).toContainText('Kids’ profiles are locked')
  expect(state.kidsLocked).toBe(true)
})

test('every practice screen has a sign-out button that signs out', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan' })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByTestId('sign-out').click()
  await expect(page.locator('#email')).toBeVisible()
})

test('a short word at a low level: other voices switch it to Hold to talk at once, with Iris saying why; the next word listens again', async ({ page }) => {
  // Every level-1 word learned but "am", so "am" comes first.
  const { levelItems } = await import('../../src/lib/progress')
  const others = levelItems(1, 'reading').map((i) => i.key).filter((k) => k !== 'am')
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 1, reading_best: 1, mastered: { '1': others } })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.getByRole('button', { name: /Listen|Start/ }).first().click()
  await expect(page.getByText('Word 1 of 10')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Say "am"' })).toBeVisible()
  await expect(page.getByText('Listening for the word')).toBeVisible({ timeout: 10000 })
  await page.waitForTimeout(600)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __say: (t: string) => boolean }).__say('purple xylophone elephant')), { timeout: 10000 }).toBe(true)
  await expect(page.getByText('Background voices detected')).toBeVisible({ timeout: 5000 })
  await expect(page.getByTestId('hold-to-talk')).toBeVisible()
  await page.getByRole('button', { name: /^Next/ }).click()
  await expect(page.getByText('Word 2 of 10')).toBeVisible()
  await expect(page.getByTestId('hold-to-talk')).toHaveCount(0)
})

test('Reading card: the word alone first, then sound boxes, Iris’s sounds, the word, and the picture only after reading it', async ({ page }) => {
  await mockSupabase(page, { learners: [learner({ id: 'l1', display_name: 'Ethan', reading_level: 2, reading_best: 2, lifetime_stars: 30 })] })
  await signIn(page)
  await page.getByRole('button', { name: 'Play as Ethan' }).click()
  await page.locator('main button:has-text("Listen"), main button:has-text("Tap")').first().click()
  const card = page.getByTestId('reading-card')
  await expect(card).toBeVisible()
  const word = (await page.getByTestId('reading-word').innerText()).trim()
  // Nothing but the word to start: no boxes, no picture.
  await expect(page.getByTestId('sound-boxes')).toHaveCount(0)
  await expect(page.getByTestId('reading-meaning')).toHaveCount(0)
  // Step 1: the sound boxes, one per sound.
  await page.getByTestId('sound-it-out').click()
  const boxes = page.getByTestId('sound-boxes')
  await expect(boxes).toHaveAttribute('data-step', '1')
  await expect(page.getByTestId('sound-box')).not.toHaveCount(0)
  expect((await page.getByTestId('sound-box').allInnerTexts()).join('')).toBe(word)
  // Step 2 and 3: asking again goes further.
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: /Ask Iris/ }).click()
  await expect(boxes).toHaveAttribute('data-step', '2')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: /Ask Iris/ }).click()
  await expect(boxes).toHaveAttribute('data-step', '3')
  // Read it: the picture and sentence appear.
  await expect.poll(async () => {
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => boolean }).__say(w), word)
    return page.getByTestId('reading-meaning').isVisible()
  }, { timeout: 15000, intervals: [500] }).toBe(true)
  await expect(page.getByTestId('reading-meaning')).toContainText(new RegExp(word, 'i'))
})
