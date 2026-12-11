import { api, DATA_CHANGED, onWrite } from './api'
import { seedCache, type Snapshot } from './snapshot'

/**
 * Keeps an on-device copy of all data fresh:
 * - on start, the copy saved on this device is shown at once (no loading screen);
 * - a tiny /version check runs every few seconds while the app is visible, when it comes back to
 *   the foreground, and shortly after our own changes; only a changed version downloads the snapshot.
 */

const STORAGE_KEY = 'hd_snapshot_v1'
const POLL_MS = 10_000

let version = -1
/** The last snapshot, for screens that need all of it at once (e.g. picking from every need). */
let latest: Snapshot | null = null

export function currentSnapshot(): Snapshot | null {
  return latest
}
let started = false
let checking: Promise<void> | null = null

/** Shows the copy saved on this device, if any. Returns whether there was one. */
export function loadSavedSnapshot(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return false
    const snap = JSON.parse(raw) as Snapshot
    latest = snap
    seedCache(snap)
    version = snap.version
    return true
  } catch {
    return false
  }
}

async function refresh() {
  const snap = await api<Snapshot>('/snapshot')
  latest = snap
  seedCache(snap)
  version = snap.version
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap))
  } catch {
    /* storage full or unavailable: the in-memory copy still works for this session */
  }
  window.dispatchEvent(new Event(DATA_CHANGED))
}

async function check() {
  if (document.visibilityState !== 'visible') return
  if (checking) return checking
  checking = (async () => {
    try {
      const { version: latest } = await api<{ version: number }>('/version')
      if (latest !== version) await refresh()
    } catch {
      /* offline or signed out: try again on the next tick */
    } finally {
      checking = null
    }
  })()
  return checking
}

export function startSync() {
  if (started) return
  started = true
  check()
  setInterval(check, POLL_MS)
  document.addEventListener('visibilitychange', check)
  window.addEventListener('online', check)
  // after our own edits, pick up the new version quickly so every other screen is current too
  let timer = 0
  onWrite(() => {
    clearTimeout(timer)
    timer = window.setTimeout(check, 400)
  })
}

/** Forget the saved copy (e.g. after the password changed and we are signed out). */
export function clearSavedSnapshot() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}
