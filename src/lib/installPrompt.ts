import { useSyncExternalStore } from 'react'

/**
 * The browser's own "Install app" prompt (Chrome and Edge on Android, Windows, Mac, Chromebook).
 * The browser offers it once, early, as a `beforeinstallprompt` event: it's caught here at startup
 * (before any screen is drawn) so an Install button anywhere can open the real install dialog.
 * Safari (iPhone, iPad, Mac) and Firefox have no such prompt: there the app shows the steps instead.
 */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
let installedNow = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())

export function watchInstallPrompt() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // keep it for our button instead of the browser's mini-bar
    deferred = e as InstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installedNow = true
    emit()
  })
}

/** Running as the installed app (Home Screen / Dock / app window). */
export function runningInstalled(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: window-controls-overlay)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true)
}

type State = { canPrompt: boolean; installed: boolean }
let snapshot: State = { canPrompt: false, installed: false }
function read(): State {
  const next = { canPrompt: Boolean(deferred), installed: installedNow }
  if (next.canPrompt !== snapshot.canPrompt || next.installed !== snapshot.installed) snapshot = next
  return snapshot
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

/** { canPrompt, installed } kept up to date. */
export function useInstallPrompt(): State {
  return useSyncExternalStore(subscribe, read, read)
}

/** Opens the browser's install dialog. Returns what the person chose, or 'unavailable'. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferred
  if (!e) return 'unavailable'
  deferred = null // each event can be used once
  emit()
  try {
    await e.prompt()
    const { outcome } = await e.userChoice
    if (outcome === 'accepted') { installedNow = true; emit() }
    return outcome
  } catch {
    return 'unavailable'
  }
}
