import { useEffect, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { fetchUploadFile, type UploadItem } from '@/services/api'

/** A small, sharp first-page preview for the selected paper in the library. */
export default function PaperFirstPage({ item }: { item: UploadItem }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    let cancelRender: (() => void) | null = null
    let pdfDocument: { destroy: () => Promise<void> } | null = null
    const load = async () => {
      setReady(false)
      setImageUrl(null)
      try {
        const blob = await fetchUploadFile(item.upload_id)
        if (cancelled) return
        if (blob.type.startsWith('image/')) {
          objectUrl = URL.createObjectURL(blob)
          setImageUrl(objectUrl)
          setReady(true)
          return
        }
        if (blob.type !== 'application/pdf' && !item.filename.toLowerCase().endsWith('.pdf')) return
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        const document = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise
        pdfDocument = document
        if (cancelled) return
        const page = await document.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const pixelWidth = Math.min(420, Math.max(240, 180 * (window.devicePixelRatio || 1)))
        const viewport = page.getViewport({ scale: pixelWidth / base.width })
        const canvas = canvasRef.current
        const context = canvas?.getContext('2d', { alpha: false })
        if (!canvas || !context || cancelled) return
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        const render = page.render({ canvasContext: context, viewport })
        cancelRender = () => render.cancel()
        await render.promise
        if (!cancelled) setReady(true)
      } catch {
        // A missing or unsupported source keeps a quiet document placeholder.
      }
    }
    void load()
    return () => {
      cancelled = true
      cancelRender?.()
      if (pdfDocument) void pdfDocument.destroy()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [item.upload_id, item.filename])

  return (
    <div className="relative flex h-full min-h-0 items-center justify-center overflow-hidden rounded-lg border border-[#e0e3ee] bg-white shadow-[0_5px_14px_-9px_#4348797a]">
      {!ready && <FileText size={34} className="absolute text-[#b7bad5]" aria-label="文献预览" />}
      {imageUrl && <img src={imageUrl} alt="文献首页" className="h-full max-w-full object-contain" />}
      <canvas ref={canvasRef} aria-label="文献首页" className={`h-full max-w-full object-contain ${ready && !imageUrl ? '' : 'invisible'}`} />
    </div>
  )
}
