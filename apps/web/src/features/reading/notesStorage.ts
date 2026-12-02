/** Reading-room notes: server (SQLite via BFF) + localStorage cache/migration. */

import type { JSONContent } from '@tiptap/core'
import {
  downloadTextFile,
  notesExportFilename,
  tipTapJsonToMarkdown,
} from '@/features/reading/notesExportMarkdown'
import { deleteNotes, getNotes, putNotes } from '@/services/api'

export type NoteDoc = {
  html: string
  /** TipTap JSON — preferred for Markdown export */
  json?: JSONContent
  updatedAt: number
  text?: string
}

function notesKey(uploadId: string) {
  return `start:reading-notes:${uploadId}`
}

const pendingSaves = new Map<string, Set<Promise<unknown>>>()

function trackSave<T>(uploadId: string, request: Promise<T>): Promise<T> {
  const saves = pendingSaves.get(uploadId) ?? new Set<Promise<unknown>>()
  saves.add(request)
  pendingSaves.set(uploadId, saves)
  void request.finally(() => {
    saves.delete(request)
    if (!saves.size) pendingSaves.delete(uploadId)
  }).catch(() => {})
  return request
}

export async function deleteNoteDoc(uploadId: string): Promise<void> {
  // Stop mounted editors before the DELETE request so pending autosaves cannot restore the note.
  document.dispatchEvent(new CustomEvent('ks:note-delete', { detail: uploadId }))
  try {
    await Promise.allSettled([...(pendingSaves.get(uploadId) ?? [])])
    await deleteNotes(uploadId)
    try { localStorage.removeItem(notesKey(uploadId)) } catch { /* private mode */ }
  } catch (error) {
    document.dispatchEvent(new CustomEvent('ks:note-delete-cancel', { detail: uploadId }))
    throw error
  }
}

export async function suspendNoteAutosave(uploadId: string): Promise<() => void> {
  document.dispatchEvent(new CustomEvent('ks:note-delete', { detail: uploadId }))
  await Promise.allSettled([...(pendingSaves.get(uploadId) ?? [])])
  return () => document.dispatchEvent(new CustomEvent('ks:note-delete-cancel', { detail: uploadId }))
}

export function clearNoteDocCache(uploadId: string): void {
  try { localStorage.removeItem(notesKey(uploadId)) } catch { /* private mode */ }
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function legacyTextToHtml(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('<') && trimmed.includes('>')) return trimmed
  return trimmed
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/** Rough HTML → Markdown for notes that only have HTML (pre-json saves). */
function htmlToRoughMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, '').trim()
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')

  const walkInline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || ''
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const inner = Array.from(el.childNodes).map(walkInline).join('')
    if (tag === 'strong' || tag === 'b') return `**${inner}**`
    if (tag === 'em' || tag === 'i') return `*${inner}*`
    if (tag === 's' || tag === 'del' || tag === 'strike') return `~~${inner}~~`
    if (tag === 'code') return `\`${inner}\``
    if (tag === 'a') {
      const href = el.getAttribute('href') || ''
      return href ? `[${inner}](${href})` : inner
    }
    if (tag === 'br') return '  \n'
    return inner
  }

  const blocks: string[] = []
  const push = (s: string) => {
    const t = s.trimEnd()
    if (t) blocks.push(t)
  }

  const walkBlock = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const level = Number(tag[1])
      push(`${'#'.repeat(level)} ${walkInline(el).trim()}`)
      return
    }
    if (tag === 'p') {
      push(walkInline(el))
      return
    }
    if (tag === 'blockquote') {
      const inner = walkInline(el).trim().split('\n').map((l) => `> ${l}`).join('\n')
      push(inner)
      return
    }
    if (tag === 'pre') {
      push(`\`\`\`\n${el.textContent || ''}\n\`\`\``)
      return
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li')
      items.forEach((li, i) => {
        const marker = tag === 'ol' ? `${i + 1}.` : '-'
        push(`${marker} ${walkInline(li).trim()}`)
      })
      return
    }
    if (tag === 'hr') {
      push('---')
      return
    }
    if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'body') {
      Array.from(el.childNodes).forEach(walkBlock)
      return
    }
    const text = walkInline(el).trim()
    if (text) push(text)
  }

  Array.from(doc.body.childNodes).forEach(walkBlock)
  return blocks.join('\n\n').trim()
}

function cacheLocal(uploadId: string, doc: NoteDoc) {
  try {
    localStorage.setItem(notesKey(uploadId), JSON.stringify(doc))
  } catch {
    /* quota / private mode */
  }
}

export function loadNoteDocLocal(uploadId: string): NoteDoc | null {
  try {
    const raw = localStorage.getItem(notesKey(uploadId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as NoteDoc | { id: string; text: string; updatedAt: number }[] | { text: string }
    if (Array.isArray(parsed)) {
      const html = legacyTextToHtml(parsed.map((n) => n.text).join('\n\n'))
      return html ? { html, updatedAt: Date.now() } : null
    }
    if (parsed && typeof (parsed as NoteDoc).html === 'string') {
      return parsed as NoteDoc
    }
    if (parsed && typeof (parsed as { text?: string }).text === 'string') {
      const html = legacyTextToHtml((parsed as { text: string }).text)
      return html ? { html, updatedAt: Date.now() } : null
    }
  } catch {
    /* ignore */
  }
  return null
}

/** @deprecated sync local-only — prefer fetchNoteDoc */
export function loadNoteDoc(uploadId: string): NoteDoc | null {
  return loadNoteDocLocal(uploadId)
}

export function loadNoteHtml(uploadId: string): string {
  return loadNoteDocLocal(uploadId)?.html || ''
}

/** Load from server; migrate localStorage once if server empty. */
export async function fetchNoteDoc(uploadId: string): Promise<NoteDoc | null> {
  try {
    const remote = await getNotes(uploadId)
    const remoteHtml = (remote.html || '').trim()
    if (remoteHtml || remote.json) {
      const doc: NoteDoc = {
        html: remote.html || '',
        updatedAt: remote.updated_at || Date.now(),
        ...(remote.json ? { json: remote.json as JSONContent } : {}),
      }
      cacheLocal(uploadId, doc)
      return doc
    }
  } catch {
    /* fall through to local */
  }

  const local = loadNoteDocLocal(uploadId)
  if (local && ((local.html || '').trim() || local.json)) {
    try {
      await trackSave(uploadId, putNotes(uploadId, {
        html: local.html || '',
        json: local.json,
        updated_at: local.updatedAt,
      }))
    } catch {
      /* keep local */
    }
    return local
  }
  return null
}

export type SaveNoteResult = {
  ok: boolean
  /** Saved only to localStorage (server PUT failed). */
  localOnly: boolean
  updatedAt: number
  error?: string
}

export async function saveNoteDoc(
  uploadId: string,
  html: string,
  json?: JSONContent,
): Promise<SaveNoteResult> {
  const doc: NoteDoc = {
    html,
    updatedAt: Date.now(),
    ...(json ? { json } : {}),
  }
  cacheLocal(uploadId, doc)
  try {
    await trackSave(uploadId, putNotes(uploadId, {
      html,
      json,
      updated_at: doc.updatedAt,
    }))
    return { ok: true, localOnly: false, updatedAt: doc.updatedAt }
  } catch (err) {
    return {
      ok: false,
      localOnly: true,
      updatedAt: doc.updatedAt,
      error: err instanceof Error ? err.message : '同步失败',
    }
  }
}

/** Prefer server flag on UploadItem; local cache as fallback. */
export function hasNotesContent(
  uploadId: string,
  serverFlag?: boolean | null,
): boolean {
  if (typeof serverFlag === 'boolean') return serverFlag
  const doc = loadNoteDocLocal(uploadId)
  if (!doc) return false
  const html = (doc.html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()
  if (html) return true
  if (doc.json?.content?.length) return true
  return false
}

export function notesToMarkdown(uploadId: string): string {
  const doc = loadNoteDocLocal(uploadId)
  if (!doc) return ''
  if (doc.json && Array.isArray(doc.json.content)) {
    return tipTapJsonToMarkdown(doc.json)
  }
  if (doc.html?.trim()) {
    const md = htmlToRoughMarkdown(doc.html)
    return md ? `${md}\n` : ''
  }
  return ''
}

export function exportNotesMarkdown(uploadId: string, filename: string): boolean {
  const md = notesToMarkdown(uploadId)
  if (!md.trim()) return false
  downloadTextFile(notesExportFilename(filename), md)
  return true
}
