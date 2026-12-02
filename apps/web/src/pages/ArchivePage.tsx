import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Archive, Check, FileText, ListChecks, MessageCircle, NotebookPen, RotateCcw, Search, Trash2 } from 'lucide-react'
import { getArchiveScope, subscribeArchiveScope, type ArchiveScope } from '@/features/layout/archiveScope'
import { useUploads } from '@/features/uploads/UploadsContext'
import { appConfirm } from '@/features/ui/app-modal'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import { listArchivedAgentSessions, listArchivedLibraryItems, purgeArchivedItems, restoreAgentSession, restoreLibraryItem, type AgentSessionSummary, type ArchivedLibraryItem } from '@/services/api'

type ArchiveEntry = { key: string; kind: Exclude<ArchiveScope, 'all'>; title: string; archivedAt: string; item: ArchivedLibraryItem | AgentSessionSummary }

const names = { all: '全部归档', paper: '论文', note: '笔记', session: '会话' }
const icons = { paper: FileText, note: NotebookPen, session: MessageCircle }
const typeBadge = {
  paper: 'bg-[#edf4ff] text-[#3269b5]',
  note: 'bg-[#fff4e8] text-[#a76620]',
  session: 'bg-[#f0edfc] text-[#6254c8]',
}
const checkboxClass = 'size-4 appearance-none rounded-[5px] border border-[#b8bdce] bg-white shadow-[0_1px_2px_#30304b12] transition-colors hover:border-[#8477df] checked:border-[#6254d5] checked:bg-[#6254d5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#625be0] disabled:opacity-50'

export default function ArchivePage() {
  const [scope, setScope] = useState<ArchiveScope>(getArchiveScope)
  const [query, setQuery] = useState('')
  const [libraryItems, setLibraryItems] = useState<ArchivedLibraryItem[]>([])
  const [sessions, setSessions] = useState<AgentSessionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [restoring, setRestoring] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [batchMode, setBatchMode] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { refresh } = useUploads()
  const { renameNote, refreshSessions } = useWorkbench()

  const load = useCallback(async () => {
    try {
      const [library, agents] = await Promise.all([listArchivedLibraryItems(), listArchivedAgentSessions(1000)])
      setLibraryItems(library.items)
      setSessions(agents.items)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '归档记录加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => subscribeArchiveScope(setScope), [])
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0)
    window.addEventListener('kingstar:archive-change', load)
    return () => { window.clearTimeout(timer); window.removeEventListener('kingstar:archive-change', load) }
  }, [load])

  const entries: ArchiveEntry[] = [
    ...libraryItems.map((item) => ({ key: `${item.kind}:${item.item_id}`, kind: item.kind, title: item.title, archivedAt: item.archived_at, item })),
    ...sessions.map((session) => ({ key: `session:${session.session_id}`, kind: 'session' as const, title: session.title?.trim() || '研究助手', archivedAt: session.updated_at || '', item: session })),
  ].sort((a, b) => b.archivedAt.localeCompare(a.archivedAt))
  const keyword = query.trim().toLocaleLowerCase()
  const visible = entries.filter((entry) => (scope === 'all' || entry.kind === scope) && entry.title.toLocaleLowerCase().includes(keyword))
  const selectedEntries = entries.filter((entry) => selected.has(entry.key))
  const allVisibleSelected = visible.length > 0 && visible.every((entry) => selected.has(entry.key))

  function toggleSelected(key: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleAllVisible() {
    setSelected((current) => {
      const next = new Set(current)
      for (const entry of visible) {
        if (allVisibleSelected) next.delete(entry.key)
        else next.add(entry.key)
      }
      return next
    })
  }

  function toggleBatchMode() {
    if (batchMode) setSelected(new Set())
    setBatchMode(!batchMode)
  }

  async function deleteSelected() {
    if (!selectedEntries.length) return
    const target = selectedEntries
    const paperCount = target.filter((entry) => entry.kind === 'paper').length
    const detail = paperCount ? `其中 ${paperCount} 篇论文的原文件、解析结果及绑定笔记也会一并删除。` : ''
    const confirmed = await appConfirm({
      title: `永久删除 ${target.length} 项归档内容？`,
      description: `删除后不可恢复。${detail}`,
      confirmLabel: '永久删除',
      danger: true,
    })
    if (!confirmed) return
    setDeleting(true)
    setError('')
    try {
      const result = await purgeArchivedItems(target.map((entry) => ({ kind: entry.kind, item_id: entry.kind === 'session' ? (entry.item as AgentSessionSummary).session_id : (entry.item as ArchivedLibraryItem).item_id })))
      const removed = new Set(result.deleted.map((item) => `${item.kind}:${item.item_id}`))
      setSelected((current) => new Set([...current].filter((key) => !removed.has(key))))
      await Promise.all([load(), refresh(), refreshSessions()])
      if (result.failed.length) setError(`${result.failed.length} 项删除失败，请重试。${result.failed[0].error}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败，请重试')
    } finally {
      setDeleting(false)
    }
  }

  async function restore(entry: ArchiveEntry) {
    setRestoring(entry.key)
    try {
      if (entry.kind === 'session') {
        const session = entry.item as AgentSessionSummary
        await restoreAgentSession(session.session_id)
        await refreshSessions()
      } else {
        const item = entry.item as ArchivedLibraryItem
        await restoreLibraryItem(item.kind, item.item_id)
        await refresh()
        if (item.kind === 'note') {
          const scratch = item.item_id.startsWith('scratch:')
          const id = scratch ? item.item_id.slice(8) : item.item_id
          renameNote(`${scratch ? 'note' : 'paper-note'}:${id}`, item.title)
        }
      }
      toast.success(`${names[entry.kind]}已恢复`, { description: entry.title })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '恢复失败，请重试')
    } finally {
      setRestoring(null)
    }
  }

  return <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-white px-3 pb-3 pt-2 [container-type:inline-size]">
    <header className="flex min-h-11 shrink-0 items-center gap-2 px-1">
      <div className="flex min-w-0 flex-1 items-center gap-2"><Archive size={19} className="text-[#6156ce]" /><h1 className="truncate text-[15px] font-semibold text-[#272a40]">{names[scope]}</h1><span className="shrink-0 text-[11px] text-[#858ba1]">共 {visible.length} 项</span></div>
      <button type="button" aria-pressed={batchMode} disabled={deleting} onClick={toggleBatchMode} className="inline-flex h-8 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#6254dd] text-[11px] font-semibold text-white shadow-[0_5px_12px_-7px_#5748cc] transition-colors hover:bg-[#5142c6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#625be0] disabled:opacity-40"><ListChecks size={14} />{batchMode ? '完成' : '批量操作'}</button>
    </header>
    <div className="flex min-h-11 shrink-0 items-center gap-2 pb-2 pt-1 text-[11px] text-[#858ba0]">
      <label className="relative w-[min(360px,65%)] min-w-0 shrink"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7e849e]" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索归档记录" aria-label="搜索归档记录" className="h-8 w-full rounded-lg bg-[#f3f4f8] pl-9 pr-3 text-[11px] text-[#30344b] outline-none placeholder:text-[#858ba1] focus:bg-white focus:ring-2 focus:ring-[#d8d2fa]" /></label>
      <span className="min-w-0 flex-1 truncate text-right">{batchMode ? `已选 ${selectedEntries.length} 项` : ''}</span>
      <div className={`flex shrink-0 items-center justify-end gap-1 transition-opacity duration-150 ${batchMode ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!batchMode}>
        <label className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[#625a86] hover:bg-[#f3f1fb]"><span className="relative grid size-4 place-items-center"><input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} disabled={!batchMode || deleting || !visible.length} aria-label="选择当前列表全部归档记录" className={checkboxClass} />{allVisibleSelected && <Check size={12} strokeWidth={2.5} aria-hidden="true" className="pointer-events-none absolute text-white" />}</span>全选</label>
        {selectedEntries.length > 0 && <button type="button" onClick={() => setSelected(new Set())} className="rounded-md px-1.5 py-1 text-[#625a86] hover:bg-[#f3f1fb] hover:text-[#5143bb]">清空</button>}
        <button type="button" disabled={!selectedEntries.length || deleting || Boolean(restoring)} onClick={() => void deleteSelected()} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 font-medium text-[#b23b39] hover:bg-[#fff0ee] disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={13} />{deleting ? '删除中' : '删除'}</button>
      </div>
    </div>
    {error && <div role="alert" className="mx-1 mb-2 rounded-lg bg-[#fff2f0] px-3 py-2 text-[11px] text-[#a63e35]">{error}</div>}
    <div className="min-h-0 flex-1 overflow-y-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {loading ? <p className="py-12 text-center text-[11px] text-[#858ba0]">正在加载归档记录…</p> : visible.length === 0 ? <div className="grid min-h-64 place-content-center gap-2 text-center text-[#9298aa]"><Archive size={26} className="mx-auto" /><p className="text-[12px]">{keyword ? '没有匹配的归档记录' : `暂无归档${scope === 'all' ? '内容' : names[scope]}`}</p></div> : <div className="overflow-hidden rounded-xl border border-[#e7e8f0]">
        <div className="grid h-8 grid-cols-[minmax(0,1fr)_64px_56px] items-center gap-2.5 border-b border-[#eaebf3] bg-[#fafbfe] px-3 text-[10px] font-medium text-[#737991]"><span>标题</span><span>类型</span><span aria-hidden="true" /></div>
        {visible.map((entry) => {
          const Icon = icons[entry.kind]
          return <div key={entry.key} onClick={(event) => { if (!batchMode || deleting || restoring === entry.key || (event.target as Element).closest('button, input')) return; toggleSelected(entry.key) }} className={`grid min-h-11 grid-cols-[minmax(0,1fr)_64px_56px] items-center gap-2.5 border-b border-[#eff0f5] px-3 transition-colors last:border-b-0 ${selected.has(entry.key) && batchMode ? 'bg-[#f0edfc]' : 'hover:bg-[#f8f7fd]'} ${batchMode ? 'cursor-pointer' : ''}`}>
            <div className="flex min-w-0 items-center gap-2.5"><span className="relative grid size-5 shrink-0 place-items-center">
              <Icon size={16} aria-hidden="true" className={`absolute text-[#6254ce] transition-[opacity,transform] duration-150 ${batchMode ? 'scale-75 opacity-0' : 'scale-100 opacity-100'}`} />
              <input type="checkbox" checked={selected.has(entry.key)} onChange={() => toggleSelected(entry.key)} disabled={!batchMode || deleting || restoring === entry.key} aria-label={`选择${entry.title}`} tabIndex={batchMode ? 0 : -1} className={`absolute ${checkboxClass} transition-[opacity,transform,background-color,border-color] duration-150 ${batchMode ? 'scale-100 opacity-100' : 'pointer-events-none scale-75 opacity-0'}`} />
              {selected.has(entry.key) && <Check size={12} strokeWidth={2.5} aria-hidden="true" className={`pointer-events-none absolute text-white transition-opacity duration-150 ${batchMode ? 'opacity-100' : 'opacity-0'}`} />}
            </span>
            <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium text-[#353950]" title={entry.title}>{entry.title}</p><p className="text-[10px] text-[#969bae]">{entry.archivedAt ? new Date(entry.archivedAt).toLocaleDateString('zh-CN') : '归档记录'}</p></div></div>
            <span className={`w-fit whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${typeBadge[entry.kind]}`}>{names[entry.kind]}</span>
            <button type="button" disabled={restoring === entry.key || deleting} onClick={() => void restore(entry)} className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-[#f0edfc] px-2 text-[11px] font-semibold text-[#6254ce] transition-colors hover:bg-[#e6e0fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#625be0] disabled:opacity-40"><RotateCcw size={13} />恢复</button>
          </div>
        })}
      </div>}
    </div>
  </main>
}
