import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { appAlert } from '@/features/ui/app-modal'
import { createAgentSession, listAgentProjects, listAgentSessions, updateAgentSession, type AgentProject, type AgentSessionSummary, type AgentTurnAttachment } from '@/services/api'
import {
  applyWorkbenchLayout, closeInWorkbench, closeWorkbenchGroup, editorForPath, getActiveEditor, groupForNavigation, moveEditorInWorkbench,
  forgetNoteInWorkbench, forgetPaperInWorkbench, isWorkspaceEditor, MAX_GROUPS, openInWorkbench, openWorkspaceInWorkbench, restoreWorkbench, updateNoteTitle, type WorkbenchState,
} from './workbenchState'
import type { DropZone, WorkbenchLayout } from './workbenchState'
import { getWorkspacePreference, setWorkspacePreference } from './workspacePreferences'

const STORAGE_KEY = 'kingstar:workbench:v1'

type WorkbenchContextValue = WorkbenchState & {
  activeEditor: ReturnType<typeof getActiveEditor>
  openPath: (path: string, groupId?: string) => void
  openBeside: (path: string) => void
  activateEditor: (groupId: string, editorId: string) => void
  closeEditor: (groupId: string, editorId: string) => void
  setActiveGroup: (groupId: string) => void
  createNote: (groupId?: string) => void
  renameNote: (editorId: string, title: string) => void
  forgetNote: (editorId: string) => void
  forgetPaper: (uploadId: string) => void
  updateNoteTitleFromContent: (editorId: string, text: string) => void
  splitGroup: (groupId: string) => void
  applyLayout: (layout: WorkbenchLayout) => void
  moveEditor: (editorId: string, targetGroupId: string, zone: DropZone) => void
  closeGroup: (groupId: string) => void
  toggleOrientation: () => void
  saveGroupLayout: (layout: Record<string, number>, key?: string) => void
  sessions: AgentSessionSummary[]
  projects: AgentProject[]
  refreshProjects: () => Promise<void>
  refreshSessions: () => Promise<void>
  openSession: (session: AgentSessionSummary, groupId?: string) => void
  createSession: (groupId?: string, prompt?: string, projectId?: string, attachments?: AgentTurnAttachment[]) => Promise<boolean>
  updateSession: (sessionId: string, patch: { title?: string; pinned?: boolean; project_id?: string | null }) => Promise<void>
  forgetSession: (sessionId: string) => void
  takeInitialPrompt: (sessionId: string) => string | undefined
  takeInitialAttachments: (sessionId: string) => AgentTurnAttachment[] | undefined
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null)

function compareSessions(left: AgentSessionSummary, right: AgentSessionSummary) {
  return (right.pinned_at ?? '').localeCompare(left.pinned_at ?? '')
    || (right.updated_at ?? '').localeCompare(left.updated_at ?? '')
}

export function WorkbenchProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()
  const [state, setState] = useState(() => {
    const restored = restoreWorkbench(getWorkspacePreference(STORAGE_KEY))
    const entry = location.pathname === '/' ? null : editorForPath(location.pathname)
    return entry ? (isWorkspaceEditor(entry) ? openWorkspaceInWorkbench(restored, entry) : openInWorkbench(restored, entry)) : restored
  })
  const activeEditor = getActiveEditor(state)
  const activeRoute = activeEditor?.route ?? '/workspace'
  const lastLocationKey = useRef(location.key)
  const initialSync = useRef(true)

  useEffect(() => {
    const locationChanged = lastLocationKey.current !== location.key
    lastLocationKey.current = location.key
    if (locationChanged && (navigationType === 'POP' || !location.state?.workbench)) {
      const editor = editorForPath(location.pathname)
      if (editor) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser history is an external open command.
        setState((previous) => isWorkspaceEditor(editor) ? openWorkspaceInWorkbench(previous, editor) : openInWorkbench(previous, editor))
        return
      }
      const groupId = location.state?.groupId
      const emptyGroup = state.groups.find((group) => group.id === groupId && !group.activeEditorId)
      if (location.pathname === '/workspace' && emptyGroup) {
        setState((previous) => ({ ...previous, activeGroupId: emptyGroup.id }))
        return
      }
    }
    const replace = initialSync.current
    initialSync.current = false
    if (location.pathname !== activeRoute) {
      void navigate(activeRoute, { replace, state: { workbench: true, groupId: state.activeGroupId } })
    }
  }, [activeRoute, location, navigate, navigationType, state.activeGroupId, state.groups])

  useEffect(() => {
    setWorkspacePreference(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const openPath = useCallback((path: string, groupId?: string) => {
    const editor = editorForPath(path)
    if (editor) setState((previous) => {
      const targetGroupId = groupId ?? groupForNavigation(previous, editor)
      return isWorkspaceEditor(editor)
        ? openWorkspaceInWorkbench(previous, editor, targetGroupId) : openInWorkbench(previous, editor, targetGroupId)
    })
  }, [])

  const openBeside = useCallback((path: string) => {
    const editor = editorForPath(path)
    if (!editor) return
    const empty = { id: `group-${crypto.randomUUID()}`, editorIds: [], activeEditorId: null }
    setState((previous) => {
      const existing = previous.groups.find(({ editorIds }) => editorIds.includes(editor.id))
      if (existing) return openInWorkbench(previous, editor, existing.id)
      const spare = previous.groups.find((group) => group.id !== previous.activeGroupId && !group.editorIds.length)
      if (spare) return openInWorkbench(previous, editor, spare.id)
      if (previous.groups.length >= MAX_GROUPS) return openInWorkbench(previous, editor)
      const index = previous.groups.findIndex(({ id }) => id === previous.activeGroupId)
      const groups = [...previous.groups]
      groups.splice(index + 1, 0, empty)
      return openInWorkbench({ ...previous, groups }, editor, empty.id)
    })
  }, [])

  const activateEditor = useCallback((groupId: string, editorId: string) => {
    setState((previous) => {
      const group = previous.groups.find(({ id }) => id === groupId)
      const editor = previous.editors[editorId]
      return group && editor ? openInWorkbench(previous, editor, groupId) : previous
    })
  }, [])

  const setActiveGroup = useCallback((groupId: string) => {
    setState((previous) => previous.activeGroupId !== groupId && previous.groups.some(({ id }) => id === groupId)
      ? { ...previous, activeGroupId: groupId } : previous)
  }, [])

  const closeEditor = useCallback((groupId: string, editorId: string) => {
    setState((previous) => closeInWorkbench(previous, groupId, editorId))
  }, [])

  const closeGroup = useCallback((groupId: string) => {
    setState((previous) => closeWorkbenchGroup(previous, groupId))
  }, [])

  const createNote = useCallback((groupId?: string) => {
    openPath(`/note/${crypto.randomUUID()}`, groupId)
  }, [openPath])

  const renameNote = useCallback((editorId: string, title: string) => {
    setState((previous) => {
      const route = editorId.startsWith('paper-note:')
        ? `/note/paper/${encodeURIComponent(editorId.slice('paper-note:'.length))}` : null
      const editor = route ? editorForPath(route) : null
      const next = editor && !previous.editors[editorId]
        ? { ...previous, editors: { ...previous.editors, [editorId]: editor } } : previous
      return updateNoteTitle(next, editorId, title, 'manual')
    })
  }, [])

  const forgetNote = useCallback((editorId: string) => {
    setState((previous) => forgetNoteInWorkbench(previous, editorId))
  }, [])

  const forgetPaper = useCallback((uploadId: string) => {
    setState((previous) => forgetPaperInWorkbench(previous, uploadId))
  }, [])

  const updateNoteTitleFromContent = useCallback((editorId: string, text: string) => {
    setState((previous) => updateNoteTitle(previous, editorId, text, 'content'))
  }, [])

  const splitGroup = useCallback((sourceId: string) => {
    const newGroup = { id: `group-${crypto.randomUUID()}`, editorIds: [], activeEditorId: null }
    setState((previous) => {
      const index = previous.groups.findIndex(({ id }) => id === sourceId)
      if (index < 0 || previous.groups.length >= MAX_GROUPS) return previous
      const groups = [...previous.groups]
      groups.splice(index + 1, 0, newGroup)
      return { ...previous, groups, activeGroupId: newGroup.id }
    })
  }, [])

  const applyLayout = useCallback((layout: WorkbenchLayout) => {
    setState((previous) => applyWorkbenchLayout(previous, layout))
  }, [])

  const moveEditor = useCallback((editorId: string, targetGroupId: string, zone: DropZone) => {
    setState((previous) => moveEditorInWorkbench(previous, editorId, targetGroupId, zone))
  }, [])

  const toggleOrientation = useCallback(() => {
    setState((previous) => ({
      ...previous,
      orientation: previous.orientation === 'horizontal' ? 'vertical' : 'horizontal',
      layoutPreset: previous.orientation === 'horizontal' ? 'rows' : 'columns',
    }))
  }, [])

  const saveGroupLayout = useCallback((layout: Record<string, number>, key?: string) => {
    setState((previous) => {
      const values = Object.values(layout)
      if (!values.length || values.some((value) => !Number.isFinite(value))) return previous
      const storageKey = key ?? previous.orientation
      const old = previous.layouts[storageKey]
      if (old && Object.keys(old).length === values.length && Object.keys(layout).every((id) => Math.abs(old[id] - layout[id]) < 0.05)) return previous
      return { ...previous, layouts: { ...previous.layouts, [storageKey]: layout } }
    })
  }, [])

  const [sessions, setSessions] = useState<AgentSessionSummary[]>([])
  const [projects, setProjects] = useState<AgentProject[]>([])
  const sessionRequest = useRef(0)
  const initialPrompts = useRef(new Map<string, string>())
  const initialAttachments = useRef(new Map<string, AgentTurnAttachment[]>())

  const refreshSessions = useCallback(async () => {
    const request = ++sessionRequest.current
    try {
      const { items } = await listAgentSessions(500)
      if (request === sessionRequest.current) setSessions(items)
    } catch {
      // A temporary connection failure leaves the last loaded list available.
    }
  }, [])

  const refreshProjects = useCallback(async () => {
    try {
      const { items } = await listAgentProjects()
      setProjects(items)
    } catch {
      // Keep the last loaded project list on a temporary connection failure.
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshSessions(); void refreshProjects() }, 0)
    return () => window.clearTimeout(timer)
  }, [refreshProjects, refreshSessions])

  const openSession = useCallback((session: AgentSessionSummary, groupId?: string) => {
    const editor = editorForPath(`/session/${encodeURIComponent(session.session_id)}`)
    if (!editor) return
    const title = session.title?.trim() || editor.title
    setState((previous) => openInWorkbench(previous, { ...editor, title }, groupId))
  }, [])

  const createSession = useCallback(async (groupId = state.activeGroupId, prompt?: string, projectId?: string, attachments?: AgentTurnAttachment[]) => {
    try {
      const session = await createAgentSession('', projectId)
      if (prompt) initialPrompts.current.set(session.session_id, prompt)
      if (attachments?.length) initialAttachments.current.set(session.session_id, attachments)
      sessionRequest.current += 1
      setSessions((previous) => [session, ...previous.filter((entry) => entry.session_id !== session.session_id)].sort(compareSessions))
      openSession(session, groupId)
      return true
    } catch (error) {
      await appAlert(error instanceof Error ? error.message : '无法新建研究会话')
      return false
    }
  }, [openSession, state.activeGroupId])

  const updateSession = useCallback(async (sessionId: string, patch: { title?: string; pinned?: boolean; project_id?: string | null }) => {
    const { session } = await updateAgentSession(sessionId, patch)
    setSessions((previous) => previous.map((entry) => entry.session_id === sessionId ? session : entry).sort(compareSessions))
    void refreshSessions()
    const title = session.title?.trim()
    if (!title) return
    const editorId = `session:${sessionId}`
    setState((previous) => {
      const editor = previous.editors[editorId]
      if (!editor || editor.title === title) return previous
      return { ...previous, editors: { ...previous.editors, [editorId]: { ...editor, title } } }
    })
  }, [refreshSessions])

  const takeInitialPrompt = useCallback((sessionId: string) => {
    const prompt = initialPrompts.current.get(sessionId)
    initialPrompts.current.delete(sessionId)
    return prompt
  }, [])

  const takeInitialAttachments = useCallback((sessionId: string) => {
    const attachments = initialAttachments.current.get(sessionId)
    initialAttachments.current.delete(sessionId)
    return attachments
  }, [])

  const forgetSession = useCallback((sessionId: string) => {
    sessionRequest.current += 1
    setSessions((previous) => previous.filter((entry) => entry.session_id !== sessionId))
    setState((previous) => {
      const editorId = `session:${sessionId}`
      const group = previous.groups.find(({ editorIds }) => editorIds.includes(editorId))
      if (!group) return previous
      const next = closeInWorkbench(previous, group.id, editorId)
      const emptied = next.groups.find(({ id }) => id === group.id)?.editorIds.length === 0
      return emptied && next.groups.length > 1 ? closeWorkbenchGroup(next, group.id) : next
    })
  }, [])

  return (
    <WorkbenchContext.Provider value={{
      ...state, activeEditor, openPath, openBeside, activateEditor, closeEditor, setActiveGroup,
      createNote, renameNote, forgetNote, forgetPaper, updateNoteTitleFromContent,
      splitGroup, applyLayout, moveEditor, closeGroup, toggleOrientation, saveGroupLayout,
      sessions, projects, refreshSessions, refreshProjects, openSession, createSession, updateSession, forgetSession, takeInitialPrompt, takeInitialAttachments,
    }}>
      {children}
    </WorkbenchContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- The hook and its provider share a private context.
export function useWorkbench() {
  const value = useContext(WorkbenchContext)
  if (!value) throw new Error('useWorkbench must be used inside WorkbenchProvider')
  return value
}
