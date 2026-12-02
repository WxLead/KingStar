import { useRef, useState } from 'react'
import { Globe, Link as LinkIcon, Upload } from 'lucide-react'
import { useUploads } from '@/features/uploads/UploadsContext'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'

export default function ParseCard() {
  const { openPath } = useWorkbench()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { upload, importUrl } = useUploads()
  const [busy, setBusy] = useState(false)
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  async function handleFiles(files: FileList | null) {
    const file = files?.[0]
    if (!file || busy || linkBusy) return
    setBusy(true)
    setMessage(`上传中：${file.name}`)
    try {
      const item = await upload(file)
      setMessage(null)
      window.dispatchEvent(new CustomEvent('kingstar:paper-imported', { detail: { uploadId: item.upload_id } }))
      openPath('/library')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '上传失败（请确认后端 services/api 已启动）')
    } finally {
      setBusy(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleImportLink() {
    const url = linkUrl.trim()
    if (!url || busy || linkBusy) return
    setLinkBusy(true)
    setMessage('正在从链接获取 PDF…')
    try {
      const item = await importUrl(url)
      setMessage(null)
      window.dispatchEvent(new CustomEvent('kingstar:paper-imported', { detail: { uploadId: item.upload_id } }))
      openPath('/library')
      setLinkUrl('')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '链接导入失败')
    } finally {
      setLinkBusy(false)
    }
  }

  return (
    <div
      className="flex min-h-0 flex-1 overflow-hidden bg-white"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        void handleFiles(event.dataTransfer.files)
      }}
    >
      <div className="m-auto flex w-full max-w-[620px] flex-col items-center px-8 py-10">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#efedff] text-[#5c55cf]">
          <Upload size={19} />
        </span>
        <h2 className="mt-3 text-[14px] font-semibold text-[#30333a]">导入文献</h2>
        <p className="mt-1 text-[10px] text-[#9497a2]">导入后立即进入文献库，需要时再启动 MinerU 解析</p>
        <button
          type="button"
          disabled={busy || linkBusy}
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#625be0] px-4 text-[11px] font-semibold text-white shadow-[0_7px_16px_-10px_rgba(79,70,229,0.85)] transition hover:bg-[#5750d2] disabled:opacity-60"
        >
          <Upload size={12} />
          {busy ? '上传中…' : '选择文件'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          onChange={(event) => void handleFiles(event.target.files)}
        />

        <div className="mt-7 flex w-full items-center gap-2 rounded-xl bg-[#f4f4f8] p-1.5">
          <div className="relative min-w-0 flex-1">
            <LinkIcon size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9a9ca8]" />
            <input
              type="text"
              value={linkUrl}
              disabled={busy || linkBusy}
              onChange={(event) => setLinkUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void handleImportLink()
                }
              }}
              placeholder="粘贴 arXiv、DOI 或 PDF 链接"
              className="h-8 w-full rounded-lg bg-white pl-8 pr-3 text-[11px] text-[#30333a] shadow-sm outline-none placeholder:text-[#a0a2ad] focus:ring-2 focus:ring-[#e2e0f7] disabled:opacity-60"
            />
          </div>
          <button
            type="button"
            disabled={busy || linkBusy || !linkUrl.trim()}
            className="flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold text-[#5551c9] hover:bg-white disabled:opacity-40"
            onClick={() => void handleImportLink()}
          >
            <Globe size={12} />
            {linkBusy ? '导入中…' : '导入'}
          </button>
        </div>

        {message ? <p className="mt-3 max-w-full truncate text-[10px] text-[#696c77]" title={message}>{message}</p> : null}
      </div>
    </div>
  )
}
