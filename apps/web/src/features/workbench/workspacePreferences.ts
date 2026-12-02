const endpoint = '/__kingstar/workspace'
let desktopPreferences: Record<string, string> | null = null
let pending: Record<string, string> = {}
let saving = false

export async function loadDesktopPreferences() {
  if (!document.querySelector('meta[name="kingstar-desktop"]')) return
  try {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
    if (response.ok) desktopPreferences = await response.json()
  } catch {
    // The workspace can still open if the preferences file is unavailable.
  }
}

export function getWorkspacePreference(key: string): string | null {
  if (desktopPreferences) return desktopPreferences[key] ?? null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

async function saveDesktopPreferences() {
  if (saving || !Object.keys(pending).length) return
  saving = true
  const changes = pending
  pending = {}
  let saved = false
  try {
    const body = JSON.stringify(changes)
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: new TextEncoder().encode(body).byteLength < 60_000,
    })
    saved = response.ok
  } finally {
    saving = false
    if (saved) void saveDesktopPreferences().catch(() => undefined)
    else pending = { ...changes, ...pending }
  }
}

export function setWorkspacePreference(key: string, value: string) {
  if (desktopPreferences) {
    if (desktopPreferences[key] !== value) {
      desktopPreferences[key] = value
      pending[key] = value
    }
    void saveDesktopPreferences().catch(() => undefined)
    return
  }
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage can be disabled in a browser.
  }
}
