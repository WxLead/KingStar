import { useEffect, useMemo, useRef, useState } from 'react'
import { Ellipsis, FileText, LayoutGrid, List, Plus, RefreshCw, ScanLine, Search } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import PaperFirstPage from '@/features/library/PaperFirstPage'
import { BookCover } from '@/features/reading/bookCover'
import { useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import { useUploads } from '@/features/uploads/UploadsContext'
import { isStageBusy, resolveStage, stageMeta } from '@/features/uploads/pipelineStage'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import { formatUploadTime, getTask, paperDisplayTitle, type TaskDetail, type UploadItem } from '@/services/api'

type Filter = 'all' | 'running' | 'done' | 'failed' | 'waiting'
const labels: Record<Filter, string> = { all: '全部', running: '解析中', done: '已完成', failed: '失败', waiting: '待解析' }
function category(item: UploadItem): Filter {
  const stage = resolveStage(item)
  if (isStageBusy(stage)) return 'running'
  if (stage === 'parsed' || stage === 'completed') return 'done'
  if (stage === 'failed') return 'failed'
  return 'waiting'
}

export default function MinerUHome() {
  const { items, refresh, parseLayout, busyId, error } = useUploads()
  const { openPath } = useWorkbench()
  const { openImport } = useImportLiterature()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [instantViewSwitch, setInstantViewSwitch] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const hoverTimer = useRef<number | null>(null)
  const [taskState, setTaskState] = useState<TaskDetail | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const counts = useMemo(() => ({
    all: items.length,
    running: items.filter((item) => category(item) === 'running').length,
    done: items.filter((item) => category(item) === 'done').length,
    failed: items.filter((item) => category(item) === 'failed').length,
    waiting: items.filter((item) => category(item) === 'waiting').length,
  }), [items])
  const visible = useMemo(() => items.filter((item) => filter === 'all' || category(item) === filter)
    .filter((item) => `${paperDisplayTitle(item)} ${item.filename} ${(item.authors || []).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)), [items, filter, query])
  const selected = visible.find((item) => item.upload_id === previewId) || null
  const selectedTaskId = selected?.last_task_id
  const selectedStage = selected ? resolveStage(selected) : null
  const selectedTask = taskState?.task_id === selected?.last_task_id ? taskState : null

  useEffect(() => {
    if (!selectedTaskId) return
    let active = true
    const load = () => void getTask(selectedTaskId).then((task) => { if (active) setTaskState(task) }).catch(() => { if (active) setTaskState(null) })
    load()
    const timer = selectedStage === 'parsing' || selectedStage === 'translating' ? window.setInterval(load, 2500) : null
    return () => { active = false; if (timer) window.clearInterval(timer) }
  }, [selectedTaskId, selectedStage])

  useEffect(() => {
    if (!selected) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setPreviewId(null) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected])

  useEffect(() => () => { if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current) }, [])

  function clearHoverTimer() {
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current)
    hoverTimer.current = null
  }

  function schedulePreview(uploadId: string) {
    clearHoverTimer()
    if (previewId === uploadId) return
    setPreviewId(null)
    hoverTimer.current = window.setTimeout(() => {
      setPreviewId(uploadId)
      hoverTimer.current = null
    }, 3100)
  }

  async function reparse(item: UploadItem) {
    setActionError(null)
    try {
      await parseLayout(item.upload_id, { parse_backend: 'pipeline' })
      await refresh()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : '提交解析任务失败')
    }
  }

  const openItem = (item: UploadItem) => openPath(`/parse/${encodeURIComponent(item.upload_id)}`)
  const switchView = (next: 'list' | 'grid', keyboard: boolean) => {
    setInstantViewSwitch(keyboard)
    clearHoverTimer()
    setPreviewId(null)
    setView(next)
  }

  return <div className="ks-library-workspace ks-mineru-home flex h-full min-h-0 flex-col overflow-hidden bg-white px-3 pb-3 pt-2 [container-type:inline-size] text-[#292b45]">
    <div className="flex min-h-11 shrink-0 items-center gap-2 px-1">
      <ScanLine size={19} className="shrink-0 text-[#6156ce]" />
      <h1 className="min-w-0 truncate text-[15px] font-semibold text-[#272a40]">MinerU 解析</h1>
      <span className="shrink-0 text-[11px] text-[#858ba1]">共 {visible.length} 项</span>
      <div className="ks-library-view-switch relative ml-auto flex h-8 shrink-0 items-center rounded-lg border border-[#e7e8f1] bg-[#f6f7fb] p-0.5" data-view={view} data-instant={instantViewSwitch || undefined} role="group" aria-label="解析任务视图">
        <span className="ks-library-view-switch-indicator pointer-events-none absolute left-0.5 top-0.5 size-7 rounded-md bg-white shadow-sm" aria-hidden="true" />
        <button type="button" title="列表视图" aria-label="列表视图" aria-pressed={view === 'list'} onClick={(event) => switchView('list', event.detail === 0)} className="relative z-10 grid size-7 place-items-center rounded-md text-[#858aa0] aria-pressed:text-[#5142c6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><List size={15} /></button>
        <button type="button" title="网格视图" aria-label="网格视图" aria-pressed={view === 'grid'} onClick={(event) => switchView('grid', event.detail === 0)} className="relative z-10 grid size-7 place-items-center rounded-md text-[#858aa0] aria-pressed:text-[#5142c6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><LayoutGrid size={14} /></button>
      </div>
      <button type="button" onClick={() => openImport()} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#6254dd] px-3 text-[11px] font-semibold text-white shadow-[0_5px_12px_-7px_#5748cc] hover:bg-[#5142c6]"><Plus size={15} /><span className="ks-library-import-text">导入文献</span></button>
    </div>
    <div className="flex min-h-11 shrink-0 items-center gap-2 pb-2 pt-1">
      <label className="relative w-[min(360px,42%)] min-w-0 shrink-0">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7e849e]" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="搜索解析任务" placeholder="搜索任务标题、作者…" className="h-8 w-full rounded-lg bg-[#f3f4f8] pl-9 pr-3 text-[11px] text-[#30344b] outline-none placeholder:text-[#858ba1] focus:bg-white focus:ring-2 focus:ring-[#d8d2fa]" />
      </label>
      <div className="ks-mineru-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap" role="group" aria-label="解析任务筛选">
        {(['all', 'running', 'done', 'failed', 'waiting'] as Filter[]).map((key) => <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={filter === key} className={`shrink-0 rounded-lg px-2 py-1.5 text-[11px] transition-colors ${filter === key ? 'bg-[#eeeafd] font-semibold text-[#594dd2]' : 'text-[#737991] hover:bg-[#f4f3fa]'}`}>{labels[key]} <span className="ml-0.5 opacity-70">{counts[key]}</span></button>)}
      </div>
      <button type="button" onClick={() => void refresh()} title="刷新任务" aria-label="刷新任务" className="grid size-8 shrink-0 place-items-center rounded-lg text-[#777e98] hover:bg-[#f1effb]"><RefreshCw size={15} /></button>
    </div>
    {(error || actionError) && <p role="alert" className="mb-2 rounded-lg bg-[#fff3f1] px-3 py-2 text-[11px] text-[#b74740]">{actionError || error}</p>}
    <div className="relative min-h-0 flex-1">
      <section className="flex h-full min-h-0 overflow-hidden rounded-xl border border-[#e8e9f2] bg-white">
        <div className="flex min-h-0 flex-1" onMouseLeave={() => { clearHoverTimer(); setPreviewId(null) }}>
          <div className="ks-library-view-stage relative min-w-0 flex-1 overflow-hidden [container-type:inline-size]" data-view={view} data-instant={instantViewSwitch || undefined}>
            <div className="ks-library-view-panel ks-library-view-list flex h-full min-h-0 flex-col" aria-hidden={view !== 'list'} inert={view !== 'list'}>
              <div className="ks-library-workspace-row ks-mineru-workspace-row grid h-9 shrink-0 items-center gap-2 border-b border-[#eaebf3] bg-[#fafbfe] px-3 text-[11px] font-medium text-[#737991]"><span>文献标题</span><span>状态</span><span className="ks-mineru-secondary">来源</span><span className="ks-mineru-secondary">导入时间</span><span /></div>
              <div className="ks-mineru-scroll min-h-0 flex-1 overflow-y-auto">
                {visible.map((item) => <div key={item.upload_id} className={`ks-library-workspace-row ks-mineru-workspace-row group grid min-h-10 items-center gap-2 px-3 text-[11px] transition-colors hover:bg-[#f7f6fd] ${selected?.upload_id === item.upload_id ? 'bg-[#f0edfc]' : ''}`}>
                  <button type="button" onMouseEnter={() => schedulePreview(item.upload_id)} onMouseLeave={clearHoverTimer} onClick={() => openItem(item)} className="flex min-w-0 items-center gap-2 text-left font-medium text-[#2f3348] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><FileText size={14} className="shrink-0 text-[#6357da]" /><span className="truncate" title={paperDisplayTitle(item)}>{paperDisplayTitle(item)}</span></button>
                  <span className={`w-fit rounded-md px-1.5 py-0.5 text-[10px] ${stageMeta(resolveStage(item)).badge}`}>{stageMeta(resolveStage(item)).label}</span><span className="ks-mineru-secondary text-[#666d85]">文献库</span><span className="ks-mineru-secondary text-[#666d85]">{formatUploadTime(item.created_at)}</span>
                  <DropdownMenu modal={false}><DropdownMenuTrigger asChild><button type="button" aria-label={`解析任务操作 ${paperDisplayTitle(item)}`} title="解析任务操作" className="grid size-7 place-items-center rounded-md text-[#777d95] hover:bg-[#e8e3fa] hover:text-[#5142ba]"><Ellipsis size={16} /></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="min-w-36"><DropdownMenuItem onSelect={() => openItem(item)}>打开解析工作区</DropdownMenuItem><DropdownMenuItem disabled={busyId === item.upload_id || isStageBusy(resolveStage(item))} onSelect={() => void reparse(item)}>重新解析</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
                </div>)}
                {!visible.length && <div className="grid h-full min-h-24 place-items-center px-4 text-center text-[11px] text-[#858ba0]">{items.length ? '没有符合条件的文献' : '暂无文献，点击右上角导入'}</div>}
              </div>
            </div>
            <div className="ks-library-view-panel ks-library-view-grid ks-mineru-scroll grid h-full min-h-0 grid-cols-[repeat(auto-fill,minmax(115px,1fr))] content-start gap-3 overflow-y-auto p-3" aria-hidden={view !== 'grid'} inert={view !== 'grid'}>
              {visible.map((item) => <div key={item.upload_id} className="group relative min-w-0 rounded-xl hover:bg-[#f4f2fc]">
                <button type="button" onMouseEnter={() => schedulePreview(item.upload_id)} onMouseLeave={clearHoverTimer} onClick={() => openItem(item)} className="w-full min-w-0 rounded-xl p-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#625be0]"><BookCover title={paperDisplayTitle(item)} uploadId={item.upload_id} venue={item.venue} venueType={item.venue_type} arxivId={item.arxiv_id} size="md" /><span className="mt-1 block truncate text-[11px] font-medium text-[#32364c]">{paperDisplayTitle(item)}</span><span className="mt-0.5 block text-[10px] text-[#777d95]">{stageMeta(resolveStage(item)).label}</span></button>
                <DropdownMenu modal={false}><DropdownMenuTrigger asChild><button type="button" aria-label={`解析任务操作 ${paperDisplayTitle(item)}`} className="absolute right-2 top-2 grid size-7 place-items-center rounded-md bg-white/95 text-[#676d87] shadow-sm hover:text-[#5142ba]"><Ellipsis size={15} /></button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => openItem(item)}>打开解析工作区</DropdownMenuItem><DropdownMenuItem disabled={busyId === item.upload_id || isStageBusy(resolveStage(item))} onSelect={() => void reparse(item)}>重新解析</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
              </div>)}
              {!visible.length && <p className="col-span-full py-8 text-center text-[11px] text-[#858ba0]">暂无匹配文献</p>}
            </div>
          </div>
          <aside aria-label="文献解析预览" className={`ks-mineru-peek ks-mineru-scroll min-h-0 shrink-0 overflow-y-auto overflow-x-hidden border-l border-[#ececf4] ${selected ? 'w-[250px] opacity-100' : 'w-0 border-transparent opacity-0'}`} onMouseEnter={clearHoverTimer}>
            {selected && <div className="w-[250px] p-3"><div className="rounded-xl border border-[#e5e3f1] bg-white p-3 shadow-[0_8px_24px_-18px_#38306a77]">
              <div className="mx-auto h-[104px] w-[76px]"><PaperFirstPage item={selected} /></div>
              <h3 className="mt-3 line-clamp-2 text-[12px] font-semibold leading-snug text-[#343750]" title={paperDisplayTitle(selected)}>{paperDisplayTitle(selected)}</h3>
              <div className="mt-2 flex items-center justify-between gap-2"><span className={`rounded-md px-1.5 py-0.5 text-[10px] ${stageMeta(resolveStage(selected)).badge}`}>{stageMeta(resolveStage(selected)).label}</span><span className="text-[10px] text-[#9295a7]">{(selected.size / 1024 / 1024).toFixed(1)} MB</span></div>
              {selectedTask?.progress?.message && <p className="mt-2 line-clamp-2 text-[10px] text-[#7d8297]">{selectedTask.progress.message}</p>}
              <div className="mt-3 flex gap-1.5"><button type="button" disabled={busyId === selected.upload_id || isStageBusy(resolveStage(selected))} onClick={() => void reparse(selected)} className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-[#d5d0f2] text-[10px] font-medium text-[#6256cd] hover:bg-[#f6f3ff] disabled:opacity-50"><RefreshCw size={11} />重新解析</button><button type="button" onClick={() => openItem(selected)} className="h-7 flex-1 rounded-lg bg-[#6254d7] px-1 text-[10px] font-medium text-white hover:bg-[#5144c5]">{category(selected) === 'done' ? '查看结果' : '查看任务'}</button></div>
            </div></div>}
          </aside>
        </div>
      </section>
    </div>
  </div>
}
