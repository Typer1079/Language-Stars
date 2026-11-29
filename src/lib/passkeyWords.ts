/**
 * What to call signing in with a passkey on this device. A passkey is the thing that's saved; Face ID,
 * Touch ID, Windows Hello or a phone's screen lock is just how this device unlocks it. So the app says
 * "passkey" for the thing and names the unlock that will actually appear here.
 */
export interface PasskeyWords {
  /** "iPhone", "Mac", "Windows PC" … */
  device: string
  /** Short unlock name for buttons: "Face ID", "Touch ID", "Windows Hello", "fingerprint" or "passkey". */
  unlock: string
  /** Longer: what may appear ("Touch ID or your Mac password"). */
  how: string
  /** Where passkeys are saved and sync. */
  savedIn: string
  apple: boolean
}

export function passkeyWords(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  touchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints): PasskeyWords {
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)
  if (/iPhone|iPod/.test(ua)) return { device: 'iPhone', unlock: 'Face ID', how: 'Face ID (or Touch ID)', savedIn: 'Apple Passwords (iCloud Keychain)', apple: true }
  if (ipad) return { device: 'iPad', unlock: 'Face ID', how: 'Face ID or Touch ID', savedIn: 'Apple Passwords (iCloud Keychain)', apple: true }
  if (/Macintosh|Mac OS X/.test(ua)) return { device: 'Mac', unlock: 'Touch ID', how: 'Touch ID or your Mac password', savedIn: 'Apple Passwords (iCloud Keychain)', apple: true }
  if (/Android/.test(ua)) return { device: 'phone', unlock: 'fingerprint', how: 'your fingerprint, face or screen lock', savedIn: 'Google Password Manager', apple: false }
  if (/Windows/.test(ua)) return { device: 'PC', unlock: 'Windows Hello', how: 'Windows Hello (face, fingerprint or PIN)', savedIn: 'Windows Hello or your password manager', apple: false }
  if (/CrOS/.test(ua)) return { device: 'Chromebook', unlock: 'screen lock', how: 'your fingerprint or PIN', savedIn: 'Google Password Manager', apple: false }
  return { device: 'device', unlock: 'passkey', how: 'your device’s screen lock', savedIn: 'your password manager', apple: false }
}

/** "Verify with Touch ID", "Sign in with a passkey (Windows Hello)": the unlock name, or just "passkey". */
export function unlockLabel(w: PasskeyWords = passkeyWords()): string {
  return w.unlock === 'passkey' ? 'a passkey' : w.unlock
}

/**
 * Can this device unlock a passkey by itself (Face ID, Touch ID, Windows Hello, screen lock)? If not,
 * the browser offers a phone (QR code) or a password manager instead. undefined = can't tell.
 */
export async function deviceCanUnlockPasskeys(): Promise<boolean | undefined> {
  try {
    const PKC = (window as unknown as { PublicKeyCredential?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } }).PublicKeyCredential
    if (!PKC?.isUserVerifyingPlatformAuthenticatorAvailable) return undefined
    return await PKC.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return undefined
  }
}
