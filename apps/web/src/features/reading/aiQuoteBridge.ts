/** Bridge: literature selection → AI composer quote chip (Ctrl+L). */

export type AiQuoteSource = 'md' | 'zh'

export type AiQuotePayload = {
  text: string
  source: AiQuoteSource
}

export function quoteSourceLabel(source: AiQuoteSource): string {
  return source === 'zh' ? '译文' : 'MD'
}

/** Short preview for chip / bubble (Cursor-style ellipsis). */
export function ellipsizeQuote(text: string, max = 48): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  return `${t.slice(0, max)}…`
}
