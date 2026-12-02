export type ArchiveScope = 'all' | 'paper' | 'note' | 'session'

let currentScope: ArchiveScope = 'all'

export function getArchiveScope(): ArchiveScope { return currentScope }

export function setArchiveScope(scope: ArchiveScope): void {
  currentScope = scope
  window.dispatchEvent(new CustomEvent<ArchiveScope>('kingstar:archive-scope', { detail: scope }))
}

export function subscribeArchiveScope(listener: (scope: ArchiveScope) => void): () => void {
  const onChange = (event: Event) => listener((event as CustomEvent<ArchiveScope>).detail)
  window.addEventListener('kingstar:archive-scope', onChange)
  return () => window.removeEventListener('kingstar:archive-scope', onChange)
}
