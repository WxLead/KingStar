import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { FileUp, Link2, Upload, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useUploads } from '@/features/uploads/UploadsContext'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import type { UploadItem } from '@/services/api'

type ImportDialogApi = { openImport: (groupId?: string) => void }
const ImportDialogContext = createContext<ImportDialogApi | null>(null)

export function ImportLiteratureProvider({ children }: { children: ReactNode }) {
  const { upload, importUrl } = useUploads()
  const { openPath } = useWorkbench()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const targetGroupRef = useRef<string | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const openImport = useCallback((groupId?: string) => {
    targetGroupRef.current = groupId
    setError(null)
    setOpen(true)
  }, [])

  const finish = (item: UploadItem) => {
    setOpen(false)
    setUrl('')
    setError(null)
    window.dispatchEvent(new CustomEvent('kingstar:paper-imported', { detail: { uploadId: item.upload_id } }))
    openPath('/library', targetGroupRef.current)
  }

  const importFile = async (file?: File) => {
    if (!file || busy) return
    setBusy(true)
    setError(null)
    try {
      finish(await upload(file))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '文件导入失败')
    } finally {
      setBusy(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const importLink = async () => {
    const value = url.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      finish(await importUrl(value))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '链接导入失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ImportDialogContext.Provider value={{ openImport }}>
      {children}
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next) }}>
        <DialogContent showCloseButton={false} className="gap-0 overflow-hidden rounded-2xl border-[#e6e5ef] bg-white p-0 shadow-[0_28px_70px_-24px_rgba(38,38,83,0.36)] sm:max-w-[500px]">
          <DialogHeader className="flex-row items-start justify-between gap-3 border-b border-[#ececf3] px-5 py-4 text-left">
            <div>
              <DialogTitle className="text-[16px] text-[#2d3047]">导入文献</DialogTitle>
              <DialogDescription className="mt-1.5 text-[12px] text-[#747b90]">导入后直接进入文献库，解析可稍后进行。</DialogDescription>
            </div>
            <button type="button" disabled={busy} aria-label="关闭导入文献" onClick={() => setOpen(false)} className="grid size-7 shrink-0 place-items-center rounded-md text-[#72788a] hover:bg-[#f1f0f8] disabled:opacity-50"><X size={16} /></button>
          </DialogHeader>
          <div className="space-y-5 px-5 py-5">
            <section>
              <h3 className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-[#41465f]"><FileUp size={15} className="text-[#625be0]" />本地文件</h3>
              <div
                onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => { event.preventDefault(); setDragging(false); void importFile(event.dataTransfer.files[0]) }}
                className={`flex min-h-28 flex-col items-center justify-center rounded-xl border border-dashed px-4 text-center ${dragging ? 'border-[#625be0] bg-[#f0edff]' : 'border-[#d8d9e7] bg-[#fafafe]'}`}
              >
                <p className="text-[12px] text-[#60677d]">拖入 PDF 或图片，或</p>
                <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#625be0] px-3 text-[11px] font-semibold text-white hover:bg-[#5149cc] disabled:opacity-60"><Upload size={13} />{busy ? '导入中…' : '选择文件'}</button>
                <input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(event) => void importFile(event.target.files?.[0])} />
              </div>
            </section>
            <section>
              <h3 className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-[#41465f]"><Link2 size={15} className="text-[#625be0]" />URL 导入</h3>
              <div className="flex gap-2">
                <input type="url" aria-label="文献链接" value={url} disabled={busy} onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void importLink() } }} placeholder="arXiv、DOI 或 PDF 链接" className="h-9 min-w-0 flex-1 rounded-lg border border-[#dfe1ec] bg-white px-3 text-[12px] text-[#34394d] outline-none placeholder:text-[#a0a5b4] focus:border-[#aaa3eb]" />
                <button type="button" disabled={busy || !url.trim()} onClick={() => void importLink()} className="h-9 shrink-0 rounded-lg bg-[#efedfb] px-3 text-[12px] font-semibold text-[#514bc2] hover:bg-[#e5e1fa] disabled:opacity-45">导入链接</button>
              </div>
            </section>
            {error && <p role="alert" className="rounded-lg bg-[#fff3f1] px-3 py-2 text-[11px] text-[#a33d33]">{error}</p>}
          </div>
        </DialogContent>
      </Dialog>
    </ImportDialogContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- The hook and provider share one private dialog context.
export function useImportLiterature() {
  const context = useContext(ImportDialogContext)
  if (!context) throw new Error('useImportLiterature must be used within ImportLiteratureProvider')
  return context
}
