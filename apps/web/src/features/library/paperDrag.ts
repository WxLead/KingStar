export const PAPER_DRAG_MIME = 'application/x-kingstar-paper-id'
export const NOTE_DRAG_MIME = 'application/x-kingstar-note'

export function startPaperDrag(dataTransfer: DataTransfer, uploadId: string): void {
  dataTransfer.setData(PAPER_DRAG_MIME, uploadId)
  dataTransfer.effectAllowed = 'copyMove'
}

export function startNoteDrag(dataTransfer: DataTransfer, noteId: string, title: string): void {
  dataTransfer.setData(NOTE_DRAG_MIME, JSON.stringify({ id: noteId, title }))
  dataTransfer.effectAllowed = 'copy'
}

export function isPaperDrag(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes(PAPER_DRAG_MIME)
}
