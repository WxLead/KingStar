import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Star,
  Pencil,
  GripVertical,
} from 'lucide-react'
import {
  sectionToolbarInner,
  toolbarCountBadge,
  toolbarIconBox,
  toolbarSurface,
} from '@/features/layout/toolbarChrome'
import PaperMetaDialog from '@/features/library/PaperMetaDialog'
import { useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import { appPrompt } from '@/features/ui/app-modal'
import { addLibraryTaxonomy } from '@/features/library/libraryTaxonomy'
import { suspendNoteAutosave } from '@/features/reading/notesStorage'
import LibraryWorkspaceView from '@/features/library/LibraryWorkspaceView'
import { getLibraryScope, subscribeLibraryScope } from '@/features/library/libraryScope'
import {
  applyShelfFilters,
  EMPTY_SHELF_FILTERS,
  type ShelfFilters,
} from '@/features/library/ShelfFilterBar'
import { groupShelfItems } from '@/features/library/shelfArrange'
import {
  loadLibraryOrder,
  saveLibraryOrder,
  sortByLibraryOrder,
  syncLibraryOrder,
} from '@/features/library/shelfOrder'
import { BookCover } from '@/features/reading/bookCover'
import { listRecentReads, subscribeRecentReads } from '@/features/reading/readingRecent'
import { useUploads } from '@/features/uploads/UploadsContext'
import { resolveStage } from '@/features/uploads/pipelineStage'
import {
  archiveLibraryItem,
  identifyPaper,
  patchPaperLibrary,
  paperDisplayTitle,
  reindexLibrary,
  setPaperFavorite,
  type UploadItem,
} from '@/services/api'
import { cn } from '@/lib/utils'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'

const sortColumns = {
  title: { label: '标题', action: '按标题排序', initial: 'asc' },
  year: { label: '年份', action: '按年份排序', initial: 'desc' },
  venue: { label: '来源', action: '按出版类型排序', initial: 'asc' },
} as const

type LibrarySort = { field: keyof typeof sortColumns; direction: 'asc' | 'desc' }
const titleCollator = new Intl.Collator('zh', { numeric: true, sensitivity: 'base' })
function canEnterReading(item: UploadItem): boolean {
  if (!item.last_task_id) return false
  const stage = resolveStage(item)
  return stage === 'parsed' || stage === 'completed' || stage === 'failed' || stage === 'translating'
}

function needsIdentify(item: UploadItem): boolean {
  return !item.title && !item.doi && !item.venue
}

function ShelfCard({
  item,
  onOpen,
  onEdit,
  onToggleFavorite,
  reorderable,
  dragging,
  dragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  item: UploadItem
  onOpen: () => void
  onEdit: () => void
  onToggleFavorite: () => void
  reorderable?: boolean
  dragging?: boolean
  dragOver?: boolean
  onDragStart?: (id: string) => void
  onDragOver?: (id: string) => void
  onDrop?: (id: string) => void
  onDragEnd?: () => void
}) {
  const title = paperDisplayTitle(item)
  const suppressClick = useRef(false)

  return (
    <motion.div
      layout
      variants={{
        hidden: { opacity: 0, y: 8 },
        show: { opacity: 1, y: 0 },
      }}
      className={cn(
        'group relative flex flex-col text-left',
        dragging && 'opacity-40',
        dragOver && reorderable && 'ring-2 ring-[#4f46e5]/70 ring-offset-2 ring-offset-[#f0f1fa] rounded-xl',
      )}
      draggable={Boolean(reorderable)}
      onDragStart={(e) => {
        if (!reorderable) return
        // framer-motion types this as Pointer/Mouse/Touch; HTML5 DnD still provides dataTransfer
        const de = e as unknown as DragEvent<HTMLDivElement>
        de.dataTransfer.effectAllowed = 'move'
        de.dataTransfer.setData('text/plain', item.upload_id)
        suppressClick.current = false
        onDragStart?.(item.upload_id)
      }}
      onDragOver={(e) => {
        if (!reorderable) return
        e.preventDefault()
        const de = e as unknown as DragEvent<HTMLDivElement>
        de.dataTransfer.dropEffect = 'move'
        onDragOver?.(item.upload_id)
      }}
      onDrop={(e) => {
        if (!reorderable) return
        e.preventDefault()
        suppressClick.current = true
        onDrop?.(item.upload_id)
      }}
      onDragEnd={() => {
        onDragEnd?.()
        window.setTimeout(() => {
          suppressClick.current = false
        }, 50)
      }}
    >
      <button
        type="button"
        onClick={() => {
          if (suppressClick.current) return
          onOpen()
        }}
        className="flex flex-col text-left transition duration-200 hover:-translate-y-0.5"
      >
        <BookCover
          title={title}
          uploadId={item.upload_id}
          venue={item.venue}
          venueType={item.venue_type}
          arxivId={item.arxiv_id}
          size="lg"
        />
      </button>
      {reorderable ? (
        <span
          title="拖拽排序"
          className="absolute left-0.5 top-0.5 flex h-6 w-6 cursor-grab items-center justify-center rounded-md bg-white/90 text-[#8b91b3] opacity-0 shadow-sm transition group-hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical size={12} />
        </span>
      ) : null}
      <div className="absolute right-0.5 top-0.5 flex gap-0.5 opacity-0 transition group-hover:opacity-100">
        <button
          type="button"
          title={item.favorited ? '取消收藏' : '收藏'}
          onClick={(e) => {
            e.stopPropagation()
            onToggleFavorite()
          }}
          className={`flex h-6 w-6 items-center justify-center rounded-md bg-white/90 shadow-sm ${
            item.favorited ? 'text-amber-500' : 'text-[#8b91b3] hover:text-amber-500'
          }`}
        >
          <Star size={12} fill={item.favorited ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          title="文献信息"
          onClick={(e) => {
            e.stopPropagation()
            onEdit()
          }}
          className="flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-[#8b91b3] shadow-sm hover:text-[#4f46e5]"
        >
          <Pencil size={12} />
        </button>
      </div>
    </motion.div>
  )
}

export function ShelfGrid({
  items,
  onOpen,
  onEdit,
  onToggleFavorite,
  reorderable,
  onReorder,
}: {
  items: UploadItem[]
  onOpen: (item: UploadItem) => void
  onEdit: (item: UploadItem) => void
  onToggleFavorite: (item: UploadItem) => void
  reorderable?: boolean
  onReorder?: (activeId: string, overId: string) => void
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  return (
    <div className="relative rounded-2xl border border-[#e6e8f4] bg-gradient-to-b from-white/75 to-[#f0f1fa]/45 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
      <div
        className="pointer-events-none absolute inset-x-5 bottom-2.5 h-1.5 rounded-full bg-gradient-to-r from-transparent via-[#d4d7ec]/75 to-transparent blur-[1px]"
        aria-hidden
      />
      <motion.div
        initial="hidden"
        animate="show"
        variants={{
          hidden: {},
          show: { transition: { staggerChildren: 0.03 } },
        }}
        className="relative grid grid-cols-3 gap-x-3.5 gap-y-5 sm:grid-cols-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
      >
        {items.map((item) => (
          <ShelfCard
            key={item.upload_id}
            item={item}
            onOpen={() => onOpen(item)}
            onEdit={() => onEdit(item)}
            onToggleFavorite={() => onToggleFavorite(item)}
            reorderable={reorderable}
            dragging={draggingId === item.upload_id}
            dragOver={overId === item.upload_id && draggingId !== item.upload_id}
            onDragStart={(id) => {
              setDraggingId(id)
              setOverId(id)
            }}
            onDragOver={(id) => setOverId(id)}
            onDrop={(id) => {
              if (draggingId && draggingId !== id) onReorder?.(draggingId, id)
              setDraggingId(null)
              setOverId(null)
            }}
            onDragEnd={() => {
              setDraggingId(null)
              setOverId(null)
            }}
          />
        ))}
      </motion.div>
    </div>
  )
}

export function PaneHeader({
  icon,
  title,
  count,
  trailing,
}: {
  icon: ReactNode
  title: string
  count?: number
  trailing?: ReactNode
}) {
  return (
    <div className={toolbarSurface}>
      <div className={sectionToolbarInner}>
        <div className="flex min-w-0 items-center gap-2">
          <span className={toolbarIconBox}>{icon}</span>
          <h2 className="truncate text-[14px] font-semibold tracking-wide text-[#2f3358]">{title}</h2>
          {typeof count === 'number' ? (
            <span className={toolbarCountBadge}>{count}</span>
          ) : null}
        </div>
        {trailing ? <div className="ml-auto min-w-0 shrink-0">{trailing}</div> : null}
      </div>
    </div>
  )
}

export default function LibraryPage() {
  const { openPath, forgetPaper } = useWorkbench()
  const { openImport } = useImportLiterature()
  const { items, loading, error, busyId, refresh, parseLayout } = useUploads()
  const [filters, setFilters] = useState<ShelfFilters>(EMPTY_SHELF_FILTERS)
  const [scope, setScope] = useState(getLibraryScope)
  const [sort, setSort] = useState<LibrarySort | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [recent, setRecent] = useState(listRecentReads)
  useEffect(() => subscribeRecentReads(() => setRecent(listRecentReads())), [])
  useEffect(() => subscribeLibraryScope(setScope), [])
  const [query, setQuery] = useState('')
  const [metaItem, setMetaItem] = useState<UploadItem | null>(null)
  const autoIdentifyDoneRef = useRef(false)
  const [identifyBanner, setIdentifyBanner] = useState<string | null>(null)

  useEffect(() => {
    const onImported = (event: Event) => {
      const uploadId = (event as CustomEvent<{ uploadId?: string }>).detail?.uploadId
      if (!uploadId) return
      setSelectedId(uploadId)
      setQuery('')
      setFilters(EMPTY_SHELF_FILTERS)
      setSort(null)
    }
    window.addEventListener('kingstar:paper-imported', onImported)
    return () => window.removeEventListener('kingstar:paper-imported', onImported)
  }, [])

  useEffect(() => {
    void reindexLibrary().catch(() => undefined)
  }, [])

  // Backfill identify for already-parsed papers missing metadata
  useEffect(() => {
    if (loading || autoIdentifyDoneRef.current) return
    const targets = items.filter((i) => canEnterReading(i) && needsIdentify(i)).slice(0, 8)
    if (!targets.length) {
      if (items.length > 0) autoIdentifyDoneRef.current = true
      return
    }
    autoIdentifyDoneRef.current = true
    let cancelled = false
    void (async () => {
      setIdentifyBanner(`正在补全元数据（0/${targets.length}）…`)
      let ok = 0
      let fail = 0
      for (let i = 0; i < targets.length; i++) {
        if (cancelled) break
        try {
          await identifyPaper(targets[i].upload_id, { force: false })
          ok += 1
        } catch {
          fail += 1
        }
        if (!cancelled) {
          setIdentifyBanner(`正在补全元数据（${i + 1}/${targets.length}）…`)
        }
      }
      if (cancelled) return
      await refresh()
      if (fail === 0) {
        setIdentifyBanner(ok > 0 ? `已补全 ${ok} 篇文献元数据` : null)
      } else {
        setIdentifyBanner(`元数据补全：成功 ${ok}，失败 ${fail}`)
      }
      window.setTimeout(() => setIdentifyBanner(null), 5000)
    })()
    return () => {
      cancelled = true
    }
  }, [items, loading, refresh])

  // Imported originals belong to the library before MinerU has parsed them.
  const libraryItems = items

  // Keep persisted order in sync with every imported paper.
  const libraryOrder = useMemo(() => syncLibraryOrder(loadLibraryOrder(), libraryItems.map((item) => item.upload_id)), [libraryItems])
  useEffect(() => { saveLibraryOrder(libraryOrder) }, [libraryOrder])

  const recentPairs = useMemo(() => {
    const byId = new Map(libraryItems.map((i) => [i.upload_id, i]))
    return recent
      .map((r) => {
        const item = byId.get(r.uploadId)
        return item ? { item, openedAt: r.openedAt } : null
      })
      .filter(Boolean) as Array<{ item: UploadItem; openedAt: number }>
  }, [libraryItems, recent])

  const shelfItems = useMemo(() => {
    const recentIds = new Set(recentPairs.map(({ item }) => item.upload_id))
    const needle = query.trim().toLowerCase()
    const filterScope = scope
    const list = applyShelfFilters([...libraryItems], filters).filter((item) => {
      if (filterScope === 'favorites' && !item.favorited) return false
      if (filterScope === 'recent' && !recentIds.has(item.upload_id)) return false
      if (filterScope === 'notes' && !item.has_notes) return false
      if (filterScope.startsWith('folder:') && item.folder !== filterScope.slice(7)) return false
      if (filterScope.startsWith('tag:') && !item.tags?.includes(filterScope.slice(4))) return false
      if (!needle) return true
      return [
        paperDisplayTitle(item),
        item.filename,
        item.venue,
        item.doi,
        ...(item.authors || []),
        ...(item.tags || []),
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
    return sortByLibraryOrder(list, libraryOrder)
  }, [libraryItems, filters, libraryOrder, query, recentPairs, scope])

  const tableRows = useMemo(() => {
    if (!sort) return shelfItems
    if (sort.field === 'title') {
      const direction = sort.direction === 'asc' ? 1 : -1
      return [...shelfItems].sort((a, b) => direction * titleCollator.compare(paperDisplayTitle(a), paperDisplayTitle(b)))
    }
    const groups = groupShelfItems(shelfItems, sort.field)
    if (sort.direction === sortColumns[sort.field].initial) return groups.flatMap(({ items }) => items)
    const unknown = groups.find(({ key }) => key === 'unknown')
    const reversed = groups.filter(({ key }) => key !== 'unknown').reverse()
    if (unknown) reversed.push(unknown)
    return reversed.flatMap(({ items }) => items)
  }, [shelfItems, sort])

  const toggleSort = (field: LibrarySort['field']) => {
    const { initial } = sortColumns[field]
    setSort((previous) => {
      if (previous?.field !== field) return { field, direction: initial }
      if (previous.direction !== initial) return null
      return { field, direction: initial === 'asc' ? 'desc' : 'asc' }
    })
  }

  const openReading = (item: UploadItem) => {
    setSelectedId(item.upload_id)
    openPath(`/read/${encodeURIComponent(item.upload_id)}`)
  }

  const toggleFavorite = async (item: UploadItem) => {
    try {
      await setPaperFavorite(item.upload_id, !item.favorited)
      await refresh()
    } catch {
      /* ignore */
    }
  }

  const categorizePaper = async (item: UploadItem) => {
    const value = await appPrompt({ title: '归入分类', description: '输入分类名称；留空可移出当前分类。', defaultValue: item.folder || '', placeholder: '分类名称', confirmLabel: '保存', allowEmpty: true })
    if (value === null) return
    const folder = value.trim()
    try {
      await patchPaperLibrary(item.upload_id, { folder: folder || null })
      if (folder) addLibraryTaxonomy('folders', folder)
      await refresh()
      toast.success(folder ? `已归入「${folder}」` : '已移出分类')
    } catch (cause) {
      toast.error('无法更新分类', { description: cause instanceof Error ? cause.message : '请稍后重试' })
    }
  }

  const tagPaper = async (item: UploadItem) => {
    const value = await appPrompt({ title: '编辑文献标签', description: '多个标签用逗号分隔。', defaultValue: item.tags?.join('，') || '', placeholder: '例如：视觉推理，多模态', confirmLabel: '保存', allowEmpty: true })
    if (value === null) return
    const tags = [...new Set(value.split(/[,，]/).map((part) => part.trim().replace(/^#/, '')).filter(Boolean))]
    try {
      await patchPaperLibrary(item.upload_id, { tags })
      tags.forEach((tag) => addLibraryTaxonomy('tags', tag))
      await refresh()
      toast.success('标签已更新')
    } catch (cause) {
      toast.error('无法更新标签', { description: cause instanceof Error ? cause.message : '请稍后重试' })
    }
  }

  const startMineru = async (item: UploadItem) => {
    try {
      await parseLayout(item.upload_id, { parse_backend: 'pipeline' })
      toast.info('MinerU 已在后台开始解析', { description: paperDisplayTitle(item) })
    } catch (cause) {
      toast.error('无法启动 MinerU 解析', { description: cause instanceof Error ? cause.message : '请稍后重试' })
    }
  }

  const archivePaper = async (item: UploadItem) => {
    const title = paperDisplayTitle(item)
    const resumeAutosave = await suspendNoteAutosave(item.upload_id)
    try {
      await archiveLibraryItem('paper', item.upload_id, title)
      await refresh()
      forgetPaper(item.upload_id)
      setSelectedId((current) => current === item.upload_id ? null : current)
      toast.success('文献已归档', { description: title })
    } catch (cause) {
      resumeAutosave()
      toast.error('归档文献失败', { description: cause instanceof Error ? cause.message : '请稍后重试' })
    }
  }

  const selectedItem = tableRows.find((item) => item.upload_id === selectedId) ?? tableRows[0]

  return (
    <div className="relative z-10 flex h-full min-h-0 flex-col bg-white">
      {identifyBanner && <p className="shrink-0 border-b border-[#eceef6] bg-[#fafbff] px-4 py-2 text-[11px] text-[#6a70a0]">{identifyBanner}</p>}
      {loading && <p className="px-5 py-6 text-[12px] text-[#858ba0]">整理文献…</p>}
      {error && <p className="px-5 py-6 text-[12px] text-[#b45309]">{error}</p>}
      {!loading && !error && <LibraryWorkspaceView
        allItems={libraryItems}
        rows={tableRows}
        selectedItem={selectedItem}
        onSelect={setSelectedId}
        query={query}
        onQueryChange={setQuery}
        filters={filters}
        onFiltersChange={setFilters}
        sort={sort}
        onSort={toggleSort}
        scope={scope}
        onImport={openImport}
        onOpen={openReading}
        onEdit={setMetaItem}
        onFavorite={(item) => { void toggleFavorite(item) }}
        onCategorize={(item) => { void categorizePaper(item) }}
        onTag={(item) => { void tagPaper(item) }}
        onParse={(item) => { void startMineru(item) }}
        onArchive={(item) => { void archivePaper(item) }}
        onOpenNote={(item) => openPath('/note/paper/' + encodeURIComponent(item.upload_id))}
        busyId={busyId}
      />}
      <PaperMetaDialog
        item={metaItem}
        open={Boolean(metaItem)}
        onOpenChange={(open) => { if (!open) setMetaItem(null) }}
        onSaved={() => void refresh()}
      />
    </div>
  )
}
