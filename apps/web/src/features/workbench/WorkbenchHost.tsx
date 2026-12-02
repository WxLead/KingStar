import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  Archive, Bot, BookOpen, Columns2, FilePlus2, FolderOpen, Library, ListTodo,
  NotebookPen, PanelTopClose, Plus, ScanLine, Settings, X,
} from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import MinerUHome from '@/features/parse/MinerUHome'
import ParseWorkspace from '@/features/parse/ParseWorkspace'
import ReadingRoom from '@/features/reading/ReadingRoom'
import { NotesPane } from '@/features/reading/ReadingSidePanel'
import { touchRecentRead } from '@/features/reading/readingRecent'
import { useUploads } from '@/features/uploads/UploadsContext'
import AgentPage from '@/pages/AgentPage'
import ArchivePage from '@/pages/ArchivePage'
import LibraryPage from '@/pages/LibraryPage'
import SettingsPage from '@/pages/SettingsPage'
import TasksPage from '@/pages/TasksPage'
import { editorLabel } from './editorLabel'
import { useWorkbench } from './WorkbenchContext'
import { isWorkspaceEditor, layoutForGroups, MAX_GROUPS, type DropZone, type WorkbenchEditor, type WorkbenchEditorKind, type WorkbenchGroup, type WorkbenchLayout } from './workbenchState'

const editorIcons = {
  assistant: Bot, paper: BookOpen, note: NotebookPen, import: FilePlus2, parse: ScanLine,
  library: Library, archive: Archive, tasks: ListTodo, settings: Settings,
} satisfies Record<WorkbenchEditorKind, typeof Bot>

const iconAction = 'grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#62677a] hover:bg-[#eeebfa] hover:text-[#514bc2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0] disabled:opacity-35 disabled:hover:bg-transparent'

const layoutOptions: { id: WorkbenchLayout; label: string; count: number; areas: string }[] = [
  { id: 'columns', label: '左右两栏', count: 2, areas: '"a b"' },
  { id: 'rows', label: '上下两栏', count: 2, areas: '"a" "b"' },
  { id: 'triple-columns', label: '三列', count: 3, areas: '"a b c"' },
  { id: 'left-main', label: '左主右双', count: 3, areas: '"a b" "a c"' },
  { id: 'right-main', label: '右主左双', count: 3, areas: '"b a" "c a"' },
  { id: 'top-main', label: '上主下双', count: 3, areas: '"a a" "b c"' },
  { id: 'bottom-main', label: '下主上双', count: 3, areas: '"b c" "a a"' },
  { id: 'triple-rows', label: '三行', count: 3, areas: '"a" "b" "c"' },
  { id: 'grid', label: '四宫格', count: 4, areas: '"a b" "c d"' },
]

function LayoutPresetPicker({ count, current, onSelect }: { count: number; current: WorkbenchLayout; onSelect: (layout: WorkbenchLayout) => void }) {
  const [open, setOpen] = useState(false)
  return <HoverCard open={open} onOpenChange={setOpen} openDelay={120} closeDelay={120}>
    <HoverCardTrigger asChild><button type="button" aria-label="选择分区布局" title="分区布局" aria-expanded={open} onClick={() => setOpen(!open)} className={iconAction}><Columns2 size={15} /></button></HoverCardTrigger>
    <HoverCardContent side="bottom" align="end" sideOffset={7} className="w-[290px] rounded-xl border-[#dedfea] bg-[#f9f9fc] p-3 shadow-[0_12px_34px_rgba(37,34,69,0.18)] data-[state=open]:duration-150 data-[state=closed]:duration-150 motion-reduce:animate-none">
      <p className="mb-2 text-[11px] font-semibold text-[#51576c]">分区布局 <span className="font-normal text-[#9298ab]">· {count} 个已打开条目</span></p>
      {count < 2 && <p className="mb-2 text-[10px] text-[#858ba0]">再打开一个条目即可选择分区。</p>}
      <div className="grid grid-cols-3 gap-1.5">
        {layoutOptions.map((option) => {
          const available = count >= option.count
          const active = current === option.id
          return <button key={option.id} type="button" disabled={!available} title={available ? option.label : `${option.label}需要至少 ${option.count} 个条目`} aria-label={option.label} aria-pressed={active} onClick={() => { onSelect(option.id); setOpen(false) }} className={`flex h-[74px] flex-col items-center justify-center gap-1 rounded-lg border text-[10px] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-35 ${active ? 'border-[#9d94e6] bg-[#eeeafb] text-[#5143bb]' : 'border-transparent text-[#616780] hover:border-[#d9d5ee] hover:bg-white'}`}>
            <span aria-hidden="true" className="grid h-9 w-12 gap-[2px] rounded-[4px] border border-current p-[3px]" style={{ gridTemplateAreas: option.areas, gridTemplateColumns: `repeat(${option.areas.split('"')[1].trim().split(' ').length}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${option.areas.match(/"/g)?.length ? option.areas.match(/"/g)!.length / 2 : 1}, minmax(0, 1fr))` }}>
              {'abcd'.slice(0, option.count).split('').map((cell) => <span key={cell} style={{ gridArea: cell }} className="rounded-[2px] bg-current opacity-45" />)}
            </span>
            {option.label}
          </button>
        })}
      </div>
    </HoverCardContent>
  </HoverCard>
}

function LegacyImportRedirect({ groupId, active }: { groupId: string; active: boolean }) {
  const { openImport } = useImportLiterature()
  const { openPath } = useWorkbench()
  const redirected = useRef(false)
  useEffect(() => {
    if (!active || redirected.current) return
    redirected.current = true
    openPath('/library', groupId)
    openImport(groupId)
  }, [active, groupId, openImport, openPath])
  return null
}

let keyboardNavigation = false

function revealTab(strip: HTMLDivElement, tab: HTMLElement) {
  const viewport = strip.getBoundingClientRect()
  const bounds = tab.getBoundingClientRect()
  if (bounds.left < viewport.left || bounds.width >= viewport.width) strip.scrollLeft += bounds.left - viewport.left
  else if (bounds.right > viewport.right) strip.scrollLeft += bounds.right - viewport.right
}

function EditorContent({ editor, groupId, focused }: {
  editor: WorkbenchEditor
  groupId: string
  focused: boolean
}) {
  const { items, loading } = useUploads()
  const { openPath, updateNoteTitleFromContent } = useWorkbench()
  const updateNoteTitle = useCallback((text: string) => updateNoteTitleFromContent(editor.id, text), [editor.id, updateNoteTitleFromContent])
  if (editor.kind === 'assistant') return <AgentPage sessionId={editor.resourceId} groupId={groupId} />
  if (editor.kind === 'library') return <LibraryPage />
  if (editor.kind === 'archive') return <ArchivePage />
  if (editor.kind === 'tasks') return <TasksPage />
  if (editor.kind === 'settings') return <SettingsPage focused={focused} />
  if (editor.kind === 'note') {
    return (
      <div className="ks-note-frame flex min-h-0 flex-1 flex-col">
        <NotesPane
          uploadId={editor.resourceId ?? editor.id}
          filename={editorLabel(editor, items, [])}
          onTitleTextChange={editor.id.startsWith('note:') ? updateNoteTitle : undefined}
        />
      </div>
    )
  }
  if (editor.kind === 'import') return <LegacyImportRedirect groupId={groupId} active={focused} />
  if (editor.kind === 'parse' && !editor.resourceId) return <MinerUHome />
  const item = items.find(({ upload_id }) => upload_id === editor.resourceId)
  if (!item) {
    return <div className="grid h-full place-items-center p-4 text-center text-[12px] text-[#73788a]">{loading ? '正在加载文档…' : '找不到该文档，可能已从文献库移除。'}</div>
  }
  if (editor.kind === 'parse') {
    return <ParseWorkspace item={item} onBack={() => openPath('/parse', groupId)} />
  }
  return <ReadingRoom item={item} focused={focused} />
}

function EditorTab({ editor, label, active, onActivate, onClose, onDragStart, onDragEnd }: {
  editor: WorkbenchEditor
  label: string
  active: boolean
  onActivate: () => void
  onClose: () => void
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
  onDragEnd: () => void
}) {
  const Icon = editorIcons[editor.kind]
  return (
    <div data-active={active} className={`ks-editor-tab group relative flex h-7 min-w-[84px] max-w-[212px] shrink-0 items-center gap-1 rounded-md px-2 text-[12px] ${active ? 'bg-[#f0edfc] font-semibold text-[#403c63]' : 'text-[#626779] hover:bg-[#f4f5f9]'}`}>
      <button type="button" draggable onDragStart={onDragStart} onDragEnd={onDragEnd} data-editor-tab aria-current={active ? 'page' : undefined} title={`${label} · 拖动到内容区可分栏`} onClick={onActivate} className="flex min-w-0 flex-1 cursor-grab items-center gap-1.5 rounded-sm text-left active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]">
        <Icon size={14} className={active ? 'shrink-0 text-[#5b53ce]' : 'shrink-0 text-[#74798d]'} />
        <span className="truncate">{label}</span>
      </button>
      {!isWorkspaceEditor(editor) && <button type="button" aria-label={`关闭 ${label}`} title={`关闭 ${label}`} onClick={onClose} className={`grid h-5 w-5 shrink-0 place-items-center rounded text-[#73788a] hover:bg-[#e6e7f0] focus-visible:opacity-100 group-hover:opacity-100 ${active ? 'opacity-100' : 'opacity-0'}`}><X size={12} /></button>}
    </div>
  )
}

function EditorSurface({ editor, group, target, focused }: {
  editor: WorkbenchEditor
  group: WorkbenchGroup
  target?: HTMLDivElement
  focused: boolean
}) {
  const { setActiveGroup } = useWorkbench()
  const visible = group.activeEditorId === editor.id
  const surfaceRef = useRef<HTMLDivElement>(null)
  const [visited, setVisited] = useState(visible)
  if (visible && !visited) setVisited(true)
  const [element] = useState(() => {
    const container = document.createElement('div')
    container.className = 'contents'
    return container
  })

  useLayoutEffect(() => {
    if (!target) return
    target.appendChild(element)
    return () => element.remove()
  }, [element, target])

  useLayoutEffect(() => {
    const surface = surfaceRef.current
    if (!visible || !surface || keyboardNavigation || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = surface.animate(
      [
        { opacity: 0.72, transform: 'translateX(8px)' },
        { opacity: 1, transform: 'translateX(0)' },
      ],
      { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    )
    return () => animation.cancel()
  }, [target, visible])

  if (!visible && !visited) return null
  return createPortal(
    <div
      ref={surfaceRef}
      hidden={!visible}
      className={visible ? 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden' : 'hidden'}
      onFocusCapture={() => setActiveGroup(group.id)}
      onPointerDownCapture={() => setActiveGroup(group.id)}
    >
      <EditorContent editor={editor} groupId={group.id} focused={focused && visible} />
    </div>,
    element,
  )
}

function EditorGroupView({ group, attachSurface, dragging, onTabDragStart, onTabDragEnd }: {
  group: WorkbenchGroup
  attachSurface: (groupId: string, node: HTMLDivElement | null) => void
  dragging: { editorId: string; sourceGroupId: string } | null
  onTabDragStart: (editorId: string, sourceGroupId: string) => void
  onTabDragEnd: () => void
}) {
  const { items } = useUploads()
  const { openImport } = useImportLiterature()
  const {
    editors, sessions, groups, activeGroupId, activateEditor, closeEditor, setActiveGroup,
    createNote, createSession, applyLayout, moveEditor, closeGroup, orientation, layoutPreset, openPath,
  } = useWorkbench()
  const focused = group.id === activeGroupId
  const [creatingSession, setCreatingSession] = useState(false)
  const [dropZone, setDropZone] = useState<DropZone | null>(null)
  const { activeEditorId, editorIds } = group
  const openCount = groups.reduce((total, entry) => total + entry.editorIds.length, 0)
  useEffect(() => {
    if (dragging) return
    const timer = window.setTimeout(() => setDropZone(null), 0)
    return () => window.clearTimeout(timer)
  }, [dragging])
  const bindSurface = useCallback((node: HTMLDivElement | null) => attachSurface(group.id, node), [attachSurface, group.id])
  const tabStripRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const strip = tabStripRef.current
    const tab = strip?.querySelector<HTMLElement>('[data-active="true"]')
    if (!strip || !tab) return

    const revealActiveTab = () => revealTab(strip, tab)
    revealActiveTab()
    const observer = new ResizeObserver(revealActiveTab)
    observer.observe(strip)
    observer.observe(tab)
    return () => observer.disconnect()
  }, [activeEditorId, editorIds])

  function switchTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement) || !event.target.hasAttribute('data-editor-tab')) return
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-editor-tab]'))
    const index = tabs.indexOf(event.target)
    let next: HTMLButtonElement | undefined
    if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length]
    else if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length]
    else if (event.key === 'Home') next = tabs[0]
    else if (event.key === 'End') next = tabs.at(-1)
    if (!next) return
    event.preventDefault()
    next.focus({ preventScroll: true })
    if (next.parentElement) revealTab(event.currentTarget, next.parentElement)
    next.click()
  }

  async function newSession() {
    setCreatingSession(true)
    try { await createSession(group.id) } finally { setCreatingSession(false) }
  }

  function getDropZone(event: DragEvent<HTMLDivElement>): DropZone | null {
    if (!dragging) return null
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    const candidates: { zone: DropZone; distance: number }[] = [
      { zone: 'left', distance: x }, { zone: 'right', distance: 1 - x },
      { zone: 'top', distance: y }, { zone: 'bottom', distance: 1 - y },
    ]
    const nearest = candidates.sort((a, b) => a.distance - b.distance)[0]
    const source = groups.find(({ id }) => id === dragging.sourceGroupId)
    const canSplit = openCount > 1 && (source?.id !== group.id || source.editorIds.length > 1)
      && (groups.length < MAX_GROUPS || (source?.editorIds.length === 1 && source.id !== group.id))
    const zone = nearest.distance < 0.28 && canSplit ? nearest.zone : 'center'
    return zone === 'center' && dragging.sourceGroupId === group.id ? null : zone
  }

  function previewDrop(event: DragEvent<HTMLDivElement>) {
    if (!dragging) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropZone(getDropZone(event))
  }

  function dropTab(event: DragEvent<HTMLDivElement>) {
    if (!dragging) return
    event.preventDefault()
    event.stopPropagation()
    const zone = getDropZone(event)
    if (zone) moveEditor(dragging.editorId, group.id, zone)
    setDropZone(null)
    onTabDragEnd()
  }

  return (
    <section aria-label="编辑器组" data-focused={focused} className="relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-white">
      <div className={activeEditorId ? 'flex h-9 shrink-0 items-center gap-1 px-1.5' : 'absolute right-2 top-2 z-10'}>
        {activeEditorId && <div ref={tabStripRef} role="group" aria-label="编辑器标签" onKeyDown={switchTab} className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {editorIds.map((id) => {
            const editor = editors[id]
            if (!editor) return null
            return <EditorTab key={id} editor={editor} label={editorLabel(editor, items, sessions)} active={activeEditorId === id} onActivate={() => activateEditor(group.id, id)} onClose={() => closeEditor(group.id, id)} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-kingstar-tab', id); onTabDragStart(id, group.id) }} onDragEnd={onTabDragEnd} />
          })}
        </div>}
        <div role="group" aria-label="编辑组操作" className={`flex shrink-0 items-center gap-0.5 ${activeEditorId ? '' : 'rounded-lg bg-white/80 p-0.5 shadow-sm ring-1 ring-[#e5e1f0]'}`}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="新建或打开" title="新建或打开" className={iconAction}><Plus size={15} /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => createNote(group.id)}><FilePlus2 size={14} />新建笔记</DropdownMenuItem>
              <DropdownMenuItem disabled={creatingSession} onSelect={() => void newSession()}><Bot size={14} />新建研究会话</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => openPath('/library', group.id)}><FolderOpen size={14} />打开文献库</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openImport(group.id)}><FilePlus2 size={14} />导入文献</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <LayoutPresetPicker count={openCount} current={layoutPreset ?? (orientation === 'horizontal' ? 'columns' : 'rows')} onSelect={applyLayout} />
          {groups.length > 1 && <>
            <button type="button" title="合并到另一组" aria-label="合并编辑器组" onClick={() => closeGroup(group.id)} className={iconAction}><PanelTopClose size={15} /></button>
          </>}
        </div>
      </div>
      <div className="ks-editor-content relative min-h-0 min-w-0 flex-1 overflow-hidden" onPointerDown={() => setActiveGroup(group.id)}>
        <div ref={bindSurface} className="absolute inset-0" />
        {dragging && <div className="absolute inset-0 z-20" onDragOver={previewDrop} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropZone(null) }} onDrop={dropTab} />}
        {dragging && dropZone && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
          <div className={`absolute animate-in rounded-lg border-2 border-[#7267df] bg-[#8b80e6]/20 shadow-[inset_0_0_0_1px_rgba(255,255,255,.45)] fade-in-0 duration-150 motion-reduce:animate-none ${dropZone === 'left' ? 'inset-y-2 left-2 w-[calc(50%-12px)]' : dropZone === 'right' ? 'inset-y-2 right-2 w-[calc(50%-12px)]' : dropZone === 'top' ? 'inset-x-2 top-2 h-[calc(50%-12px)]' : dropZone === 'bottom' ? 'inset-x-2 bottom-2 h-[calc(50%-12px)]' : 'inset-2'}`}>
            <span className="absolute bottom-2 left-2 max-w-[calc(100%-16px)] truncate rounded bg-white/90 px-2 py-1 text-[11px] font-medium text-[#5143bb]">{dropZone === 'center' ? '移入此分区' : `在${{ left: '左', right: '右', top: '上', bottom: '下' }[dropZone]}侧新建分区`}</span>
          </div>
        </div>}
        {!activeEditorId && <AgentPage groupId={group.id} />}
      </div>
    </section>
  )
}

export default function WorkbenchHost() {
  const { activeEditor, activeGroupId, editors, groups, orientation, layoutPreset, layouts, saveGroupLayout } = useWorkbench()
  const [surfaces, setSurfaces] = useState<Record<string, HTMLDivElement | undefined>>({})
  const [dragging, setDragging] = useState<{ editorId: string; sourceGroupId: string } | null>(null)
  const attachSurface = useCallback((groupId: string, node: HTMLDivElement | null) => {
    setSurfaces((previous) => previous[groupId] === (node ?? undefined)
      ? previous : { ...previous, [groupId]: node ?? undefined })
  }, [])
  const openEditors = groups.flatMap((group) => group.editorIds.map((id) => ({ id, group })))
  const groupView = (group: WorkbenchGroup) => <EditorGroupView group={group} attachSurface={attachSurface} dragging={dragging} onTabDragStart={(editorId, sourceGroupId) => setDragging({ editorId, sourceGroupId })} onTabDragEnd={() => setDragging(null)} />

  const readingId = activeEditor?.kind === 'paper' ? activeEditor.resourceId : null

  useEffect(() => {
    const onKeyDown = () => { keyboardNavigation = true }
    const onPointerDown = () => { keyboardNavigation = false }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [])
  const mode = layoutForGroups(layoutPreset ?? (orientation === 'horizontal' ? 'columns' : 'rows'), groups.length)
  const flatOrientation = mode === 'rows' || mode === 'triple-rows' || mode === 'quad-rows' ? 'vertical' : 'horizontal'
  const storedLayout = (key: string, ids: string[], fallback?: Record<string, number>) => {
    const saved = layouts[key]
    return saved && Object.keys(saved).length === ids.length && ids.every((id) => Number.isFinite(saved[id])) ? saved : fallback
  }
  const defaultLayout = storedLayout(mode, groups.map(({ id }) => id)) ?? storedLayout(orientation, groups.map(({ id }) => id))
  const handle = <ResizableHandle aria-label="调整编辑组大小" className="bg-[#dce0eb] hover:bg-[#aaa6df]" />
  const panel = (group: WorkbenchGroup) => <ResizablePanel key={group.id} id={group.id} minSize={groups.length >= 4 ? '12' : '18'} className="min-h-0 min-w-0 overflow-hidden">{groupView(group)}</ResizablePanel>
  const pair = (first: WorkbenchGroup, second: WorkbenchGroup, axis: 'horizontal' | 'vertical', key: string) => <ResizablePanelGroup orientation={axis} defaultLayout={storedLayout(key, [first.id, second.id])} onLayoutChanged={(next, { isUserInteraction }) => { if (isUserInteraction) saveGroupLayout(next, key) }} className="h-full min-h-0 w-full">
    {panel(first)}{handle}{panel(second)}
  </ResizablePanelGroup>
  const nested = mode === 'left-main' || mode === 'right-main' || mode === 'top-main' || mode === 'bottom-main' || mode === 'grid'
  let nestedPanels: React.ReactNode = null
  if (groups.length === 3 && nested && mode !== 'grid') {
    const horizontalOuter = mode === 'left-main' || mode === 'right-main'
    const secondary = pair(groups[1], groups[2], horizontalOuter ? 'vertical' : 'horizontal', `${mode}:secondary`)
    const main = panel(groups[0])
    const secondaryPanel = <ResizablePanel id="secondary" minSize="28" className="min-h-0 min-w-0 overflow-hidden">{secondary}</ResizablePanel>
    nestedPanels = <ResizablePanelGroup orientation={horizontalOuter ? 'horizontal' : 'vertical'} defaultLayout={storedLayout(`${mode}:outer`, [groups[0].id, 'secondary'], { [groups[0].id]: 60, secondary: 40 })} onLayoutChanged={(next, { isUserInteraction }) => { if (isUserInteraction) saveGroupLayout(next, `${mode}:outer`) }} className="h-full min-h-0 w-full">
      {mode === 'right-main' || mode === 'bottom-main' ? <>{secondaryPanel}{handle}{main}</> : <>{main}{handle}{secondaryPanel}</>}
    </ResizablePanelGroup>
  } else if (groups.length === 4 && mode === 'grid') {
    nestedPanels = <ResizablePanelGroup orientation="horizontal" defaultLayout={storedLayout('grid:outer', ['grid-left', 'grid-right'])} onLayoutChanged={(next, { isUserInteraction }) => { if (isUserInteraction) saveGroupLayout(next, 'grid:outer') }} className="h-full min-h-0 w-full">
      <ResizablePanel id="grid-left" minSize="28" className="min-h-0 min-w-0 overflow-hidden">{pair(groups[0], groups[2], 'vertical', 'grid:left')}</ResizablePanel>
      {handle}
      <ResizablePanel id="grid-right" minSize="28" className="min-h-0 min-w-0 overflow-hidden">{pair(groups[1], groups[3], 'vertical', 'grid:right')}</ResizablePanel>
    </ResizablePanelGroup>
  }

  useEffect(() => {
    if (readingId) touchRecentRead(readingId)
  }, [readingId])

  return (
    <>
      {nestedPanels ?? <ResizablePanelGroup
        key={mode}
        orientation={flatOrientation}
        defaultLayout={defaultLayout}
        onLayoutChanged={(next, { isUserInteraction }) => { if (isUserInteraction) saveGroupLayout(next, mode) }}
        className="h-full min-h-0 w-full"
      >
        {groups.map((group, index) => (
          <Fragment key={group.id}>
            {index > 0 && handle}
            {panel(group)}
          </Fragment>
        ))}
      </ResizablePanelGroup>}
      {openEditors.map(({ id, group }) => {
        if (!editors[id]) return null
        return <EditorSurface key={id} editor={editors[id]} group={group} target={surfaces[group.id]} focused={group.id === activeGroupId} />
      })}
    </>
  )
}
