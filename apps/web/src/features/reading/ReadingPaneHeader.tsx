/** Shared pane chrome for reading room columns. */
import type { HTMLAttributes, ReactNode } from 'react'
import { ChevronRight, PanelLeftClose } from 'lucide-react'
import { desktopIconButton, desktopPaneHeader } from '@/features/layout/desktopChrome'

export default function ReadingPaneHeader({
  title,
  meta,
  actions,
  onCollapse,
  compact = false,
}: {
  title: string
  meta?: ReactNode
  actions?: ReactNode
  /** Collapse this reading-room column */
  onCollapse?: () => void
  compact?: boolean
}) {
  return (
    <div className={`${desktopPaneHeader} ${compact ? 'h-9 border-b border-[#e3e6ef] bg-[#f8f9fc] px-2' : ''} justify-between gap-3 overflow-hidden`}>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="truncate text-[12px] font-semibold leading-none text-[#30333a]">
          {title}
        </span>
        {meta ? (
          <span className="hidden truncate text-[12px] leading-none text-[#9aa0b8] xl:inline">
            {meta}
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {actions}
        {onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            aria-label={`折叠${title}`}
            className={desktopIconButton}
          >
            <PanelLeftClose size={15} />
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** Narrow vertical rail when a reading column is collapsed. */
export function CollapsedPaneRail({
  label,
  onExpand,
}: {
  label: string
  onExpand: () => void
}) {
  return (
    <button
      type="button"
      onClick={onExpand}
      className="group relative flex h-full w-full flex-col items-center justify-center gap-3 overflow-hidden bg-[#f6f6f9] transition-colors duration-150 hover:bg-[#efeff6]"
      aria-label={`展开${label}`}
    >
      <span
        aria-hidden
        className="absolute inset-y-3 left-1/2 w-3 -translate-x-1/2 rounded-full bg-white/55 transition group-hover:bg-white"
      />
      <span className="relative z-[1] flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#8b91b3] shadow-sm transition duration-150 group-hover:text-[#4f46e5]">
        <ChevronRight size={15} strokeWidth={2.25} className="translate-x-px" />
      </span>
      <span
        className="relative z-[1] text-[11px] font-semibold tracking-[0.2em] text-[#6a707a] transition-colors duration-150 group-hover:text-[#4f46e5]"
        style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
      >
        {label}
      </span>
    </button>
  )
}

/** Keep pane content mounted; crossfade with collapsed rail for smoother collapse. */
export function PaneFrame({
  collapsed,
  label,
  onExpand,
  children,
}: {
  collapsed: boolean
  label: string
  onExpand: () => void
  children: ReactNode
}) {
  return (
    <div className="relative h-full w-full min-w-0 overflow-hidden">
      <div
        className={`h-full w-full will-change-[opacity,transform] transition-[opacity,transform] duration-200 ease-out ${
          collapsed
            ? 'pointer-events-none invisible absolute inset-0 scale-[0.98] opacity-0'
            : 'relative opacity-100'
        }`}
        aria-hidden={collapsed}
        // When collapsed, fully disable the content subtree so it cannot steal focus/input.
        {...(collapsed ? ({ inert: true } as HTMLAttributes<HTMLDivElement>) : null)}
      >
        {children}
      </div>
      {/* Only mount the rail while collapsed — an opacity-0 overlay still intercepts clicks
          because button children default to pointer-events:auto. */}
      {collapsed ? (
        <div className="absolute inset-0 z-20">
          <CollapsedPaneRail label={label} onExpand={onExpand} />
        </div>
      ) : null}
    </div>
  )
}
