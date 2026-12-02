import { paperDisplayTitle, type AgentSessionSummary, type UploadItem } from '@/services/api'
import type { WorkbenchEditor } from './workbenchState'

export function editorLabel(editor: WorkbenchEditor, items: UploadItem[], sessions: AgentSessionSummary[]) {
  if (editor.id.startsWith('session:')) {
    return sessions.find(({ session_id }) => session_id === editor.resourceId)?.title?.trim() || editor.title
  }
  const paper = items.find(({ upload_id }) => upload_id === editor.resourceId)
  if (!paper) return editor.title
  const title = paperDisplayTitle(paper)
  if (editor.kind === 'note') return editor.noteTitleSource === 'manual' ? editor.title : `${title} · 笔记`
  if (editor.kind === 'parse') return `${title} · 版面`
  return title
}
