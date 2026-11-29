import { local } from './storage'

/** Accounts this new get the "Getting started" steps on the learner list. */
export const NEW_FOR_DAYS = 14

export const gettingStartedKey = (accountId: string) => `getting-started.${accountId}`

/** The getting-started card may show for this account (new, and not hidden on this device). */
export function setupGuideActive(accountId: string, createdAt: string | undefined, learnerCount: number, now = Date.now()): boolean {
  let hidden = false
  try { hidden = Boolean((JSON.parse(local.get(gettingStartedKey(accountId)) ?? '{}') as { hidden?: boolean }).hidden) } catch { hidden = false }
  if (hidden) return false
  const created = createdAt ? Date.parse(createdAt) : NaN
  return Number.isNaN(created) || now - created < NEW_FOR_DAYS * 86_400_000 || learnerCount === 0
}
