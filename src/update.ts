/** Someone away for less than this is still in the middle of something. */
const AWAY_MS = 5 * 60_000
/** A slower check would reload the page under someone already reading it. */
const CHECK_LIMIT_MS = 3000

/** A page's built files. Vite puts a hash of the contents in their names, so a new build has new ones. */
const builtFiles = (page: Document) =>
  [...page.querySelectorAll('[src^="/assets/"], [href^="/assets/"]')].map(
    (element) => element.getAttribute('src') ?? element.getAttribute('href'),
  )

async function hasNewVersion(signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch('/', { cache: 'no-cache', signal })
    const latest = new DOMParser().parseFromString(await response.text(), 'text/html')
    const running = new Set(builtFiles(document))
    // Anything else that answers, such as a Wi-Fi sign-in page, has no built files.
    return builtFiles(latest).some((file) => !running.has(file))
  } catch {
    // Offline, too slow or cancelled. The next return checks again.
    return false
  }
}

/**
 * Loads a new version when someone comes back to the app after a while. The map takes the
 * pull that refreshes other pages, and the installed app has no reload button. The address
 * brings the view back (see link.ts), and the history entry the phone sheet and the
 * desktop panel (see App.tsx).
 */
export function updateOnReturn() {
  // A page opened in the background counts as away from the start.
  let hiddenAt = Date.now()
  let check: AbortController | undefined
  const cancel = () => check?.abort()

  // Never reload under someone who has started using the page.
  for (const type of ['pointerdown', 'click', 'keydown', 'input', 'wheel']) {
    addEventListener(type, cancel, { capture: true, passive: true })
  }

  document.addEventListener('visibilitychange', async () => {
    cancel()
    if (document.hidden) {
      hiddenAt = Date.now()
      return
    }
    if (Date.now() - hiddenAt < AWAY_MS) return
    const current = new AbortController()
    check = current
    // Not cancel(): phones pause timers in the background, so an old one can fire during a
    // later check and must not stop it.
    setTimeout(() => current.abort(), CHECK_LIMIT_MS)
    if ((await hasNewVersion(current.signal)) && !current.signal.aborted) location.reload()
  })
}
