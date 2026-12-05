import { it, expect } from 'vitest'
import { levelItems } from './progress'
import { answersFor, closeness, fitsAnswer, isEnglishPrompt, isLanguageAnswer } from './languageMatch'
import { subject } from './subjects'
import type { Mode } from './types'

const ids: Mode[] = ['tagalog', 'japanese', 'korean', 'mandarin', 'spanish']
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?!¿¡.,]/g, '')
/** Saying each answer counts for that item, and (apart from real synonyms) not for another item of its level. */
it('every language item is recognized, and rarely mistaken for another', () => {
  const misses: string[] = []
  const cross: string[] = []
  for (const id of ids) {
    const script = subject(id).language!.script
    const top = id === 'spanish' ? 30 : 30
    for (let l = 1; l <= top; l++) {
      const items = levelItems(l, id)
      const m = (heard: string, it: (typeof items)[number]) => isLanguageAnswer(heard, it, items, subject(id).language!)
      for (const it of items) {
        const said = script === 'latin' ? plain(it.target) : it.target
        if (!m(said, it)) misses.push(`${id} L${l} ${it.key}: "${said}"`)
        for (const v of it.spanish!.variants) if (!/^\d+$/.test(v) && !isEnglishPrompt(v, it) && !m(script === 'latin' ? plain(v) : v, it)) misses.push(`${id} L${l} ${it.key} variant "${v}"`)
        for (const other of items) if (other !== it && other.target !== it.target && m(said, other)) cross.push(`${id} L${l}: saying "${said}" (${it.key}) also counts for ${other.key}`)
      }
    }
  }
  expect(misses).toEqual([])
  // Shared answers that really are synonyms (desculpe, pera, 足 / 脚, 晚上 …).
  expect(cross.length, cross.join('\n')).toBeLessThanOrEqual(16)
})

it('rivals: a longer answer from the same level wins', () => {
  const ko = levelItems(7, 'korean')
  const father = ko.find((i) => i.key === 'father')!
  expect(isLanguageAnswer('할아버지', father, ko, subject('korean').language!)).toBe(false)
  expect(isLanguageAnswer('아버지', father, ko, subject('korean').language!)).toBe(true)
  const tl = levelItems(1, 'tagalog')
  expect(isLanguageAnswer('magandang gabi', tl.find((i) => i.key === 'good morning')!, tl, subject('tagalog').language!)).toBe(false)
  expect(isLanguageAnswer('magandang umaga', tl.find((i) => i.key === 'good morning')!, tl, subject('tagalog').language!)).toBe(true)
})

it('saying the English prompt doesn’t count, unless the word sounds the same in both languages', () => {
  const tl = subject('tagalog').language!
  const l1 = levelItems(1, 'tagalog')
  const find = (items: typeof l1, key: string) => items.find((i) => i.key === key)!
  expect(isLanguageAnswer('Sorry.', find(l1, "i'm sorry"), l1, tl)).toBe(false)
  expect(isLanguageAnswer('Hello.', find(l1, 'hello'), l1, tl)).toBe(false)
  expect(isLanguageAnswer('Excuse me po.', find(l1, 'excuse me'), l1, tl)).toBe(false)
  expect(isLanguageAnswer('Pasensya na po.', find(l1, "i'm sorry"), l1, tl)).toBe(true)
  // Loanwords: the Tagalog word is the English one.
  const l5 = levelItems(5, 'tagalog')
  expect(isLanguageAnswer('Taxi.', find(l5, 'taxi'), l5, tl)).toBe(true)
  expect(isLanguageAnswer('Taksi.', find(l5, 'taxi'), l5, tl)).toBe(true)
})

it('Whisper’s Chinese in Traditional characters counts, and fillers or repeats don’t get in the way', () => {
  const zh = subject('mandarin').language!
  const l1 = levelItems(1, 'mandarin')
  const thanks = l1.find((i) => i.key === 'thank you')!
  expect(isLanguageAnswer('謝謝。', thanks, l1, zh)).toBe(true)
  expect(isLanguageAnswer('嗯，谢谢', thanks, l1, zh)).toBe(true)
  expect(isLanguageAnswer('謝謝謝謝', thanks, l1, zh)).toBe(true)
  expect(isLanguageAnswer('再見', l1.find((i) => i.key === 'goodbye')!, l1, zh)).toBe(true)
  expect(isLanguageAnswer('再見', thanks, l1, zh)).toBe(false)
  const ja = subject('japanese').language!
  const jl = levelItems(1, 'japanese')
  const yes = jl.find((i) => i.key === 'yes')!
  expect(isLanguageAnswer('はい、はい', yes, jl, ja)).toBe(true)
  expect(isLanguageAnswer('えっと、はい', yes, jl, ja)).toBe(true)
  const ko = subject('korean').language!
  const kl = levelItems(1, 'korean')
  expect(isLanguageAnswer('음, 네', kl.find((i) => i.key === 'yes')!, kl, ko)).toBe(true)
  expect(isLanguageAnswer('네, 네.', kl.find((i) => i.key === 'yes')!, kl, ko)).toBe(true)
})

it('checking a recording: the answer and its other ways to say it, never the English prompt', () => {
  for (const id of ids) {
    for (const item of levelItems(1, id)) {
      const list = answersFor(item)
      expect(list[0]).toBe(item.target.trim())
      expect(new Set(list).size).toBe(list.length)
      expect(list.some((a) => isEnglishPrompt(a, item))).toBe(false)
    }
  }
})

it('checking a recording: the level words most like what was heard are tried against it', () => {
  expect(closeness('Salamat!', 'salamat')).toBe(0)
  expect(closeness('mawalang-galang', 'Mawalang galang')).toBe(0)
  expect(closeness('kumusta', 'kumústa')).toBe(0)
  expect(closeness('salamt', 'salamat')).toBeLessThan(closeness('salamt', 'paalam'))
})

it('checking a recording: when it counts as the answer', () => {
  // Whisper wrote "Dao?" for the answer: the answer still fits nearly as well, far better than the rest.
  expect(fitsAnswer(-1.6, -5.0, -0.8)).toBe(true)
  // A different word was said: the answer fits far worse than what Whisper heard.
  expect(fitsAnswer(-5.2, -4.5, -0.8)).toBe(false)
  expect(fitsAnswer(-2.9, -6.0, -0.5)).toBe(false)
  // Another word of the level fits about as well: too close to call, so it doesn't count.
  expect(fitsAnswer(-1.0, -1.2, -0.5)).toBe(false)
  expect(fitsAnswer(-1.0, -1.6, -0.5)).toBe(true)
  // Nothing fits well (mumbling, noise): not enough on its own.
  expect(fitsAnswer(-3.8, -7.0, -2.5)).toBe(false)
  // A level with no other words to compare.
  expect(fitsAnswer(-1.0, -Infinity, -0.5)).toBe(true)
})
