import { useState } from 'react'
import {
  ArrowDown, ArrowUp, ArrowUpDown, BookOpenText, CalendarDays, ChevronDown,
  Archive, Ellipsis, FileText, Folder, LayoutGrid, List, NotebookPen, Pencil, Plus, ScanLine,
  Search, Star, Tags,
} from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import ShelfFilterBar, { type ShelfFilters } from '@/features/library/ShelfFilterBar'
import PaperFirstPage from '@/features/library/PaperFirstPage'
import { startPaperDrag } from '@/features/library/paperDrag'
import { BookCover } from '@/features/reading/bookCover'
import { resolveStage, stageMeta } from '@/features/uploads/pipelineStage'
import { paperDisplayTitle, type UploadItem } from '@/services/api'
import { cn } from '@/lib/utils'

type SortField = 'title' | 'year' | 'venue'
type Sort = { field: SortField; direction: 'asc' | 'desc' } | null

const scopeNames: Record<string, string> = {
  all: '全部文献', recent: '最近阅读', favorites: '我的收藏', notes: '含笔记文献',
}

function ColumnHeading({ label, field, sort, onSort }: {
  label: string
  field: SortField
  sort: Sort
  onSort: (field: SortField) => void
}) {
  const direction = sort?.field === field ? sort.direction : null
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown
  return <button type="button" onClick={() => onSort(field)} aria-label={`按${label}排序`} className="inline-flex min-w-0 items-center gap-1 truncate text-left hover:text-[#5142ba]">
    {label}<Icon size={11} className={direction ? 'text-[#5e51d1]' : 'text-[#acb0c3]'} />
  </button>
}

export default function LibraryWorkspaceView({
  allItems, rows, selectedItem, onSelect, query, onQueryChange,
  filters, onFiltersChange, sort, onSort, scope, onImport, onOpen,
  onEdit, onFavorite, onCategorize, onTag, onParse, onArchive, onOpenNote, busyId,
}: {
  allItems: UploadItem[]
  rows: UploadItem[]
  selectedItem?: UploadItem
  onSelect: (id: string) => void
  query: string
  onQueryChange: (value: string) => void
  filters: ShelfFilters
  onFiltersChange: (filters: ShelfFilters) => void
  sort: Sort
  onSort: (field: SortField) => void
  scope: string
  onImport: () => void
  onOpen: (item: UploadItem) => void
  onEdit: (item: UploadItem) => void
  onFavorite: (item: UploadItem) => void
  onCategorize: (item: UploadItem) => void
  onTag: (item: UploadItem) => void
  onParse: (item: UploadItem) => void
  onArchive: (item: UploadItem) => void
  onOpenNote: (item: UploadItem) => void
  busyId: string | null
}) {
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [instantViewSwitch, setInstantViewSwitch] = useState(false)
  const switchView = (next: 'list' | 'grid', keyboard: boolean) => {
    setInstantViewSwitch(keyboard)
    setView(next)
  }
  const title = scope.startsWith('folder:') ? scope.slice(7) : scope.startsWith('tag:') ? `# ${scope.slice(4)}` : scopeNames[scope] ?? '全部文献'

  return <div className="ks-library-workspace flex min-h-0 flex-1 flex-col overflow-hidden bg-white px-3 pb-3 pt-2 [container-type:inline-size]">
    <div className="flex min-h-11 shrink-0 items-center gap-2 px-1">
      <FileText size={19} className="shrink-0 text-[#6156ce]" />
      <h1 className="min-w-0 truncate text-[15px] font-semibold text-[#272a40]">{title}</h1>
      <span className="shrink-0 text-[11px] text-[#858ba1]">共 {rows.length} 篇</span>
      <div className="ks-library-view-switch relative ml-auto flex h-8 shrink-0 items-center rounded-lg border border-[#e7e8f1] bg-[#f6f7fb] p-0.5" data-view={view} data-instant={instantViewSwitch || undefined} role="group" aria-label="文献视图">
        <span className="ks-library-view-switch-indicator pointer-events-none absolute left-0.5 top-0.5 size-7 rounded-md bg-white shadow-sm" aria-hidden="true" />
        <button type="button" title="列表视图" aria-label="列表视图" aria-pressed={view === 'list'} onClick={(event) => switchView('list', event.detail === 0)} className="relative z-10 grid size-7 place-items-center rounded-md text-[#858aa0] aria-pressed:text-[#5142c6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><List size={15} /></button>
        <button type="button" title="网格视图" aria-label="网格视图" aria-pressed={view === 'grid'} onClick={(event) => switchView('grid', event.detail === 0)} className="relative z-10 grid size-7 place-items-center rounded-md text-[#858aa0] aria-pressed:text-[#5142c6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><LayoutGrid size={14} /></button>
      </div>
      <button type="button" onClick={onImport} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#6254dd] px-3 text-[11px] font-semibold text-white shadow-[0_5px_12px_-7px_#5748cc] hover:bg-[#5142c6]"><Plus size={15} /><span className="ks-library-import-text">导入文献</span></button>
    </div>

    <div className="flex min-h-11 shrink-0 items-center gap-2 pb-2 pt-1">
      <label className="relative w-[min(360px,65%)] min-w-0">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7e849e]" />
        <input aria-label="搜索文献" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索文献（标题、作者、关键词…）" className="h-8 w-full rounded-lg bg-[#f3f4f8] pl-9 pr-3 text-[11px] text-[#30344b] outline-none placeholder:text-[#858ba1] focus:bg-white focus:ring-2 focus:ring-[#d8d2fa]" />
      </label>
      <ShelfFilterBar items={allItems} filters={filters} onChange={onFiltersChange} showScope={false} />
    </div>

    <div className="ks-library-view-stage relative min-h-0 flex-1 overflow-hidden rounded-xl border border-[#e8e9f2] bg-white" data-view={view} data-instant={instantViewSwitch || undefined}>
      <div className="ks-library-view-panel ks-library-view-list flex h-full min-h-0 flex-col" aria-hidden={view !== 'list'} inert={view !== 'list'}>
        <div className="ks-library-workspace-row grid h-9 shrink-0 items-center gap-1.5 border-b border-[#eaebf3] bg-[#fafbfe] px-3 text-[11px] font-medium text-[#737991]">
          <ColumnHeading label="标题" field="title" sort={sort} onSort={onSort} />
          <span className="ks-library-workspace-secondary">作者</span>
          <ColumnHeading label="年份" field="year" sort={sort} onSort={onSort} />
          <div className="ks-library-workspace-secondary"><ColumnHeading label="来源" field="venue" sort={sort} onSort={onSort} /></div>
          <span>状态</span>
          <span aria-hidden="true" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
          {rows.map((item) => {
            const name = paperDisplayTitle(item)
            const stage = resolveStage(item)
            const status = stageMeta(stage)
            const parseAvailable = stage === 'unprocessed' || stage === 'failed'
            return <div key={item.upload_id} className={cn('ks-library-workspace-row group grid min-h-10 items-center gap-1.5 px-3 text-[11px] transition-colors hover:bg-[#f7f6fd]', selectedItem?.upload_id === item.upload_id && 'bg-[#f0edfc]', draggingId === item.upload_id && 'opacity-50')}>
              <button type="button" draggable onDragStart={(event) => { startPaperDrag(event.dataTransfer, item.upload_id); setDraggingId(item.upload_id) }} onDragEnd={() => setDraggingId(null)} onClick={() => onSelect(item.upload_id)} onDoubleClick={() => onOpen(item)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onOpen(item) } }} aria-current={selectedItem?.upload_id === item.upload_id ? 'true' : undefined} className="flex min-w-0 cursor-grab items-center gap-2 text-left font-medium text-[#2f3348] active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]">
                <FileText size={14} className="shrink-0 text-[#6357da]" />
                <span className="truncate" title={name}>{name}</span>
              </button>
              <span className="ks-library-workspace-secondary truncate text-[#666d85]" title={item.authors?.join('、')}>{item.authors?.join('、') || '—'}</span>
              <span className="text-[#666d85]">{item.year || '—'}</span>
              <span className="ks-library-workspace-secondary truncate text-[#666d85]" title={item.venue || undefined}>{item.venue || item.venue_type || '—'}</span>
              <span className={cn('w-fit whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px]', status.badge)}>{status.label}</span>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild><button type="button" aria-label={`文献操作 ${name}`} title="文献操作" className="grid size-7 place-items-center rounded-md text-[#777d95] hover:bg-[#e8e3fa] hover:text-[#5142ba]"><Ellipsis size={16} /></button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-36">
                  <DropdownMenuItem onSelect={() => onOpen(item)}><BookOpenText />打开阅读</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onOpenNote(item)}><NotebookPen />论文笔记</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onEdit(item)}><Pencil />编辑信息</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onCategorize(item)}><Folder />归入分类</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onTag(item)}><Tags />编辑标签</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onFavorite(item)}><Star />{item.favorited ? '取消收藏' : '加入收藏'}</DropdownMenuItem>
                  {parseAvailable && <DropdownMenuItem disabled={busyId === item.upload_id} onSelect={() => onParse(item)}><ScanLine />MinerU 解析</DropdownMenuItem>}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={busyId === item.upload_id} onSelect={() => onArchive(item)}><Archive />归档文献</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          })}
          {!rows.length && <div className="grid h-full min-h-24 place-items-center px-4 text-center text-[11px] text-[#858ba0]">{allItems.length ? '没有符合条件的文献' : '暂无文献，点击右上角导入'}</div>}
        </div>
      </div><div className="ks-library-view-panel ks-library-view-grid grid h-full min-h-0 grid-cols-[repeat(auto-fill,minmax(115px,1fr))] content-start gap-3 overflow-y-auto p-3 [scrollbar-width:thin]" aria-hidden={view !== 'grid'} inert={view !== 'grid'}>
        {rows.map((item) => <div key={item.upload_id} className={cn('group relative min-w-0 rounded-xl hover:bg-[#f4f2fc]', draggingId === item.upload_id && 'opacity-50')}>
          <button type="button" draggable onDragStart={(event) => { startPaperDrag(event.dataTransfer, item.upload_id); setDraggingId(item.upload_id) }} onDragEnd={() => setDraggingId(null)} onClick={() => onSelect(item.upload_id)} onDoubleClick={() => onOpen(item)} aria-current={selectedItem?.upload_id === item.upload_id ? 'true' : undefined} className="w-full min-w-0 cursor-grab rounded-xl p-1 text-left active:cursor-grabbing aria-current:bg-[#efecfc]">
            <BookCover title={paperDisplayTitle(item)} uploadId={item.upload_id} venue={item.venue} venueType={item.venue_type} arxivId={item.arxiv_id} size="md" />
            <span className="mt-1 block truncate text-[11px] font-medium text-[#32364c]">{paperDisplayTitle(item)}</span>
          </button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild><button type="button" aria-label={`文献操作 ${paperDisplayTitle(item)}`} className="absolute right-2 top-2 grid size-7 place-items-center rounded-md bg-white/95 text-[#676d87] shadow-sm hover:text-[#5142ba]"><Ellipsis size={15} /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => onOpen(item)}><BookOpenText />打开阅读</DropdownMenuItem><DropdownMenuItem onSelect={() => onEdit(item)}><Pencil />编辑信息</DropdownMenuItem><DropdownMenuItem onSelect={() => onCategorize(item)}><Folder />归入分类</DropdownMenuItem><DropdownMenuItem onSelect={() => onTag(item)}><Tags />编辑标签</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem disabled={busyId === item.upload_id} onSelect={() => onArchive(item)}><Archive />归档文献</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
        </div>)}
        {!rows.length && <p className="col-span-full py-8 text-center text-[11px] text-[#858ba0]">暂无匹配文献</p>}
      </div>
    </div>

    {selectedItem && <section aria-label="选中文献概览" className="ks-library-summary mt-3 grid h-[clamp(155px,30vh,290px)] shrink-0 grid-cols-[minmax(95px,125px)_minmax(0,1fr)_minmax(150px,22%)] gap-4 overflow-hidden rounded-xl border border-[#e6e7f0] bg-[#fcfcff] p-4 shadow-[0_7px_24px_-21px_#5b568e80]">
      <div className="ks-library-summary-preview min-h-0"><PaperFirstPage item={selectedItem} /></div>
      <div className="min-w-0 overflow-y-auto [scrollbar-width:none]">
        <div className="flex items-start gap-2"><h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#22273d]" title={paperDisplayTitle(selectedItem)}>{paperDisplayTitle(selectedItem)}</h2>
          {(resolveStage(selectedItem) === 'parsed' || resolveStage(selectedItem) === 'completed') && <span className="shrink-0 rounded-md bg-[#eeeafd] px-2 py-0.5 text-[10px] text-[#6253c9]">已解析</span>}
        </div>
        <div className="mt-2 space-y-1 text-[11px] text-[#5e657e]">
          <p className="flex items-start gap-2"><span className="shrink-0 text-[#7d839d]">作者</span><span className="line-clamp-2" title={selectedItem.authors?.join('、')}>{selectedItem.authors?.join('、') || '待补全'}</span></p>
          <p className="flex items-center gap-2"><CalendarDays size={12} />{selectedItem.year || '年份待补全'}{selectedItem.venue ? <span className="ml-2 truncate">{selectedItem.venue}</span> : null}</p>
        </div>
        {Boolean(selectedItem.tags?.length) && <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px] text-[#6b7189]"><Tags size={12} />{selectedItem.tags?.map((tag) => <span key={tag} className="rounded-full bg-[#f0f1f7] px-2 py-0.5">{tag}</span>)}</div>}
        <p className="mt-2 text-[11px] font-semibold text-[#33374c]">摘要</p>
        <p className="mt-1 line-clamp-3 text-[11px] leading-[1.6] text-[#697087]">{selectedItem.abstract || '暂无摘要，可在“编辑信息”中补充。'}</p>
      </div>
      <div className="ks-library-summary-related flex min-h-0 flex-col border-l border-[#e8e9f1] pl-4">
        <h3 className="text-[11px] font-semibold text-[#30344b]">相关内容</h3>
        <button type="button" onClick={() => onOpenNote(selectedItem)} className="mt-3 flex min-w-0 items-center gap-2 rounded-md py-1 text-left text-[11px] text-[#59617a] hover:text-[#5142ba]"><NotebookPen size={13} /><span className="min-w-0 flex-1 truncate">论文笔记</span><span>{selectedItem.has_notes ? '1' : '0'}</span><ChevronDown size={11} className="-rotate-90" /></button>
        <button type="button" onClick={() => onFavorite(selectedItem)} className="flex items-center gap-2 rounded-md py-1 text-left text-[11px] text-[#59617a] hover:text-[#5142ba]"><Star size={13} fill={selectedItem.favorited ? 'currentColor' : 'none'} />{selectedItem.favorited ? '已收藏' : '加入收藏'}</button>
        <button type="button" onClick={() => onEdit(selectedItem)} className="flex items-center gap-2 rounded-md py-1 text-left text-[11px] text-[#59617a] hover:text-[#5142ba]"><Pencil size={13} />编辑信息</button>
        <button type="button" onClick={() => onOpen(selectedItem)} className="mt-auto inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[#bfb8ef] bg-[#f8f6ff] text-[11px] font-semibold text-[#5142ba] hover:bg-[#eeeafd]"><BookOpenText size={14} />打开文献</button>
      </div>
    </section>}
  </div>
}
