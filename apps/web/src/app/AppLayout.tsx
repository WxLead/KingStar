import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { usePanelRef } from 'react-resizable-panels'
import { BookOpen, Bot, FileText, Library, ListTodo, NotebookPen, ScanLine, Search, Settings } from 'lucide-react'
import {
  Command, CommandEmpty, CommandGroup, CommandItem, CommandList,
} from '@/components/ui/command'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { ActivityRail, SidebarPanel } from '@/features/layout/Sidebar'
import { SidebarChromeProvider, useSidebarChrome } from '@/features/layout/SidebarChrome'
import { AppModalProvider } from '@/features/ui/app-modal'
import { useUploads, UploadsProvider } from '@/features/uploads/UploadsContext'
import { isStageBusy, resolveStage } from '@/features/uploads/pipelineStage'
import { health, paperDisplayTitle, type PipelineStage } from '@/services/api'
import { WorkbenchProvider, useWorkbench } from '@/features/workbench/WorkbenchContext'
import { editorLabel } from '@/features/workbench/editorLabel'
import WorkbenchHost from '@/features/workbench/WorkbenchHost'
import { ImportLiteratureProvider, useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import { Toaster } from '@/components/ui/sonner'
import { toast } from 'sonner'

const commands = [
  ['/library', '打开文献库', Library],
  ['/import', '导入文献', FileText],
  ['/parse', '打开 MinerU 解析', ScanLine],
  ['/', '打开研究助手', Bot],
  ['/tasks', '打开任务队列', ListTodo],
  ['/settings', '打开设置', Settings],
] as const

function TaskCompletionNotifier() {
  const { items, loading } = useUploads()
  const { openPath } = useWorkbench()
  const previous = useRef<Map<string, { stage: PipelineStage; taskId: string | null }> | null>(null)

  useEffect(() => {
    if (loading) return
    const next = new Map(items.map((item) => [item.upload_id, { stage: resolveStage(item), taskId: item.last_task_id }]))
    if (previous.current) {
      for (const item of items) {
        const before = previous.current.get(item.upload_id)
        if (!before || !item.last_task_id) continue
        const stage = resolveStage(item)
        const parseFinished = (before.stage === 'parsing' || (before.stage !== 'translating' && before.taskId !== item.last_task_id)) && (stage === 'parsed' || stage === 'completed')
        if (parseFinished) {
          toast.success('MinerU 解析完成', {
            description: paperDisplayTitle(item),
            action: { label: '查看结果', onClick: () => openPath(`/parse/${encodeURIComponent(item.upload_id)}`) },
          })
        } else if (before.stage === 'translating' && stage === 'completed') {
          toast.success('译文生成完成', { description: paperDisplayTitle(item) })
        } else if (isStageBusy(before.stage) && stage === 'failed') {
          toast.error(before.stage === 'translating' ? '翻译失败' : 'MinerU 解析失败', {
            description: paperDisplayTitle(item),
            action: { label: '查看任务', onClick: () => openPath('/tasks') },
          })
        }
      }
    }
    previous.current = next
  }, [items, loading, openPath])

  return null
}

function DesktopTopBar() {
  const { activeEditor, editors, sessions, createSession, createNote, openSession, openPath } = useWorkbench()
  const { openImport } = useImportLiterature()
  const { items } = useUploads()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [creatingSession, setCreatingSession] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const title = activeEditor ? editorLabel(activeEditor, items, sessions) : '工作台'
  const notes = paletteOpen ? Object.values(editors).filter(({ id }) => id.startsWith('note:')) : []

  const closeSearch = useCallback((restoreFocus: boolean) => {
    setPaletteOpen(false)
    setQuery('')
    if (!restoreFocus) return
    const target = previousFocus.current
    if (target?.isConnected && target !== document.body && target.getClientRects().length) target.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (paletteOpen) closeSearch(true)
      else {
        searchInputRef.current?.focus({ preventScroll: true })
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeSearch, paletteOpen])

  useEffect(() => {
    if (!paletteOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !searchRef.current?.contains(event.target)) closeSearch(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [closeSearch, paletteOpen])

  function choose(action: () => void) {
    closeSearch(false)
    action()
  }

  async function newSession() {
    setCreatingSession(true)
    try { await createSession() } finally { setCreatingSession(false) }
  }

  return (
    <header className="relative z-30 grid h-11 shrink-0 grid-cols-[minmax(0,1fr)_minmax(140px,420px)_minmax(0,1fr)] items-center gap-3 border-b border-[#dce0eb] bg-[#f7f8fc] px-3">
      <div className="min-w-0 truncate text-[12px] font-semibold text-[#3b4055]" title={title}>{title}</div>
      <Command
        ref={searchRef}
        label="搜索工作台"
        vimBindings={false}
        className="relative h-auto min-w-0 overflow-visible bg-transparent"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) closeSearch(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && paletteOpen && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.stopPropagation()
            closeSearch(true)
          }
          if (event.key === 'ArrowDown' && !paletteOpen) {
            event.preventDefault()
            setPaletteOpen(true)
          }
        }}
      >
        <div className="flex h-7 min-w-0 items-center gap-2 rounded-md border border-[#dfe2ec] bg-white px-2.5 text-[#646981] focus-within:border-[#a99be3] focus-within:ring-2 focus-within:ring-[#e7e1fb]">
          <Search size={14} aria-hidden="true" className="shrink-0" />
          <CommandPrimitive.Input asChild ref={searchInputRef} value={query} onValueChange={(value) => {
            setQuery(value)
            setPaletteOpen(true)
          }} onClick={() => setPaletteOpen(true)} onFocus={(event) => {
            previousFocus.current = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null
            setPaletteOpen(true)
          }}>
            <input aria-expanded={paletteOpen} aria-keyshortcuts="Control+K" placeholder="搜索文献、笔记、会话和命令" className="ks-workbench-search-input min-w-0 flex-1 bg-transparent text-[12px] text-[#32354a] placeholder:text-[#6e7289]" />
          </CommandPrimitive.Input>
          <kbd className="hidden shrink-0 rounded bg-[#f0f1f6] px-1 text-[10px] sm:inline">{paletteOpen ? 'Esc' : 'Ctrl K'}</kbd>
        </div>
        <CommandList
          hidden={!paletteOpen}
          label="搜索结果"
          className="ks-workbench-search-results scrollbar-hidden absolute inset-x-0 top-full mt-1.5 max-h-[min(52vh,390px)] rounded-xl border border-[#e4dfef] bg-white p-1 shadow-[0_12px_30px_-12px_#25224355]"
          onMouseDown={(event) => {
            if (event.button === 0 && event.target instanceof Element && event.target.closest('[cmdk-item]')) event.preventDefault()
          }}
        >
          {paletteOpen && <>
              <CommandEmpty>没有匹配的资源或命令</CommandEmpty>
              {items.length > 0 && <CommandGroup heading="文献">
                {items.map((item) => {
                  const id = encodeURIComponent(item.upload_id)
                  const route = `/read/${id}`
                  return <CommandItem key={id} value={`${paperDisplayTitle(item)} ${item.upload_id}`} keywords={[item.filename, ...(item.authors ?? [])]} onSelect={() => choose(() => openPath(route))}><BookOpen /><span className="truncate">{paperDisplayTitle(item)}</span></CommandItem>
                })}
              </CommandGroup>}
              {notes.length > 0 && <CommandGroup heading="笔记">
                {notes.map((note) => <CommandItem key={note.id} value={`${note.title} ${note.id}`} onSelect={() => choose(() => openPath(note.route))}><FileText />{note.title}</CommandItem>)}
              </CommandGroup>}
              {sessions.length > 0 && <CommandGroup heading="会话">
                {sessions.map((session) => <CommandItem key={session.session_id} value={`${session.title || '新会话'} ${session.session_id}`} onSelect={() => choose(() => openSession(session))}><Bot /><span className="truncate">{session.title || '新会话'}</span></CommandItem>)}
              </CommandGroup>}
              <CommandGroup heading="命令">
                {commands.map(([path, label, Icon]) => <CommandItem key={path} value={label} onSelect={() => choose(() => path === '/import' ? openImport() : openPath(path))}><Icon />{label}</CommandItem>)}
                <CommandItem value="新建笔记" onSelect={() => choose(() => createNote())}><NotebookPen />新建笔记</CommandItem>
                <CommandItem value="新建研究会话" disabled={creatingSession} onSelect={() => choose(() => void newSession())}><Bot />新建研究会话</CommandItem>
              </CommandGroup>
          </>}
        </CommandList>
      </Command>
      <div className="flex justify-end">
        <button type="button" title="设置" aria-label="设置" aria-current={activeEditor?.kind === 'settings' ? 'page' : undefined} onClick={() => openPath('/settings')} className="grid h-8 w-8 shrink-0 place-items-center rounded text-[#646981] hover:bg-[#e9e8f6] hover:text-[#514bc2]"><Settings size={17} /></button>
      </div>
    </header>
  )
}

function DesktopStatusBar() {
  const { openPath } = useWorkbench()
  const { items } = useUploads()
  const [mineru, setMineru] = useState<'up' | 'down' | 'checking' | 'unknown'>('checking')
  const busyCount = useMemo(() => items.filter((item) => isStageBusy(resolveStage(item))).length, [items])

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      try {
        const result = await health()
        if (!cancelled) setMineru(result.mineru === 'up' ? 'up' : 'down')
      } catch {
        if (!cancelled) setMineru('unknown')
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 30_000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [])

  const label = { up: '已连接', down: '未连接', checking: '检查中', unknown: '状态未知' }[mineru]
  const dot = mineru === 'up' ? 'bg-[#15834e]' : mineru === 'down' ? 'bg-[#c44737]' : 'bg-[#a67a36]'

  return (
    <footer className="flex h-[26px] shrink-0 items-center gap-2 border-t border-[#dce0eb] bg-[#f7f8fc] px-2 text-[11px] text-[#636982]">
      <button type="button" onClick={() => openPath('/settings')} className="flex h-5 items-center gap-1.5 rounded px-2 hover:bg-[#eaeaf5]"><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />MinerU · {label}</button>
      <span className="px-1">本地文献 {items.length}</span>
      <button type="button" onClick={() => openPath('/tasks')} className="ml-auto flex h-5 items-center gap-1.5 rounded px-2 hover:bg-[#eaeaf5]"><ListTodo size={13} />后台任务 {busyCount > 0 ? `${busyCount} 进行中` : '空闲'}</button>
    </footer>
  )
}

function AppShell() {
  const { open, panel, width, drawerMotion, finishDrawerMotion, setOpen, setWidth } = useSidebarChrome()
  const sidebarRef = usePanelRef()
  const sidebarGroupRef = useRef<HTMLDivElement>(null)
  const sidebarHandleRef = useRef<HTMLDivElement>(null)
  const [initialWidth] = useState(() => open ? width : 0)

  useLayoutEffect(() => {
    const panel = sidebarRef.current
    if (!panel) return
    if (!open) panel.collapse()
    else if (panel.isCollapsed()) panel.resize(width)
  }, [open, sidebarRef, width])

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#f5f6fa] text-[#303448]">
      <DesktopTopBar />
      <div className="flex min-h-0 flex-1">
        <ActivityRail />
        <ResizablePanelGroup
          elementRef={sidebarGroupRef}
          orientation="horizontal"
          className="ks-workbench-layout min-h-0 min-w-0 flex-1"
          data-sidebar-motion={drawerMotion || undefined}
          style={{ '--ks-sidebar-width': `${width}px` } as CSSProperties}
          onTransitionEnd={(event) => {
            if (event.propertyName === 'flex-grow' && (event.target as HTMLElement).id === 'workspace-sidebar') {
              finishDrawerMotion()
            }
          }}
          onLayoutChanged={(layout, { isUserInteraction }) => {
            if (!isUserInteraction || !open) return
            const size = layout['workspace-sidebar']
            if (size === 0) {
              if (document.activeElement === sidebarHandleRef.current) document.getElementById(`ks-activity-${panel}`)?.focus()
              setOpen(false)
            } else if (sidebarGroupRef.current && sidebarHandleRef.current) {
              // Keyboard resizing reports the new layout before React updates panel widths.
              const availableWidth = sidebarGroupRef.current.clientWidth - sidebarHandleRef.current.offsetWidth
              setWidth(availableWidth * size / 100)
            }
          }}
        >
          <ResizablePanel id="workspace-sidebar" panelRef={sidebarRef} defaultSize={initialWidth} minSize="176px" maxSize="360px" collapsible groupResizeBehavior="preserve-pixel-size" className="relative" style={{ overflow: 'hidden' }}>
            <div
              className="ks-sidebar-drawer"
              data-open={open}
              inert={!open}
              aria-hidden={!open}
            ><SidebarPanel /></div>
          </ResizablePanel>
          <ResizableHandle elementRef={sidebarHandleRef} aria-label="调整侧栏宽度" disabled={!open}
            onPointerDown={finishDrawerMotion} onKeyDown={finishDrawerMotion}
            className={open ? 'bg-[#dce0eb] hover:bg-[#aaa6df]' : 'invisible !w-0 pointer-events-none'} />
          <ResizablePanel id="workspace-editors" minSize="0" className="min-w-0 overflow-hidden">
            <main className="h-full min-h-0 min-w-0 bg-white"><WorkbenchHost /></main>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
      <DesktopStatusBar />
    </div>
  )
}

export default function AppLayout() {
  return (
    <UploadsProvider>
      <AppModalProvider>
        <SidebarChromeProvider>
          <WorkbenchProvider>
            <ImportLiteratureProvider>
              <AppShell />
              <TaskCompletionNotifier />
              <Toaster position="bottom-right" offset={{ bottom: 40, right: 16 }} duration={5000} />
            </ImportLiteratureProvider>
          </WorkbenchProvider>
        </SidebarChromeProvider>
      </AppModalProvider>
    </UploadsProvider>
  )
}
