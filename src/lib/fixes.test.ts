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
    expect(fixStatus({ ...REPORTS[0], app_version: '1.13.1 (build 71)' }, '1.13.1')).toBeNull()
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
