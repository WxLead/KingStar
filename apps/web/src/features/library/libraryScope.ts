export type LibraryScope = 'all' | 'recent' | 'favorites' | 'notes' | `folder:${string}` | `tag:${string}`

const KEY = 'kingstar:library-scope'

export function getLibraryScope(): LibraryScope {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'recent' || value === 'favorites' || value === 'notes' || value?.startsWith('folder:') || value?.startsWith('tag:') ? value as LibraryScope : 'all'
  } catch {
    return 'all'
  }
}

export function setLibraryScope(scope: LibraryScope): void {
  try { localStorage.setItem(KEY, scope) } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent<LibraryScope>('kingstar:library-scope', { detail: scope }))
}

export function subscribeLibraryScope(listener: (scope: LibraryScope) => void): () => void {
  const onScope = (event: Event) => listener((event as CustomEvent<LibraryScope>).detail)
  window.addEventListener('kingstar:library-scope', onScope)
  return () => window.removeEventListener('kingstar:library-scope', onScope)
}
