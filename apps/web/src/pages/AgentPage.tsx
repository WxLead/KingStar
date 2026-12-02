import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, BookOpen, FileText, Layers3, Loader2, NotebookPen, Plus, Send, Sparkles, Square, X } from 'lucide-react'
import {
  confirmAgentTurn,
  deleteAgentArtifact,
  interruptAgentSession,
  listAgentArtifacts,
  listAgentSessionEvents,
  patchAgentArtifact,
  runAgentTurnStream,
  supportsAgentReferences,
  truncateAgentFromTurn,
  type AgentArtifact,
  type AgentTurnAttachment,
} from '@/services/api'
import { paperDisplayTitle } from '@/services/api'
import { NOTE_DRAG_MIME, PAPER_DRAG_MIME } from '@/features/library/paperDrag'
import { useUploads } from '@/features/uploads/UploadsContext'
import { useWorkbench } from '@/features/workbench/WorkbenchContext'
import { AgentEmptyState } from '@/features/agent/AgentEmptyState'
import { useImportLiterature } from '@/features/library/ImportLiteratureDialog'
import {
  ArtifactPane,
  ArtifactPaneToggle,
} from '@/features/agent/ArtifactPane'
import { applyArtifactEvent, preferActiveId } from '@/features/agent/artifactState'
import { TodoDock } from '@/features/agent/TodoDock'
import { TurnBlock } from '@/features/agent/TurnBlock'
import { applyStreamEvent, groupNodesByTurn, nodesFromEvents } from '@/features/agent/timeline'
import { projectTodosFromNodes } from '@/features/agent/todoProjection'
import type { AgentChatNode } from '@/features/agent/types'
import { appAlert, appConfirm } from '@/features/ui/app-modal'

async function loadNodes(sessionId: string): Promise<AgentChatNode[]> {
  const { items: events } = await listAgentSessionEvents(sessionId)
  return nodesFromEvents(events)
}

async function loadArtifacts(sessionId: string): Promise<AgentArtifact[]> {
  try {
    const { items } = await listAgentArtifacts(sessionId)
    return items
  } catch {
    return []
  }
}

export default function AgentPage({ sessionId, groupId }: { sessionId?: string; groupId: string }) {
  const { items, refresh } = useUploads()
  const { createSession, refreshSessions, takeInitialPrompt, takeInitialAttachments, openPath } = useWorkbench()
  const { openImport } = useImportLiterature()
  const [goal, setGoal] = useState('')
  const [attachments, setAttachments] = useState<AgentTurnAttachment[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [running, setRunning] = useState(false)
  const [turnId, setTurnId] = useState<string | null>(null)
  const [nodes, setNodes] = useState<AgentChatNode[]>([])
  const [artifacts, setArtifacts] = useState<AgentArtifact[]>([])
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null)
  /** The artifact pane opens on request. */
  const [panePref, setPanePref] = useState<boolean | null>(null)
  const [ready, setReady] = useState(!sessionId)
  const [creating, setCreating] = useState(false)
  const [atLatest, setAtLatest] = useState(true)
  const followLatest = useRef(true)
  const creatingRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  /** Invalidates in-flight SSE so it cannot mutate the transcript. */
  const streamGenRef = useRef(0)
  /** Invalidates async work when the session editor is closed. */
  const viewEpochRef = useRef(0)
  const listRef = useRef<HTMLDivElement | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const goalRef = useRef(goal)
  const attachmentsRef = useRef(attachments)
  const turnRef = useRef(turnId)
  goalRef.current = goal
  attachmentsRef.current = attachments

  const todos = useMemo(() => projectTodosFromNodes(nodes), [nodes])
  const turnGroups = useMemo(() => groupNodesByTurn(nodes), [nodes])
  const showArtifactPane = artifacts.length > 0 && panePref === true
  const empty = ready && nodes.length === 0 && !running

  const runningRef = useRef(false)
  runningRef.current = running

  const newSession = useCallback(async (prompt?: string, refs?: AgentTurnAttachment[]) => {
    if (creatingRef.current) return
    creatingRef.current = true
    setCreating(true)
    try {
      if (await createSession(groupId, prompt, undefined, refs)) {
        setGoal('')
        setAttachments([])
      }
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }, [createSession, groupId])

  useEffect(() => {
    setActiveArtifactId((cur) => preferActiveId(artifacts, cur))
  }, [artifacts])

  useEffect(() => {
    const el = listRef.current
    if (el && followLatest.current) el.scrollTop = el.scrollHeight
  }, [nodes, ready, running])

  const scrollToLatest = () => {
    const el = listRef.current
    followLatest.current = true
    setAtLatest(true)
    if (el) el.scrollTop = el.scrollHeight
  }

  useEffect(() => {
    if (!sessionId) return
    let cancelled = false
    void Promise.all([loadNodes(sessionId), loadArtifacts(sessionId)])
      .then(([transcript, files]) => {
        if (cancelled) return
        setNodes(transcript)
        setArtifacts(files)
      })
      .catch((error: unknown) => {
        if (!cancelled) setNodes([{ kind: 'error', id: 'boot-err', message: error instanceof Error ? error.message : '无法加载研究会话' }])
      })
      .finally(() => { if (!cancelled) setReady(true) })
    return () => {
      cancelled = true
      viewEpochRef.current += 1
      streamGenRef.current += 1
      abortRef.current?.abort()
    }
  }, [sessionId])

  const stop = useCallback(async () => {
    const sid = sessionId
    const epoch = viewEpochRef.current
    streamGenRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    setRunning(false)
    setTurnId(null)
    turnRef.current = null
    if (epoch === viewEpochRef.current) {
      setNodes((prev) =>
        prev.map((n) => (n.kind === 'assistant' && n.streaming ? { ...n, streaming: false } : n)),
      )
    }
    if (sid) {
      try {
        await interruptAgentSession(sid)
      } catch {
        /* local abort already applied */
      }
    }
  }, [sessionId])

  const start = useCallback(async (overrideText?: string, overrideAttachments?: AgentTurnAttachment[]) => {
    const text = (overrideText ?? goalRef.current).trim()
    const refs = overrideAttachments ?? attachmentsRef.current
    const sid = sessionId
    const epoch = viewEpochRef.current
    if ((!text && !refs.length) || !ready) return
    const message = text || '请根据附带的资料进行分析。'
    if (refs.length && !await supportsAgentReferences()) {
      await appAlert('当前运行的后端还不支持引用资料。请完全退出并重新启动 KingStar，再发送这条消息。')
      return
    }
    if (!sid) {
      await newSession(message, refs)
      return
    }
    followLatest.current = true
    setAtLatest(true)

    // Interrupt in-flight turn, then send the new goal.
    if (runningRef.current) {
      await stop()
      await new Promise((r) => setTimeout(r, 400))
      // User may have switched sessions while we were stopping.
      if (viewEpochRef.current !== epoch) return
    }

    const gen = ++streamGenRef.current
    const ac = new AbortController()
    abortRef.current = ac
    setRunning(true)
    setTurnId(null)
    turnRef.current = null
    setGoal('')
    setAttachments([])

    const stillThisView = () =>
      gen === streamGenRef.current &&
      epoch === viewEpochRef.current

    try {
      const tid = await runAgentTurnStream(sid, message, {
        signal: ac.signal,
        attachments: refs,
        onEvent: (ev) => {
          if (!stillThisView()) return
          if (ev.session_id && ev.session_id !== sid) return
          if (ev.turn_id) {
            turnRef.current = ev.turn_id
            setTurnId(ev.turn_id)
          }
          setNodes((prev) => applyStreamEvent(prev, ev))
          if (ev.event === 'user_message') void refreshSessions()
          if (ev.event === 'artifact_upsert' || ev.event === 'artifact_delta') {
            setArtifacts((prev) => applyArtifactEvent(prev, ev))
            setPanePref((p) => (p === true ? true : null))
          }
          if (ev.event === 'tool_result') void refresh()
          if (ev.event === 'turn_end') {
            void refreshSessions()
            if (ev.status === 'cancelled') setRunning(false)
            // Reconcile from durable log — live SSE can miss/mis-merge the final answer.
            void (async () => {
              try {
                const restored = await loadNodes(sid)
                if (!stillThisView()) return
                const files = await loadArtifacts(sid)
                if (!stillThisView()) return
                setNodes(restored)
                setArtifacts(files)
              } catch {
                /* keep streamed nodes */
              }
            })()
          }
        },
      })
      if (stillThisView() && tid) {
        turnRef.current = tid
        setTurnId(tid)
      }
    } catch (err) {
      if (!stillThisView()) return
      setGoal(text)
      setAttachments(refs)
      if ((err as Error).name === 'AbortError') {
        setNodes((prev) => [...prev, { kind: 'error', id: `abort-${Date.now()}`, message: '已中断' }])
      } else {
        setNodes((prev) => [
          ...prev,
          {
            kind: 'error',
            id: `err-${Date.now()}`,
            message: err instanceof Error ? err.message : String(err),
          },
        ])
      }
    } finally {
      if (stillThisView()) {
        setRunning(false)
        abortRef.current = null
        void refreshSessions()
      }
    }
  }, [newSession, ready, refresh, refreshSessions, sessionId, stop])

  useEffect(() => {
    if (!ready || !sessionId) return
    const prompt = takeInitialPrompt(sessionId)
    const refs = takeInitialAttachments(sessionId)
    if (prompt) void start(prompt, refs)
  }, [ready, sessionId, start, takeInitialAttachments, takeInitialPrompt])

  const hasLocalDrag = (event: React.DragEvent) =>
    Array.from(event.dataTransfer.types).some((type) => type === PAPER_DRAG_MIME || type === NOTE_DRAG_MIME)

  const receiveLocalDrop = (event: React.DragEvent) => {
    if (!hasLocalDrag(event)) return
    event.preventDefault()
    setDragOver(false)
    let ref: AgentTurnAttachment | null = null
    const paperId = event.dataTransfer.getData(PAPER_DRAG_MIME)
    if (paperId) {
      const paper = items.find((item) => item.upload_id === paperId)
      if (paper) ref = { kind: 'paper', id: paperId, title: paperDisplayTitle(paper) }
    } else {
      try {
        const note = JSON.parse(event.dataTransfer.getData(NOTE_DRAG_MIME)) as { id?: string; title?: string }
        if (note.id) ref = { kind: 'note', id: note.id, title: note.title?.trim() || '笔记' }
      } catch { /* Ignore an invalid drag payload. */ }
    }
    if (!ref) return
    const item = ref
    setAttachments((previous) => previous.some((entry) => entry.kind === item.kind && entry.id === item.id)
      ? previous : [...previous, item].slice(0, 8))
    composerRef.current?.focus({ preventScroll: true })
  }

  const onConfirm = useCallback(async (item: AgentChatNode, approved: boolean) => {
    const sid = sessionId
    if (!sid || item.kind !== 'confirm' || !item.confirmId) return
    const tid = item.turnId || turnRef.current
    if (!tid) return
    await confirmAgentTurn(sid, tid, item.confirmId, approved)
  }, [sessionId])

  const dropFromTurn = useCallback((turnId: string) => {
    setNodes((prev) => {
      const groups = groupNodesByTurn(prev)
      const idx = groups.findIndex((g) => g.key === turnId)
      if (idx < 0) return prev.filter((n) => n.turnId !== turnId)
      const drop = new Set(groups.slice(idx).map((g) => g.key))
      return prev.filter((n) => !n.turnId || !drop.has(n.turnId))
    })
  }, [])

  const rerunFromTurn = useCallback(
    async (turnId: string | undefined, text: string, refs: AgentTurnAttachment[] = []) => {
      const goal = text.trim()
      const sid = sessionId
      if (!goal || !sid || !turnId) return
      const epoch = viewEpochRef.current

      if (runningRef.current) {
        await stop()
        await new Promise((r) => setTimeout(r, 400))
        if (viewEpochRef.current !== epoch) return
      }

      try {
        await truncateAgentFromTurn(sid, turnId)
      } catch (err) {
        await appAlert(err instanceof Error ? err.message : String(err))
        return
      }
      dropFromTurn(turnId)
      await start(goal, refs)
    },
    [dropFromTurn, sessionId, start, stop],
  )

  const rewriteUser = useCallback(
    (turnId: string | undefined, text: string, refs?: AgentTurnAttachment[]) => {
      void rerunFromTurn(turnId, text, refs)
    },
    [rerunFromTurn],
  )

  const regenerateTurn = useCallback(
    (turnId?: string) => {
      if (!turnId || runningRef.current) return
      const user = nodes.find((n) => n.kind === 'user' && n.turnId === turnId)
      const text = user && user.kind === 'user' ? user.text.trim() : ''
      if (!text) return
      void rerunFromTurn(turnId, text, user && user.kind === 'user' ? user.attachments : undefined)
    },
    [nodes, rerunFromTurn],
  )

  const onComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    void start()
  }

  const renameArtifact = useCallback(async (id: string, title: string) => {
    const sid = sessionId
    if (!sid) return
    try {
      const { artifact } = await patchAgentArtifact(sid, id, { title })
      setArtifacts((prev) => prev.map((a) => (a.artifact_id === id ? { ...a, ...artifact } : a)))
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : String(err))
    }
  }, [sessionId])

  const setArtifactStatus = useCallback(async (id: string, status: string) => {
    const sid = sessionId
    if (!sid) return
    try {
      const { artifact } = await patchAgentArtifact(sid, id, { status })
      setArtifacts((prev) => prev.map((a) => (a.artifact_id === id ? { ...a, ...artifact } : a)))
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : String(err))
    }
  }, [sessionId])

  const removeArtifact = useCallback(async (id: string) => {
    const sid = sessionId
    if (!sid) return
    const target = artifacts.find((a) => a.artifact_id === id)
    const ok = await appConfirm({
      title: '删除产物',
      description: `删除「${target?.title || '未命名产物'}」？此操作不可恢复。`,
      confirmLabel: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteAgentArtifact(sid, id)
      setArtifacts((prev) => {
        const next = prev.filter((a) => a.artifact_id !== id)
        if (next.length === 0) setPanePref(null)
        return next
      })
      setActiveArtifactId((cur) => (cur === id ? null : cur))
    } catch (err) {
      await appAlert(err instanceof Error ? err.message : String(err))
    }
  }, [artifacts, sessionId])

  return (
    <div className="ks-agent-surface" data-empty={empty} data-drag-over={dragOver || undefined}
      onDragOver={(event) => { if (!hasLocalDrag(event)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragOver(true) }}
      onDragLeave={(event) => { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX <= rect.left || event.clientX >= rect.right || event.clientY <= rect.top || event.clientY >= rect.bottom) setDragOver(false) }}
      onDrop={receiveLocalDrop}>
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <div className="ks-agent-main flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="ks-agent-timeline-region relative min-h-0 flex-1">
            <div
              ref={listRef}
              className="ks-agent-timeline"
              aria-label="对话记录"
              onScroll={(event) => {
                const el = event.currentTarget
                const nearEnd = el.scrollHeight - el.clientHeight - el.scrollTop < 48
                followLatest.current = nearEnd
                setAtLatest(nearEnd)
              }}
            >
              {!ready ? (
                <p className="m-auto flex items-center gap-2 text-[13px] text-[#686d84]" role="status">
                  <Loader2 className="motion-safe:animate-spin" size={16} />加载会话…
                </p>
              ) : empty ? (
                <AgentEmptyState />
              ) : (
                <div className="ks-agent-lane ks-agent-history">
                  {turnGroups.map((g) => (
                    <TurnBlock
                      key={g.key}
                      nodes={g.nodes}
                      running={running && Boolean(turnId && g.key === turnId)}
                      defaultCollapsed={g.settled}
                      onConfirm={onConfirm}
                      onRewrite={rewriteUser}
                      onRegenerate={regenerateTurn}
                    />
                  ))}
                  {running && !turnId && (
                    <p className="flex items-center gap-2 py-3 text-[13px] text-[#686d84]" role="status">
                      <Loader2 className="motion-safe:animate-spin text-[#5748ce]" size={15} />正在开始处理…
                    </p>
                  )}
                </div>
              )}
            </div>
            {!atLatest && !empty && ready && (
              <button type="button" className="ks-agent-latest" onClick={scrollToLatest}>
                <ArrowDown size={14} />回到最新
              </button>
            )}
          </div>
          <div className="ks-agent-input-dock ks-agent-lane">
            <TodoDock todos={todos} />
            <form className="ks-agent-composer" onSubmit={(event) => { event.preventDefault(); void start() }}>
              {attachments.length > 0 && <div className="mb-2 flex max-h-20 flex-wrap gap-1.5 overflow-y-auto" aria-label="本轮引用资料">
                {attachments.map((item) => <span key={`${item.kind}:${item.id}`} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-[#dedbf2] bg-[#f5f3ff] px-2 py-1 text-[11px] text-[#5148a3]">
                  {item.kind === 'paper' ? <FileText size={13} /> : <NotebookPen size={13} />}<span className="max-w-48 truncate" title={item.title}>{item.title}</span>
                  <button type="button" aria-label={`移除引用 ${item.title}`} onClick={() => setAttachments((previous) => previous.filter((entry) => entry.kind !== item.kind || entry.id !== item.id))} className="ml-1 rounded hover:text-[#332a8f]"><X size={12} /></button>
                </span>)}
              </div>}
              <textarea
                ref={composerRef}
                aria-label="研究对话输入框"
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                onFocus={scrollToLatest}
                onKeyDown={onComposerKeyDown}
                rows={2}
                placeholder={running ? '输入新目标会中断当前任务…' : '输入你的研究问题或需求...'}
                disabled={!ready || creating}
              />
              <div className="ks-agent-composer-footer">
                <div className="ks-agent-composer-tools flex min-w-0 flex-wrap items-center gap-1.5">
                  {artifacts.length > 0 && !showArtifactPane && <ArtifactPaneToggle count={artifacts.length} onOpen={() => setPanePref(true)} />}
                  <button type="button" className="ks-agent-tool-plus" title="导入文献" aria-label="导入文献" onClick={() => openImport()}><Plus size={17} /></button>
                  <span className="ks-agent-tool-chip" title="当前使用研究智能体"><Sparkles size={14} />深度思考</span>
                  <button type="button" className="ks-agent-tool-chip" title="打开文献库" onClick={() => openPath('/library')}><BookOpen size={14} />文献</button>
                  <span className="ks-agent-tool-chip" title="研究助手可检索本地文献库"><Layers3 size={14} />知识库</span>
                </div>
                {running && !goal.trim() && !attachments.length ? (
                  <button type="button" className="ks-agent-send ks-agent-stop" onClick={() => void stop()}>
                    <Square size={13} fill="currentColor" />停止
                  </button>
                ) : (
                  <button type="submit" className="ks-agent-send" aria-label={running ? '中断并发送' : '发送'} disabled={(!goal.trim() && !attachments.length) || !ready || creating}>
                    <Send size={14} /><span>{running ? '中断并发送' : '发送'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
        {showArtifactPane && (
          <aside className="ks-reading-tool flex min-h-0 flex-col border-l border-[#e3e6ef] bg-white">
            <ArtifactPane className="h-full" artifacts={artifacts} activeId={activeArtifactId}
              onSelect={setActiveArtifactId} onHide={() => setPanePref(false)} onRename={renameArtifact}
              onDelete={removeArtifact} onSetStatus={setArtifactStatus} />
          </aside>
        )}
      </div>
    </div>
  )
}
