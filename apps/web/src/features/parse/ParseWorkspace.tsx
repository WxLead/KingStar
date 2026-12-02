import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  FileText,
  Upload,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { useUploads } from '@/features/uploads/UploadsContext'
import {
  getTask,
  loadParseArtifacts,
  ensureLinkZh,
  fetchArtifactJson,
  fetchArtifactText,
  pollTask,
  type UploadItem,
} from '@/services/api'
import { getCachedUploadBlob } from '@/features/parse/previewCache'
import ParseConfigPanel from '@/features/parse/ParseConfigPanel'
import { modeToBackend, type ParseMode } from '@/features/parse/parseModes'
import MarkdownPanel from '@/features/parse/MarkdownPanel'
import {
  buildLinkedLayout,
  buildZhLinkedSegments,
  type ContentListItem,
} from '@/features/parse/linkSegments'
import {
  bboxToPercent,
  colorForType,
  getPageSize,
  type LayoutBox,
  type MiddleJson,
} from '@/features/parse/middleTypes'

function extOf(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function PreviewToolbar({
  currentPage,
  pageCount,
  zoom,
  onZoomChange,
  onPrev,
  onNext,
  onBack,
  title,
}: {
  currentPage: number
  pageCount: number
  zoom: number
  onZoomChange: (next: number) => void
  onPrev: () => void
  onNext: () => void
  onBack: () => void
  title?: string
}) {
  const atStart = currentPage <= 1
  const atEnd = pageCount > 0 ? currentPage >= pageCount : true

  return (
    <header className="ks-parse-preview-bar flex h-10 shrink-0 items-center justify-between gap-2 bg-[#fafafd] px-2">
        <div className="flex shrink-0 items-center gap-2">
          {title && <span className="ks-parse-preview-title whitespace-nowrap text-[12px] font-semibold text-[#30333a]">{title}</span>}
          <button
            type="button"
            onClick={onBack}
            title="导入其他文件"
            aria-label="导入其他文件"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#4f46e5] transition hover:bg-[#e8e6fb]"
          >
            <Upload size={14} />
          </button>
        </div>

        <div className="ks-parse-preview-controls flex items-center gap-2">
          {pageCount > 0 ? (
            <div className="ks-parse-preview-pages flex items-center gap-1.5 text-ink">
              <button
                type="button"
                disabled={atStart}
                onClick={onPrev}
                className="rounded-md p-1 text-ink transition hover:bg-[#f3f4fb] disabled:cursor-default disabled:text-[#c5c9dc]"
                aria-label="上一页"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="min-w-10 whitespace-nowrap text-center text-[11px] tabular-nums">
                {currentPage} / {pageCount}
              </span>
              <button
                type="button"
                disabled={atEnd}
                onClick={onNext}
                className="rounded-md p-1 text-ink transition hover:bg-[#f3f4fb] disabled:cursor-default disabled:text-[#c5c9dc]"
                aria-label="下一页"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          ) : null}
          <span className="ks-parse-preview-rule h-4 w-px bg-[#d1d3d9]" />
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="缩小"
              disabled={zoom <= 60}
              onClick={() => onZoomChange(Math.max(60, zoom - 10))}
              className="flex h-7 w-7 items-center justify-center rounded text-[#626771] hover:bg-[#e8e9ed] disabled:opacity-35"
            >
              <ZoomOut size={13} />
            </button>
            <span className="ks-parse-preview-zoom w-10 text-center text-[10px] tabular-nums text-[#555a63]">{zoom}%</span>
            <button
              type="button"
              title="放大"
              disabled={zoom >= 180}
              onClick={() => onZoomChange(Math.min(180, zoom + 10))}
              className="flex h-7 w-7 items-center justify-center rounded text-[#626771] hover:bg-[#e8e9ed] disabled:opacity-35"
            >
              <ZoomIn size={13} />
            </button>
          </div>
        </div>
    </header>
  )
}

const MAX_PREVIEW_WIDTH = 860

function paintOverlays(
  pageEls: HTMLElement[],
  boxes: LayoutBox[],
  middle: MiddleJson | null,
  onHover: (id: string | null) => void,
) {
  for (const wrap of pageEls) {
    const pageNum = Number(wrap.dataset.page || 1)
    const pageIndex = pageNum - 1
    const layer = wrap.querySelector<HTMLElement>('[data-overlay-layer]')
    if (!layer) continue

    layer.innerHTML = ''
    const pageSize = getPageSize(middle, pageIndex)
    if (!pageSize) continue

    const pageBoxes = boxes.filter((b) => b.pageIndex === pageIndex)
    for (const box of pageBoxes) {
      const color = colorForType(box.type)
      const el = document.createElement('div')
      el.setAttribute('aria-hidden', 'true')
      el.dataset.boxId = box.id
      el.dataset.boxColor = color
      if (box.segmentId) el.dataset.segmentId = box.segmentId
      el.className = 'absolute box-border transition-[box-shadow,background-color] duration-150'
      Object.assign(el.style, bboxToPercent(box.bbox, pageSize), {
        border: `1.5px solid ${color}`,
        background: `${color}14`,
        pointerEvents: 'auto',
      })

      const label = document.createElement('span')
      label.dataset.boxLabel = '1'
      label.textContent = box.type
      label.className =
        'pointer-events-none absolute left-0 top-0 z-10 max-w-full truncate rounded-br px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow-sm'
      label.style.backgroundColor = color
      label.style.opacity = '0'
      label.style.transition = 'opacity 120ms ease'

      el.addEventListener('mouseenter', () => onHover(box.id))
      el.addEventListener('mouseleave', () => onHover(null))
      el.appendChild(label)
      layer.appendChild(el)
    }
  }
}

function updateOverlayHighlight(
  pageEls: HTMLElement[],
  hoverBoxId: string | null,
  hoverSegId: string | null,
) {
  for (const wrap of pageEls) {
    const layer = wrap.querySelector<HTMLElement>('[data-overlay-layer]')
    if (!layer) continue
    for (const node of Array.from(layer.children)) {
      const el = node as HTMLElement
      const id = el.dataset.boxId
      if (!id) continue
      const color = el.dataset.boxColor || '#4f46e5'
      const seg = el.dataset.segmentId || ''
      const isHot =
        hoverBoxId === id || (!!hoverSegId && !!seg && hoverSegId === seg)
      const label = el.querySelector<HTMLElement>('[data-box-label]')
      el.style.background = isHot ? `${color}33` : `${color}14`
      el.style.boxShadow = isHot ? `0 0 0 2px ${color}` : 'none'
      el.style.zIndex = isHot ? '6' : '1'
      if (label) label.style.opacity = isHot ? '1' : '0'
    }
  }
}

/** High-DPI pdf.js pages with scroll-synced current page + optional middle.json boxes. */
function PdfPages({
  blob,
  zoom,
  scrollParentRef,
  onPageCount,
  onCurrentPage,
  onPageThumbnail,
  goToPageRef,
  layoutBoxes,
  middle,
  hoverBoxId,
  hoverSegId,
  onHoverBox,
}: {
  blob: Blob
  zoom: number
  scrollParentRef: React.RefObject<HTMLDivElement | null>
  onPageCount?: (n: number) => void
  onCurrentPage?: (n: number) => void
  onPageThumbnail?: (page: number, url: string) => void
  goToPageRef: React.MutableRefObject<((page: number) => void) | null>
  layoutBoxes?: LayoutBox[]
  middle?: MiddleJson | null
  hoverBoxId?: string | null
  hoverSegId?: string | null
  onHoverBox?: (id: string | null) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const pageElsRef = useRef<HTMLElement[]>([])
  const hoverRef = useRef(onHoverBox)
  hoverRef.current = onHoverBox
  const layoutBoxesRef = useRef(layoutBoxes)
  layoutBoxesRef.current = layoutBoxes
  const middleRef = useRef(middle ?? null)
  middleRef.current = middle ?? null
  const highlightRef = useRef({ hoverBoxId, hoverSegId })
  highlightRef.current = { hoverBoxId, hoverSegId }

  const syncOverlays = useCallback((pages: HTMLElement[] = pageElsRef.current) => {
    const boxes = layoutBoxesRef.current ?? []
    paintOverlays(pages, boxes, middleRef.current, (id) => hoverRef.current?.(id))
    const { hoverBoxId: boxId, hoverSegId: segId } = highlightRef.current
    if (boxId || segId) updateOverlayHighlight(pages, boxId ?? null, segId ?? null)
  }, [])

  useEffect(() => {
    let cancelled = false
    let pdfDoc: { destroy: () => Promise<void> } | null = null
    const thumbnail = onPageThumbnail ? document.createElement('canvas') : null
    const thumbnailContext = thumbnail?.getContext('2d', { alpha: false })
    const thumbnailUrls: string[] = []

    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString()

        const data = await blob.arrayBuffer()
        if (cancelled) return
        const doc = await pdfjs.getDocument({
          data,
          disableFontFace: false,
          useSystemFonts: true,
        }).promise
        pdfDoc = doc
        if (cancelled || !hostRef.current) return
        onPageCount?.(doc.numPages)
        onCurrentPage?.(1)
        hostRef.current.innerHTML = ''
        pageElsRef.current = []

        const rasterWidth = Math.min(Math.max(hostRef.current.clientWidth, 640), MAX_PREVIEW_WIDTH)
        // Screen preview scale — far cheaper than previous print-intent 3–4× DPR
        const dpr = window.devicePixelRatio || 1
        const outputScale = Math.min(Math.max(dpr, 1.25), 2)

        const renderPage = async (i: number) => {
          if (cancelled || !hostRef.current) return
          const page = await doc.getPage(i)
          const base = page.getViewport({ scale: 1 })

          const maxEdge = 4096
          let scale = (rasterWidth / base.width) * outputScale
          let viewport = page.getViewport({ scale })
          if (viewport.width > maxEdge || viewport.height > maxEdge) {
            scale *= maxEdge / Math.max(viewport.width, viewport.height)
            viewport = page.getViewport({ scale })
          }

          const wrap = document.createElement('div')
          wrap.dataset.page = String(i)
          wrap.className = 'mb-6 flex w-full justify-center'
          wrap.style.scrollMarginTop = '12px'

          const frame = document.createElement('div')
          frame.dataset.pageFrame = '1'
          // The viewport sets the aspect ratio, while CSS sizes both layers with the frame.
          frame.className = 'relative w-full'
          frame.style.aspectRatio = `${base.width} / ${base.height}`

          const canvas = document.createElement('canvas')
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.className = 'absolute inset-0 block h-full w-full bg-white'
          canvas.style.imageRendering = 'auto'

          const overlay = document.createElement('div')
          overlay.dataset.overlayLayer = '1'
          overlay.className = 'pointer-events-none absolute inset-0'
          overlay.style.pointerEvents = 'none'

          const ctx = canvas.getContext('2d', {
            alpha: false,
            desynchronized: true,
          })
          if (!ctx) return
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'medium'

          await page.render({
            canvasContext: ctx,
            viewport,
            intent: 'display',
            background: 'rgb(255,255,255)',
          }).promise
          if (cancelled) return

          frame.appendChild(canvas)
          frame.appendChild(overlay)
          wrap.appendChild(frame)
          hostRef.current?.appendChild(wrap)
          pageElsRef.current.push(wrap)
          syncOverlays([wrap])

          if (thumbnail && thumbnailContext && onPageThumbnail) {
            // Reduce the finished page raster, keeping annotations and zoom out of thumbnails.
            const scale = 144 / Math.max(canvas.width, canvas.height)
            thumbnail.width = Math.max(1, Math.round(canvas.width * scale))
            thumbnail.height = Math.max(1, Math.round(canvas.height * scale))
            thumbnailContext.imageSmoothingQuality = 'high'
            thumbnailContext.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height)
            thumbnail.toBlob((image) => {
              if (cancelled || !image) return
              const url = URL.createObjectURL(image)
              thumbnailUrls.push(url)
              onPageThumbnail(i, url)
            }, 'image/webp', 0.9)
          }
        }

        // First page ASAP, then the rest — avoids long full-doc lock
        await renderPage(1)
        if (!cancelled) setLoading(false)

        for (let i = 2; i <= doc.numPages; i++) {
          if (cancelled) break
          await renderPage(i)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'PDF 预览失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      for (const url of thumbnailUrls) URL.revokeObjectURL(url)
      void pdfDoc?.destroy().catch(() => undefined)
      if (hostRef.current) hostRef.current.innerHTML = ''
      pageElsRef.current = []
    }
  }, [blob, onPageCount, onCurrentPage, onPageThumbnail, syncOverlays])

  // Paint / refresh layout boxes after pages exist / boxes change / edit state
  useEffect(() => {
    syncOverlays()
  }, [
    layoutBoxes,
    middle,
    syncOverlays,
  ])

  // Hover highlight without rebuilding boxes (view mode only)
  useEffect(() => {
    if (loading) return
    updateOverlayHighlight(pageElsRef.current, hoverBoxId ?? null, hoverSegId ?? null)
  }, [loading, hoverBoxId, hoverSegId, layoutBoxes])

  // Scroll → update current page
  useEffect(() => {
    const root = scrollParentRef.current
    if (!root || loading) return

    let frame = 0
    const update = () => {
      frame = 0
      const pages = pageElsRef.current
      if (!pages.length) return
      const rootRect = root.getBoundingClientRect()
      if (!rootRect.height) return
      const anchor = rootRect.top + rootRect.height * 0.28
      // Page centers are ordered, so only the nearest two need to be compared.
      const center = (index: number) => {
        const rect = pages[index].getBoundingClientRect()
        return (rect.top + rect.bottom) / 2
      }
      let left = 0
      let right = pages.length - 1
      while (left < right) {
        const mid = (left + right) >>> 1
        if (center(mid) < anchor) left = mid + 1
        else right = mid
      }
      const nearest = left > 0 && Math.abs(center(left - 1) - anchor) <= Math.abs(center(left) - anchor) ? left - 1 : left
      onCurrentPage?.(Number(pages[nearest].dataset.page))
    }

    update()
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      root.removeEventListener('scroll', onScroll)
      window.cancelAnimationFrame(frame)
    }
  }, [loading, scrollParentRef, onCurrentPage])

  // Expose goToPage
  useEffect(() => {
    goToPageRef.current = (page: number) => {
      const el = pageElsRef.current.find((n) => Number(n.dataset.page) === page)
      const root = scrollParentRef.current
      if (!el || !root) return
      const top = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top - 12
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      root.scrollTo({ top, behavior: reduceMotion ? 'instant' : 'smooth' })
      onCurrentPage?.(page)
    }
    return () => {
      goToPageRef.current = null
    }
  }, [goToPageRef, onCurrentPage, scrollParentRef])

  return (
    <div className="px-3 py-3">
      {loading && <p className="text-[12px] text-[#858993]">正在生成预览…</p>}
      {error && (
        <div className="mx-auto mt-8 max-w-sm rounded-md border border-[#efc9c3] bg-[#fff7f5] px-4 py-3 text-center" title={error}>
          <p className="text-[12px] font-semibold text-[#9f3e32]">无法加载 PDF 预览</p>
          <p className="mt-1 text-[11px] text-[#7d625e]">请关闭并重新启动桌面程序后再试。</p>
        </div>
      )}
      <div
        ref={hostRef}
        className="mx-auto"
        style={{ width: `${zoom}%`, maxWidth: MAX_PREVIEW_WIDTH * zoom / 100 }}
      />
    </div>
  )
}

/** Shared original-file preview (PDF / image / text). Used by workspace + reading room. */
export function FilePreview({
  item,
  zoom,
  scrollParentRef,
  onPageCount,
  onCurrentPage,
  onPageThumbnail,
  goToPageRef,
  layoutBoxes,
  middle,
  hoverBoxId,
  hoverSegId,
  onHoverBox,
}: {
  item: UploadItem
  zoom: number
  scrollParentRef: React.RefObject<HTMLDivElement | null>
  onPageCount?: (n: number | null) => void
  onCurrentPage?: (n: number) => void
  onPageThumbnail?: (page: number, url: string) => void
  goToPageRef: React.MutableRefObject<((page: number) => void) | null>
  layoutBoxes?: LayoutBox[]
  middle?: MiddleJson | null
  hoverBoxId?: string | null
  hoverSegId?: string | null
  onHoverBox?: (id: string | null) => void
}) {
  const [text, setText] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const ext = extOf(item.filename)

  useEffect(() => {
    let revoked: string | null = null
    let cancelled = false
    onPageCount?.(null)

    ;(async () => {
      setLoading(true)
      setError(null)
      setText(null)
      setBlob(null)
      setObjectUrl(null)
      try {
        const fileBlob = await getCachedUploadBlob(item.upload_id)
        if (cancelled) return
        if (['md', 'txt', 'markdown'].includes(ext)) {
          setText(await fileBlob.text())
          onPageCount?.(null)
        } else if (ext === 'pdf') {
          setBlob(fileBlob)
        } else if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
          const url = URL.createObjectURL(fileBlob)
          revoked = url
          setObjectUrl(url)
          onPageCount?.(1)
          onCurrentPage?.(1)
        } else {
          setError('该格式暂不支持在线预览，可直接进行版面分析')
          onPageCount?.(null)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '预览加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      if (revoked) URL.revokeObjectURL(revoked)
    }
  }, [item.upload_id, item.filename, ext, onPageCount, onCurrentPage])

  if (loading) {
    return <p className="px-6 py-8 text-[15px] text-[#9aa0b8]">加载预览…</p>
  }
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <FileText size={36} className="text-[#c5c9dc]" />
        <p className="text-[15px] text-ink-soft">{error}</p>
        <p className="text-[13px] text-[#9aa0b8]">{item.filename}</p>
      </div>
    )
  }
  if (text !== null) {
    return (
      <article className="px-7 py-6">
        <pre className="whitespace-pre-wrap break-words font-sans text-[15px] leading-[1.75] text-ink">
          {text}
        </pre>
      </article>
    )
  }
  if (blob && ext === 'pdf') {
    return (
      <PdfPages
        blob={blob}
        zoom={zoom}
        scrollParentRef={scrollParentRef}
        onPageCount={onPageCount}
        onCurrentPage={onCurrentPage}
        onPageThumbnail={onPageThumbnail}
        goToPageRef={goToPageRef}
        layoutBoxes={layoutBoxes}
        middle={middle}
        hoverBoxId={hoverBoxId}
        hoverSegId={hoverSegId}
        onHoverBox={onHoverBox}
      />
    )
  }
  if (objectUrl) {
    return (
      <div className="flex justify-center px-6 py-6">
        <img
          src={objectUrl}
          alt={item.filename}
          className="max-w-full origin-top bg-white transition-transform duration-150"
          style={{ transform: `scale(${zoom / 100})` }}
        />
      </div>
    )
  }
  return null
}

type Phase = 'config' | 'running' | 'result'

export default function ParseWorkspace({ item, onBack }: { item: UploadItem; onBack: () => void }) {
  const { busyId, parseLayout, translateOneClick } = useUploads()
  const container = useRef<HTMLDivElement>(null)
  const [stacked, setStacked] = useState(false)

  useEffect(() => {
    const element = container.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setStacked(entry.contentRect.width < 720)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const [msg, setMsg] = useState<string | null>(null)
  const [pageCount, setPageCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageThumbnails, setPageThumbnails] = useState<Record<number, string>>({})
  const [thumbnailRailCollapsed, setThumbnailRailCollapsed] = useState(false)
  const pageNavRef = useRef<HTMLElement>(null)
  const pdf = extOf(item.filename) === 'pdf'
  const [previewZoom, setPreviewZoom] = useState(100)
  const scrollRef = useRef<HTMLDivElement>(null)
  const goToPageRef = useRef<((page: number) => void) | null>(null)
  const [parseMode, setParseMode] = useState<ParseMode>('pipeline')
  const [phase, setPhase] = useState<Phase>('config')
  const [taskId, setTaskId] = useState<string | null>(null)
  const [markdown, setMarkdown] = useState('')
  const [zhMarkdown, setZhMarkdown] = useState<string | null>(null)
  const [mdView, setMdView] = useState<'en' | 'zh'>('en')
  const [middle, setMiddle] = useState<MiddleJson | null>(null)
  const [contentList, setContentList] = useState<ContentListItem[] | null>(null)
  const [contentListZh, setContentListZh] = useState<ContentListItem[] | null>(null)
  const [hoverBoxId, setHoverBoxId] = useState<string | null>(null)
  const [hoverSegId, setHoverSegId] = useState<string | null>(null)
  const [translating, setTranslating] = useState(false)
  const [linkingZh, setLinkingZh] = useState(false)
  const [translateProgress, setTranslateProgress] = useState<{
    ratio?: number
    message?: string
  } | null>(null)
  /** Avoid re-fetching the same bound task after runParse / restore. */
  const boundShownRef = useRef<string | null>(null)
  const busy = busyId === item.upload_id || phase === 'running'
  const remoteServerUrl =
    (import.meta.env.VITE_MINERU_SERVER_URL as string | undefined)?.trim() ||
    'http://127.0.0.1:30000'

  const { segments: enSegments, boxes: layoutBoxes } = useMemo(
    () => buildLinkedLayout(contentList, middle),
    [contentList, middle],
  )

  const zhSegments = useMemo(
    () => buildZhLinkedSegments(contentListZh, middle, enSegments),
    [contentListZh, middle, enSegments],
  )

  const activeSegments = mdView === 'zh' ? zhSegments : enSegments

  const boxById = useMemo(() => {
    const m = new Map<string, LayoutBox>()
    for (const b of layoutBoxes) m.set(b.id, b)
    return m
  }, [layoutBoxes])

  const handlePageCount = useCallback((n: number | null) => {
    setPageCount(n ?? 0)
    if (!n) {
      setCurrentPage(1)
      setPageThumbnails({})
    }
  }, [])

  const handlePageThumbnail = useCallback((page: number, url: string) => {
    startTransition(() => setPageThumbnails((previous) => ({ ...previous, [page]: url })))
  }, [])

  useEffect(() => {
    const nav = pageNavRef.current
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !active || !nav.clientHeight) return
    const viewport = nav.getBoundingClientRect()
    const page = active.getBoundingClientRect()
    if (page.top < viewport.top) nav.scrollTop += page.top - viewport.top - 4
    else if (page.bottom > viewport.bottom) nav.scrollTop += page.bottom - viewport.bottom + 4
  }, [pageCount, currentPage, thumbnailRailCollapsed])

  const clearHover = useCallback(() => {
    setHoverBoxId(null)
    setHoverSegId(null)
  }, [])

  const onHoverBox = useCallback(
    (id: string | null) => {
      if (!id) {
        clearHover()
        return
      }
      setHoverBoxId(id)
      setHoverSegId(boxById.get(id)?.segmentId ?? null)
    },
    [boxById, clearHover],
  )

  const onHoverSegment = useCallback(
    (id: string | null) => {
      if (!id) {
        clearHover()
        return
      }
      setHoverSegId(id)
      setHoverBoxId(null)
    },
    [clearHover],
  )

  const applyArtifacts = useCallback(async (id: string) => {
    const {
      markdown: md,
      middle: mid,
      contentList: cl,
      contentListZh: clZh,
      zhMarkdown: zh,
    } = await loadParseArtifacts(id)
    setMarkdown(md)
    setMiddle((mid as MiddleJson | null) ?? null)
    setContentList(Array.isArray(cl) ? (cl as ContentListItem[]) : null)
    setContentListZh(Array.isArray(clZh) ? (clZh as ContentListItem[]) : null)
    const hasZh = Boolean(zh?.trim())
    setZhMarkdown(hasZh ? zh : null)
    setMdView(hasZh ? 'zh' : 'en')
    setHoverBoxId(null)
    setHoverSegId(null)
    setTaskId(id)
    setPhase('result')
    setMsg(null)
    boundShownRef.current = id

    // Old translated tasks may lack content_list_zh — backfill for hover linking
    if (hasZh && !Array.isArray(clZh)) {
      setLinkingZh(true)
      setMsg('正在生成译文联动段落…')
      try {
        await ensureLinkZh(id)
        const fresh = await fetchArtifactJson(id, 'content_list_zh')
        setContentListZh(Array.isArray(fresh) ? (fresh as ContentListItem[]) : null)
        setMsg(null)
      } catch (e) {
        setMsg(e instanceof Error ? e.message : '译文联动生成失败，仍可阅读全文')
      } finally {
        setLinkingZh(false)
      }
    }
  }, [])

  const handleMdViewChange = useCallback(
    async (view: 'en' | 'zh') => {
      setMdView(view)
      clearHover()
      if (view !== 'zh' || !taskId || !zhMarkdown?.trim() || contentListZh) return

      setLinkingZh(true)
      setMsg('正在生成译文联动段落…')
      try {
        await ensureLinkZh(taskId)
        const clZh = await fetchArtifactJson(taskId, 'content_list_zh')
        setContentListZh(Array.isArray(clZh) ? (clZh as ContentListItem[]) : null)
        setMsg(null)
      } catch (e) {
        setMsg(e instanceof Error ? e.message : '译文联动生成失败，仍可阅读全文')
      } finally {
        setLinkingZh(false)
      }
    },
    [taskId, zhMarkdown, contentListZh, clearHover],
  )

  // Restore persisted parse result bound to this upload (last_task_id → artifacts)
  useEffect(() => {
    let cancelled = false
    const tid = item.last_task_id

    setHoverBoxId(null)
    setHoverSegId(null)

    if (!tid) {
      boundShownRef.current = null
      setPhase('config')
      setTaskId(null)
      setMarkdown('')
      setMiddle(null)
      setContentList(null)
      setContentListZh(null)
      setZhMarkdown(null)
      setMdView('en')
      setMsg(null)
      return
    }

    // Same task already on screen (just finished analyze, or user left result via 重新配置)
    if (boundShownRef.current === tid) return

    ;(async () => {
      try {
        setTaskId(tid)
        let task = await getTask(tid)
        if (cancelled) return

        if (task.status === 'queued' || task.status === 'parsing' || task.status === 'translating') {
          setPhase('running')
          setMsg(`恢复进行中的任务 ${tid.slice(0, 8)}…`)
          task = await pollTask(tid, { intervalMs: 1500 })
          if (cancelled) return
        }

        const stage = item.pipeline_stage
        const canShowResult =
          task.status === 'done' ||
          stage === 'parsed' ||
          stage === 'completed' ||
          Boolean(item.has_zh)

        if (canShowResult) {
          setPhase('running')
          setMsg(
            stage === 'completed' || item.has_zh
              ? '加载已完成结果…'
              : '加载已有版面分析结果…',
          )
          try {
            await applyArtifacts(tid)
            return
          } catch {
            // fall through to config if artifacts missing
          }
        }

        boundShownRef.current = null
        setPhase('config')
        setMarkdown('')
        setMiddle(null)
        setContentList(null)
        setMsg(task.error || '上次版面分析未成功，可重新开始')
      } catch (e) {
        if (cancelled) return
        boundShownRef.current = null
        setPhase('config')
        setMarkdown('')
        setMiddle(null)
        setContentList(null)
        setMsg(e instanceof Error ? e.message : '无法加载历史解析结果')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [item.upload_id, item.last_task_id, item.pipeline_stage, item.has_zh, applyArtifacts])

  const runParse = async () => {
    setMsg(null)
    setPhase('running')
    setMarkdown('')
    setMiddle(null)
    setContentList(null)
    setContentListZh(null)
    setZhMarkdown(null)
    setMdView('en')
    setHoverBoxId(null)
    setHoverSegId(null)
    boundShownRef.current = null
    try {
      const id = await parseLayout(item.upload_id, {
        parse_backend: modeToBackend(parseMode),
        server_url: parseMode === 'remote' ? remoteServerUrl : null,
      })
      setTaskId(id)
      setMsg(`任务已提交：${id.slice(0, 8)}… 等待 MinerU 完成`)
      const done = await pollTask(id, { intervalMs: 1500 })
      if (done.status === 'failed') {
        throw new Error(done.error || '版面分析失败')
      }
      await applyArtifacts(id)
    } catch (e) {
      setPhase('config')
      setMsg(e instanceof Error ? e.message : '提交失败')
    }
  }

  const openSavedResult = async () => {
    if (!item.last_task_id) return
    setMsg('加载已有版面分析结果…')
    setPhase('running')
    try {
      await applyArtifacts(item.last_task_id)
    } catch (e) {
      setPhase('config')
      setMsg(e instanceof Error ? e.message : '加载失败')
    }
  }

  const handleTranslate = async () => {
    if (!taskId) {
      setMsg('请先完成版面分析')
      return
    }
    setTranslating(true)
    setTranslateProgress({ ratio: 0.02, message: '准备翻译…' })
    setMsg(null)
    try {
      const id = await translateOneClick(item.upload_id, {
        task_id: taskId,
        parse_backend: modeToBackend(parseMode),
        server_url: parseMode === 'remote' ? remoteServerUrl : null,
      })
      const done = await pollTask(id, {
        intervalMs: 1200,
        onUpdate: (task) => {
          const p = task.progress
          if (p && typeof p.ratio === 'number') {
            setTranslateProgress({
              ratio: p.ratio,
              message: p.message,
            })
          }
        },
      })
      if (done.status === 'failed') {
        // MD may already exist if only post-steps (e.g. PDF) failed
        try {
          const zh = await fetchArtifactText(id, 'zh_markdown')
          if (zh?.trim()) {
            setTranslateProgress({ ratio: 1, message: '完成' })
            await applyArtifacts(id)
            setMdView('zh')
            setMsg(`译文已生成，但有步骤失败：${done.error || '未知错误'}（可稍后重试导出）`)
            return
          }
        } catch {
          /* fall through */
        }
        throw new Error(done.error || '翻译失败')
      }
      setTranslateProgress({ ratio: 1, message: '完成' })
      await applyArtifacts(id)
      setMdView('zh')
      setMsg(null)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '翻译失败')
    } finally {
      setTranslating(false)
      setTranslateProgress(null)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      ref={container}
      className="relative flex min-h-0 flex-1 overflow-hidden bg-white"
    >
      <ResizablePanelGroup orientation={stacked ? 'vertical' : 'horizontal'} className="min-h-0 min-w-0 flex-1">
      <ResizablePanel id="parse-source" defaultSize="52" minSize="24" className="min-h-0 min-w-0 overflow-hidden">
      <section className="ks-parse-preview flex h-full min-h-0 flex-col bg-white">
        <PreviewToolbar
          title={phase === 'result' ? undefined : '原文件'}
          currentPage={currentPage}
          pageCount={pageCount}
          zoom={previewZoom}
          onZoomChange={setPreviewZoom}
          onPrev={() => goToPageRef.current?.(Math.max(1, currentPage - 1))}
          onNext={() => goToPageRef.current?.(Math.min(pageCount || 1, currentPage + 1))}
          onBack={onBack}
        />
        <ResizablePanelGroup orientation="horizontal" className="ks-parse-preview-layout min-h-0 flex-1" resizeTargetMinimumSize={{ fine: 12, coarse: 22 }}>
          {(pdf || pageCount > 0) && (
            <ResizablePanel
              defaultSize={pdf ? 52 : 44}
              minSize={pdf ? 0 : 44}
              maxSize={pdf ? 82 : 44}
              collapsible={pdf}
              groupResizeBehavior="preserve-pixel-size"
              className="overflow-hidden bg-white"
              onResize={({ inPixels }) => setThumbnailRailCollapsed(pdf && inPixels < 4)}
            >
              <aside
                ref={pageNavRef}
                aria-label="页码导航"
                aria-hidden={thumbnailRailCollapsed || undefined}
                inert={thumbnailRailCollapsed}
                className={`scrollbar-hidden h-full overflow-x-hidden overflow-y-auto bg-white px-1 py-2 ${pdf ? '' : 'border-r border-[#d9dce3]'}`}
              >
                {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => (
                  <button
                    key={page}
                    type="button"
                    title={`第 ${page} 页`}
                    aria-label={`第 ${page} 页`}
                    aria-current={currentPage === page ? 'page' : undefined}
                    onClick={() => goToPageRef.current?.(page)}
                    className={`mb-1 flex w-full items-center justify-center rounded-md border text-[10px] tabular-nums transition-colors ${pdf ? 'flex-col gap-0.5 px-0.5 py-1' : 'h-8'} ${
                      currentPage === page
                        ? 'border-[#8277e7] bg-[#f4f1fe] font-semibold text-[#4f46e5]'
                        : 'border-transparent bg-white text-[#696e7c] hover:border-[#e2deef] hover:bg-[#f7f6fb]'
                    }`}
                  >
                    {pdf && (
                      <span className="block h-12 w-full max-w-10 overflow-hidden rounded-sm bg-[#f3f4f8]">
                        {pageThumbnails[page] && <img src={pageThumbnails[page]} alt="" decoding="async" loading="lazy" className="block h-full w-full object-contain" />}
                      </span>
                    )}
                    {page}
                  </button>
                ))}
              </aside>
            </ResizablePanel>
          )}
          {pdf && (
            <ResizableHandle
              aria-label="调整 PDF 缩略图栏宽度"
              title="左右拖动调整宽度，拖到左侧边缘可收起"
              className="!w-[3px] bg-[#e3e5ed] hover:bg-[#a59aee] data-[separator=active]:bg-[#8b7cde]"
            />
          )}
          <ResizablePanel minSize="0%" className="min-w-0 overflow-hidden">
            <div
              ref={scrollRef}
              role="region"
              aria-label="原文件预览"
              tabIndex={0}
              className="scrollbar-hidden h-full min-w-0 overflow-auto bg-white focus-visible:-outline-offset-2"
            >
              <FilePreview
                item={item}
                zoom={previewZoom}
                scrollParentRef={scrollRef}
                onPageCount={handlePageCount}
                onCurrentPage={setCurrentPage}
                onPageThumbnail={handlePageThumbnail}
                goToPageRef={goToPageRef}
                layoutBoxes={phase === 'result' ? layoutBoxes : undefined}
                middle={phase === 'result' ? middle : null}
                hoverBoxId={phase === 'result' ? hoverBoxId : null}
                hoverSegId={phase === 'result' ? hoverSegId : null}
                onHoverBox={onHoverBox}
              />
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </section>
      </ResizablePanel>
      <ResizableHandle aria-label="调整原文件和解析结果的大小" className="bg-[#dce0eb] hover:bg-[#aaa6df]" />
      <ResizablePanel id="parse-result" minSize="24" className="min-h-0 min-w-0 overflow-hidden">
      <section className="flex h-full min-h-0 flex-col overflow-hidden bg-white">
        {phase === 'result' ? (
          <MarkdownPanel
            markdown={markdown}
            zhMarkdown={zhMarkdown}
            segments={activeSegments}
            taskId={taskId}
            filename={item.filename}
            onReconfigure={() => {
              setPhase('config')
              setMsg(null)
              clearHover()
            }}
            hoverId={hoverSegId}
            onHoverSegment={onHoverSegment}
            onTranslate={() => void handleTranslate()}
            translating={translating}
            linkingZh={linkingZh}
            translateProgress={translateProgress}
            mdView={mdView}
            onMdViewChange={(v) => void handleMdViewChange(v)}
            message={msg}
          />
        ) : (
          <ParseConfigPanel
            item={item}
            mode={parseMode}
            onChange={setParseMode}
            pageCount={pageCount}
            running={phase === 'running'}
            busy={busy}
            message={msg}
            onParse={() => void runParse()}
            onOpenSavedResult={() => void openSavedResult()}
          />
        )}
      </section>
      </ResizablePanel>
      </ResizablePanelGroup>
    </motion.div>
  )
}
