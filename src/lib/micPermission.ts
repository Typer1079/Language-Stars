import { IS_IOS } from './speech'

/** 'granted' / 'denied' / 'prompt' (asks each visit), or 'unknown' where the browser won't say. */
export async function micPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  try {
    const p = await navigator.permissions?.query({ name: 'microphone' as PermissionName })
    return p?.state ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

/** How to make this browser stop asking for the microphone every visit. */
export function alwaysAllowSteps(): { where: string; steps: string[] } {
  const ua = navigator.userAgent
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches
  if (IS_IOS && standalone) return { where: 'iPhone / iPad app', steps: ['Open the Settings app → Apps → Safari → Microphone.', 'Choose Allow.'] }
  if (IS_IOS) return { where: 'Safari on iPhone / iPad', steps: ['Tap the page menu (ᴀA or ⋯) next to the address.', 'Tap Website Settings → Microphone → Allow.'] }
  if (/Edg\//.test(ua) || /Chrome\//.test(ua)) return { where: 'Chrome / Edge', steps: ['Click the icon just left of the web address.', 'Set Microphone to Allow (or choose “Allow on every visit” when it asks).'] }
  if (/Firefox\//.test(ua)) return { where: 'Firefox', steps: ['Click the microphone icon in the address bar.', 'Turn on “Remember this decision” and allow it.'] }
  if (/Safari\//.test(ua)) return { where: 'Safari on Mac', steps: ['In the menu bar: Safari → Settings for This Website (or Settings → Websites → Microphone).', 'Set Microphone to Allow.'] }
  return { where: 'your browser', steps: ['Open this site’s settings next to the web address.', 'Set Microphone to Allow.'] }
}
