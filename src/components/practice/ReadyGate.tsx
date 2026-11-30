import type { ReactNode } from 'react'

export type GateState = 'off' | 'waiting' | 'go'

/**
 * Keeps the word covered while the microphone is still opening, so nothing the learner says is
 * missed, then shows it with a quick "Go!". The word keeps its space, so nothing jumps around.
 */
export function ReadyGate({ state, children }: { state: GateState; children: ReactNode }) {
  return (
    <div className="relative w-full" data-gate={state}>
      <div className={`transition duration-200 ${state === 'waiting' ? 'pointer-events-none select-none blur-lg opacity-30' : ''}`} aria-hidden={state === 'waiting' || undefined}>
        {children}
      </div>
      {state === 'waiting' && (
        <div className="absolute inset-0 flex items-center justify-center" role="status" data-testid="mic-getting-ready">
          <span className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 font-kids text-lg font-bold text-indigo-900 shadow-md ring-2 ring-indigo-200">
            <span className="h-3 w-3 animate-ping rounded-full bg-amber-400" aria-hidden="true" /> Getting the microphone ready…
          </span>
        </div>
      )}
      {state === 'go' && (
        <div className="pointer-events-none absolute inset-x-0 -top-2 flex justify-center" role="status" data-testid="mic-go">
          <span className="animate-tile-pop rounded-full bg-emerald-500 px-4 py-1 font-kids text-base font-bold text-white shadow-md">🎤 Go! Iris is listening</span>
        </div>
      )}
    </div>
  )
}
