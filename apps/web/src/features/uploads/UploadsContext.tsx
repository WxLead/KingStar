import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  createTask,
  deleteUpload,
  listUploads,
  translateTask,
  uploadFile,
  uploadFromUrl,
  type UploadItem,
} from '@/services/api'
import { invalidateUploadBlob } from '@/features/parse/previewCache'

type UploadsContextValue = {
  items: UploadItem[]
  loading: boolean
  error: string | null
  busyId: string | null
  refresh: () => Promise<void>
  upload: (file: File) => Promise<UploadItem>
  /** Fetch PDF from arXiv / DOI / direct URL into the library. */
  importUrl: (url: string) => Promise<UploadItem>
  remove: (uploadId: string) => Promise<void>
  parseLayout: (
    uploadId: string,
    opts?: { parse_backend?: string; server_url?: string | null },
  ) => Promise<string>
  /** Prefer translating an existing parsed task; falls back to full parse+translate. */
  translateOneClick: (
    uploadId: string,
    opts?: { parse_backend?: string; server_url?: string | null; task_id?: string | null },
  ) => Promise<string>
}

const UploadsContext = createContext<UploadsContextValue | null>(null)

export function UploadsProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<UploadItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const latestAppliedRequest = useRef(0)
  const requestCounter = useRef(0)
  const itemsSnapshot = useRef('[]')

  const refresh = useCallback(async () => {
    const request = ++requestCounter.current
    try {
      const data = await listUploads()
      if (request < latestAppliedRequest.current) return
      latestAppliedRequest.current = request
      const snapshot = JSON.stringify(data.items)
      if (snapshot !== itemsSnapshot.current) {
        itemsSnapshot.current = snapshot
        setItems(data.items)
      }
      setError(null)
    } catch (e) {
      if (request < latestAppliedRequest.current) return
      latestAppliedRequest.current = request
      setError(e instanceof Error ? e.message : '无法加载文件列表')
    } finally {
      if (request === latestAppliedRequest.current) setLoading(false)
    }
  }, [])

  const hasActiveJob = useMemo(
    () =>
      items.some((i) => {
        const s = i.pipeline_stage || i.last_status
        return s === 'queued' || s === 'parsing' || s === 'translating'
      }),
    [items],
  )

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), hasActiveJob ? 2000 : 5000)
    return () => window.clearInterval(timer)
  }, [refresh, hasActiveJob])

  const upload = useCallback(
    async (file: File) => {
      const item = await uploadFile(file)
      await refresh()
      return item
    },
    [refresh],
  )

  const importUrl = useCallback(
    async (url: string) => {
      const item = await uploadFromUrl(url)
      await refresh()
      return item
    },
    [refresh],
  )

  const remove = useCallback(
    async (uploadId: string) => {
      setBusyId(uploadId)
      try {
        await deleteUpload(uploadId)
        invalidateUploadBlob(uploadId)
        await refresh()
      } finally {
        setBusyId(null)
      }
    },
    [refresh],
  )

  const parseLayout = useCallback(
    async (uploadId: string, opts?: { parse_backend?: string; server_url?: string | null }) => {
      setBusyId(uploadId)
      try {
        const task = await createTask({
          upload_id: uploadId,
          translate: false,
          parse_backend: opts?.parse_backend,
          server_url: opts?.server_url,
        })
        await refresh()
        return task.task_id
      } finally {
        setBusyId(null)
      }
    },
    [refresh],
  )

  const translateOneClick = useCallback(
    async (
      uploadId: string,
      opts?: { parse_backend?: string; server_url?: string | null; task_id?: string | null },
    ) => {
      setBusyId(uploadId)
      try {
        const item = items.find((i) => i.upload_id === uploadId)
        const stage = item?.pipeline_stage
        const existingTaskId =
          opts?.task_id ||
          (stage === 'parsed' || stage === 'completed' || stage === 'failed'
            ? item?.last_task_id
            : item?.last_status === 'done' || item?.last_status === 'failed'
              ? item.last_task_id
              : null)

        if (existingTaskId) {
          const task = await translateTask(existingTaskId)
          await refresh()
          return task.task_id
        }

        // No parsed document yet — full pipeline (parse + translate)
        const task = await createTask({
          upload_id: uploadId,
          translate: true,
          parse_backend: opts?.parse_backend,
          server_url: opts?.server_url,
        })
        await refresh()
        return task.task_id
      } finally {
        setBusyId(null)
      }
    },
    [items, refresh],
  )

  const value = useMemo(
    () => ({
      items,
      loading,
      error,
      busyId,
      refresh,
      upload,
      importUrl,
      remove,
      parseLayout,
      translateOneClick,
    }),
    [
      items,
      loading,
      error,
      busyId,
      refresh,
      upload,
      importUrl,
      remove,
      parseLayout,
      translateOneClick,
    ],
  )

  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>
}

export function useUploads() {
  const ctx = useContext(UploadsContext)
  if (!ctx) throw new Error('useUploads must be used within UploadsProvider')
  return ctx
}
