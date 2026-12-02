export type WorkbenchEditorKind = 'assistant' | 'paper' | 'note' | 'import' | 'parse' | 'library' | 'archive' | 'tasks' | 'settings'

export type WorkbenchEditor = {
  id: string
  kind: WorkbenchEditorKind
  title: string
  route: string
  resourceId?: string
  noteTitleSource?: 'content' | 'manual'
}

export type WorkbenchGroup = {
  id: string
  editorIds: string[]
  activeEditorId: string | null
}

type Orientation = 'horizontal' | 'vertical'
type PanelLayout = Record<string, number>
export type WorkbenchLayout = 'columns' | 'rows' | 'triple-columns' | 'triple-rows' | 'quad-columns' | 'quad-rows' | 'left-main' | 'right-main' | 'top-main' | 'bottom-main' | 'grid'
export type DropZone = 'center' | 'left' | 'right' | 'top' | 'bottom'

export type WorkbenchState = {
  editors: Record<string, WorkbenchEditor>
  groups: WorkbenchGroup[]
  activeGroupId: string
  orientation: Orientation
  layoutPreset?: WorkbenchLayout
  layouts: Record<string, PanelLayout>
}

export const MAX_GROUPS = 4
const DEFAULT_NOTE_TITLE = '新笔记'

const tools: Record<string, WorkbenchEditor> = {
  '/': { id: 'assistant', kind: 'assistant', title: '研究助手', route: '/' },
  '/import': { id: 'import', kind: 'import', title: '导入文献', route: '/import' },
  '/parse': { id: 'parse', kind: 'parse', title: 'MinerU 解析', route: '/parse' },
  '/library': { id: 'library', kind: 'library', title: '文献库', route: '/library' },
  '/archive': { id: 'archive', kind: 'archive', title: '归档记录', route: '/archive' },
  '/tasks': { id: 'tasks', kind: 'tasks', title: '任务队列', route: '/tasks' },
  '/settings': { id: 'settings', kind: 'settings', title: '设置', route: '/settings' },
}

const workspaceEditorIds = new Set(Object.values(tools).map((editor) => editor.id))

export function isWorkspaceEditor(editor: WorkbenchEditor): boolean {
  return workspaceEditorIds.has(editor.id)
}

const resourceRoutes: Array<{
  prefix: string
  id: string
  kind: WorkbenchEditorKind
  title: string
}> = [
  { prefix: '/session/', id: 'session', kind: 'assistant', title: '研究会话' },
  { prefix: '/read/', id: 'paper', kind: 'paper', title: '论文' },
  { prefix: '/note/paper/', id: 'paper-note', kind: 'note', title: '论文笔记' },
  { prefix: '/note/', id: 'note', kind: 'note', title: DEFAULT_NOTE_TITLE },
  { prefix: '/parse/', id: 'parse', kind: 'parse', title: '版面解析' },
]

export function editorForPath(pathname: string): WorkbenchEditor | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (Object.hasOwn(tools, path)) return tools[path]
  const entry = resourceRoutes.find(({ prefix }) => path.startsWith(prefix))
  if (!entry) return null
  try {
    const segment = path.slice(entry.prefix.length)
    if (!segment || segment.includes('/')) return null
    const id = decodeURIComponent(segment)
    return {
      id: `${entry.id}:${id}`,
      kind: entry.kind,
      title: entry.title,
      route: entry.prefix + encodeURIComponent(id),
      resourceId: entry.id === 'note' ? `scratch:${id}` : id,
    }
  } catch {
    return null
  }
}

export const defaultWorkbench: WorkbenchState = {
  editors: { assistant: tools['/'] },
  groups: [{ id: 'group-main', editorIds: ['assistant'], activeEditorId: 'assistant' }],
  activeGroupId: 'group-main',
  orientation: 'horizontal',
  layoutPreset: 'columns',
  layouts: {},
}

export function layoutForGroups(layout: WorkbenchLayout, count: number): WorkbenchLayout {
  if (count < 3) return layout === 'rows' || layout === 'triple-rows' || layout === 'quad-rows' || layout === 'top-main' || layout === 'bottom-main' ? 'rows' : 'columns'
  if (count === 3 && (layout === 'grid' || layout === 'quad-columns' || layout === 'columns')) return 'triple-columns'
  if (count === 3 && (layout === 'quad-rows' || layout === 'rows')) return 'triple-rows'
  if (count === 4 && (layout === 'triple-columns' || layout === 'columns')) return 'quad-columns'
  if (count === 4 && (layout === 'triple-rows' || layout === 'rows')) return 'quad-rows'
  if (count === 4 && layout.includes('main')) return 'grid'
  return layout
}

export function applyWorkbenchLayout(state: WorkbenchState, layout: WorkbenchLayout): WorkbenchState {
  const count = layout === 'grid' || layout.startsWith('quad-') ? 4 : layout.includes('main') || layout.startsWith('triple-') ? 3 : 2
  const active = state.groups.find(({ id }) => id === state.activeGroupId)?.activeEditorId
  const all = state.groups.flatMap(({ editorIds }) => editorIds)
  if (all.length < count) return state
  const ordered = active ? [active, ...all.filter((id) => id !== active)] : all
  const groups: WorkbenchGroup[] = Array.from({ length: count }, (_, index) => ({
    id: state.groups[index]?.id ?? `group-${crypto.randomUUID()}`,
    editorIds: [],
    activeEditorId: null,
  }))
  ordered.forEach((id, index) => groups[index % count].editorIds.push(id))
  for (const group of groups) group.activeEditorId = group.editorIds[0] ?? null
  return {
    ...state,
    groups,
    activeGroupId: groups[0].id,
    orientation: layout === 'rows' || layout === 'triple-rows' || layout === 'quad-rows' || layout === 'top-main' || layout === 'bottom-main' ? 'vertical' : 'horizontal',
    layoutPreset: layout,
  }
}

export function moveEditorInWorkbench(
  state: WorkbenchState,
  editorId: string,
  targetGroupId: string,
  zone: DropZone,
): WorkbenchState {
  const source = state.groups.find(({ editorIds }) => editorIds.includes(editorId))
  const target = state.groups.find(({ id }) => id === targetGroupId)
  if (!source || !target) return state
  if (zone === 'center' && source.id === target.id) return state
  const remaining = state.groups.map((group) => {
    const editorIds = group.editorIds.filter((id) => id !== editorId)
    return { ...group, editorIds, activeEditorId: group.activeEditorId === editorId ? editorIds[0] ?? null : group.activeEditorId }
  })
  if (zone === 'center') {
    const groups = remaining.map((group) => group.id === target.id
      ? { ...group, editorIds: [...group.editorIds, editorId], activeEditorId: editorId } : group)
      .filter((group) => group.editorIds.length > 0)
    const layout = layoutForGroups(state.layoutPreset ?? (state.orientation === 'horizontal' ? 'columns' : 'rows'), groups.length)
    return { ...state, groups, activeGroupId: target.id, layoutPreset: layout }
  }
  if (state.groups.length >= MAX_GROUPS && source.editorIds.length > 1) return state
  const groups = remaining.filter((group) => group.editorIds.length > 0)
  const targetIndex = groups.findIndex(({ id }) => id === target.id)
  if (targetIndex < 0) return state
  const newGroup = { id: `group-${crypto.randomUUID()}`, editorIds: [editorId], activeEditorId: editorId }
  groups.splice(targetIndex + (zone === 'right' || zone === 'bottom' ? 1 : 0), 0, newGroup)
  const count = groups.length
  const vertical = zone === 'top' || zone === 'bottom'
  let layout: WorkbenchLayout = count === 4 ? (vertical ? 'quad-rows' : 'quad-columns')
    : count === 3 ? (vertical ? 'triple-rows' : 'triple-columns')
    : vertical ? 'rows' : 'columns'
  if (count === 3 && state.groups.length === 2) {
    const main = groups.find(({ id }) => id !== target.id && id !== newGroup.id)
    const splitTarget = groups.find(({ id }) => id === target.id)
    if (main && splitTarget && state.orientation === 'horizontal' && vertical) {
      groups.splice(0, groups.length, main, ...(zone === 'top' ? [newGroup, splitTarget] : [splitTarget, newGroup]))
      layout = state.groups[0].id === target.id ? 'right-main' : 'left-main'
    } else if (main && splitTarget && state.orientation === 'vertical' && !vertical) {
      groups.splice(0, groups.length, main, ...(zone === 'left' ? [newGroup, splitTarget] : [splitTarget, newGroup]))
      layout = state.groups[0].id === target.id ? 'bottom-main' : 'top-main'
    }
  }
  if (count === 4 && state.groups.length === 3 && target.id === state.groups[0].id) {
    const current = state.layoutPreset
    const main = groups.find(({ id }) => id === target.id)
    const sideA = groups.find(({ id }) => id === state.groups[1].id)
    const sideB = groups.find(({ id }) => id === state.groups[2].id)
    if (main && sideA && sideB && vertical && (current === 'left-main' || current === 'right-main')) {
      const top = zone === 'top' ? newGroup : main
      const bottom = zone === 'bottom' ? newGroup : main
      groups.splice(0, groups.length, ...(current === 'left-main'
        ? [top, sideA, bottom, sideB] : [sideA, top, sideB, bottom]))
      layout = 'grid'
    } else if (main && sideA && sideB && !vertical && (current === 'top-main' || current === 'bottom-main')) {
      const left = zone === 'left' ? newGroup : main
      const right = zone === 'right' ? newGroup : main
      groups.splice(0, groups.length, ...(current === 'top-main'
        ? [left, right, sideA, sideB] : [sideA, sideB, left, right]))
      layout = 'grid'
    }
  }
  const flat = layout === 'columns' || layout === 'rows' || layout.startsWith('triple-') || layout.startsWith('quad-')
  const previousSizes = state.layouts[state.layoutPreset ?? state.orientation] ?? state.layouts[state.orientation]
  const targetSize = previousSizes?.[target.id] ?? 100 / state.groups.length
  const sizes = Object.fromEntries(groups.map(({ id }) => [id, id === newGroup.id || id === target.id
    ? targetSize / 2 : previousSizes?.[id] ?? 100 / state.groups.length]))
  const sum = Object.values(sizes).reduce((total, value) => total + value, 0)
  if (sum > 0) for (const id of Object.keys(sizes)) sizes[id] = sizes[id] * 100 / sum
  return {
    ...state, groups, activeGroupId: newGroup.id, layoutPreset: layout,
    orientation: layout === 'rows' || layout === 'triple-rows' || layout === 'quad-rows' || layout === 'top-main' || layout === 'bottom-main' ? 'vertical' : 'horizontal',
    layouts: flat ? { ...state.layouts, [layout]: sizes } : state.layouts,
  }
}

export function getActiveEditor(state: WorkbenchState) {
  const group = state.groups.find(({ id }) => id === state.activeGroupId)
  return group?.activeEditorId ? state.editors[group.activeEditorId] : undefined
}

/** Navigation follows an existing tab, or uses a neighboring pane when research chat is active. */
export function groupForNavigation(state: WorkbenchState, editor: WorkbenchEditor): string {
  const existing = state.groups.find(({ editorIds }) => editorIds.includes(editor.id))
  if (existing) return existing.id
  const active = state.groups.find(({ id }) => id === state.activeGroupId) ?? state.groups[0]
  if (state.groups.length < 2) return active.id
  const activeKind = active.activeEditorId ? state.editors[active.activeEditorId]?.kind : undefined
  if (editor.kind === 'assistant') {
    return state.groups.find((group) => group.editorIds.some((id) => state.editors[id]?.kind === 'assistant'))?.id ?? active.id
  }
  if (activeKind === 'assistant') {
    return state.groups.find((group) => group.id !== active.id && group.activeEditorId && state.editors[group.activeEditorId]?.kind !== 'assistant')?.id
      ?? state.groups.find((group) => group.id !== active.id)?.id ?? active.id
  }
  return active.id
}

export function updateNoteTitle(
  state: WorkbenchState,
  editorId: string,
  text: string,
  source: 'content' | 'manual',
): WorkbenchState {
  const editor = state.editors[editorId]
  if (editor?.kind !== 'note') return state
  if (source === 'content' && !editorId.startsWith('note:')) return state
  if (source === 'content' && editor.noteTitleSource === 'manual') return state

  let title = text.trim()
  if (source === 'content') {
    title = title.replace(/\s+/g, ' ')
    const characters = Array.from(title)
    if (characters.length > 24) title = `${characters.slice(0, 24).join('').trimEnd()}…`
    title ||= DEFAULT_NOTE_TITLE
  }
  if (!title || title === editor.title) return state
  return { ...state, editors: { ...state.editors, [editorId]: { ...editor, title, noteTitleSource: source } } }
}

export function openInWorkbench(
  state: WorkbenchState,
  editor: WorkbenchEditor,
  requestedGroupId = state.activeGroupId,
) {
  const existingGroup = state.groups.find((group) => group.editorIds.includes(editor.id))
  const group = existingGroup || state.groups.find(({ id }) => id === requestedGroupId)
    || state.groups.find(({ id }) => id === state.activeGroupId) || state.groups[0]
  if (group.activeEditorId === editor.id && state.activeGroupId === group.id) return state
  return {
    ...state,
    editors: { ...state.editors, [editor.id]: state.editors[editor.id] ?? editor },
    activeGroupId: group.id,
    groups: state.groups.map((entry) => entry === group ? {
      ...entry,
      editorIds: existingGroup ? entry.editorIds : [...entry.editorIds, editor.id],
      activeEditorId: editor.id,
    } : entry),
  }
}

/** Reuse one navigation tab within the chosen pane; preserve every other pane. */
export function openWorkspaceInWorkbench(
  state: WorkbenchState,
  editor: WorkbenchEditor,
  requestedGroupId = state.activeGroupId,
): WorkbenchState {
  const group = state.groups.find(({ editorIds }) => editorIds.includes(editor.id))
    ?? state.groups.find(({ id }) => id === requestedGroupId)
    ?? state.groups.find(({ id }) => id === state.activeGroupId) ?? state.groups[0]
  const editors = { ...state.editors }
  for (const id of group.editorIds) if (workspaceEditorIds.has(id) && id !== editor.id) delete editors[id]
  editors[editor.id] = editor
  const groups = state.groups.map((entry) => {
    if (entry.id !== group.id) return entry
    const resources = entry.editorIds.filter((id) => !workspaceEditorIds.has(id))
    return { ...entry, editorIds: [editor.id, ...resources], activeEditorId: editor.id }
  })
  return {
    ...state,
    editors,
    activeGroupId: group.id,
    groups,
    layoutPreset: layoutForGroups(state.layoutPreset ?? (state.orientation === 'horizontal' ? 'columns' : 'rows'), groups.length),
  }
}

function compactWorkspaceTabs(state: WorkbenchState): WorkbenchState {
  const groups = state.groups.map((group) => {
    const preferred = group.activeEditorId && workspaceEditorIds.has(group.activeEditorId)
      ? group.activeEditorId : group.editorIds.find((id) => workspaceEditorIds.has(id))
    const editorIds = group.editorIds.filter((id) => !workspaceEditorIds.has(id) || id === preferred)
    return { ...group, editorIds, activeEditorId: group.activeEditorId && editorIds.includes(group.activeEditorId) ? group.activeEditorId : editorIds[0] ?? null }
  })
  const assigned = new Set(groups.flatMap(({ editorIds }) => editorIds))
  return {
    ...state,
    editors: Object.fromEntries(Object.entries(state.editors).filter(([id]) => assigned.has(id) || id.startsWith('note:') || id.startsWith('paper-note:'))),
    groups,
  }
}

export function closeInWorkbench(state: WorkbenchState, groupId: string, editorId: string) {
  const group = state.groups.find(({ id }) => id === groupId)
  const index = group?.editorIds.indexOf(editorId) ?? -1
  if (!group || index < 0) return state
  const editorIds = group.editorIds.filter((id) => id !== editorId)
  const activeEditorId = group.activeEditorId === editorId
    ? editorIds[index] ?? editorIds[index - 1] ?? null
    : group.activeEditorId
  const editors = { ...state.editors }
  // Notes remain discoverable in the resource explorer after closing their tabs.
  if (!editorId.startsWith('note:') && !editorId.startsWith('paper-note:')) delete editors[editorId]
  return {
    ...state,
    editors,
    groups: state.groups.map((entry) => entry === group ? { ...entry, editorIds, activeEditorId } : entry),
  }
}

export function forgetNoteInWorkbench(state: WorkbenchState, editorId: string): WorkbenchState {
  const editor = state.editors[editorId]
  if (editor?.kind !== 'note') return state
  const editors = { ...state.editors }
  delete editors[editorId]
  return {
    ...state,
    editors,
    groups: state.groups.map((group) => {
      const index = group.editorIds.indexOf(editorId)
      if (index < 0) return group
      const editorIds = group.editorIds.filter((id) => id !== editorId)
      return {
        ...group,
        editorIds,
        activeEditorId: group.activeEditorId === editorId
          ? editorIds[index] ?? editorIds[index - 1] ?? null : group.activeEditorId,
      }
    }),
  }
}

export function forgetPaperInWorkbench(state: WorkbenchState, uploadId: string): WorkbenchState {
  const removed = new Set(Object.values(state.editors)
    .filter((editor) => editor.resourceId === uploadId && (editor.kind === 'paper' || editor.kind === 'parse' || editor.kind === 'note'))
    .map((editor) => editor.id))
  if (!removed.size) return state
  const editors = Object.fromEntries(Object.entries(state.editors).filter(([id]) => !removed.has(id)))
  return {
    ...state,
    editors,
    groups: state.groups.map((group) => {
      const editorIds = group.editorIds.filter((id) => !removed.has(id))
      return {
        ...group,
        editorIds,
        activeEditorId: group.activeEditorId && !removed.has(group.activeEditorId)
          ? group.activeEditorId : editorIds[0] ?? null,
      }
    }),
  }
}

export function closeWorkbenchGroup(state: WorkbenchState, groupId: string) {
  const index = state.groups.findIndex(({ id }) => id === groupId)
  if (index < 0 || state.groups.length <= 1) return state
  const source = state.groups[index]
  const neighbor = state.groups[index - 1] ?? state.groups[index + 1]
  const target = state.activeGroupId === groupId ? neighbor
    : state.groups.find(({ id }) => id === state.activeGroupId) ?? neighbor
  const groups = state.groups.filter((group) => group !== source).map((group) => group === target ? {
    ...group,
    editorIds: [...group.editorIds, ...source.editorIds],
    activeEditorId: state.activeGroupId === groupId
      ? source.activeEditorId ?? group.activeEditorId
      : group.activeEditorId ?? source.activeEditorId,
  } : group)
  return { ...state, groups, activeGroupId: target.id }
}

export function restoreWorkbench(raw: string | null): WorkbenchState {
  if (!raw) return defaultWorkbench
  try {
    const data = JSON.parse(raw) as Partial<WorkbenchState>
    if (!Array.isArray(data.groups) || !data.editors) return defaultWorkbench

    const editors: WorkbenchState['editors'] = {}
    for (const previous of Object.values(data.editors)) {
      if (typeof previous?.route !== 'string') continue
      const editor = editorForPath(previous.route)
      if (!editor || editor.id !== previous.id) continue
      const title = typeof previous.title === 'string' ? previous.title.trim() || editor.title : editor.title
      const restored = { ...editor, title }
      if (editor.kind === 'note') {
        if (previous.noteTitleSource === 'content') restored.noteTitleSource = 'content'
        else if (previous.noteTitleSource === 'manual' || title !== DEFAULT_NOTE_TITLE) restored.noteTitleSource = 'manual'
      }
      editors[editor.id] = restored
    }

    const assigned = new Set<string>()
    const groupIds = new Set<string>()
    const groups: WorkbenchGroup[] = []
    for (const group of data.groups) {
      if (!group || typeof group.id !== 'string' || groupIds.has(group.id) || !Array.isArray(group.editorIds)) continue
      groupIds.add(group.id)
      const editorIds = group.editorIds.filter((id) => {
        if (!Object.hasOwn(editors, id) || assigned.has(id)) return false
        assigned.add(id)
        return true
      })
      groups.push({
        id: group.id,
        editorIds,
        activeEditorId: group.activeEditorId && editorIds.includes(group.activeEditorId)
          ? group.activeEditorId : editorIds[0] ?? null,
      })
      if (groups.length === MAX_GROUPS) break
    }
    if (!groups.length) return defaultWorkbench
    return compactWorkspaceTabs({
      editors: Object.fromEntries(Object.entries(editors).filter(([id]) => assigned.has(id) || id.startsWith('note:') || id.startsWith('paper-note:'))),
      groups,
      activeGroupId: groups.find(({ id }) => id === data.activeGroupId)?.id ?? groups[0].id,
      orientation: data.orientation === 'vertical' ? 'vertical' : 'horizontal',
      layoutPreset: data.layoutPreset === 'columns' || data.layoutPreset === 'rows' || data.layoutPreset === 'triple-columns' || data.layoutPreset === 'triple-rows' || data.layoutPreset === 'quad-columns' || data.layoutPreset === 'quad-rows' || data.layoutPreset === 'left-main' || data.layoutPreset === 'right-main' || data.layoutPreset === 'top-main' || data.layoutPreset === 'bottom-main' || data.layoutPreset === 'grid' ? layoutForGroups(data.layoutPreset, groups.length) : data.orientation === 'vertical' ? 'rows' : 'columns',
      layouts: data.layouts ?? {},
    })
  } catch {
    return defaultWorkbench
  }
}
