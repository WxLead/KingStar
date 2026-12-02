import { CircleDot, ListChecks, LayoutList, SlidersHorizontal, X } from 'lucide-react'
import {
  filterToolbarInner,
  toolbarIconBox,
  toolbarSurface,
} from '@/features/layout/toolbarChrome'
import { cn } from '@/lib/utils'

export type TaskFilter = 'all' | 'busy' | 'ready'

const chipBase =
  'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition duration-150'

const OPTIONS: Array<{
  id: TaskFilter
  label: string
  icon: typeof LayoutList
}> = [
  { id: 'all', label: '全部', icon: LayoutList },
  { id: 'busy', label: '进行中', icon: CircleDot },
  { id: 'ready', label: '已就绪', icon: ListChecks },
]

export default function TaskFilterBar({
  filter,
  onChange,
  counts,
}: {
  filter: TaskFilter
  onChange: (next: TaskFilter) => void
  counts: { all: number; busy: number; ready: number }
}) {
  const active = filter !== 'all'
  const countOf = (id: TaskFilter) => counts[id]

  return (
    <div className={toolbarSurface}>
      <div className={filterToolbarInner}>
        <div className="mr-0.5 flex shrink-0 items-center gap-1.5 text-[#8b91b3]">
          <span className={toolbarIconBox}>
            <SlidersHorizontal size={13} strokeWidth={2.25} />
          </span>
          <span className="hidden text-[11px] font-bold tracking-[0.08em] text-[#9aa0b8] sm:inline">
            筛选
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {OPTIONS.map((opt) => {
            const selected = filter === opt.id
            const Icon = opt.icon
            const n = countOf(opt.id)
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(opt.id)}
                className={cn(
                  chipBase,
                  selected
                    ? 'bg-[#e4e1fa] text-[#47409e] shadow-sm'
                    : 'bg-white/75 text-[#565b64] hover:bg-white hover:text-[#5851d8]',
                )}
              >
                <Icon size={12} />
                {opt.label}
                <span
                  className={cn(
                    'min-w-[16px] rounded-md px-1 py-px text-center text-[10px] font-bold tabular-nums leading-none',
                    selected ? 'bg-white/60 text-[#4f46e5]' : 'bg-[#eef0fb] text-[#4f46e5]',
                  )}
                >
                  {n}
                </span>
              </button>
            )
          })}
        </div>

        {active ? (
          <button
            type="button"
            onClick={() => onChange('all')}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded px-2 text-[11px] font-semibold text-[#858993] transition hover:bg-white hover:text-[#565b64] hover:ring-1 hover:ring-[#d8dae0]"
          >
            <X size={12} />
            清除
          </button>
        ) : null}
      </div>
    </div>
  )
}
