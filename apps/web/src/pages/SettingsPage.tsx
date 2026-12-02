import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Keyboard,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Sparkles,
  Wifi,
  XCircle,
} from 'lucide-react'
import { desktopPrimaryButton, desktopSecondaryButton } from '@/features/layout/desktopChrome'
import { appConfirm } from '@/features/ui/app-modal'
import {
  SHORTCUT_DEFS,
  bindingFromKeyboardEvent,
  formatShortcut,
  resetShortcuts,
  setShortcut,
  useKeyboardShortcuts,
  type ShortcutId,
} from '@/features/settings/keyboardShortcuts'
import {
  checkMinerUSettings,
  getLlmSettings,
  getMinerUSettings,
  health,
  listLlmModels,
  saveLlmSettings,
  saveMinerUSettings,
  type HealthStatus,
  type LlmSettingsPublic,
  type MinerUProbeResult,
  type MinerUSettingsPublic,
} from '@/services/api'

type SettingsCategory = 'status' | 'mineru' | 'ai' | 'shortcuts' | 'about'

const CATEGORIES: Array<{ id: SettingsCategory; label: string; icon: typeof Activity }> = [
  { id: 'status', label: '运行状态', icon: Activity },
  { id: 'mineru', label: 'MinerU', icon: Server },
  { id: 'ai', label: 'AI 服务', icon: Sparkles },
  { id: 'shortcuts', label: '快捷键', icon: Keyboard },
  { id: 'about', label: '关于', icon: Info },
]

const inputClass =
  'h-9 w-full rounded-lg border border-[#dfe1ea] bg-white px-3 text-[12px] text-[#30333a] shadow-[0_2px_8px_rgba(43,42,77,0.025)] outline-none placeholder:text-[#a0a2ad] focus:border-[#b8b3ec] focus:ring-2 focus:ring-[#e7e5fb] disabled:bg-[#f3f4f7] disabled:text-[#858993]'

function PaneTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-6 pb-2 pt-6">
      <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#30313d]">{title}</h2>
      <p className="mt-1 text-[11px] leading-5 text-[#858896]">{description}</p>
    </div>
  )
}

function SettingsGroup({ children }: { children: React.ReactNode }) {
  return <div className="space-y-1.5 rounded-xl bg-[#f3f4f8] p-1.5">{children}</div>
}

function SettingsRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="ks-settings-row grid min-h-14 grid-cols-[150px_minmax(0,1fr)] items-center gap-5 rounded-lg bg-white px-4 py-3 shadow-[0_2px_10px_rgba(43,42,77,0.025)]">
      <div>
        <p className="text-[11px] font-semibold text-[#4a4e59]">{label}</p>
        {hint ? <p className="mt-1 text-[9px] leading-4 text-[#9295a1]">{hint}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function Feedback({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] ${ok ? 'text-[#15803d]' : 'text-[#b54736]'}`}>
      {ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
      {children}
    </span>
  )
}

function StatusPane({ status, loading, error, onRefresh }: { status: HealthStatus | null; loading: boolean; error: string | null; onRefresh: () => void }) {
  const rows = [
    { label: 'KingStar API', value: status ? '运行中' : '未知', ok: Boolean(status) },
    { label: 'MinerU', value: status?.mineru === 'up' ? '已连接' : '未连接', ok: status?.mineru === 'up' },
    { label: '翻译服务', value: status?.translate === 'ready' ? '已就绪' : '不可用', ok: status?.translate === 'ready' },
    { label: 'AI 服务', value: status?.llm === 'configured' ? '已配置' : '未配置', ok: status?.llm === 'configured' },
  ]
  return (
    <>
      <PaneTitle title="运行状态" description="检查本地服务和外部依赖是否可用。" />
      <div className="max-w-3xl p-5">
        <SettingsGroup>
          {rows.map((row) => <SettingsRow key={row.label} label={row.label}><Feedback ok={row.ok}>{row.value}</Feedback></SettingsRow>)}
        </SettingsGroup>
        <div className="mt-4 flex items-center gap-3">
          <button type="button" disabled={loading} onClick={onRefresh} className={desktopSecondaryButton}>
            {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}重新检查
          </button>
          {error ? <Feedback ok={false}>{error}</Feedback> : null}
        </div>
      </div>
    </>
  )
}

function MinerUPane({ onHealthRefresh }: { onHealthRefresh: () => void }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  const [scheme, setScheme] = useState<'http' | 'https'>('http')
  const [host, setHost] = useState('127.0.0.1')
  const [port, setPort] = useState('8000')
  const [meta, setMeta] = useState<MinerUSettingsPublic | null>(null)
  const [probe, setProbe] = useState<MinerUProbeResult | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void getMinerUSettings()
      .then((value) => {
        if (cancelled) return
        setMeta(value)
        setScheme(value.scheme)
        setHost(value.host)
        setPort(String(value.port))
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : '加载失败'))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [])

  const values = () => ({ scheme, host: host.trim(), port: Number(port) })
  const validPort = Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535
  const preview = `${scheme}://${host.trim() || '127.0.0.1'}:${validPort ? port : '—'}`

  const save = async () => {
    if (!host.trim() || !validPort) return
    setSaving(true); setMessage(null); setError(null)
    try {
      const next = await saveMinerUSettings(values())
      setMeta(next); setMessage('配置已保存'); onHealthRefresh()
    } catch (err) { setError(err instanceof Error ? err.message : '保存失败') }
    finally { setSaving(false) }
  }

  const check = async () => {
    if (!host.trim() || !validPort) return
    setChecking(true); setProbe(null); setMessage(null); setError(null)
    try { setProbe(await checkMinerUSettings(values())); onHealthRefresh() }
    catch (err) { setError(err instanceof Error ? err.message : '检查失败') }
    finally { setChecking(false) }
  }

  return (
    <>
      <PaneTitle title="MinerU 服务" description="配置已在本机启动的 MinerU API。" />
      <div className="max-w-3xl p-5">
        {loading ? <p className="flex items-center gap-2 text-[11px] text-[#858993]"><Loader2 size={13} className="animate-spin" />加载配置…</p> : (
          <SettingsGroup>
            <SettingsRow label="连接协议"><select value={scheme} onChange={(event) => { setScheme(event.target.value as 'http' | 'https'); setProbe(null) }} className={`${inputClass} max-w-48`}><option value="http">HTTP</option><option value="https">HTTPS</option></select></SettingsRow>
            <SettingsRow label="主机地址" hint="本机服务通常使用 127.0.0.1"><input value={host} onChange={(event) => { setHost(event.target.value); setProbe(null) }} className={`${inputClass} max-w-sm`} placeholder="127.0.0.1" /></SettingsRow>
            <SettingsRow label="监听端口"><input type="number" min={1} max={65535} value={port} onChange={(event) => { setPort(event.target.value); setProbe(null) }} className={`${inputClass} max-w-48`} /></SettingsRow>
            <SettingsRow label="服务地址"><code className="text-[11px] text-[#4f46e5]">{preview}</code></SettingsRow>
            <SettingsRow label="配置来源"><span className="text-[11px] text-[#626771]">{meta?.source === 'settings' ? '已保存设置' : meta?.source === 'env' ? '环境变量' : '默认值'}</span></SettingsRow>
          </SettingsGroup>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" disabled={loading || saving || !host.trim() || !validPort} onClick={() => void save()} className={desktopPrimaryButton}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}保存</button>
          <button type="button" disabled={loading || checking || !host.trim() || !validPort} onClick={() => void check()} className={desktopSecondaryButton}>{checking ? <Loader2 size={13} className="animate-spin" /> : <Wifi size={13} />}检查连接</button>
          {message ? <Feedback ok>{message}</Feedback> : null}{error ? <Feedback ok={false}>{error}</Feedback> : null}
        </div>
        {probe ? <div className={`mt-3 rounded-md border px-3 py-2 text-[11px] ${probe.ok ? 'border-[#b8dfc4] bg-[#f3fbf5] text-[#15803d]' : 'border-[#efc9c3] bg-[#fff7f5] text-[#b54736]'}`}><p className="font-semibold">{probe.ok ? '连接成功' : '连接失败'}{probe.latency_ms != null ? ` · ${probe.latency_ms} ms` : ''}</p><p className="mt-0.5 opacity-90">{probe.detail}</p></div> : null}
      </div>
    </>
  )
}

function AiPane() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [probing, setProbing] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [keyTouched, setKeyTouched] = useState(false)
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com')
  const [model, setModel] = useState('deepseek-v4-flash')
  const [models, setModels] = useState<string[]>([])
  const [meta, setMeta] = useState<LlmSettingsPublic | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void getLlmSettings().then((value) => {
      if (cancelled) return
      setMeta(value); setBaseUrl(value.base_url || 'https://api.deepseek.com'); setModel(value.model || 'deepseek-v4-flash')
    }).catch((err) => !cancelled && setError(err instanceof Error ? err.message : '加载失败')).finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [])

  const canProbe = Boolean(baseUrl.trim()) && (keyTouched ? Boolean(apiKey.trim()) : Boolean(meta?.api_key_set))

  const queryModels = async () => {
    setProbing(true); setError(null); setMessage(null)
    try {
      const result = await listLlmModels({ base_url: baseUrl.trim() || null, api_key: keyTouched && apiKey.trim() ? apiKey.trim() : null })
      setModels(result.models)
      if (result.models.length && !result.models.includes(model)) setModel(result.models[0])
      setMessage(result.ok ? `已读取 ${result.models.length} 个模型` : result.detail)
    } catch (err) { setError(err instanceof Error ? err.message : '查询失败') }
    finally { setProbing(false) }
  }

  const save = async () => {
    setSaving(true); setError(null); setMessage(null)
    try {
      const next = await saveLlmSettings({ base_url: baseUrl.trim() || null, model: model.trim() || null, api_key: keyTouched ? apiKey.trim() || null : null })
      setMeta(next); setApiKey(''); setKeyTouched(false); setMessage('配置已保存')
    } catch (err) { setError(err instanceof Error ? err.message : '保存失败') }
    finally { setSaving(false) }
  }

  const clearKey = async () => {
    const confirmed = await appConfirm({ title: '清除 API Key', description: '清除本机保存的 API Key？', confirmLabel: '清除', danger: true })
    if (!confirmed) return
    setSaving(true); setError(null)
    try {
      const next = await saveLlmSettings({ clear_api_key: true, base_url: baseUrl.trim() || null, model: model.trim() || null })
      setMeta(next); setApiKey(''); setKeyTouched(false); setMessage('API Key 已清除')
    } catch (err) { setError(err instanceof Error ? err.message : '清除失败') }
    finally { setSaving(false) }
  }

  return (
    <>
      <PaneTitle title="AI 服务" description="配置 OpenAI 兼容的大模型接口。" />
      <div className="max-w-3xl p-5">
        {loading ? <p className="flex items-center gap-2 text-[11px] text-[#858993]"><Loader2 size={13} className="animate-spin" />加载配置…</p> : (
          <SettingsGroup>
            <SettingsRow label="API Key" hint={meta?.api_key_set ? `当前：${meta.api_key_masked}` : '尚未配置'}><div className="relative max-w-md"><input type={showKey ? 'text' : 'password'} value={apiKey} onChange={(event) => { setApiKey(event.target.value); setKeyTouched(true) }} className={`${inputClass} pr-9`} placeholder={meta?.api_key_set ? '留空则保留当前 Key' : 'sk-…'} autoComplete="off" /><button type="button" title={showKey ? '隐藏' : '显示'} onClick={() => setShowKey((value) => !value)} className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-[#777b84] hover:bg-[#e8e9ed]">{showKey ? <EyeOff size={13} /> : <Eye size={13} />}</button></div></SettingsRow>
            <SettingsRow label="Base URL"><div className="flex max-w-xl gap-2"><input type="url" value={baseUrl} onChange={(event) => { setBaseUrl(event.target.value); setModels([]) }} className={inputClass} placeholder="https://api.openai.com/v1" /><button type="button" disabled={probing || !canProbe} onClick={() => void queryModels()} className={desktopSecondaryButton}>{probing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}读取模型</button></div></SettingsRow>
            <SettingsRow label="模型">{models.length ? <select value={models.includes(model) ? model : models[0]} onChange={(event) => setModel(event.target.value)} className={`${inputClass} max-w-md`}>{models.map((id) => <option key={id} value={id}>{id}</option>)}</select> : <input value={model} onChange={(event) => setModel(event.target.value)} className={`${inputClass} max-w-md`} placeholder="deepseek-chat" />}</SettingsRow>
            <SettingsRow label="配置来源"><span className="text-[11px] text-[#626771]">{meta?.source === 'settings' ? '已保存设置' : meta?.source === 'env' ? '环境变量' : '默认值'}</span></SettingsRow>
          </SettingsGroup>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" disabled={loading || saving} onClick={() => void save()} className={desktopPrimaryButton}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}保存</button>
          <button type="button" disabled={loading || saving || !meta?.api_key_set} onClick={() => void clearKey()} className={desktopSecondaryButton}>清除 Key</button>
          {message ? <Feedback ok>{message}</Feedback> : null}{error ? <Feedback ok={false}>{error}</Feedback> : null}
        </div>
      </div>
    </>
  )
}

function ShortcutsPane({ focused }: { focused: boolean }) {
  const shortcuts = useKeyboardShortcuts()
  const [recordingId, setRecordingId] = useState<ShortcutId | null>(null)
  useEffect(() => {
    if (!recordingId || !focused) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setRecordingId(null); return }
      const binding = bindingFromKeyboardEvent(event)
      if (!binding) return
      event.preventDefault(); event.stopPropagation(); setShortcut(recordingId, binding); setRecordingId(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [recordingId, focused])
  return (
    <>
      <PaneTitle title="快捷键" description="选择一项后直接按下新的组合键。" />
      <div className="max-w-3xl p-5">
        <SettingsGroup>
          {SHORTCUT_DEFS.map((definition) => <SettingsRow key={definition.id} label={definition.label}><div className="flex items-center justify-between gap-3"><kbd className="min-w-24 rounded border border-[#d8dae0] bg-[#f5f6f8] px-2 py-1 text-center text-[10px] font-semibold text-[#4f46e5]">{recordingId === definition.id ? '请按组合键…' : formatShortcut(shortcuts[definition.id])}</kbd><button type="button" onClick={() => setRecordingId(recordingId === definition.id ? null : definition.id)} className={desktopSecondaryButton}>{recordingId === definition.id ? '取消' : '更改'}</button></div></SettingsRow>)}
        </SettingsGroup>
        <button type="button" onClick={() => { setRecordingId(null); resetShortcuts() }} className={`${desktopSecondaryButton} mt-4`}><RotateCcw size={13} />恢复默认</button>
      </div>
    </>
  )
}

function AboutPane() {
  return <><PaneTitle title="关于 KingStar" description="本地优先的研究、解析与双语阅读工作台。" /><div className="max-w-3xl p-5"><SettingsGroup><SettingsRow label="应用名称"><span className="text-[11px] text-[#4a4e56]">KingStar</span></SettingsRow><SettingsRow label="桌面界面"><span className="text-[11px] text-[#4a4e56]">经典紧凑布局</span></SettingsRow><SettingsRow label="数据存储"><span className="text-[11px] text-[#4a4e56]">本地保存</span></SettingsRow></SettingsGroup></div></>
}

export default function SettingsPage({ focused }: { focused: boolean }) {
  const [category, setCategory] = useState<SettingsCategory>('status')
  const [status, setStatus] = useState<HealthStatus | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [healthError, setHealthError] = useState<string | null>(null)
  const refreshHealth = useCallback(() => {
    setHealthLoading(true); setHealthError(null)
    void health().then(setStatus).catch((err) => { setStatus(null); setHealthError(err instanceof Error ? err.message : '检查失败') }).finally(() => setHealthLoading(false))
  }, [])
  useEffect(() => refreshHealth(), [refreshHealth])
  const activeLabel = useMemo(() => CATEGORIES.find((entry) => entry.id === category)?.label || '设置', [category])

  return (
    <div className="ks-settings-layout flex min-h-0 flex-1 bg-white">
      <nav className="ks-settings-nav flex shrink-0 gap-1 border-[#e3e6ef] bg-[#f5f6fa] p-2" aria-label="设置分类">
        {CATEGORIES.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} aria-current={category === id ? 'page' : undefined} onClick={() => setCategory(id)}
            className={`flex min-h-8 shrink-0 items-center gap-2 rounded px-2 text-left text-[12px] ${category === id ? 'bg-[#e7e5fb] font-semibold text-[#514bc2]' : 'text-[#555c72] hover:bg-[#edecf5]'}`}>
            <Icon size={14} />{label}
          </button>
        ))}
      </nav>
      <section className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-white" aria-label={activeLabel}>
          {category === 'status' ? <StatusPane status={status} loading={healthLoading} error={healthError} onRefresh={refreshHealth} /> : null}
          {category === 'mineru' ? <MinerUPane onHealthRefresh={refreshHealth} /> : null}
          {category === 'ai' ? <AiPane /> : null}
          {category === 'shortcuts' ? <ShortcutsPane focused={focused} /> : null}
          {category === 'about' ? <AboutPane /> : null}
      </section>
    </div>
  )
}
