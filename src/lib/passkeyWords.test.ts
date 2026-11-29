import { describe, expect, it } from 'vitest'
import { passkeyWords, unlockLabel } from './passkeyWords'

const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/18.7 Mobile/15E148 Safari/604.1',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
}

describe('passkey wording follows the device', () => {
  it('names the unlock this device will show', () => {
    expect(passkeyWords(UA.mac, 0)).toMatchObject({ device: 'Mac', unlock: 'Touch ID', apple: true })
    expect(passkeyWords(UA.mac, 5)).toMatchObject({ device: 'iPad', unlock: 'Face ID' }) // iPads report as a Mac
    expect(passkeyWords(UA.iphone, 5)).toMatchObject({ device: 'iPhone', unlock: 'Face ID' })
    expect(passkeyWords(UA.windows, 0)).toMatchObject({ unlock: 'Windows Hello', apple: false })
    expect(passkeyWords(UA.android, 5).savedIn).toBe('Google Password Manager')
    expect(unlockLabel(passkeyWords('Mozilla/5.0 (X11; Linux x86_64)', 0))).toBe('a passkey')
  })
})
