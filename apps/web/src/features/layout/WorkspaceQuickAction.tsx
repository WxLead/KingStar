import { ArrowRight, Loader2, type LucideIcon } from 'lucide-react'

export function WorkspaceQuickAction({
  icon: Icon,
  title,
  description,
  tone = 'violet',
  busy = false,
  onClick,
}: {
  icon: LucideIcon
  title: string
  description: string
  tone?: 'violet' | 'mint' | 'amber' | 'blue'
  busy?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="ks-quick-action"
      data-tone={tone}
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={onClick}
    >
      <span className="ks-quick-action-icon" aria-hidden="true">
        {busy ? <Loader2 size={17} className="motion-safe:animate-spin" /> : <Icon size={17} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold leading-5 text-[#242940]">{title}</span>
        <span className="block text-[11px] leading-[1.55] text-[#666b80]">{description}</span>
      </span>
      <ArrowRight size={14} className="ks-quick-action-arrow" aria-hidden="true" />
    </button>
  )
}
