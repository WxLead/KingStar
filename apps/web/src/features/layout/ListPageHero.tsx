import type { ReactNode } from 'react'
import { desktopPageHeader } from '@/features/layout/desktopChrome'

/** Compact desktop workspace header. */
export default function ListPageHero({
  title,
  icon,
  meta,
  action,
}: {
  title: string
  icon: ReactNode
  meta?: ReactNode
  action?: ReactNode
}) {
  return (
    <header className={`${desktopPageHeader} mb-2`}>
      <div className="flex w-full items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eceafb] text-[#5e56d9]">
            {icon}
          </span>
          <div className="flex min-w-0 flex-col justify-center">
            <h1 className="truncate text-[14px] font-semibold leading-none tracking-[-0.01em] text-[#292b38]">
              {title}
            </h1>
            {meta ? <div className="mt-1 flex flex-wrap items-center gap-1.5">{meta}</div> : null}
          </div>
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
    </header>
  )
}

export function MetaChip({
  label,
  value,
  tone = 'neutral',
  active,
  onClick,
}: {
  label: string
  value: string | number
  tone?: 'neutral' | 'accent' | 'muted'
  active?: boolean
  onClick?: () => void
}) {
  const tones = {
    neutral: 'bg-[#f5f5f9] text-ink ring-transparent',
    accent: 'bg-[#efedff] text-[#5c55cf] ring-transparent',
    muted: 'bg-[#f4f5f7] text-[#777b84] ring-transparent',
  }
  const activeCls = 'bg-[#625be0] text-white ring-transparent shadow-sm'
  const className = `inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ring-1 transition ${
    active ? activeCls : tones[tone]
  } ${onClick ? 'cursor-pointer hover:opacity-90' : ''}`

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className} aria-pressed={active}>
        <span className={`text-[11px] font-medium ${active ? 'opacity-90' : 'opacity-70'}`}>{label}</span>
        <span>{value}</span>
      </button>
    )
  }

  return (
    <span className={className}>
      <span className="text-[11px] font-medium opacity-70">{label}</span>
      <span>{value}</span>
    </span>
  )
}
