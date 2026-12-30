// The browser downloads a new version in the background, but an open app keeps running the old one.
// On a phone, apps stay open for days, so this looks for updates and switches to them.

/** Where reloading can't interrupt anything: not while writing, importing or signing in. */
const idle = () => ['', '#/', '#/tracker'].includes(location.hash)

export function keepUpdated(): void {
  const workers = navigator.serviceWorker
  // Without a controller this is the first visit, which is already the newest version.
  if (!workers?.controller) return
  let ready = false
  const swap = () => { if (ready && idle()) location.reload() }
  workers.addEventListener('controllerchange', () => { ready = true; swap() })
  window.addEventListener('hashchange', swap)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void workers.getRegistration().then((r) => r?.update()).catch(() => { /* offline */ })
  })
}
