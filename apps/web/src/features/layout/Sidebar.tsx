import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Archive, Bot, Clock3, Ellipsis, Files, FileText, Folder, Library, List, MessageCircle, NotebookPen, PanelLeftClose,
  Pencil, Pin, PinOff, Plus, RefreshCw, ScanLine, Search, Star, Tags,
} from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSidebarChrome, type ActivityPanel } from '@/features/layout/SidebarChrome'
import { getArchiveScope, setArchiveScope, subscribeArchiveScope, type ArchiveScope } from '@/features/layout/archiveScope'
import { useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import { getLibraryScope, setLibraryScope, subscribeLibraryScope, type LibraryScope } from '@/features/library/libraryScope'
import { addLibraryTaxonomy, getLibraryTaxonomy, subscribeLibraryTaxonomy } from '@/features/library/libraryTaxonomy'
import { isPaperDrag, PAPER_DRAG_MIME, startNoteDrag } from '@/features/library/paperDrag'
import { appAlert, appPrompt } from '@/features/ui/app-modal'
import { listRecentReads, subscribeRecentReads } from '@/features/reading/readingRecent'
import { suspendNoteAutosave } from '@/features/reading/notesStorage'
import { resolveStage, stageMeta } from '@/features/uploads/pipelineStage'
import { useUploads } from '@/features/uploads/UploadsContext'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import { editorForPath, type WorkbenchEditor } from '@/features/workbench/workbenchState'
import { editorLabel } from '@/features/workbench/editorLabel'
import { cn } from '@/lib/utils'
import { archiveAgentSession, archiveLibraryItem, createAgentProject, listArchivedAgentSessions, listArchivedLibraryItems, paperDisplayTitle, patchPaperLibrary, removeAgentProject, renameAgentProject, selectAgentProjectDirectory, type AgentSessionSummary } from '@/services/api'

function MinerUIcon({ size = 18, className }: { size?: number; className?: string; 'aria-hidden'?: boolean }) {
  return <img src="/mineru-logo.png" width={size} height={size} alt="" className={cn('rounded-[4px] mix-blend-multiply', className)} />
}

const activities = [
  { id: 'sessions', title: '研究会话', icon: Bot },
  { id: 'explorer', title: '资源管理器', icon: Files },
  { id: 'mineru', title: 'MinerU 解析', icon: MinerUIcon },
  { id: 'archive', title: '归档记录', icon: Archive },
] as const

const resourceList = 'min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-3'
const SESSION_DRAG_MIME = 'application/x-kingstar-session-id'

function isSessionDrag(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes(SESSION_DRAG_MIME)
}

export function ActivityRail() {
  const { open, panel, showPanel, selectPanel } = useSidebarChrome()
  const { activeEditor, editors, groups, activateEditor, openPath, setActiveGroup } = useWorkbench()
  useEffect(() => {
    if (!activeEditor || groups.length > 1) return
    const correspondingPanel: ActivityPanel | null = activeEditor.kind === 'archive' ? 'archive'
      : activeEditor.kind === 'parse' ? 'mineru'
      : activeEditor.kind === 'assistant' ? 'sessions'
      : activeEditor.kind === 'library' || activeEditor.kind === 'paper' || activeEditor.kind === 'note' ? 'explorer' : null
    if (correspondingPanel) selectPanel(correspondingPanel)
  }, [activeEditor, groups.length, selectPanel])
  const workspaceRoutes: Record<ActivityPanel, string> = {
    explorer: '/library', sessions: '/', mineru: '/parse', archive: '/archive',
  }
  const matchesPanel = (kind: WorkbenchEditor['kind'] | undefined, target: ActivityPanel) =>
    target === 'explorer' ? kind === 'library' || kind === 'paper' || kind === 'note'
      : target === 'sessions' ? kind === 'assistant'
        : target === 'mineru' ? kind === 'parse' : kind === 'archive'
  const openActivity = (target: ActivityPanel, pointer: boolean) => {
    showPanel(target, pointer)
    if (groups.length > 1) {
      const visible = groups.find((group) => group.activeEditorId && matchesPanel(editors[group.activeEditorId]?.kind, target))
      if (visible) { setActiveGroup(visible.id); return }
      const available = groups.flatMap((group) => group.editorIds.map((id) => ({ groupId: group.id, id })))
        .find(({ id }) => matchesPanel(editors[id]?.kind, target))
      if (available) { activateEditor(available.groupId, available.id); return }
    }
    openPath(workspaceRoutes[target])
  }
  return (
    <nav aria-label="工作台侧栏" className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-[#dce0e8] bg-[#eceef4] py-2">
      {activities.map(({ id, title, icon: Icon }) => {
        const selected = open && panel === id
        return (
          <button
            key={id} type="button" title={title} aria-label={title} aria-pressed={selected}
            id={`ks-activity-${id}`}
            aria-controls={`ks-sidebar-${id}`}
            onClick={(event) => openActivity(id, event.detail > 0)}
            className={`relative grid h-9 w-9 place-items-center rounded-md transition-colors hover:bg-white/80 hover:text-[#514bc2] ${selected ? 'bg-white text-[#514bc2]' : 'text-[#626779]'}`}
          >
            {selected && <span className="absolute -left-1.5 h-5 w-0.5 rounded-full bg-[#625be0]" />}
            <Icon size={18} />
          </button>
        )
      })}
    </nav>
  )
}

function ResourceButton({ icon: Icon, label, detail, badge, active, slideActive, activeLayoutId = 'explorer-library-active-shadow', className, ...buttonProps }: ComponentProps<'button'> & {
  icon?: ComponentType<{ size?: number }>
  label: string
  detail?: string
  badge?: { label: string; badge: string }
  active?: boolean
  slideActive?: boolean
  activeLayoutId?: string
}) {
  return (
    <button
      type="button" title={label} aria-current={active ? 'true' : undefined}
      {...buttonProps}
      className={cn(
        'relative flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] leading-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#625be0]',
        active ? `${slideActive ? '' : 'bg-[#ebe8fe]'} text-[#4e42b4]` : 'text-[#42485e] hover:bg-[#eef0f7]',
        className,
      )}
    >
      {active && slideActive && <motion.span
        layoutId={activeLayoutId}
        aria-hidden="true"
        transition={{ duration: 0.24, ease: [0.77, 0, 0.175, 1] }}
        className="pointer-events-none absolute inset-x-0.5 inset-y-0.5 rounded-md bg-[#ebe8fe] shadow-[0_2px_5px_-4px_rgba(76,62,174,0.38)]"
      />}
      {Icon && <span aria-hidden="true" className={`relative z-10 shrink-0 ${active ? 'text-[#6254d5]' : 'text-[#6d748a]'}`}><Icon size={15} /></span>}
      <span className="relative z-10 min-w-0 flex-1">
        <span className={`block truncate ${active ? 'font-semibold' : ''}`}>{label}</span>
        {detail && <span className="block truncate text-[10px] tabular-nums text-[#686e83]">{detail}</span>}
      </span>
      {badge && <span className={`relative z-10 shrink-0 whitespace-nowrap rounded px-1.5 text-[10px] ${badge.badge}`}>{badge.label}</span>}
    </button>
  )
}

function RenameableResourceButton({ icon: Icon, label, detail, nameLabel, active, className, maxLength, onOpen, onRename, onDragStart, renderActions }: {
  icon?: ComponentType<{ size?: number }>
  label: string
  detail?: string
  nameLabel: string
  active: boolean
  className?: string
  maxLength?: number
  onOpen: () => void
  onRename: (title: string) => void | Promise<void>
  onDragStart?: (event: React.DragEvent<HTMLButtonElement>) => void
  renderActions?: (beginRename: () => void) => ReactNode
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const rowRef = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)
  const submitting = useRef(false)
  const renaming = draft !== null

  useLayoutEffect(() => {
    if (renaming) {
      inputRef.current?.focus({ preventScroll: true })
      inputRef.current?.select()
    } else if (returnFocus.current) {
      returnFocus.current = false
      rowRef.current?.focus({ preventScroll: true })
    }
  }, [renaming])

  function beginRename() {
    setRenameError(null)
    setDraft(label)
  }

  async function finishRename(save: boolean, restoreFocus: boolean) {
    if (submitting.current) return
    const title = draft?.trim()
    if (save && title && title !== label) {
      submitting.current = true
      setSaving(true)
      setRenameError(null)
      try {
        await onRename(title)
      } catch (error) {
        setRenameError(error instanceof Error ? error.message : '无法重命名')
        return
      } finally {
        submitting.current = false
        setSaving(false)
      }
    }
    returnFocus.current = restoreFocus && document.activeElement === inputRef.current
    setDraft(null)
  }

  if (draft !== null) {
    return (
      <div className="min-w-0 px-2 py-1">
        <div className="flex min-h-6 items-center gap-2 text-[#6254d5] [&>svg]:shrink-0">
          {Icon && <Icon size={15} />}
          <input
            ref={inputRef}
            type="text"
            aria-label={nameLabel}
            aria-invalid={renameError ? true : undefined}
            value={draft}
            maxLength={maxLength}
            readOnly={saving}
            onChange={(event) => {
              setRenameError(null)
              setDraft(event.target.value)
            }}
            onBlur={() => void finishRename(true, false)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229 || (event.key !== 'Enter' && event.key !== 'Escape')) return
              event.preventDefault()
              event.stopPropagation()
              void finishRename(event.key === 'Enter', true)
            }}
            className="h-6 min-w-0 flex-1 rounded border border-[#aca0e5] bg-white px-1.5 text-[12px] text-[#393449] focus-visible:outline-none aria-invalid:border-red-500"
          />
        </div>
        {renameError && <p role="alert" className="mt-1 break-words text-[11px] text-red-700">{renameError}</p>}
      </div>
    )
  }

  return (
    <div className="relative">
      <ResourceButton
        ref={rowRef}
        icon={Icon}
        label={label}
        detail={detail}
        title={`${label}（双击重命名）`}
        aria-keyshortcuts="F2"
        active={active}
        className={cn(renderActions && 'pr-9', className)}
        onClick={onOpen}
        draggable={Boolean(onDragStart)}
        onDragStart={onDragStart}
        onDoubleClick={beginRename}
        onKeyDown={(event) => {
          if (event.key !== 'F2') return
          event.preventDefault()
          beginRename()
        }}
      />
      {renderActions?.(beginRename)}
    </div>
  )
}

function NoteResource({ editor, label }: { editor: WorkbenchEditor; label: string }) {
  const { activeEditor, openPath, renameNote, forgetNote } = useWorkbench()
  const { refresh } = useUploads()
  const actionsRef = useRef<HTMLButtonElement>(null)
  const afterMenuClose = useRef<(() => void) | null>(null)

  async function remove() {
    const noteId = editor.resourceId ?? editor.id
    const resumeAutosave = await suspendNoteAutosave(noteId)
    try {
      await archiveLibraryItem('note', noteId, label)
      forgetNote(editor.id)
      await refresh()
      toast.success('笔记已归档', { description: label })
    } catch (error) {
      resumeAutosave()
      toast.error('归档笔记失败', { description: error instanceof Error ? error.message : '请稍后重试' })
    }
  }
  return (
    <RenameableResourceButton
      icon={NotebookPen}
      label={label}
      nameLabel="笔记名称"
      active={activeEditor?.id === editor.id}
      onOpen={() => openPath(editor.route)}
      onDragStart={(event) => startNoteDrag(event.dataTransfer, editor.resourceId ?? editor.id, label)}
      onRename={(title) => renameNote(editor.id, title)}
      renderActions={(beginRename) => (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button ref={actionsRef} type="button" title="笔记操作" aria-label={`笔记操作 ${label}`}
              className="absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-[#6d748a] hover:bg-[#e3dff9] hover:text-[#4e42b4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0] data-[state=open]:bg-[#e3dff9]">
              <Ellipsis size={16} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={5} className="min-w-32 rounded-lg border-[#e5e3ef] shadow-lg"
            onCloseAutoFocus={(event) => {
              const action = afterMenuClose.current
              if (!action) return
              afterMenuClose.current = null
              event.preventDefault()
              actionsRef.current?.focus({ preventScroll: true })
              action()
            }}>
            <DropdownMenuItem onSelect={() => { afterMenuClose.current = beginRename }}><Pencil />重命名</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => void remove() }}><Archive />归档笔记</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    />
  )
}

function ExplorerPanel() {
  const { items, refresh } = useUploads()
  const { activeEditor, editors, openPath, createNote } = useWorkbench()
  const { openImport } = useImportLiterature()
  const [mode, setMode] = useState<'literature' | 'notes'>('literature')
  const reduceMotion = useReducedMotion()
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const [scope, setScope] = useState<LibraryScope>(getLibraryScope)
  const [recent, setRecent] = useState(listRecentReads)
  const [taxonomy, setTaxonomy] = useState(getLibraryTaxonomy)
  const [archivedNoteIds, setArchivedNoteIds] = useState<Set<string>>(new Set())
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null)
  const [savingFolder, setSavingFolder] = useState<string | null>(null)
  useEffect(() => subscribeRecentReads(() => setRecent(listRecentReads())), [])
  useEffect(() => subscribeLibraryScope(setScope), [])
  useEffect(() => subscribeLibraryTaxonomy(() => setTaxonomy(getLibraryTaxonomy())), [])
  useEffect(() => {
    const refreshArchivedNotes = () => void listArchivedLibraryItems().then(({ items: archived }) => setArchivedNoteIds(new Set(archived.filter((item) => item.kind === 'note').map((item) => item.item_id)))).catch(() => undefined)
    refreshArchivedNotes()
    window.addEventListener('kingstar:archive-change', refreshArchivedNotes)
    return () => window.removeEventListener('kingstar:archive-change', refreshArchivedNotes)
  }, [])
  useEffect(() => {
    const clearDragTarget = () => setDragOverFolder(null)
    window.addEventListener('dragend', clearDragTarget)
    window.addEventListener('drop', clearDragTarget)
    return () => {
      window.removeEventListener('dragend', clearDragTarget)
      window.removeEventListener('drop', clearDragTarget)
    }
  }, [])
  const byId = new Map(items.map((item) => [item.upload_id, item]))
  const recentCount = new Set(recent.filter(({ uploadId }) => byId.has(uploadId)).map(({ uploadId }) => uploadId)).size
  const favoriteCount = items.filter(({ favorited }) => favorited).length
  const folders = [...new Set([...taxonomy.folders, ...items.map((item) => item.folder).filter((value): value is string => Boolean(value))])]
  const tags = [...new Set([...taxonomy.tags, ...items.flatMap((item) => item.tags || [])])]
  const notes = Object.values(editors).filter((editor) => editor.id.startsWith('note:') && !archivedNoteIds.has(editor.resourceId ?? editor.id)).reverse()
  const paperNotes = items.filter((item) => !archivedNoteIds.has(item.upload_id) && (item.has_notes || editors[`paper-note:${item.upload_id}`]))

  function openScope(next: LibraryScope) {
    setMode('literature')
    setLibraryScope(next)
    openPath('/library')
  }

  async function createTaxonomy(kind: 'folders' | 'tags') {
    const label = kind === 'folders' ? '分类' : '标签'
    const value = await appPrompt({ title: `新建${label}`, placeholder: `输入${label}名称`, confirmLabel: '创建' })
    const name = value?.trim().replace(/^#/, '')
    if (!name) return
    if ((kind === 'folders' ? folders : tags).includes(name)) {
      await appAlert(`${label}「${name}」已存在`)
      return
    }
    addLibraryTaxonomy(kind, name)
    openScope(kind === 'folders' ? `folder:${name}` : `tag:${name}`)
  }

  async function dropPaperIntoFolder(uploadId: string, folder: string) {
    const item = items.find((candidate) => candidate.upload_id === uploadId)
    if (!item || savingFolder) return
    setDragOverFolder(null)
    if (item.folder === folder) {
      openScope(`folder:${folder}`)
      return
    }
    setSavingFolder(folder)
    try {
      await patchPaperLibrary(uploadId, { folder })
      await refresh()
      openScope(`folder:${folder}`)
    } catch (error) {
      await appAlert({ title: '无法归入分类', description: error instanceof Error ? error.message : '请稍后重试' })
    } finally {
      setSavingFolder(null)
    }
  }

  const countBadge = (count: number) => ({ label: String(count), badge: 'text-[#858ba6] tabular-nums' })

  return (
    <>
      <div className="mx-2.5 mb-2 grid grid-cols-2 gap-1 rounded-lg bg-[#eff0f7] p-1">
        <button type="button" aria-pressed={mode === 'literature'} onClick={() => openScope('all')}
          className="flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold text-[#687088] transition aria-pressed:bg-white aria-pressed:text-[#5142ba] aria-pressed:shadow-[0_2px_8px_#3f397021] hover:text-[#5142ba]">
          <Library size={14} />文献
        </button>
        <button type="button" aria-pressed={mode === 'notes'} onClick={() => setMode('notes')}
          className="flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold text-[#687088] transition aria-pressed:bg-white aria-pressed:text-[#5142ba] aria-pressed:shadow-[0_2px_8px_#3f397021] hover:text-[#5142ba]">
          <NotebookPen size={14} />笔记
        </button>
      </div>
      <div className="ks-explorer-slider min-h-0 flex-1 overflow-hidden" data-mode={mode}
        onTouchStart={(event) => {
          const touch = event.touches[0]
          touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null
        }}
        onTouchEnd={(event) => {
          const start = touchStartRef.current
          const touch = event.changedTouches[0]
          touchStartRef.current = null
          if (!start || !touch) return
          const dx = touch.clientX - start.x
          const dy = touch.clientY - start.y
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) setMode(dx < 0 ? 'notes' : 'literature')
        }}
        onWheel={(event) => {
          if (Math.abs(event.deltaX) > 28 && Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.4) {
            setMode(event.deltaX > 0 ? 'notes' : 'literature')
          }
        }}
      >
        <div className="ks-explorer-slider-track">
          <div className="ks-explorer-slider-page flex flex-col px-2.5 pb-3" aria-hidden={mode !== 'literature'} inert={mode !== 'literature'}>
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="ks-explorer-note-list min-h-0 flex-1 overflow-y-auto px-1">
                <LayoutGroup id="explorer-library-navigation">
                  <div className="flex items-center justify-between px-2 pb-1 pt-1 text-[11px] font-medium text-[#848ba2]">
                    <span>文献库</span>
                    <button type="button" title="导入文献" aria-label="导入文献" onClick={() => openImport()} className="grid size-6 place-items-center rounded-md hover:bg-[#e9e7f7] hover:text-[#5142ba]"><Plus size={15} /></button>
                  </div>
                  <div className="flex flex-col gap-1">
                    <ResourceButton icon={FileText} label="全部文献" badge={countBadge(items.length)} active={activeEditor?.kind === 'library' && scope === 'all'} slideActive={!reduceMotion} onClick={() => openScope('all')} />
                    <ResourceButton icon={Clock3} label="最近阅读" badge={countBadge(recentCount)} active={activeEditor?.kind === 'library' && scope === 'recent'} slideActive={!reduceMotion} onClick={() => openScope('recent')} />
                    <ResourceButton icon={Star} label="我的收藏" badge={countBadge(favoriteCount)} active={activeEditor?.kind === 'library' && scope === 'favorites'} slideActive={!reduceMotion} onClick={() => openScope('favorites')} />
                  </div>
                  <div className="mx-2 my-3 border-t border-[#dfe2ec]" />
                  <div className="flex items-center justify-between px-2 text-[11px] font-medium text-[#848ba2]">
                    <span>我的分类</span>
                    <button type="button" title="新建分类" aria-label="新建分类" onClick={() => void createTaxonomy('folders')} className="grid size-6 place-items-center rounded-md hover:bg-[#e9e7f7] hover:text-[#5142ba]"><Plus size={15} /></button>
                  </div>
                  <div className="mt-1 flex flex-col gap-1">
                    {folders.map((folder) => <ResourceButton key={folder} icon={Folder} label={folder} badge={countBadge(items.filter((item) => item.folder === folder).length)} active={activeEditor?.kind === 'library' && scope === `folder:${folder}`} slideActive={!reduceMotion} className={cn('transition-[background-color,box-shadow] duration-150', dragOverFolder === folder && 'bg-[#ded9fb] ring-2 ring-inset ring-[#7668e6]', savingFolder === folder && 'opacity-60')} onClick={() => openScope(`folder:${folder}`)} onDragOver={(event) => { if (!isPaperDrag(event.dataTransfer)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDragOverFolder(folder) }} onDragLeave={(event) => { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom) setDragOverFolder((current) => current === folder ? null : current) }} onDrop={(event) => { if (!isPaperDrag(event.dataTransfer)) return; event.preventDefault(); const uploadId = event.dataTransfer.getData(PAPER_DRAG_MIME); if (uploadId) void dropPaperIntoFolder(uploadId, folder) }} />)}
                    <button type="button" onClick={() => void createTaxonomy('folders')} className="flex min-h-8 items-center gap-2 px-2 text-left text-[11px] text-[#9399ad] hover:text-[#5142ba]"><Plus size={14} />新建分类</button>
                  </div>
                </LayoutGroup>
                <div className="mx-2 my-3 border-t border-[#dfe2ec]" />
                <div className="flex items-center justify-between px-2 text-[11px] font-medium text-[#848ba2]">
                  <span>标签</span>
                  <button type="button" title="新建标签" aria-label="新建标签" onClick={() => void createTaxonomy('tags')} className="grid size-6 place-items-center rounded-md hover:bg-[#e9e7f7] hover:text-[#5142ba]"><Plus size={15} /></button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 px-2">
                  {tags.map((tag) => <button key={tag} type="button" onClick={() => openScope(`tag:${tag}`)} aria-pressed={activeEditor?.kind === 'library' && scope === `tag:${tag}`} title={`筛选标签：${tag}`} className="max-w-full truncate rounded-md bg-[#e9eaf1] px-2 py-1 text-[10px] text-[#727991] transition-colors hover:bg-[#dfdaf9] aria-pressed:bg-[#e8e4fb] aria-pressed:text-[#5547bb]"># {tag}</button>)}
                  {!tags.length && <span className="flex items-center gap-1 text-[10px] text-[#a2a6b5]"><Tags size={12} />暂无标签</span>}
                </div>
              </div>
              <div className="mx-3 mt-3 shrink-0 border-t border-[#dfe2ec] px-1 pt-3 text-[11px] text-[#848ba2]">
                <div>本地文献库</div><div className="mt-1.5 flex items-center gap-2"><span className="size-1.5 rounded-full bg-[#9399ad]" />已收录 {items.length} 篇文献</div>
              </div>
            </div>
          </div>
          <div className="ks-explorer-slider-page flex flex-col px-2.5 pb-3" aria-hidden={mode !== 'notes'} inert={mode !== 'notes'}>
            <section className="flex min-h-0 flex-1 flex-col overflow-hidden px-1">
              <div className="flex h-8 shrink-0 items-center gap-2 px-2 text-[11px] font-medium text-[#848ba2]">
                <span className="min-w-0 flex-1">笔记</span>
                <button type="button" title="新建笔记" aria-label="新建笔记" onClick={() => createNote()} className="grid size-6 place-items-center rounded-md text-[#717793] hover:bg-[#f0edfd] hover:text-[#5142ba]"><Plus size={15} /></button>
              </div>
              <div className="ks-explorer-note-list min-h-0 flex-1 overflow-y-auto">
              <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold text-[#7a8095]"><span>论文笔记</span><span>{paperNotes.length}</span></div>
              {paperNotes.map((item) => {
                const editor = editors[`paper-note:${item.upload_id}`] ?? editorForPath(`/note/paper/${encodeURIComponent(item.upload_id)}`)
                return editor ? <NoteResource key={item.upload_id} editor={editor} label={editorLabel(editor, items, [])} /> : null
              })}
              <div className="mx-2 my-3 border-t border-[#dfe2ec]" />
              <div className="flex items-center justify-between px-2 pb-1 text-[10px] font-semibold text-[#7a8095]"><span>独立笔记</span><span>{notes.length}</span></div>
              {notes.map((editor) => <NoteResource key={editor.id} editor={editor} label={editor.title} />)}
              </div>
              <div className="mx-2 mt-3 shrink-0 border-t border-[#dfe2ec] px-1 pt-3 text-[11px] text-[#848ba2]">共 {paperNotes.length + notes.length} 篇笔记</div>
            </section>
          </div>
        </div>
      </div>
    </>
  )
}

function SessionResource({ session }: { session: AgentSessionSummary }) {
  const { activeEditor, openSession, updateSession, forgetSession, projects } = useWorkbench()
  const [pinning, setPinning] = useState(false)
  const actionsRef = useRef<HTMLButtonElement>(null)
  const afterMenuClose = useRef<(() => void) | null>(null)
  const id = session.session_id
  const title = session.title?.trim() || '新会话'
  const pinned = Boolean(session.pinned_at)
  const active = activeEditor?.id === `session:${id}`

  async function togglePin() {
    setPinning(true)
    try {
      await updateSession(id, { pinned: !pinned })
    } catch (error) {
      await appAlert(error instanceof Error ? error.message : '无法更新会话的置顶状态')
    } finally {
      setPinning(false)
    }
  }

  async function remove() {
    try {
      await archiveAgentSession(id)
      forgetSession(id)
      toast.success('会话已归档', { description: title })
    } catch (error) {
      toast.error('归档会话失败', { description: error instanceof Error ? error.message : '请稍后重试' })
    }
  }

  return (
    <RenameableResourceButton
      label={title}
      nameLabel="会话名称"
      active={active}
      className="ks-session-resource"
      maxLength={200}
      onDragStart={(event) => {
        event.dataTransfer.setData(SESSION_DRAG_MIME, id)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onOpen={() => openSession(session)}
      onRename={(name) => updateSession(id, { title: name })}
      renderActions={(beginRename) => (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              ref={actionsRef}
              title="会话操作"
              aria-label={`会话操作 ${title}`}
              className={`absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md hover:bg-[#e3dff9] hover:text-[#4e42b4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0] data-[state=open]:bg-[#e3dff9] ${active ? 'text-[#6254d5]' : 'text-[#6d748a]'}`}
            >
              <Ellipsis size={16} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={5}
            className="min-w-32 rounded-lg border-[#e5e3ef] shadow-lg"
            onCloseAutoFocus={(event) => {
              const action = afterMenuClose.current
              if (!action) return
              afterMenuClose.current = null
              event.preventDefault()
              actionsRef.current?.focus({ preventScroll: true })
              action()
            }}
          >
            <DropdownMenuItem onSelect={() => { afterMenuClose.current = beginRename }}><Pencil />重命名</DropdownMenuItem>
            <DropdownMenuItem disabled={pinning} onSelect={() => { afterMenuClose.current = () => void togglePin() }}>
              {pinned ? <PinOff /> : <Pin />}
              {pinned ? '取消置顶' : '置顶'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {projects.filter((project) => project.project_id !== session.project_id).map((project) => (
              <DropdownMenuItem key={project.project_id} onSelect={() => { afterMenuClose.current = () => void updateSession(id, { project_id: project.project_id }).catch((error) => void appAlert(error instanceof Error ? error.message : '无法移动会话')) }}>
                <Folder />移至 {project.name}
              </DropdownMenuItem>
            ))}
            {session.project_id && <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => void updateSession(id, { project_id: null }).catch((error) => void appAlert(error instanceof Error ? error.message : '无法移动会话')) }}><MessageCircle />移至普通会话</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => void remove() }}><Archive />归档会话</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    />
  )
}

function SessionsPanel() {
  const { sessions, projects, createSession, refreshProjects, refreshSessions, updateSession } = useWorkbench()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [dragOverProject, setDragOverProject] = useState<string | null>(null)
  const [movingSession, setMovingSession] = useState<string | null>(null)
  const reduceMotion = useReducedMotion()
  useEffect(() => {
    const clearDrag = () => setDragOverProject(null)
    window.addEventListener('dragend', clearDrag)
    window.addEventListener('drop', clearDrag)
    return () => { window.removeEventListener('dragend', clearDrag); window.removeEventListener('drop', clearDrag) }
  }, [])
  const visible = sessions.filter(({ title }) => (title?.trim() || '新会话').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const ordinary = visible.filter((session) => !session.project_id || !projects.some((project) => project.project_id === session.project_id))
  const groups = [
    { label: '置顶', items: ordinary.filter((session) => Boolean(session.pinned_at)) },
    { label: '最近', items: ordinary.filter((session) => !session.pinned_at) },
  ].filter((group) => group.items.length > 0)

  async function create() {
    setCreating(true)
    try { await createSession() } finally { setCreating(false) }
  }

  async function addProject() {
    type DesktopWindow = Window & { pywebview?: { api?: { select_project_directory?: () => Promise<string | null> } } }
    const picker = (window as DesktopWindow).pywebview?.api?.select_project_directory
    let path: string | null
    try { path = picker ? await picker() : await selectAgentProjectDirectory() }
    catch (error) { await appAlert(error instanceof Error ? error.message : '无法打开文件夹选择器'); return }
    if (!path?.trim()) return
    try {
      const project = await createAgentProject(path.trim())
      await refreshProjects()
      setExpanded((previous) => ({ ...previous, [project.project_id]: true }))
    } catch (error) {
      await appAlert(error instanceof Error ? error.message : '无法打开项目文件夹')
    }
  }

  async function renameProject(projectId: string, currentName: string) {
    const name = await appPrompt({ title: '重命名项目', defaultValue: currentName, confirmLabel: '保存' })
    if (!name?.trim()) return
    try { await renameAgentProject(projectId, name.trim()); await refreshProjects() }
    catch (error) { await appAlert(error instanceof Error ? error.message : '无法重命名项目') }
  }

  async function unlinkProject(projectId: string) {
    try { await removeAgentProject(projectId); await Promise.all([refreshProjects(), refreshSessions()]) }
    catch (error) { await appAlert(error instanceof Error ? error.message : '无法移除项目') }
  }

  async function dropSessionIntoProject(sessionId: string, projectId: string) {
    const session = sessions.find((entry) => entry.session_id === sessionId)
    setDragOverProject(null)
    if (!session || session.project_id === projectId || movingSession) return
    setMovingSession(sessionId)
    setExpanded((previous) => ({ ...previous, [projectId]: true }))
    try {
      await updateSession(sessionId, { project_id: projectId })
    } catch (error) {
      await appAlert(error instanceof Error ? error.message : '无法将会话移至项目')
    } finally {
      setMovingSession(null)
    }
  }

  return (
    <>
      <div className="space-y-2 px-2.5 pb-2.5">
        <button type="button" disabled={creating} onClick={() => void create()} className="ks-session-new inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#6254dd] px-3 text-[11px] font-semibold text-white shadow-[0_5px_12px_-7px_#5748cc] transition-colors hover:bg-[#5142c6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#625be0] disabled:opacity-60"><Plus size={15} />新建会话</button>
        <label className="relative block">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-[#777b8c]" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="搜索会话" placeholder="搜索会话..." className="ks-session-search h-8 w-full min-w-0 rounded-lg border border-[#e1e4ef] bg-white/80 pl-8 pr-2 text-[12px] outline-none focus:border-[#aaa0e2]" />
        </label>
      </div>
      <div className={`${resourceList} ks-session-list`}>
        <section className="mb-3">
          <div className="flex items-center justify-between px-2 pb-1 pt-2"><h3 className="text-[10px] font-semibold text-[#858ba3]">项目</h3><button type="button" title="打开本地文件夹作为项目" aria-label="新建项目" onClick={() => void addProject()} className="grid size-6 place-items-center rounded-md text-[#7d839d] hover:bg-[#eceafb] hover:text-[#5143bd]"><Plus size={15} /></button></div>
          {projects.map((project) => {
            const entries = visible.filter((session) => session.project_id === project.project_id)
            const isOpen = expanded[project.project_id] ?? true
            return <div key={project.project_id} className="mb-0.5">
              <div className={cn('group relative flex h-8 items-center rounded-lg transition-colors hover:bg-[#edeef5]', dragOverProject === project.project_id && 'bg-[#e8e3fb] ring-1 ring-inset ring-[#9b8bec]')}
                onDragOver={(event) => { if (!isSessionDrag(event.dataTransfer)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDragOverProject(project.project_id) }}
                onDragLeave={(event) => { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX <= box.left || event.clientX >= box.right || event.clientY <= box.top || event.clientY >= box.bottom) setDragOverProject((current) => current === project.project_id ? null : current) }}
                onDrop={(event) => { if (!isSessionDrag(event.dataTransfer)) return; event.preventDefault(); event.stopPropagation(); void dropSessionIntoProject(event.dataTransfer.getData(SESSION_DRAG_MIME), project.project_id) }}>
                <button type="button" title={project.path} aria-expanded={isOpen} onClick={() => setExpanded((previous) => ({ ...previous, [project.project_id]: !isOpen }))} className="flex min-w-0 flex-1 items-center gap-2 px-2 text-left text-[12px] text-[#50576f]"><Folder size={15} className="shrink-0" /><span className="truncate">{project.name}</span><span className="ml-auto tabular-nums text-[10px] text-[#969bb0]">{sessions.filter((session) => session.project_id === project.project_id).length}</span></button>
                <DropdownMenu modal={false}><DropdownMenuTrigger asChild><button type="button" aria-label={`${project.name} 项目操作`} className="mr-1 grid size-6 shrink-0 place-items-center rounded-md text-[#858ba3] opacity-0 hover:bg-[#e3dff9] group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"><Ellipsis size={15} /></button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => void createSession(undefined, undefined, project.project_id)}><Plus />在项目中新建会话</DropdownMenuItem><DropdownMenuItem onSelect={() => void renameProject(project.project_id, project.name)}><Pencil />重命名项目</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => void unlinkProject(project.project_id)}><Folder />从侧边栏移除项目</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
              </div>
              <AnimatePresence initial={false}>{isOpen && <motion.div key="sessions" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduceMotion ? 0.12 : 0.2, ease: [0.23, 1, 0.32, 1] }} className="overflow-hidden"><div className="ml-2 mt-1 border-l border-[#e2e4ee] pl-2">{entries.map((session) => <SessionResource key={session.session_id} session={session} />)}<button type="button" onClick={() => void createSession(undefined, undefined, project.project_id)} className="flex h-7 items-center gap-1.5 px-2 text-[11px] text-[#8a90a7] hover:text-[#5143bd]"><Plus size={13} />新建项目会话</button></div></motion.div>}</AnimatePresence>
            </div>
          })}
          {!projects.length && <button type="button" onClick={() => void addProject()} className="px-2 py-1 text-left text-[11px] text-[#8a90a7] hover:text-[#5143bd]">+ 打开本地文件夹</button>}
        </section>
        {groups.map((group) => <section key={group.label} className="mb-4"><h3 className="px-2 pb-1 pt-2 text-[10px] font-semibold text-[#858ba3]">{group.label}</h3><div className="flex flex-col gap-1">{group.items.map((session) => <SessionResource key={session.session_id} session={session} />)}</div></section>)}
        {!visible.length && <p className="px-2 py-2 text-[11px] text-[#73788a]">{query.trim() ? '没有匹配的会话' : '暂无会话'}</p>}
      </div>
    </>
  )
}

function MinerUPanel() {
  const { items, refresh } = useUploads()
  const { activeEditor, openPath } = useWorkbench()
  const { openImport } = useImportLiterature()
  const reduceMotion = useReducedMotion()
  const recent = items.filter((item) => item.last_task_id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12)
  const documents = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const workspaceItem = documents.find((item) => item.upload_id === activeEditor?.resourceId) ?? recent[0] ?? documents[0]
  const mode = activeEditor?.kind === 'parse' && activeEditor.resourceId ? 'workspace' : 'tasks'
  const openWorkspace = () => workspaceItem ? openPath(`/parse/${encodeURIComponent(workspaceItem.upload_id)}`) : openImport()
  const displayedItems = mode === 'tasks' ? recent : documents
  return (
    <>
      <div className="mx-2.5 mb-2 grid grid-cols-2 gap-1 rounded-lg bg-[#eff0f7] p-1" role="group" aria-label="MinerU 视图">
        <button type="button" aria-pressed={mode === 'tasks'} onClick={() => openPath('/parse')}
          className="flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold text-[#687088] transition aria-pressed:bg-white aria-pressed:text-[#5142ba] aria-pressed:shadow-[0_2px_8px_#3f397021] hover:text-[#5142ba]">
          <List size={14} />任务列表
        </button>
        <button type="button" aria-pressed={mode === 'workspace'} onClick={openWorkspace}
          className="flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold text-[#687088] transition aria-pressed:bg-white aria-pressed:text-[#5142ba] aria-pressed:shadow-[0_2px_8px_#3f397021] hover:text-[#5142ba]">
          <ScanLine size={14} />解析工作台
        </button>
      </div>
      <div className={resourceList}>
        <div className="flex items-center justify-between px-2 pb-1 pt-2"><span className="text-[11px] font-semibold text-[#73788a]">{mode === 'tasks' ? '最近任务' : '文献文件'}</span><button type="button" onClick={() => void refresh()} aria-label="刷新解析文献" title="刷新" className="grid h-6 w-6 place-items-center rounded-md text-[#7d839d] hover:bg-[#eceafb]"><RefreshCw size={13} /></button></div>
        <LayoutGroup id="mineru-documents">
        {displayedItems.map((item) => {
          const path = `/parse/${encodeURIComponent(item.upload_id)}`
          return <ResourceButton key={item.upload_id} icon={FileText} label={paperDisplayTitle(item)} badge={stageMeta(resolveStage(item))} active={mode === 'workspace' && activeEditor?.route === path} slideActive={!reduceMotion} activeLayoutId="mineru-document-active" onClick={() => openPath(path)} />
        })}
        </LayoutGroup>
        {displayedItems.length === 0 && <p className="px-2 py-2 text-[11px] text-[#73788a]">{mode === 'tasks' ? '暂无解析任务' : '暂无文献，导入后可在这里打开'}</p>}
      </div>
    </>
  )
}

function ArchivePanel() {
  const { openPath } = useWorkbench()
  const reduceMotion = useReducedMotion()
  const [scope, setScope] = useState<ArchiveScope>(getArchiveScope)
  const [counts, setCounts] = useState({ all: 0, paper: 0, note: 0, session: 0 })

  useEffect(() => {
    let active = true
    const load = () => {
      void Promise.all([listArchivedLibraryItems(), listArchivedAgentSessions(1000)]).then(([library, agents]) => {
        if (!active) return
        const paper = library.items.filter((item) => item.kind === 'paper').length
        const note = library.items.filter((item) => item.kind === 'note').length
        const session = agents.items.length
        setCounts({ all: paper + note + session, paper, note, session })
      }).catch(() => undefined)
    }
    load()
    window.addEventListener('kingstar:archive-change', load)
    const unsubscribe = subscribeArchiveScope(setScope)
    return () => { active = false; window.removeEventListener('kingstar:archive-change', load); unsubscribe() }
  }, [])

  const categories = [
    { id: 'paper', label: '论文', icon: FileText },
    { id: 'note', label: '笔记', icon: NotebookPen },
    { id: 'session', label: '会话', icon: MessageCircle },
  ] as const

  return <div className="min-h-0 flex-1 px-2.5 pb-3 pt-1">
    <LayoutGroup id="archive-scope">
      <ResourceButton icon={Archive} label="全部归档" active={scope === 'all'} slideActive={!reduceMotion} activeLayoutId="archive-scope-active"
        badge={{ label: String(counts.all), badge: 'tabular-nums text-[#858ba6]' }}
        onClick={() => { setArchiveScope('all'); openPath('/archive') }} />
      <div className="mx-2 my-3 border-t border-[#dfe2ec]" />
      <div className="px-2 pb-1 text-[11px] font-medium text-[#848ba2]">按类型</div>
      <div className="flex flex-col gap-1">
        {categories.map(({ id, label, icon: Icon }) => <ResourceButton key={id} icon={Icon} label={label}
          active={scope === id} slideActive={!reduceMotion} activeLayoutId="archive-scope-active"
          badge={{ label: String(counts[id]), badge: 'tabular-nums text-[#858ba6]' }}
          onClick={() => { setArchiveScope(id); openPath('/archive') }} />)}
      </div>
    </LayoutGroup>
  </div>
}

export function SidebarPanel() {
  const { open, panel, panelMotion, setOpen } = useSidebarChrome()
  const [visited, setVisited] = useState<ActivityPanel[]>([panel])
  if (open && !visited.includes(panel)) setVisited([...visited, panel])
  const activity = activities.find(({ id }) => id === panel) ?? activities[0]
  const { title, icon: Icon } = activity
  return (
    <aside aria-label={title} className="flex h-full min-w-0 flex-col overflow-hidden bg-[#f7f8fc]">
      <header className="flex h-11 shrink-0 items-center gap-2 px-2.5">
        <Icon size={15} aria-hidden={true} className="shrink-0 text-[#6e668e]" />
        <h2 className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[#34374f]">{title}</h2>
        <button type="button" title="收起侧栏" aria-label="收起侧栏" aria-controls="workspace-sidebar" onClick={(event) => {
          document.getElementById(`ks-activity-${panel}`)?.focus({ preventScroll: true })
          setOpen(false, event.detail > 0)
        }} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#626a83] hover:bg-[#ebe8fa] hover:text-[#5142ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><PanelLeftClose size={15} /></button>
      </header>
      {activities.map(({ id }) => (
        <div key={id} id={`ks-sidebar-${id}`} hidden={panel !== id} data-pointer-motion={panelMotion || undefined} className="ks-sidebar-view min-h-0 flex-1 flex-col">
          {visited.includes(id) && (id === 'explorer' ? <ExplorerPanel /> : id === 'sessions' ? <SessionsPanel /> : id === 'mineru' ? <MinerUPanel /> : <ArchivePanel />)}
        </div>
      ))}
    </aside>
  )
}
