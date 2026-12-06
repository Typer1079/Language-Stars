/** The safety checklist on Who's learning? (src/components/SafetyCard.tsx). */
export type SafetyStep = 'played' | 'email' | 'passkey' | 'code' | 'lock'

/** Which steps are done, from what the app knows. Pure, for tests. */
export function safetySteps(s: { played: boolean; guest: boolean; passkeys: number; totp: boolean; webauthn: boolean; kidsLocked: boolean }): Record<SafetyStep, boolean> {
  return {
    played: s.played,
    email: !s.guest,
    passkey: s.passkeys > 0 || s.webauthn,
    code: s.totp,
    lock: s.kidsLocked,
  }
}

