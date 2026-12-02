import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, CircleAlert, FileText, ListTree, Loader2, NotebookPen, Pencil, RefreshCw, X } from 'lucide-react'
import type { AgentTurnAttachment } from '@/services/api'
import { AgentMarkdown } from './AgentMarkdown'
import { CopyTextButton } from './CopyTextButton'
import { MessageIconButton } from './MessageIconButton'
import { ToolDisclosureRow } from './ToolDisclosureRow'
import type { AgentChatNode } from './types'

/** Nodes that collapse behind the turn-process control (tools / progress / intermediate). */
export function partitionTurnNodes(nodes: AgentChatNode[]): {
  leading: AgentChatNode[]
  process: AgentChatNode[]
  answers: AgentChatNode[]
  trailing: AgentChatNode[]
} {
  const leading: AgentChatNode[] = []
  const process: AgentChatNode[] = []
  const answers: AgentChatNode[] = []
  const trailing: AgentChatNode[] = []

  const assistants = nodes.filter((n) => n.kind === 'assistant')
  const lastAssistantId = assistants.length ? assistants[assistants.length - 1].id : null

  for (const n of nodes) {
    if (n.kind === 'user' || n.kind === 'confirm') {
      leading.push(n)
      continue
    }
    if (n.kind === 'error' || n.kind === 'turn_end') {
      trailing.push(n)
      continue
    }
    if (n.kind === 'tool' || n.kind === 'progress') {
      process.push(n)
      continue
    }
    if (n.kind === 'assistant') {
      if (n.streaming || n.id === lastAssistantId) answers.push(n)
      else process.push(n)
    }
  }
  return { leading, process, answers, trailing }
}

function processLabel(process: AgentChatNode[], settled: boolean, turnRunning: boolean): string {
  const tools = process.filter((n) => n.kind === 'tool').length
  const toolRunning = process.some((n) => n.kind === 'tool' && n.state === 'running')
  if (turnRunning || (!settled && toolRunning)) {
    if (toolRunning) return `执行中 · ${tools} 个工具`
    if (tools > 0) return `执行中 · 已完成 ${tools} 个工具`
    return '执行中'
  }
  if (tools > 0) return `过程 · ${tools} 个工具调用`
  if (process.length > 0) return `过程 · ${process.length} 步`
  return '过程'
}

function WorkingIndicator({ toolRunning }: { toolRunning: boolean }) {
  return (
    <div
      className="flex items-center gap-2 py-1.5 text-[13px] font-medium text-[#5c587e]"
      aria-live="polite"
    >
      <Loader2 size={15} className="shrink-0 motion-safe:animate-spin text-[#5545c4]" />
      {toolRunning ? '正在调用工具…' : '正在处理…'}
    </div>
  )
}

function UserMessageBubble({
  node,
  running,
  onRewrite,
}: {
  node: Extract<AgentChatNode, { kind: 'user' }>
  running: boolean
  onRewrite?: (turnId: string | undefined, text: string, attachments?: AgentTurnAttachment[]) => void
}) {
  const references = node.attachments ?? []
  const legacyReferenceStart = references.length ? node.text.lastIndexOf('\n\n引用：') : -1
  const messageText = legacyReferenceStart >= 0 ? node.text.slice(0, legacyReferenceStart) : node.text
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(messageText)
  const [submitting, setSubmitting] = useState(false)
  const taRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!editing) setDraft(messageText)
  }, [editing, messageText])

  useEffect(() => {
    if (!editing) return
    const el = taRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [editing])

  const cancel = () => {
    setDraft(messageText)
    setEditing(false)
  }

  const submit = () => {
    const text = draft.trim()
    if (!text || !onRewrite || submitting) return
    setSubmitting(true)
    onRewrite(node.turnId, text, references)
    setEditing(false)
    setSubmitting(false)
  }

  if (editing) {
    return (
      <div className="flex justify-end">
        <div className="ks-agent-user-width w-full">
          <textarea
            ref={taRef}
            value={draft}
            rows={2}
            disabled={submitting}
            onChange={(e) => {
              setDraft(e.target.value)
              const el = e.target
              el.style.height = 'auto'
              el.style.height = `${Math.min(el.scrollHeight, 220)}px`
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                cancel()
                return
              }
              if (e.key !== 'Enter' || e.shiftKey) return
              if (e.nativeEvent.isComposing || e.keyCode === 229) return
              e.preventDefault()
              submit()
            }}
            aria-label="编辑消息"
            className="ks-agent-user-bubble w-full resize-none focus:border-[#7767d5]"
          />
          <div className="mt-0.5 flex h-7 items-center justify-end gap-0.5">
            <MessageIconButton title="取消" onClick={cancel}>
              <X size={14} />
            </MessageIconButton>
            <MessageIconButton
              title="发送重写"
              disabled={!draft.trim() || submitting}
              onClick={submit}
            >
              <Check size={14} />
            </MessageIconButton>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="group flex justify-end">
      <div className="ks-agent-user-width min-w-0">
        <div className="ks-agent-user-bubble select-text whitespace-pre-wrap">
          {messageText}
        </div>
        {references.length > 0 && <div className="mt-1.5 flex flex-wrap justify-end gap-1.5" aria-label="引用资料">
          {references.map((reference) => <span key={`${reference.kind}:${reference.id}`} title={`${reference.kind === 'paper' ? '文献' : '笔记'} · ${reference.title}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#f2f0fa] px-2.5 py-1 text-[11px] leading-4 text-[#58527b]">
            {reference.kind === 'paper' ? <FileText size={12} className="shrink-0 text-[#6558c9]" /> : <NotebookPen size={12} className="shrink-0 text-[#6558c9]" />}
            <span className="max-w-44 truncate">{reference.title}</span>
          </span>)}
        </div>}
        <div className="ks-agent-message-actions justify-end">
          <CopyTextButton text={messageText} />
          {onRewrite ? (
            <MessageIconButton
              title="重写"
              disabled={running}
              onClick={() => {
                setDraft(messageText)
                setEditing(true)
              }}
            >
              <Pencil size={14} />
            </MessageIconButton>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function NodeView({
  node,
  running,
  onConfirm,
  onRewrite,
  onRegenerate,
}: {
  node: AgentChatNode
  running: boolean
  onConfirm?: (node: AgentChatNode, approved: boolean) => void
  onRewrite?: (turnId: string | undefined, text: string, attachments?: AgentTurnAttachment[]) => void
  onRegenerate?: (turnId?: string) => void
}): ReactNode {
  if (node.kind === 'user') {
    return <UserMessageBubble node={node} running={running} onRewrite={onRewrite} />
  }
  if (node.kind === 'assistant') {
    return (
      <article className="ks-agent-answer group">
        {node.streaming && <div className="ks-agent-answer-streaming">正在生成</div>}
        <div className="ks-agent-answer-content">
          <AgentMarkdown text={node.text} streaming={node.streaming} />
          {!node.streaming && !running && node.text.trim() && (
            <div className="ks-agent-message-actions">
              <CopyTextButton text={node.text} />
              {onRegenerate && (
                <MessageIconButton title="重新生成" onClick={() => onRegenerate(node.turnId)}>
                  <RefreshCw size={14} />
                </MessageIconButton>
              )}
            </div>
          )}
        </div>
      </article>
    )
  }
  if (node.kind === 'tool') {
    return (
      <ToolDisclosureRow
        title={node.title}
        summary={node.summary}
        state={node.state}
        bodyRaw={JSON.stringify(node.arguments ?? {}, null, 2)}
        output={node.resultText}
      />
    )
  }
  if (node.kind === 'progress') {
    return (
      <div className="flex h-7 items-center gap-2 px-1.5 text-[14px] text-[#8b91b3]">
        <span className="font-medium text-[#5a6486]">{node.title}</span>
        <span className="h-0.5 w-0.5 rounded-full bg-[#b0b7cc]" />
        <span className="truncate">{node.message}</span>
      </div>
    )
  }
  if (node.kind === 'error') {
    return (
      <div className="flex items-start gap-2 py-2 text-[13px] text-[#982e29]">
        <CircleAlert size={15} className="mt-0.5 shrink-0" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{node.message || '错误'}</span>
      </div>
    )
  }
  if (node.kind === 'confirm') {
    return (
      <div className="rounded-xl border border-[#e0d9f6] bg-[#fcfaff] px-3 py-2.5">
        <div className="text-[13px] font-semibold text-[#60528a]">需要确认</div>
        <div className="mt-1 text-[14px] text-ink">{node.message}</div>
        {running && onConfirm ? (
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => onConfirm(node, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#5143bf] px-3 py-1.5 text-[13px] font-semibold text-white"
            >
              <Check size={14} />
              继续
            </button>
            <button
              type="button"
              onClick={() => onConfirm(node, false)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#e4e6f0] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#6a70a0]"
            >
              <X size={14} />
              拒绝
            </button>
          </div>
        ) : null}
      </div>
    )
  }
  if (node.kind === 'turn_end') {
    return (
      <div className="flex items-center gap-1.5 pt-1 text-[11px] text-[#686f84]">
        {node.status === 'done' && <Check size={12} className="text-[#338268]" />}
        {node.status === 'done' ? '已完成' : `结束 · ${node.status}`}
      </div>
    )
  }
  return null
}

export function TurnBlock({
  nodes,
  running,
  defaultCollapsed,
  onConfirm,
  onRewrite,
  onRegenerate,
}: {
  nodes: AgentChatNode[]
  running: boolean
  defaultCollapsed: boolean
  onConfirm?: (node: AgentChatNode, approved: boolean) => void
  onRewrite?: (turnId: string | undefined, text: string, attachments?: AgentTurnAttachment[]) => void
  onRegenerate?: (turnId?: string) => void
}) {
  const parts = useMemo(() => partitionTurnNodes(nodes), [nodes])
  const settled =
    parts.trailing.some((n) => n.kind === 'turn_end') ||
    (!running && parts.process.every((n) => n.kind !== 'tool' || n.state !== 'running'))
  const [collapsed, setCollapsed] = useState(defaultCollapsed && parts.process.length > 0 && !running)

  const toolRunning = parts.process.some((n) => n.kind === 'tool' && n.state === 'running')
  const streaming = parts.answers.some((n) => n.kind === 'assistant' && n.streaming)
  const showWorking = running && !settled && !streaming

  useEffect(() => {
    if (running) setCollapsed(false)
  }, [running])

  useEffect(() => {
    if (settled && defaultCollapsed && parts.process.length > 0) setCollapsed(true)
  }, [settled, defaultCollapsed, parts.process.length])

  const showFold =
    parts.process.length > 0 &&
    (parts.answers.length > 0 || parts.trailing.some((n) => n.kind === 'turn_end') || running)

  const nodeProps = { running, onConfirm, onRewrite, onRegenerate }

  return (
    <section aria-label="对话轮次" className="ks-agent-turn">
      {parts.leading.map((n) => (
        <NodeView key={n.id} node={n} {...nodeProps} />
      ))}

      {showFold ? (
        <div className="ks-agent-process">
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((v) => !v)}
            className="flex min-h-8 flex-wrap items-center gap-2 rounded-md px-2 text-left text-[12px] font-medium text-[#555776] hover:bg-[#eeedf8]"
          >
            <ListTree size={14} className="text-[#6558ba]" />
            <span>{processLabel(parts.process, settled, running)}</span>
            {running ? <Loader2 size={12} className="motion-safe:animate-spin text-[#6558ba]" /> : null}
            {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          </button>
          {!collapsed ? (
            <div className="mt-1 space-y-0.5 pl-2">
              {parts.process.map((n) => (
                <NodeView key={n.id} node={n} {...nodeProps} />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        parts.process.map((n) => <NodeView key={n.id} node={n} {...nodeProps} />)
      )}

      {parts.answers.map((n) => (
        <NodeView key={n.id} node={n} {...nodeProps} />
      ))}
      {showWorking ? <WorkingIndicator toolRunning={toolRunning} /> : null}
      {parts.trailing.map((n) => (
        <NodeView key={n.id} node={n} {...nodeProps} />
      ))}
    </section>
  )
}
