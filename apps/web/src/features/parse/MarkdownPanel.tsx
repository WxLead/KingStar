import { useCallback, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeRaw from 'rehype-raw'
import rehypeKatex from 'rehype-katex'
import { ArrowLeft, BookOpen, Check, ChevronDown, Copy, Download, FileText, Languages, Loader2 } from 'lucide-react'
import 'katex/dist/katex.min.css'
import type { LinkSegment } from '@/features/parse/linkSegments'
import { rewriteMarkdownImageSrc } from '@/features/parse/markdownImages'
import { prepareMarkdown } from '@/features/parse/markdownMath'
import BusyOverlay from '@/features/parse/BusyOverlay'
import { exportTaskPdf } from '@/services/api'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type MdLangView = 'en' | 'zh'

function MarkdownBody({
  source,
  taskId,
}: {
  source: string
  taskId?: string | null
}) {
  const prepared = useMemo(() => prepareMarkdown(source), [source])
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[
        rehypeRaw,
        [rehypeKatex, { throwOnError: false, strict: 'ignore' }],
      ]}
      components={{
        img: ({ src, alt, ...props }) => (
          <img
            {...props}
            src={rewriteMarkdownImageSrc(typeof src === 'string' ? src : undefined, taskId)}
            alt={alt ?? ''}
            loading="lazy"
            className="my-2 max-w-full rounded-lg bg-[#f6f7fc]"
          />
        ),
        table: ({ children, ...props }) => (
          <div className="md-table-wrap">
            <table {...props}>{children}</table>
          </div>
        ),
      }}
    >
      {prepared}
    </ReactMarkdown>
  )
}

function ToolBtn({
  label,
  title,
  onClick,
  disabled,
  children,
}: {
  label: string
  title?: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded text-[#4f46e5] transition hover:bg-[#e8e6fb] disabled:cursor-default disabled:opacity-50"
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  )
}

export default function MarkdownPanel({
  markdown,
  zhMarkdown,
  segments,
  taskId,
  filename,
  onReconfigure,
  hoverId,
  onHoverSegment,
  onTranslate,
  translating,
  linkingZh,
  translateProgress,
  mdView,
  onMdViewChange,
  message,
}: {
  markdown: string
  zhMarkdown?: string | null
  segments: LinkSegment[]
  taskId?: string | null
  filename?: string
  onReconfigure: () => void
  hoverId: string | null
  onHoverSegment: (id: string | null) => void
  onTranslate?: () => void | Promise<void>
  translating?: boolean
  /** Backfilling content_list_zh for hover links */
  linkingZh?: boolean
  translateProgress?: { ratio?: number; message?: string } | null
  mdView: MdLangView
  onMdViewChange: (view: MdLangView) => void
  message?: string | null
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [exportMsg, setExportMsg] = useState<string | null>(null)
  const hasZh = Boolean(zhMarkdown?.trim())
  const showingZh = mdView === 'zh' && hasZh
  const activeMarkdown = showingZh ? zhMarkdown! : markdown
  const empty = useMemo(
    () => !activeMarkdown.trim() && segments.length === 0,
    [activeMarkdown, segments.length],
  )
  const useSegments = segments.length > 0

  const baseName = useMemo(() => {
    const base = (filename || 'document').replace(/\.[^.]+$/, '')
    return base || 'document'
  }, [filename])

  const exportMdName = `${baseName}${showingZh ? '_zh' : ''}.md`
  const exportPdfName = `${baseName}${showingZh ? '_zh' : ''}.pdf`

  const copySource = useCallback(async () => {
    if (!activeMarkdown.trim()) return
    try {
      await navigator.clipboard.writeText(activeMarkdown)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = activeMarkdown
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    }
  }, [activeMarkdown])

  const exportMd = useCallback(() => {
    if (!activeMarkdown.trim()) return
    const blob = new Blob([activeMarkdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = exportMdName
    a.click()
    URL.revokeObjectURL(url)
  }, [activeMarkdown, exportMdName])

  const exportPdf = useCallback(async () => {
    if (!taskId) {
      setExportMsg('缺少任务 ID，无法导出 PDF')
      return
    }
    if (showingZh && !hasZh) {
      setExportMsg('请先完成翻译再导出译文 PDF')
      return
    }
    setExportingPdf(true)
    setExportMsg(null)
    try {
      await exportTaskPdf(taskId, showingZh ? 'zh' : 'en', exportPdfName)
    } catch (e) {
      setExportMsg(e instanceof Error ? e.message : 'PDF 导出失败')
    } finally {
      setExportingPdf(false)
    }
  }, [taskId, showingZh, hasZh, exportPdfName])

  const busy = Boolean(translating || exportingPdf || linkingZh)
  const nextLanguageLabel = showingZh ? '切换到原文' : '切换到译文'
  const statusMessage = exportMsg || (!translating && !linkingZh ? message : null)

  return (
    <section aria-label="解析结果" className="ks-parse-result relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div role="group" aria-label="解析操作" className="ks-parse-result-bar flex h-10 shrink-0 items-center gap-2 bg-[#fafafd] px-2">
        <button
          type="button"
          title="重新配置"
          aria-label="重新配置"
          onClick={onReconfigure}
          className="ks-parse-reconfigure inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold text-[#4f46e5] hover:bg-[#e8e6fb]"
        >
          <ArrowLeft aria-hidden="true" size={14} />
          <span>重新配置</span>
        </button>
        {hasZh ? (
          <>
            <div className="ks-parse-languages inline-flex shrink-0 items-center gap-px rounded-md bg-[#efedf6] p-0.5">
              <button type="button" aria-pressed={!showingZh} onClick={() => onMdViewChange('en')} disabled={busy} className="h-6 whitespace-nowrap rounded px-1.5 text-[11px] text-[#68657c] aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-[#4f46e5]">原文</button>
              <button type="button" aria-pressed={showingZh} onClick={() => onMdViewChange('zh')} disabled={busy} className="h-6 whitespace-nowrap rounded px-1.5 text-[11px] text-[#68657c] aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-[#4f46e5]">译文</button>
            </div>
            <button type="button" title={nextLanguageLabel} aria-label={nextLanguageLabel} disabled={busy} onClick={() => onMdViewChange(showingZh ? 'en' : 'zh')} className="ks-parse-language-switch hidden h-7 w-7 shrink-0 place-items-center rounded text-[#4f46e5] hover:bg-[#e8e6fb] disabled:opacity-50">
              <BookOpen size={14} />
            </button>
          </>
        ) : null}
        <div className="ks-parse-result-actions ml-auto flex shrink-0 items-center justify-end gap-0.5">
          <ToolBtn
            label={copied ? '已复制' : '复制'}
            onClick={() => void copySource()}
            disabled={empty || busy}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </ToolBtn>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={empty || busy}
                title={exportingPdf ? '导出中' : '导出'}
                aria-label={exportingPdf ? '导出中' : '导出'}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-[#4f46e5] transition hover:bg-[#e8e6fb] disabled:cursor-default disabled:opacity-50"
              >
                {exportingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <ChevronDown size={9} className="-ml-1 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[10.5rem]">
              <DropdownMenuItem
                className="gap-2 text-[13px]"
                onSelect={() => exportMd()}
                disabled={empty || busy || !activeMarkdown.trim()}
              >
                <FileText size={14} className="text-[#4f46e5]" />
                导出为 Markdown
              </DropdownMenuItem>
              <DropdownMenuItem
                className="gap-2 text-[13px]"
                onSelect={() => void exportPdf()}
                disabled={empty || busy || !taskId}
              >
                <Download size={14} className="text-[#e23f2b]" />
                导出为 PDF
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <ToolBtn
            label={translating ? '翻译中' : '翻译'}
            onClick={() => void onTranslate?.()}
            disabled={!onTranslate || busy || (!markdown.trim() && segments.length === 0)}
          >
            {translating ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />}
          </ToolBtn>
        </div>
      </div>

      {/* Overlay lives OUTSIDE the scroller so it stays pinned while MD scrolls */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className={`scrollbar-hidden h-full overflow-y-auto px-3 pb-4 pt-3 ${
            busy ? 'overflow-hidden' : ''
          }`}
        >
          {empty && !busy ? (
            <p className="py-10 text-center text-[14px] text-[#9aa0b8]">暂无 Markdown</p>
          ) : useSegments ? (
            <div className="ks-parse-result-document space-y-1 bg-white p-3 text-[13px] leading-relaxed text-ink">
              {segments.map((seg) => {
                const active = hoverId === seg.id
                return (
                  <div
                    key={seg.id}
                    data-seg-id={seg.id}
                    onMouseEnter={() => onHoverSegment(seg.id)}
                    onMouseLeave={() => onHoverSegment(null)}
                    className={`md-seg relative rounded-lg px-2 py-1.5 transition-colors ${
                      active ? 'md-seg-hot' : ''
                    }`}
                    style={
                      {
                        ['--seg-color' as string]: seg.color,
                      } as React.CSSProperties
                    }
                  >
                    <article className="md-render">
                      <MarkdownBody source={seg.markdown} taskId={taskId} />
                    </article>
                  </div>
                )
              })}
            </div>
          ) : (
            !empty && (
              <article className="ks-parse-result-document md-render bg-white p-4 text-[13px] leading-relaxed text-ink">
                <MarkdownBody source={activeMarkdown} taskId={taskId} />
              </article>
            )
          )}
        </div>

        {translating && (
          <BusyOverlay
            kind="translate"
            progressRatio={translateProgress?.ratio}
            progressMessage={translateProgress?.message}
          />
        )}
        {linkingZh && !translating && <BusyOverlay kind="link" />}
        {exportingPdf && <BusyOverlay kind="export" />}
      </div>

      {statusMessage && <p role="status" className={`max-h-20 shrink-0 overflow-y-auto break-words bg-[#fafafd] px-3 py-1.5 text-[11px] ${exportMsg ? 'text-[#9b450a]' : 'text-[#615688]'}`}>{statusMessage}</p>}
    </section>
  )
}
