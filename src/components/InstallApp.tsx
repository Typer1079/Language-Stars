import { useState } from 'react'
import { promptInstall, runningInstalled, useInstallPrompt } from '../lib/installPrompt'

type Platform = 'ios-safari' | 'ios26-safari' | 'ipad-safari' | 'ios-other' | 'android' | 'mac-safari' | 'desktop-chromium' | 'firefox' | 'other'

function detect(): Platform {
  const ua = navigator.userAgent
  const ipad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const ios = ipad || /iPhone|iPod/.test(ua)
  if (ios) {
    if (/CriOS|FxiOS|EdgiOS/.test(ua)) return 'ios-other'
    if (ipad) return 'ipad-safari'
    // Safari 26 (iOS 26) hides Share behind the ⋯ button.
    return Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) >= 26 ? 'ios26-safari' : 'ios-safari'
  }
  if (/Android/.test(ua)) return 'android'
  if (/Firefox\//.test(ua)) return 'firefox'
  if (/Edg\/|Chrome\//.test(ua)) return 'desktop-chromium'
  if (/Safari\//.test(ua) && /Macintosh/.test(ua)) return 'mac-safari'
  return 'other'
}

const STEPS: Record<Platform, { title: string; steps: string[] }> = {
  'ios26-safari': { title: 'iPhone (Safari, iOS 26)', steps: ['Tap ⋯ at the bottom right of Safari, next to the address bar.', 'Tap Share (the square with an arrow).', 'Scroll down and tap “Add to Home Screen”. Keep “Open as Web App” on, then tap “Add”.'] },
  'ios-safari': { title: 'iPhone (Safari)', steps: ['Tap the Share button (the square with an arrow) at the bottom of Safari.', 'Scroll down and tap “Add to Home Screen”.', 'Tap “Add”. Language Stars appears on your Home Screen like an app, and passkey sign-in (Face ID) works there too.'] },
  'ipad-safari': { title: 'iPad (Safari)', steps: ['Tap the Share button (the square with an arrow) at the top right of Safari (on iPadOS 26 it may be in the ⋯ menu).', 'Tap “Add to Home Screen”, then “Add”.'] },
  'ios-other': { title: 'iPhone or iPad', steps: ['Tap the Share button (the square with an arrow) in your browser.', 'Tap “Add to Home Screen”, then “Add”. (If you don’t see it, open this page in Safari.)'] },
  android: { title: 'Android (Chrome)', steps: ['Tap the ⋮ menu at the top right.', 'Tap “Install app” or “Add to Home screen”.', 'Tap “Install”. Language Stars opens from your app drawer.'] },
  'mac-safari': { title: 'Mac (Safari)', steps: ['In the menu bar choose File → Add to Dock.', 'Click “Add”. Language Stars opens from the Dock like any app.'] },
  'desktop-chromium': { title: 'Computer (Chrome or Edge)', steps: ['Click the install icon (a screen with a down arrow) at the right end of the address bar,', 'or open the ⋮ / … menu and choose “Install Language Stars” (Chrome: Cast, save and share → Install page as app).', 'Click “Install”.'] },
  firefox: { title: 'Firefox', steps: ['Firefox on computers can’t install web apps. Bookmark this page, or open it in Chrome, Edge or Safari to install it.', 'On Android Firefox: tap ⋮ → “Install” or “Add to Home screen”.'] },
  other: { title: 'Your device', steps: ['Open your browser’s Share or ⋮ menu and look for “Add to Home Screen” or “Install app”.'] },
}

/** Where to point on screen for the browser's own button, and what it looks like. */
const POINT: Partial<Record<Platform, { where: string; icon: string; label: string }>> = {
  'ios26-safari': { where: 'bottom-6 right-4', icon: '⋯', label: 'Tap ⋯ down here, then Share' },
  'ios-safari': { where: 'bottom-6 left-1/2 -translate-x-1/2', icon: '⬆️', label: 'Tap Share down here' },
  'ipad-safari': { where: 'top-3 right-4', icon: '⬆️', label: 'Tap Share up here' },
  'mac-safari': { where: '', icon: '', label: '' }, // the menu bar is outside the page: steps only
}

/**
 * The right install action for this browser: Chrome and Edge open their real install window;
 * Safari gets "Show me" (steps plus a pointer at Safari's own button); others get the steps.
 */
function useInstall() {
  const [inApp] = useState(runningInstalled)
  const [platform] = useState(detect)
  const [guide, setGuide] = useState(false)
  const [result, setResult] = useState<'dismissed' | null>(null)
  const { canPrompt, installed } = useInstallPrompt()
  const install = async () => {
    const r = await promptInstall()
    if (r === 'dismissed') setResult('dismissed')
    if (r === 'unavailable') setGuide(true)
  }
  return { inApp, platform, info: STEPS[platform], point: POINT[platform], canPrompt, installed, install, guide, setGuide, result }
}

/** Steps for this browser, with a bouncing pointer at Safari's own button where it can be shown. */
function InstallGuide({ platform, onClose }: { platform: Platform; onClose: () => void }) {
  const info = STEPS[platform]
  const point = POINT[platform]
  const safari = platform.includes('safari')
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-[1px]" role="dialog" aria-modal="true"
      aria-label={platform === 'mac-safari' || platform === 'desktop-chromium' ? 'How to install Language Stars' : 'How to add Language Stars to your Home Screen'}
      onClick={onClose}>
      <div className="mx-auto mt-[18vh] max-w-sm rounded-3xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-3xl" aria-hidden="true">📲</div>
        <h2 className="mt-1 font-kids text-xl font-bold">{platform === 'mac-safari' ? 'Add to your Dock' : platform === 'desktop-chromium' ? 'Install the app' : 'Add to your Home Screen'}</h2>
        <p className="mt-1 text-xs text-slate-500">
          {safari ? (platform === 'mac-safari' ? 'Safari doesn’t let websites do this for you, but it takes two clicks:' : 'Safari doesn’t let websites do this for you, but it only takes a few taps:') : 'It only takes a moment:'}
        </p>
        <ol className="mt-3 space-y-2">
          {info.steps.map((s, i) => (
            <li key={s} className="flex gap-2 text-sm text-slate-700">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">{i + 1}</span>{s}
            </li>
          ))}
        </ol>
        <button type="button" className="btn-primary mt-4 w-full" onClick={onClose}>Got it</button>
      </div>
      {point?.where && <div className={`pointer-events-none absolute ${point.where} flex flex-col items-center gap-1 text-white`} aria-hidden="true">
        {platform !== 'ipad-safari' && <><span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-indigo-900 shadow">{point.label}</span><span className="text-2xl leading-none">⬇</span></>}
        <span className={`flex h-12 w-12 items-center justify-center rounded-full bg-white text-2xl font-black text-indigo-900 shadow-lg ring-4 ring-indigo-400 ${platform === 'ipad-safari' ? '' : 'animate-bounce'}`}>{point.icon}</span>
        {platform === 'ipad-safari' && <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-indigo-900 shadow">{point.label}</span>}
      </div>}
    </div>
  )
}

/** Just the install button (for the getting-started steps). Calls onInstalled when it's done here. */
export function InstallButton({ className = 'btn-primary btn-sm' }: { className?: string }) {
  const x = useInstall()
  if (x.inApp || x.installed) return <span className="text-xs font-bold text-emerald-700">✓ Installed</span>
  return (
    <>
      <button type="button" className={className} onClick={() => (x.canPrompt ? void x.install() : x.setGuide(true))}>
        {x.canPrompt ? 'Install' : 'Show me how'}
      </button>
      {x.guide && <InstallGuide platform={x.platform} onClose={() => x.setGuide(false)} />}
    </>
  )
}

/**
 * "Save as an app" for whatever device is in use. Chrome and Edge: the Install button opens the
 * browser's real install dialog. Safari and Firefox don't let a site do that, so it shows the steps,
 * with a pointer to the browser's own button. Hidden when running as the installed app.
 */
export default function InstallApp({ className = 'mt-8' }: { className?: string }) {
  const x = useInstall()
  const [open, setOpen] = useState(false)
  if (x.inApp) return null
  const { platform, info, point, canPrompt } = x

  if (x.installed) {
    return (
      <div className={`${className} rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 shadow-sm`} role="status">
        <b>✓ Language Stars is installed.</b> Open it from your {platform === 'android' ? 'Home Screen or app drawer' : 'Dock, Start menu or Launchpad'}.
      </div>
    )
  }

  return (
    <div className={`${className} rounded-2xl border border-indigo-100 bg-white/80 p-4 text-sm shadow-sm`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl">📲</span>
          <div>
            <div className="font-bold text-slate-800">Save Language Stars as an app</div>
            <div className="text-xs text-slate-500">{canPrompt ? 'One tap: it opens full screen, like any app.' : 'Opens full screen from your Home Screen or Dock.'}</div>
          </div>
        </div>
        {canPrompt ? (
          <button type="button" className="btn-primary shrink-0 px-3 py-2 text-sm" onClick={() => void x.install()}>Install</button>
        ) : point ? (
          <button type="button" className="btn-primary shrink-0 px-3 py-2 text-sm" onClick={() => x.setGuide(true)}>Show me</button>
        ) : (
          <button type="button" className="btn-secondary shrink-0 px-3 py-2 text-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'How?'}</button>
        )}
      </div>
      {x.result === 'dismissed' && <p className="mt-2 text-xs text-slate-500">No problem. You can install it any time from here or from the browser menu.</p>}
      {open && !canPrompt && (
        <div className="mt-3">
          <div className="text-xs font-bold uppercase tracking-wide text-indigo-700">{info.title}</div>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-slate-700">
            {info.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <details className="mt-3 text-xs text-slate-500">
            <summary className="cursor-pointer font-semibold">Other devices</summary>
            <div className="mt-2 space-y-2">
              {(Object.keys(STEPS) as Platform[]).filter((p) => p !== platform && p !== 'other' && p !== 'ios-other').map((p) => (
                <div key={p}><span className="font-bold text-slate-600">{STEPS[p].title}:</span> {STEPS[p].steps.join(' ')}</div>
              ))}
            </div>
          </details>
        </div>
      )}
      {x.guide && <InstallGuide platform={platform} onClose={() => x.setGuide(false)} />}
    </div>
  )
}
