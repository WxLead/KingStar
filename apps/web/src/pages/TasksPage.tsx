import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  FileText,
  File,
  FileCode,
  FileImage,
  FileType,
  FileSpreadsheet,
  Presentation,
  Trash2,
  Loader2,
  LayoutList,
  ScanLine,
  Download,
  ChevronDown,
  Plus,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import TaskFilterBar, { type TaskFilter } from '@/features/tasks/TaskFilterBar'
import { useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import { downloadTextFile } from '@/features/reading/notesExportMarkdown'
import { appAlert, appConfirm } from '@/features/ui/app-modal'
import { useUploads } from '@/features/uploads/UploadsContext'
import {
  isStageBusy,
  resolveStage,
  stageMeta,
} from '@/features/uploads/pipelineStage'
import {
  exportTaskPdf,
  fetchArtifactText,
  formatBytes,
  formatUploadTime,
  getTask,
  paperDisplayTitle,
  type UploadItem,
} from '@/services/api'

function fileIconMeta(filename: string): { icon: React.ReactNode; bg: string } {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  switch (ext) {
    case 'pdf':
      return {
        icon: <FileText size={18} strokeWidth={2.1} className="text-[#e23f2b]" />,
        bg: 'bg-[#fef2f2]',
      }
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
    case 'bmp':
      return {
        icon: <FileImage size={18} strokeWidth={2.1} className="text-[#22a06b]" />,
        bg: 'bg-[#ecfdf5]',
      }
    case 'ppt':
    case 'pptx':
      return {
        icon: <Presentation size={18} strokeWidth={2.1} className="text-[#e8801a]" />,
        bg: 'bg-[#fff7ed]',
      }
    case 'doc':
    case 'docx':
      return {
        icon: <FileType size={18} strokeWidth={2.1} className="text-[#2b6cd4]" />,
        bg: 'bg-[#eff6ff]',
      }
    case 'xls':
    case 'xlsx':
    case 'csv':
      return {
        icon: <FileSpreadsheet size={18} strokeWidth={2.1} className="text-[#059669]" />,
        bg: 'bg-[#ecfdf5]',
      }
    case 'md':
    case 'markdown':
      return {
        icon: <FileCode size={18} strokeWidth={2.1} className="text-[#7c3aed]" />,
        bg: 'bg-[#f5f3ff]',
      }
    case 'txt':
      return {
        icon: <FileText size={18} strokeWidth={2.1} className="text-[#6b7280]" />,
        bg: 'bg-[#f3f4f6]',
      }
    default:
      return {
        icon: <File size={18} strokeWidth={2.1} className="text-[#6a70a0]" />,
        bg: 'bg-[#f0f1f8]',
      }
  }
}

function ActionBtn({
  label,
  title,
  onClick,
  disabled,
  tone = 'indigo',
  children,
}: {
  label: string
  title?: string
  onClick: () => void
  disabled?: boolean
  tone?: 'indigo' | 'danger' | 'muted'
  children: React.ReactNode
}) {
  const tones = {
    indigo: 'text-[#4f46e5] hover:bg-[#eef0fb]',
    danger: 'text-[#dc2626] hover:bg-[#fef2f2]',
    muted: 'text-[#6a70a0] hover:bg-[#f3f4fb]',
  }
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]}`}
    >
      {children}
      <span>{label}</span>
    </button>
  )
}

function MetaChip({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex max-w-[14rem] truncate rounded-md bg-[#eef0fb] px-1.5 py-0.5 text-[11px] font-semibold text-[#4f46e5]"
    >
      {children}
    </span>
  )
}

function TaskRow({ item }: { item: UploadItem }) {
  const { openPath } = useWorkbench()
  const { busyId, remove } = useUploads()
  const stage = resolveStage(item)
  const status = stageMeta(stage)
  const fileMeta = fileIconMeta(item.filename)
  const rowBusy = busyId === item.upload_id
  const pipelineBusy = isStageBusy(stage)
  const busy = rowBusy || pipelineBusy
  const [exporting, setExporting] = useState(false)
  const [taskError, setTaskError] = useState<string | null>(null)

  useEffect(() => {
    if (stage !== 'failed' || !item.last_task_id) {
      setTaskError(null)
      return
    }
    let cancelled = false
    void getTask(item.last_task_id)
      .then((t) => {
        if (!cancelled) setTaskError(t.error || null)
      })
      .catch(() => {
        if (!cancelled) setTaskError(null)
      })
    return () => {
      cancelled = true
    }
  }, [stage, item.last_task_id])

  const openWorkspace = () => {
    openPath(`/parse/${encodeURIComponent(item.upload_id)}`)
  }

  const canExportMd =
    Boolean(item.last_task_id) &&
    (stage === 'parsed' || stage === 'completed' || stage === 'failed' || stage === 'translating')
  const canExportZh = canExportMd && Boolean(item.has_zh)

  const displayTitle = paperDisplayTitle(item)
  const baseName = (item.filename || 'document').replace(/\.[^.]+$/, '') || 'document'
  const venue = item.venue?.trim() || ''
  const year = item.year != null && Number.isFinite(item.year) ? String(item.year) : ''

  const onDelete = async () => {
    const ok = await appConfirm({
      title: '删除任务',
      description: `删除「${displayTitle}」及其解析结果？`,
      confirmLabel: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await remove(item.upload_id)
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : '删除失败')
    }
  }

  const onExportMd = async (source: 'en' | 'zh') => {
    const taskId = item.last_task_id
    if (!taskId) return
    setExporting(true)
    try {
      const text = await fetchArtifactText(taskId, source === 'zh' ? 'zh_markdown' : 'markdown')
      if (!text.trim()) throw new Error(source === 'zh' ? '暂无译文 Markdown' : '暂无原文 Markdown')
      downloadTextFile(`${baseName}${source === 'zh' ? '_zh' : ''}.md`, text)
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : 'Markdown 导出失败')
    } finally {
      setExporting(false)
    }
  }

  const onExportPdf = async (source: 'en' | 'zh') => {
    const taskId = item.last_task_id
    if (!taskId) return
    setExporting(true)
    try {
      await exportTaskPdf(taskId, source, `${baseName}${source === 'zh' ? '_zh' : ''}.pdf`)
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : 'PDF 导出失败')
    } finally {
      setExporting(false)
    }
  }

  return (
    <li
      role="button"
      tabIndex={0}
      onClick={openWorkspace}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          openWorkspace()
        }
      }}
      className="ks-task-row group mb-1 grid min-h-12 cursor-pointer items-center gap-2 rounded border border-transparent bg-white px-2 py-2 hover:border-[#e3e6ef] hover:bg-[#f8f9fc]"
    >
      <span className={`flex h-7 w-7 items-center justify-center rounded ${fileMeta.bg}`}>
        {fileMeta.icon}
      </span>

      <div className="min-w-0">
        <p className="truncate text-[12px] font-semibold text-ink" title={displayTitle}>
          {displayTitle}
        </p>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
          {venue ? <MetaChip title={venue}>{venue}</MetaChip> : null}
          {year ? <MetaChip>{year}</MetaChip> : null}
          <span className="truncate text-[10px] text-[#858993]">
            {formatBytes(item.size)}
            {item.created_at ? ` · ${formatUploadTime(item.created_at)}` : ''}
          </span>
        </div>
        {stage === 'failed' && taskError ? (
          <p className="mt-1 truncate text-[11px] text-[#b45309]" title={taskError}>
            {taskError}
          </p>
        ) : null}
      </div>

      <div
        className="ks-task-actions flex shrink-0 flex-wrap items-center gap-1"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <span
          className={`inline-flex h-6 items-center justify-center whitespace-nowrap rounded-md px-2 text-[11px] font-semibold ${status.badge}`}
        >
          {status.label}
        </span>

        <ActionBtn label="解析" title="打开版面解析" onClick={openWorkspace}>
          <ScanLine size={13} />
        </ActionBtn>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={!canExportMd || exporting || busy}
              title={canExportMd ? undefined : '请先完成版面分析'}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#4f46e5] transition hover:bg-[#e8e6fb] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              <span>{exporting ? '导出中' : '导出'}</span>
              <ChevronDown size={12} className="opacity-70" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[11rem]" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem
              className="gap-2 text-[13px]"
              disabled={exporting}
              onSelect={() => void onExportMd('en')}
            >
              <FileText size={14} className="text-[#4f46e5]" />
              Markdown · 原文
            </DropdownMenuItem>
            <DropdownMenuItem
              className="gap-2 text-[13px]"
              disabled={exporting || !canExportZh}
              onSelect={() => void onExportMd('zh')}
            >
              <FileText size={14} className="text-[#7c3aed]" />
              Markdown · 译文
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2 text-[13px]"
              disabled={exporting}
              onSelect={() => void onExportPdf('en')}
            >
              <Download size={14} className="text-[#e23f2b]" />
              PDF · 原文
            </DropdownMenuItem>
            <DropdownMenuItem
              className="gap-2 text-[13px]"
              disabled={exporting || !canExportZh}
              onSelect={() => void onExportPdf('zh')}
            >
              <Download size={14} className="text-[#ea580c]" />
              PDF · 译文
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          type="button"
          title="删除文件"
          disabled={busy}
          onClick={() => void onDelete()}
          className="inline-flex h-7 w-7 items-center justify-center rounded text-[#b94a3a] transition hover:bg-[#feeceb] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </li>
  )
}

function isReadyStage(item: UploadItem): boolean {
  const s = resolveStage(item)
  return s === 'completed' || s === 'parsed'
}

export default function TasksPage() {
  const { openImport } = useImportLiterature()
  const { items, loading, error } = useUploads()
  const [filter, setFilter] = useState<TaskFilter>('all')

  const busyItems = items.filter((i) => isStageBusy(resolveStage(i)))
  const readyItems = items.filter(isReadyStage)
  const visible =
    filter === 'busy' ? busyItems : filter === 'ready' ? readyItems : items

  return (
    <div className="relative z-10 flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-[#e3e6ef] bg-[#f8f9fc] px-2 py-1">
        <TaskFilterBar filter={filter} onChange={setFilter} counts={{ all: items.length, busy: busyItems.length, ready: readyItems.length }} />
        <button type="button" onClick={() => openImport()} className="inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] text-[#514bc2] hover:bg-[#eae8fb]"><Plus size={14} />导入文献</button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && <p className="px-2 text-[15px] text-[#9aa0b8]">加载中…</p>}
        {error && (
          <p className="px-2 text-[15px] text-[#b45309]">
            {error.includes('Failed') || error.includes('fetch')
              ? '无法连接 BFF，请先启动 services/api'
              : error}
          </p>
        )}
        {!loading && !error && items.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center"
          >
            <motion.div
              animate={{ y: [0, -5, 0] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
              className="flex h-10 w-10 items-center justify-center rounded-md border border-[#d8dae0] bg-[#f7f7f8]"
            >
              <LayoutList size={19} className="text-[#4f46e5]" />
            </motion.div>
            <p className="mt-3 text-[13px] font-semibold text-ink">还没有任务</p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#858993]">
              上传文档后，解析与翻译进度都会汇总在这里。
            </p>
            <button
              type="button"
              onClick={() => openImport()}
              className="mt-4 h-8 rounded bg-[#4f46e5] px-3 text-[11px] font-semibold text-white transition hover:bg-[#4338ca]"
            >
              导入文献
            </button>
          </motion.div>
        )}
        {!loading && items.length > 0 && visible.length === 0 && (
          <p className="px-2 py-10 text-center text-[14px] text-[#9aa0b8]">
            {filter === 'busy' ? '暂无进行中的任务' : filter === 'ready' ? '暂无已就绪任务' : '暂无任务'}
          </p>
        )}
        {!loading && visible.length > 0 && (
          <motion.ul
            initial="hidden"
            animate="show"
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: 0.04 } },
            }}
            className="p-2"
          >
            {visible.map((f) => (
              <motion.div
                key={f.upload_id}
                variants={{
                  hidden: { opacity: 0, y: 8 },
                  show: { opacity: 1, y: 0 },
                }}
              >
                <TaskRow item={f} />
              </motion.div>
            ))}
          </motion.ul>
        )}
      </div>
      </div>
    </div>
  )
}
