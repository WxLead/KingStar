import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { getShortcuts, matchesShortcut } from '@/features/settings/keyboardShortcuts'
import { getWorkspacePreference, setWorkspacePreference } from '@/features/workbench/workspacePreferences'

export type ActivityPanel = 'explorer' | 'sessions' | 'mineru' | 'archive'

const STORAGE_KEY = 'kingstar:sidebar:v1'

const defaultSidebar = { open: true, panel: 'explorer' as ActivityPanel, width: 232 }

function loadSidebar() {
  try {
    const raw = getWorkspacePreference(STORAGE_KEY)
    if (!raw) return { ...defaultSidebar, open: getWorkspacePreference('start:sidebar-open') !== '0' }
    const stored = JSON.parse(raw) as Partial<typeof defaultSidebar>
    return {
      open: stored.open !== false,
      panel: stored.panel === 'sessions' || stored.panel === 'mineru' || stored.panel === 'archive' ? stored.panel : defaultSidebar.panel,
      width: typeof stored.width === 'number' && stored.width >= 176 && stored.width <= 360
        ? stored.width : defaultSidebar.width,
    }
  } catch {
    return defaultSidebar
  }
}

type SidebarChrome = ReturnType<typeof loadSidebar> & {
  drawerMotion: boolean
  panelMotion: boolean
  finishDrawerMotion: () => void
  showPanel: (panel: ActivityPanel, pointer?: boolean) => void
  selectPanel: (panel: ActivityPanel) => void
  setOpen: (open: boolean, pointer?: boolean) => void
  setWidth: (width: number) => void
}

const Context = createContext<SidebarChrome | null>(null)

export function SidebarChromeProvider({ children }: { children: React.ReactNode }) {
  const [sidebar, setSidebar] = useState(() => ({
    ...loadSidebar(),
    motion: null as 'drawer' | 'panel' | null,
  }))
  const showPanel = useCallback((panel: ActivityPanel, pointer = false) => {
    setSidebar((previous) => {
      const open = !previous.open || panel !== previous.panel
      const motion = open !== previous.open || previous.motion === 'drawer' ? 'drawer' : 'panel'
      return { ...previous, panel, open, motion: pointer ? motion : null }
    })
  }, [])
  const selectPanel = useCallback((panel: ActivityPanel) => {
    setSidebar((previous) => previous.panel === panel ? previous : { ...previous, panel, motion: null })
  }, [])
  const setOpen = useCallback((open: boolean, pointer = false) => {
    setSidebar((previous) => previous.open === open ? previous : { ...previous, open, motion: pointer ? 'drawer' : null })
  }, [])
  const finishDrawerMotion = useCallback(() => {
    setSidebar((previous) => previous.motion === 'drawer' ? { ...previous, motion: null } : previous)
  }, [])
  const setWidth = useCallback((pixels: number) => {
    const width = Math.round(pixels)
    if (width < 176 || width > 360) return
    setSidebar((previous) => previous.width === width ? previous : { ...previous, width, motion: null })
  }, [])

  const { open, panel, width, motion } = sidebar
  useEffect(() => {
    setWorkspacePreference(STORAGE_KEY, JSON.stringify({ open, panel, width }))
  }, [open, panel, width])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !matchesShortcut(event, getShortcuts().toggleSidebar)) return
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      setSidebar((previous) => ({ ...previous, open: !previous.open, motion: null }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Context.Provider value={{
      open, panel, width, drawerMotion: motion === 'drawer', panelMotion: motion !== null,
      finishDrawerMotion, showPanel, selectPanel, setOpen, setWidth,
    }}>
      {children}
    </Context.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- The hook and its provider share a private context.
export function useSidebarChrome() {
  const context = useContext(Context)
  if (!context) throw new Error('useSidebarChrome must be used within SidebarChromeProvider')
  return context
}
