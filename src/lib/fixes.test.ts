import { describe, expect, it } from 'vitest'
import { compareVersions, fixStatus } from './fixes'
import { isLanguageAnswer } from './languageMatch'
import { levelItems } from './progress'
import { subject } from './subjects'

type R = Parameters<typeof fixStatus>[0]
const r = (o: Partial<R>): R => ({ kind: 'skipped', mode: null, item: null, detail: null, log: null, device: null, app_version: null, ...o })
const safari = 'Mac · Safari'

// The reports still open on Nov 29, 2026 (2:31 PM).
const REPORTS: R[] = [
  r({ mode: 'tagalog', item: "I'm sorry → pasensya na", device: safari, app_version: '1.12.0 (build 66)', log: '[20:24:40.84] MIC_LANG — fil-PH not available here, listening in English' }),
  r({ kind: 'mic', mode: 'tagalog', detail: 'MIC_ERR service-not-allowed', device: safari, app_version: '1.9.0 (build 63)' }),
  r({ mode: 'reading', item: 'tan van (stretch from L19)', device: safari, app_version: '1.9.0 (build 63)' }),
  r({ mode: 'tagalog', item: 'good night → magandang gabi', device: safari, app_version: '1.9.0 (build 63)', log: 'REPORTED — skipped' }),
  r({ mode: 'tagalog', item: 'please → pakiusap', device: safari, app_version: '1.9.0', log: 'MIC_ERR — service-not-allowed' }),
  r({ kind: 'mic', mode: 'tagalog', detail: 'MIC_ERR service-not-allowed', device: safari, app_version: '1.9.0' }),
  r({ kind: 'mic', mode: 'tagalog', detail: 'MIC_ERR service-not-allowed', device: 'iPhone · iOS 18.7 · Safari', app_version: '1.9.0' }),
  r({ kind: 'mic', mode: 'spanish', detail: 'MIC_ERR not-allowed', device: 'iPhone · iOS 18.7 · Safari · Home Screen app', app_version: '1.8.3' }),
  r({ mode: 'portuguese', item: 'here → aqui', device: 'Mac · Chrome', app_version: '1.8.0' }),
  r({ mode: 'portuguese', item: 'three → três', device: 'Mac · Chrome', app_version: '1.8.0' }),
]

describe('known fixes clear the admin problem list', () => {
  it('compares versions', () => {
    expect(compareVersions('1.9.0 (build 63)', '1.12.0')).toBeLessThan(0)
    expect(compareVersions('1.13.1 (build 70 · abc)', '1.13.1')).toBe(0)
    expect(compareVersions(null, '0.0.1')).toBeLessThan(0)
  })
  it('every open report is covered once 1.13.1 is live', () => {
    expect(REPORTS.map((p) => fixStatus(p, '1.13.1 (build 70)')?.state)).toEqual(Array(10).fill('fixed'))
  })
  it('before 1.13.1 is live, its fix shows as waiting', () => {
    expect(fixStatus(REPORTS[0], '1.12.0 (build 66)')).toMatchObject({ state: 'waiting', fix: { version: '1.13.1' } })
    expect(fixStatus(REPORTS[2], '1.12.0 (build 66)')?.state).toBe('fixed')
  })
  it('a report sent from the fixed version stays pending', () => {
    expect(fixStatus({ ...REPORTS[0], app_version: '1.15.6 (build 79)' }, '1.15.6')).toBeNull()
    expect(fixStatus({ ...REPORTS[2], app_version: '1.12.0' }, '1.13.1')).toBeNull()
    expect(fixStatus(r({ kind: 'error', detail: 'TypeError: x is undefined' }), '1.13.1')).toBeNull()
  })
})

describe('English listening for Tagalog forgives a dropped first sound', () => {
  it('"Since Yana" counts as pasensya na', () => {
    const items = levelItems(1, 'tagalog')
    const it = items.find((i) => i.spanish?.es === 'pasensya na')!
    expect(isLanguageAnswer('Since Yana', it, items, subject('tagalog').language!, true)).toBe(true)
    expect(isLanguageAnswer('Since', it, items, subject('tagalog').language!, true)).toBe(false)
  })
})

describe('English listening for Tagalog: what Safari wrote on Nov 29 (1.14.0)', () => {
  const items = levelItems(1, 'tagalog')
  const tl = subject('tagalog').language!
  const ok = (heard: string, es: string) => isLanguageAnswer(heard, items.find((i) => i.spanish?.es === es)!, items, tl, true)
  it('accepts the near-sounding attempts', () => {
    for (const h of ['Poinciana', 'Siana Poinciana', 'San Siana']) expect(ok(h, 'pasensya na')).toBe(true)
    for (const h of ['Put alarm', 'Alarm', 'Put an alarm']) expect(ok(h, 'paalam')).toBe(true)
    for (const h of ['Kuma 00', '0000']) expect(ok(h, 'oo')).toBe(true)
  })
  it('still turns down other words', () => {
    expect(ok('Since', 'pasensya na')).toBe(false)
    expect(ok('banana', 'pakiusap')).toBe(false)
    expect(ok('Kuma', 'oo')).toBe(false)
    expect(ok('Sala mat', 'paalam')).toBe(false)
  })
})

describe('the four Tagalog reports from 2:44–3:17 PM clear once 1.14.2 is live', () => {
  const tl = (over: Partial<R>) => r({ mode: 'tagalog', device: 'Mac · Safari', ...over })
  const reports = [
    tl({ item: "I'm sorry → pasensya na", app_version: '1.14.0 (build 71)' }),
    tl({ item: 'goodbye → paalam', app_version: '1.14.0 (build 71)', log: 'MIC_LANG — fil-PH not available here' }),
    tl({ item: "I'm sorry → pasensya na", app_version: '1.13.0 (build 67)' }),
    tl({ item: 'yes → oo', app_version: '1.13.0 (build 67)' }),
  ]
  it('waiting before, fixed after', () => {
    expect(reports.map((p) => fixStatus(p, '1.14.1')?.state)).toEqual(['waiting', 'waiting', 'waiting', 'waiting'])
    expect(reports.map((p) => fixStatus(p, '1.14.2 (build 74)')?.state)).toEqual(['fixed', 'fixed', 'fixed', 'fixed'])
  })
})

describe('reports copied Nov 29, 7:07 PM', () => {
  const mac = 'Mac · Safari', phoneApp = 'iPhone · iOS 18.7 · Safari · Home Screen app'
  const reports: R[] = [
    r({ mode: 'tagalog', item: 'good night → magandang gabi', device: mac, app_version: '1.15.0 (build 73)' }),
    r({ mode: 'tagalog', item: 'goodbye → paalam', device: mac, app_version: '1.15.0 (build 73)' }),
    r({ mode: 'tagalog', item: 'excuse me → mawalang-galang na', device: mac, app_version: '1.15.0', log: 'MIC_LANG — fil-PH not available here' }),
    r({ kind: 'mic', mode: 'spanish', detail: 'MIC_ERR audio-capture', device: phoneApp, app_version: '1.14.0' }),
    r({ kind: 'mic', mode: 'spanish', detail: 'MIC_NO_START attempt=2', device: phoneApp, app_version: '1.14.0', log: 'MIC_NO_START — attempt=1\nMIC_NO_START — attempt=2' }),
    r({ kind: 'error', detail: 'Script error.\n:0:0', device: 'iPhone · iOS 18.7 · Safari', app_version: '1.14.0' }),
    r({ kind: 'mic', mode: 'reading', detail: 'MIC_ERR audio-capture', device: phoneApp, app_version: '1.14.0' }),
    r({ kind: 'mic', mode: 'tagalog', detail: 'MIC_NO_START attempt=2', device: 'iPhone · iOS 18.7 · Safari', app_version: '1.13.1', log: 'MIC_LANG — fil-PH not available here\nMIC_NO_START — attempt=2' }),
  ]
  it('all clear once 1.15.3 is live', () => {
    expect(reports.map((p) => fixStatus(p, '1.15.3 (build 76)')?.state)).toEqual(Array(reports.length).fill('fixed'))
  })
  it('a real app error is never auto-cleared', () => {
    expect(fixStatus(r({ kind: 'error', detail: 'TypeError: x is undefined\n at app.js:10:5' }), '1.15.3')).toBeNull()
  })
})

describe('English listening: word by word (Nov 29, 1.15.0 reports)', () => {
  const items = levelItems(1, 'tagalog')
  const tl = subject('tagalog').language!
  const ok = (heard: string, es: string) => isLanguageAnswer(heard, items.find((i) => i.spanish?.es === es)!, items, tl, true)
  it('accepts', () => {
    expect(ok('My god dang it Gabby', 'magandang gabi')).toBe(true)
    expect(ok('God dang it Gabby', 'magandang gabi')).toBe(true)
    expect(ok('Poem poem', 'paalam')).toBe(true)
  })
  it('still turns down', () => {
    expect(ok('Gabby', 'magandang gabi')).toBe(false)
    expect(ok('Maga', 'magandang gabi')).toBe(false)
    expect(ok('Thank you', 'salamat')).toBe(false)
    expect(ok('Since', 'pasensya na')).toBe(false)
  })
})

describe('reports copied Nov 29, 9:32 PM', () => {
  const app = 'iPhone · iOS 18.7 · Safari · Home Screen app'
  const reports: R[] = [
    r({ kind: 'mic', mode: 'tagalog', detail: 'MIC_ERR audio-capture', device: app, app_version: '1.15.4 (build 76)', log: 'MIC_ERR — aborted\nMIC_STARTED — lang=en-PH\nMIC_AUDIO\nMIC_ERR — audio-capture' }),
    r({ mode: 'tagalog', item: 'goodbye → paalam', device: app, app_version: '1.15.4', log: 'MIC_LANG — fil-PH not available here\nMIC_STARTED — lang=en-PH\nMIC_AUDIO\nMIC_ERR — aborted' }),
    r({ mode: 'tagalog', item: 'please → pakiusap', device: app, app_version: '1.15.3', log: 'MIC_STARTED — lang=en-US\nMIC_AUDIO' }),
    r({ mode: 'tagalog', item: 'excuse me → mawalang-galang na', device: app, app_version: '1.15.3', log: 'MIC_LANG\nMIC_AUDIO\nHEARD — "Put alarm"' }),
    r({ kind: 'gave_up', mode: 'reading', item: 'praxis', device: 'Mac · Safari', app_version: '1.15.1' }),
  ]
  it('all clear once 1.15.6 is live', () => {
    expect(reports.map((p) => fixStatus(p, '1.15.6 (build 79)')?.state)).toEqual(Array(reports.length).fill('fixed'))
  })
})

describe('on-device listening reports (1.17)', () => {
  const app = 'iPhone · iOS 18.7 · Safari · Home Screen app'
  const p = r({ mode: 'tagalog', item: 'please → pakiusap', device: app, app_version: '1.17.0 (build 90)', log: 'LISTEN_LOCAL — whisper ready\nMIC_STARTED — lang=tagalog (on this device)\nLISTEN_LOCAL — wrote down in 1400 ms\nHEARD — "Bakit po?" target="pakiusap"' })
  it('words Whisper heard that didn’t count are covered by the answer check in 1.18.0', () => {
    expect(fixStatus(p, '1.17.3 (build 93)')).toMatchObject({ state: 'waiting', fix: { id: 'whisper-answer-check' } })
    expect(fixStatus(p, '1.18.0 (build 94)')?.state).toBe('fixed')
  })
  it('stays open when sent from 1.18.0, or when nothing was heard', () => {
    expect(fixStatus({ ...p, app_version: '1.18.0 (build 94)' }, '1.18.0')).toBeNull()
    expect(fixStatus({ ...p, log: 'LISTEN_LOCAL — whisper ready\nMIC_AUDIO' }, '1.18.0')?.fix.id).not.toBe('whisper-answer-check')
  })
})
