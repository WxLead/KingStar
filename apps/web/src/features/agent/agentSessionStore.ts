/** Persist only the active session id (events live on the server). */

const STORAGE_KEY = 'start.agent.sessionId.v2'
export const AGENT_SESSION_REQUEST_EVENT = 'kingstar:agent-session-request'
export const AGENT_SESSION_CHANGED_EVENT = 'kingstar:agent-session-changed'

export function loadSessionId(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function saveSessionId(sessionId: string | null) {
  try {
    if (!sessionId) sessionStorage.removeItem(STORAGE_KEY)
    else sessionStorage.setItem(STORAGE_KEY, sessionId)
  } catch {
    /* ignore */
  }
  window.dispatchEvent(
    new CustomEvent(AGENT_SESSION_CHANGED_EVENT, { detail: { sessionId } }),
  )
}

export function requestAgentSession(sessionId: string | null) {
  window.dispatchEvent(
    new CustomEvent(AGENT_SESSION_REQUEST_EVENT, { detail: { sessionId } }),
  )
}
