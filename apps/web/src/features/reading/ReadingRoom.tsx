import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bot, ChevronLeft, ChevronRight, Highlighter, NotebookPen, Search, Pencil, Quote, ZoomIn, ZoomOut } from 'lucide-react'
import { FilePreview } from '@/features/parse/ParseWorkspace'
import PaperMetaDialog from '@/features/library/PaperMetaDialog'
import type { AiQuotePayload } from '@/features/reading/aiQuoteBridge'
import AnnotationSelectionToolbar, {
  AnnotationsListPanel,
} from '@/features/reading/AnnotationChrome'
import {
  applyAnnotationMarks,
  clearAnnotationMarks,
  clearDraftSelection,
  pinSelectionAsDraft,
  scrollToAnnotation,
  type SelectionQuote,
} from '@/features/reading/annotationDom'
import { fetchAnnotations, saveAnnotations } from '@/features/reading/annotationsStorage'
import {
  newAnnotationId,
  type Annotation,
  type AnnotationSource,
} from '@/features/reading/annotationsTypes'
import DocFindBar from '@/features/reading/DocFindBar'
import { getShortcuts, matchesShortcut } from '@/features/settings/keyboardShortcuts'
import ReadingMarkdown from '@/features/reading/ReadingMarkdown'
import { desktopIconButton } from '@/features/layout/desktopChrome'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import { AiPane } from '@/features/reading/ReadingSidePanel'
import { useUploads } from '@/features/uploads/UploadsContext'
import { appPrompt } from '@/features/ui/app-modal'
import {
  fetchArtifactText,
  type UploadItem,
} from '@/services/api'

export type ReadingView = 'original' | 'md' | 'zh'

type ReadingTool = 'annotations' | 'ai'

function TabBtn({
  active,
  disabled,
  onClick,
  children,
  title,
}: {
  active: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-[35px] items-center justify-center px-3 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? 'text-[#4f46e5]' : 'text-[#6a70a0] hover:text-ink'
      }`}
    >
      {children}
      <span
        aria-hidden
        className={`ks-reading-tab-indicator absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#4f46e5] ${
          active ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </button>
  )
}

export default function ReadingRoom({ item, focused }: { item: UploadItem; focused: boolean }) {
  const { openBeside } = useWorkbench()
  const { refresh } = useUploads()
  const taskId = item.last_task_id

  const [view, setView] = useState<ReadingView>('original')
  const [visitedTextViews, setVisitedTextViews] = useState<Exclude<ReadingView, 'original'>[]>([])
  if (view !== 'original' && !visitedTextViews.includes(view)) setVisitedTextViews([...visitedTextViews, view])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [markdown, setMarkdown] = useState('')
  const [zhMarkdown, setZhMarkdown] = useState<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [metaOpen, setMetaOpen] = useState(false)
  const [tool, setTool] = useState<ReadingTool | null>(null)
  const [aiVisited, setAiVisited] = useState(false)
  const [incomingQuote, setIncomingQuote] = useState<AiQuotePayload | null>(null)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  const [zoom, setZoom] = useState(100)
  const updatePageCount = useCallback((count: number | null) => setPageCount(count ?? 0), [])
  const [annotations, setAnnotations] = useState<Annotation[]>([])
  const [activeAnnoId, setActiveAnnoId] = useState<string | null>(null)
  const pendingAnnoJump = useRef<{ id: string; source: AnnotationSource } | null>(null)
  const [selQuote, setSelQuote] = useState<SelectionQuote | null>(null)
  const noteSaveTimer = useRef<number | null>(null)
  const annotationsRef = useRef(annotations)
  annotationsRef.current = annotations

  const pdfScrollRef = useRef<HTMLDivElement>(null)
  const mdScrollRef = useRef<HTMLDivElement>(null)
  const zhScrollRef = useRef<HTMLDivElement>(null)
  const scrollRef = view === 'zh' ? zhScrollRef : mdScrollRef
  const goToPageRef = useRef<((page: number) => void) | null>(null)

  const hasMd = Boolean(markdown.trim())
  const hasZh = Boolean(zhMarkdown?.trim())
  const annoSource: AnnotationSource | null =
    view === 'zh' ? 'zh' : view === 'md' ? 'md' : null
  const visibleAnnos = useMemo(
    () =>
      annotations
        .filter((a) => a.source === 'md' || a.source === 'zh')
        .sort((a, b) => b.createdAt - a.createdAt),
    [annotations],
  )
  const annoMarkKey = useMemo(
    () =>
      annotations
        .map((a) => `${a.id}\0${a.source}\0${a.quote}\0${a.color}`)
        .join('\n'),
    [annotations],
  )

  const persistAnnos = useCallback(
    async (items: Annotation[]) => {
      await saveAnnotations(item.upload_id, items)
    },
    [item.upload_id],
  )

  const updateAnnos = useCallback(
    (next: Annotation[] | ((prev: Annotation[]) => Annotation[])) => {
      setAnnotations((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next
        void persistAnnos(resolved)
        return resolved
      })
    },
    [persistAnnos],
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const doc = await fetchAnnotations(item.upload_id)
      if (!cancelled) setAnnotations(doc.items)
    })()
    return () => {
      cancelled = true
    }
  }, [item.upload_id])

  // Re-apply annotation marks when MD/ZH content or list changes (skip while find is open)
  useLayoutEffect(() => {
    const root = scrollRef.current
    const article = root?.querySelector<HTMLElement>('.md-render')
    if (!annoSource) return
    if (!article) return
    if (findOpen) {
      clearAnnotationMarks(article)
      return
    }
    applyAnnotationMarks(article, annotationsRef.current, annoSource)
    const jump = pendingAnnoJump.current
    if (jump?.source === annoSource) {
      pendingAnnoJump.current = null
      scrollToAnnotation(article, jump.id)
    }
  }, [annoMarkKey, annoSource, markdown, zhMarkdown, findOpen, scrollRef])

  // Selection toolbar for MD/ZH — take over native selection to hide browser chrome
  useEffect(() => {
    const scrollElement = scrollRef.current
    if (!focused || (view !== 'md' && view !== 'zh')) {
      setSelQuote(null)
      const article = scrollElement?.querySelector('.md-render') as HTMLElement | null
      if (article) clearDraftSelection(article)
      return
    }

    const isEditableTarget = (t: EventTarget | null) => {
      if (!(t instanceof Node)) return false
      const el = t instanceof Element ? t : t.parentElement
      if (!el) return false
      return Boolean(
        el.closest(
          'textarea, input, select, button, [contenteditable="true"], .ProseMirror, [data-ai-slash-menu], [data-anno-toolbar]',
        ),
      )
    }

    /** Drop annotation draft UI. Avoid removeAllRanges when focus is in another pane —
     * that runs on pointerup AFTER the AI textarea focuses and clears its caret. */
    const dismissDraft = (opts?: { clearWindowSelection?: boolean }) => {
      const root = scrollRef.current
      const article = root?.querySelector('.md-render') as HTMLElement | null
      if (article) clearDraftSelection(article)
      setSelQuote(null)
      if (opts?.clearWindowSelection !== false) {
        window.getSelection()?.removeAllRanges()
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      const root = scrollRef.current
      if (!root) return
      const t = e.target
      if (!(t instanceof Node) || !root.contains(t)) {
        dismissDraft({ clearWindowSelection: false })
        return
      }
      const el = t instanceof Element ? t : t.parentElement
      // Clicks on our toolbar should not re-capture
      if (el?.closest('[data-anno-toolbar]')) return
      if (!el?.closest('.md-render')) {
        dismissDraft({ clearWindowSelection: !isEditableTarget(t) })
        return
      }

      const sel = window.getSelection()
      if (!sel || sel.isCollapsed) {
        dismissDraft({ clearWindowSelection: !isEditableTarget(t) })
        return
      }

      // Take over: suppress browser selection chrome (Edge mini menu, etc.)
      e.preventDefault()

      window.setTimeout(() => {
        const q = pinSelectionAsDraft(root)
        setSelQuote(q)
      }, 0)
    }

    const onContextMenu = (e: MouseEvent) => {
      const root = scrollRef.current
      if (!root) return
      const t = e.target
      if (!(t instanceof Node) || !root.contains(t)) return
      const el = t instanceof Element ? t : t.parentElement
      if (!el?.closest('.md-render')) return
      // Prefer our annotation flow over browser context menu while selecting
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed) {
        e.preventDefault()
        const q = pinSelectionAsDraft(root)
        setSelQuote(q)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissDraft({ clearWindowSelection: !isEditableTarget(e.target) })
      }
    }

    const onScroll = () => dismissDraft({ clearWindowSelection: false })

    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('contextmenu', onContextMenu)
    document.addEventListener('keydown', onKeyDown)
    scrollElement?.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('contextmenu', onContextMenu)
      document.removeEventListener('keydown', onKeyDown)
      scrollElement?.removeEventListener('scroll', onScroll)
    }
  }, [focused, view, scrollRef])

  const dismissSelectionUi = () => {
    const root = scrollRef.current
    const article = root?.querySelector('.md-render') as HTMLElement | null
    if (article) clearDraftSelection(article)
    setSelQuote(null)
    window.getSelection()?.removeAllRanges()
  }

  const switchView = (next: ReadingView) => {
    if (next === view) return
    dismissSelectionUi()
    setView(next)
  }

  const addAnnotation = (withNotePrompt: boolean) => {
    if (!selQuote || !annoSource) return
    const quote = selQuote
    const source = annoSource
    void (async () => {
      let note = ''
      if (withNotePrompt) {
        const typed = await appPrompt({
          title: '添加批注',
          description: '批注内容可留空，仅高亮原文。',
          placeholder: '写下你的想法…',
          confirmLabel: '添加',
          allowEmpty: true,
          multiline: true,
        })
        if (typed === null) return
        note = typed
      }
      const anno: Annotation = {
        id: newAnnotationId(),
        source,
        quote: quote.quote,
        prefix: quote.prefix,
        suffix: quote.suffix,
        note: note.trim(),
        color: 'yellow',
        createdAt: Date.now(),
      }
      // Drop draft before permanent marks are applied
      dismissSelectionUi()
      updateAnnos((prev) => [anno, ...prev])
      setActiveAnnoId(anno.id)
      setTool('annotations')
    })()
  }

  const jumpToAnno = (id: string) => {
    const target = annotations.find((a) => a.id === id)
    if (!target) return
    setActiveAnnoId(id)
    dismissSelectionUi()
    if (view !== target.source || findOpen) {
      pendingAnnoJump.current = { id, source: target.source }
      setFindOpen(false)
      setView(target.source)
      return
    }
    const article = scrollRef.current?.querySelector<HTMLElement>('.md-render')
    if (article) scrollToAnnotation(article, id)
  }

  const onChangeAnnoNote = (id: string, note: string) => {
    setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, note } : a)))
    if (noteSaveTimer.current) window.clearTimeout(noteSaveTimer.current)
    noteSaveTimer.current = window.setTimeout(() => {
      setAnnotations((prev) => {
        void persistAnnos(prev)
        return prev
      })
    }, 400)
  }

  useEffect(() => {
    if (!taskId) {
      setMarkdown('')
      setZhMarkdown(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    ;(async () => {
      try {
        const [nextMarkdown, nextTranslation] = await Promise.all([
          fetchArtifactText(taskId, 'markdown'),
          fetchArtifactText(taskId, 'zh_markdown').catch(() => null),
        ])
        if (cancelled) return
        setMarkdown(nextMarkdown)
        setZhMarkdown(nextTranslation)
        setView((previous) => {
          if (previous === 'zh' && !nextTranslation?.trim()) return 'original'
          if (previous === 'md' && !nextMarkdown.trim()) return 'original'
          return previous
        })
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : '加载阅读内容失败')
          setMarkdown('')
          setZhMarkdown(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [taskId, item.has_zh])

  const toggleTool = (next: ReadingTool) => {
    if (next === 'ai') setAiVisited(true)
    setTool((previous) => previous === next ? null : next)
  }

  const quoteToAi = useCallback((text: string) => {
    const quote = text.replace(/\s+/g, ' ').trim().slice(0, 6000)
    if (!quote || (view !== 'md' && view !== 'zh')) return
    setIncomingQuote({ text: quote, source: view })
    setAiVisited(true)
    setTool('ai')
  }, [view])

  useEffect(() => {
    if (!focused || (view !== 'md' && view !== 'zh')) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (matchesShortcut(event, getShortcuts().quoteToAi)) {
        const selection = window.getSelection()
        const anchor = selection?.anchorNode
        const rangeInPaper = anchor && scrollRef.current?.contains(anchor) && !selection?.isCollapsed
        const quote = rangeInPaper ? selection?.toString() : selQuote?.quote
        if (!quote?.trim()) return
        event.preventDefault()
        quoteToAi(quote)
      } else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setFindOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focused, view, quoteToAi, selQuote])

  useEffect(() => {
    if (view === 'original') setFindOpen(false)
  }, [view])

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white">
      <header className="ks-reading-pane-toolbar flex shrink-0 flex-nowrap items-center justify-between gap-x-2 px-2">
        <div role="tablist" aria-label="文献视图" className="inline-flex items-stretch">
          <TabBtn active={view === 'original'} onClick={() => switchView('original')}>原文</TabBtn>
          <TabBtn active={view === 'md'} disabled={!hasMd} onClick={() => switchView('md')}>Markdown</TabBtn>
          <TabBtn active={view === 'zh'} disabled={!hasZh} onClick={() => switchView('zh')}>译文</TabBtn>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {view === 'original' && pageCount > 0 && <>
            <button type="button" title="上一页" aria-label="上一页" disabled={page <= 1} onClick={() => goToPageRef.current?.(page - 1)} className={desktopIconButton}><ChevronLeft size={15} /></button>
            <span className="px-1 text-[11px] tabular-nums text-[#626779]">{page} / {pageCount}</span>
            <button type="button" title="下一页" aria-label="下一页" disabled={page >= pageCount} onClick={() => goToPageRef.current?.(page + 1)} className={desktopIconButton}><ChevronRight size={15} /></button>
            <button type="button" title="缩小" aria-label="缩小" disabled={zoom <= 60} onClick={() => setZoom((value) => value - 10)} className={desktopIconButton}><ZoomOut size={14} /></button>
            <span className="min-w-8 text-center text-[11px] tabular-nums text-[#626779]">{zoom}%</span>
            <button type="button" title="放大" aria-label="放大" disabled={zoom >= 180} onClick={() => setZoom((value) => value + 10)} className={desktopIconButton}><ZoomIn size={14} /></button>
          </>}
          {view !== 'original' && <>
            <button type="button" title="查找 (Ctrl+F)" aria-label="查找" onClick={() => setFindOpen(true)} className={desktopIconButton}><Search size={14} /></button>
            <button type="button" title="标注" aria-label="标注" aria-pressed={tool === 'annotations'} onClick={() => toggleTool('annotations')} className={desktopIconButton}><Highlighter size={14} /></button>
            {selQuote && <button type="button" title="把摘录发送到 AI 输入框" aria-label="摘录到 AI" onClick={() => quoteToAi(selQuote.quote)} className={desktopIconButton}><Quote size={14} /></button>}
          </>}
          <button type="button" title="并排打开论文笔记" aria-label="打开论文笔记" onClick={() => openBeside(`/note/paper/${encodeURIComponent(item.upload_id)}`)} className={desktopIconButton}><NotebookPen size={14} /></button>
          <button type="button" title="AI 解读" aria-label="AI 解读" aria-pressed={tool === 'ai'} onClick={() => toggleTool('ai')} className={desktopIconButton}><Bot size={15} /></button>
          <button type="button" title="文献信息" aria-label="文献信息" onClick={() => setMetaOpen(true)} className={desktopIconButton}><Pencil size={14} /></button>
        </div>
      </header>
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <section aria-label="论文正文" className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
      {(view === 'md' || view === 'zh') && (
        <DocFindBar
          text={view === 'zh' ? zhMarkdown || '' : markdown}
          open={findOpen && focused}
          onOpenChange={setFindOpen}
          scrollParentRef={scrollRef}
        />
      )}
      {selQuote && (view === 'md' || view === 'zh') ? (
        <AnnotationSelectionToolbar
          rect={selQuote.rect}
          onHighlight={() => addAnnotation(false)}
          onNote={() => addAnnotation(true)}
          onClose={dismissSelectionUi}
        />
      ) : null}
      {loading && (
        <p className="absolute inset-x-0 top-8 z-10 text-center text-[14px] text-[#9aa0b8]">
          加载阅读内容…
        </p>
      )}
      {error && (
        <p className="absolute inset-x-0 top-8 z-10 text-center text-[14px] text-[#b45309]">
          {error}
        </p>
      )}

      {!taskId && (
        <div ref={pdfScrollRef} className="absolute inset-0 overflow-auto">
          <FilePreview
            item={item}
            zoom={zoom}
            onPageCount={updatePageCount}
            onCurrentPage={setPage}
            scrollParentRef={pdfScrollRef}
            goToPageRef={goToPageRef}
          />
        </div>
      )}

      {taskId && (
        <div className="relative h-full">
          <div ref={pdfScrollRef} hidden={view !== 'original'} className="absolute inset-0 overflow-auto">
              <FilePreview
                item={item}
                zoom={zoom}
                onPageCount={updatePageCount}
                onCurrentPage={setPage}
                scrollParentRef={pdfScrollRef}
                goToPageRef={goToPageRef}
              />
          </div>
          {visitedTextViews.includes('md') && (
            <div ref={mdScrollRef} hidden={view !== 'md'} className="absolute inset-0 overflow-auto">
              <ReadingMarkdown
                markdown={markdown}
                taskId={taskId}
                emptyHint="暂无 Markdown，请先完成版面分析"
              />
            </div>
          )}
          {visitedTextViews.includes('zh') && (
            <div ref={zhScrollRef} hidden={view !== 'zh'} className="absolute inset-0 overflow-auto">
              <ReadingMarkdown
                markdown={zhMarkdown || ''}
                taskId={taskId}
                emptyHint="请先翻译"
              />
            </div>
          )}
        </div>
      )}
        </section>
        {tool === 'annotations' && (
          <aside aria-label="标注" className="ks-reading-tool flex min-h-0 flex-col border-l border-[#e3e6ef] bg-[#fafbfe]">
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#e3e6ef] px-3">
              <h3 className="text-[12px] font-semibold text-[#303448]">标注 {visibleAnnos.length}</h3>
              <button type="button" onClick={() => setTool(null)} className="text-[11px] text-[#626779] hover:text-[#514bc2]">收起</button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <AnnotationsListPanel
                items={visibleAnnos}
                activeId={activeAnnoId}
                onJump={jumpToAnno}
                onDelete={(id) => {
                  updateAnnos((previous) => previous.filter((annotation) => annotation.id !== id))
                  if (activeAnnoId === id) setActiveAnnoId(null)
                }}
                onChangeNote={onChangeAnnoNote}
              />
            </div>
          </aside>
        )}
        {aiVisited && (
          <aside aria-label="文献 AI 解读" hidden={tool !== 'ai'} className={tool === 'ai' ? 'ks-reading-tool flex min-h-0 flex-col border-l border-[#e3e6ef] bg-white' : 'hidden'}>
            <AiPane uploadId={item.upload_id} filename={item.filename} markdown={markdown} zhMarkdown={zhMarkdown}
              incomingQuote={incomingQuote} onCollapse={() => setTool(null)} />
          </aside>
        )}
      </div>
      <PaperMetaDialog item={item} open={metaOpen && focused} onOpenChange={setMetaOpen} onSaved={() => void refresh()} />
    </div>
  )
}
