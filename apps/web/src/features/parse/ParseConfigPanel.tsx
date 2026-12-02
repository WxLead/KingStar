import { useId } from 'react'
import { FileText, Layers3, Loader2, Play } from 'lucide-react'
import { formatBytes, type UploadItem } from '@/services/api'
import { parseModes, type ParseMode } from './parseModes'

export default function ParseConfigPanel({
  item,
  mode,
  onChange,
  pageCount,
  running,
  busy,
  message,
  onParse,
  onOpenSavedResult,
}: {
  item: UploadItem
  mode: ParseMode
  onChange: (next: ParseMode) => void
  pageCount: number
  running: boolean
  busy: boolean
  message: string | null
  onParse: () => void
  onOpenSavedResult: () => void
}) {
  const id = useId()
  const complete = item.pipeline_stage === 'completed'
  const hasResult = complete || item.pipeline_stage === 'parsed' || item.last_status === 'done'
  const canOpenResult = !running && Boolean(item.last_task_id) && hasResult
  const status = message || (running ? '正在解析文档…' : null)
  const isPdf = /\.pdf$/i.test(item.filename)

  return (
    <div className="ks-parse-settings scrollbar-hidden min-h-0 flex-1 overflow-y-auto">
      <section aria-labelledby={`${id}-title`} className="ks-parse-settings-content">
        <header className="ks-parse-settings-header grid min-w-0 gap-5">
          <h2 id={`${id}-title`} className="flex items-center gap-2.5 text-[20px] font-semibold leading-7 text-[#27243c]">
            <Layers3 aria-hidden="true" size={22} className="shrink-0 text-[#6a51df]" />
            解析设置
          </h2>
          <div className="ks-parse-file flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5">
            <span className="ks-parse-file-icon grid h-9 w-8 shrink-0 content-center justify-items-center rounded-lg" data-pdf={isPdf} aria-hidden="true">
              <FileText size={15} />
              {isPdf && <span className="text-[7px] font-bold leading-[9px] tracking-wide">PDF</span>}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold leading-5 text-[#353149]" title={item.filename}>{item.filename}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-[#69657f]">{formatBytes(item.size)}{pageCount > 0 && ` · ${pageCount} 页`}</p>
            </div>
          </div>
        </header>

        <fieldset disabled={busy} className="min-w-0">
          <legend className="mb-3 text-[14px] font-semibold leading-5 text-[#302b45]">解析方式</legend>
          <div className="grid gap-2.5">
            {parseModes.map(({ mode: option, label, description }) => {
              const modeId = `${id}-${option}`
              return (
                <label key={option} className="ks-parse-mode flex min-h-14 min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5">
                  <input
                    type="radio"
                    name={id}
                    value={option}
                    checked={mode === option}
                    onChange={() => onChange(option)}
                    aria-labelledby={`${modeId}-label`}
                    aria-describedby={`${modeId}-details`}
                    className="sr-only"
                  />
                  <span className="ks-parse-radio size-3.5 shrink-0 rounded-full border" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span id={`${modeId}-label`} className="ks-parse-mode-label block text-[13px] font-semibold leading-[18px] text-[#353149]">{label}</span>
                    <span id={`${modeId}-details`} className="mt-0.5 block text-[11px] leading-[17px] text-[#65617b]">{description}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <div className="ks-parse-footer grid gap-2.5">
          <div className="ks-parse-actions grid gap-2.5" data-has-result={canOpenResult}>
            <button type="button" disabled={busy} onClick={onParse} className="ks-parse-action ks-parse-primary rounded-xl text-white">
              {running ? <Loader2 aria-hidden="true" size={15} className="motion-safe:animate-spin" /> : <Play aria-hidden="true" size={15} />}
              {running ? '分析中…' : hasResult ? '重新版面分析' : '开始版面分析'}
            </button>
            {canOpenResult && (
              <button type="button" onClick={onOpenSavedResult} className="ks-parse-action ks-parse-secondary rounded-xl text-[#5843b8]">
                <FileText aria-hidden="true" size={15} />
                {complete || item.has_zh ? '查看已完成结果' : '查看已有解析结果'}
              </button>
            )}
          </div>
          {status && <p role="status" className="break-words text-[11px] leading-[17px] text-[#5b5975]">{status}</p>}
        </div>
      </section>
    </div>
  )
}
