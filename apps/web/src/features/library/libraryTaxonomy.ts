type Taxonomy = { folders: string[]; tags: string[] }

const KEY = 'kingstar:library-taxonomy'
const EVENT = 'kingstar:library-taxonomy-change'

export function getLibraryTaxonomy(): Taxonomy {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Taxonomy>
    return {
      folders: Array.isArray(value.folders) ? value.folders.filter((name): name is string => typeof name === 'string' && !!name.trim()) : [],
      tags: Array.isArray(value.tags) ? value.tags.filter((name): name is string => typeof name === 'string' && !!name.trim()) : [],
    }
  } catch {
    return { folders: [], tags: [] }
  }
}

export function addLibraryTaxonomy(kind: keyof Taxonomy, name: string): void {
  const taxonomy = getLibraryTaxonomy()
  const normalized = name.trim().replace(/^#/, '')
  if (!normalized || taxonomy[kind].includes(normalized)) return
  taxonomy[kind] = [...taxonomy[kind], normalized]
  localStorage.setItem(KEY, JSON.stringify(taxonomy))
  window.dispatchEvent(new Event(EVENT))
}

export function subscribeLibraryTaxonomy(listener: () => void): () => void {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
