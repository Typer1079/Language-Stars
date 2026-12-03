/** The app version ("v1.17.1"), small, so it's easy to check which version a device is running. Tap or hover for the build. */
export function VersionTag({ className = '' }: { className?: string }) {
  const full = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'
  const short = full.split(' ')[0]
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`} title={`Version ${full}`} data-testid="app-version">
      v{short}
    </span>
  )
}
