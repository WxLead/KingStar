import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  Filter,
  RotateCcw,
  Search,
  Tags,
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { UploadItem } from '@/services/api'
import { paperVenueType, paperYear } from '@/features/library/shelfArrange'

const scopeOptions = [
  ['all', '全部'], ['favorites', '收藏'], ['recent', '最近阅读'],
  ['notes', '含笔记'], ['untranslated', '待翻译'],
] as const

export type ShelfFilters = {
  scope: (typeof scopeOptions)[number][0]
  tags: string[]
  venueTypes: string[]
  years: number[]
}

// eslint-disable-next-line react-refresh/only-export-components -- Shared filter model lives beside its UI.
export const EMPTY_SHELF_FILTERS: ShelfFilters = {
  scope: 'all',
  tags: [],
  venueTypes: [],
  years: [],
}

const VENUE_TYPE_LABEL: Record<string, string> = {
  journal: '期刊',
  conference: '会议',
  preprint: '预印本',
  other: '其他',
}

// eslint-disable-next-line react-refresh/only-export-components -- Shared filter model lives beside its UI.
export function countShelfFilters(f: ShelfFilters): number {
  return Number(f.scope !== 'all') + f.tags.length + f.venueTypes.length + f.years.length
}

// eslint-disable-next-line react-refresh/only-export-components -- Shared filter model lives beside its UI.
export function applyShelfFilters(items: UploadItem[], f: ShelfFilters): UploadItem[] {
  return items.filter((item) => {
    if (f.venueTypes.length > 0) {
      const vt = paperVenueType(item)
      const norm = vt === 'unknown' ? 'other' : vt
      if (!f.venueTypes.includes(norm)) return false
    }
    if (f.years.length > 0) {
      const y = paperYear(item)
      if (y == null || !f.years.includes(y)) return false
    }
    if (f.tags.length > 0) {
      const tags = (item.tags || []).map((t) => t.toLowerCase())
      if (!f.tags.every((t) => tags.includes(t.toLowerCase()))) return false
    }
    return true
  })
}

function toggleIn<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value]
}

function OptionRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string
  hint?: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onToggle}
      className={cn(
        'flex w-full items-center gap-2.5 px-3 py-2 text-left transition',
        checked ? 'bg-[#f3f4fc]' : 'hover:bg-[#f8f9fd]',
      )}
    >
      <span
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition',
          checked
            ? 'border-[#4f46e5] bg-[#4f46e5] text-white'
            : 'border-[#d7dae9] bg-white text-transparent',
        )}
      >
        <Check size={10} strokeWidth={3} />
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#2f3358]">{label}</span>
      {hint ? (
        <span className="shrink-0 text-[11px] font-medium tabular-nums text-[#9aa0b8]">{hint}</span>
      ) : null}
    </button>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="px-3.5 pb-1 pt-2.5 text-[11px] font-bold tracking-wide text-[#9aa0b8]">{children}</p>
  )
}

function CombinedFilterPanel({
  facets,
  filters,
  onChange,
  tagQuery,
  setTagQuery,
  filteredTags,
  showScope,
}: {
  facets: {
    tags: Array<[string, number]>
    years: Array<[number, number]>
    venueTypes: Array<readonly [string, number]>
  }
  filters: ShelfFilters
  onChange: (next: ShelfFilters) => void
  tagQuery: string
  setTagQuery: (q: string) => void
  filteredTags: Array<[string, number]>
  showScope: boolean
}) {
  return (
    <div className="max-h-[min(24rem,70vh)] overflow-y-auto overscroll-contain pb-1.5 [scrollbar-width:thin]">
      {showScope && <><SectionTitle>文献范围</SectionTitle>
      <div role="group" aria-label="文献范围" className="flex flex-wrap gap-1 px-3 pb-1">
        {scopeOptions.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filters.scope === value}
            onClick={() => onChange({ ...filters, scope: value })}
            className="rounded-md px-2 py-1 text-[12px] text-[#575e73] hover:bg-[#f1f1f8] aria-pressed:bg-[#ece9fb] aria-pressed:font-semibold aria-pressed:text-[#514bc2]"
          >
            {label}
          </button>
        ))}
      </div></>}
      {facets.venueTypes.length > 0 ? (
        <>
          <SectionTitle>文献类型</SectionTitle>
          {facets.venueTypes.map(([vt, n]) => (
            <OptionRow
              key={vt}
              label={VENUE_TYPE_LABEL[vt] || vt}
              hint={String(n)}
              checked={filters.venueTypes.includes(vt)}
              onToggle={() => onChange({ ...filters, venueTypes: toggleIn(filters.venueTypes, vt) })}
            />
          ))}
        </>
      ) : null}

      {facets.years.length > 0 ? (
        <>
          <SectionTitle>出版年份</SectionTitle>
          {facets.years.map(([year, n]) => (
            <OptionRow
              key={year}
              label={String(year)}
              hint={String(n)}
              checked={filters.years.includes(year)}
              onToggle={() => onChange({ ...filters, years: toggleIn(filters.years, year) })}
            />
          ))}
        </>
      ) : null}

      {facets.tags.length > 0 ? (
        <>
          <SectionTitle>标签</SectionTitle>
          <div className="px-2.5 pb-1.5">
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9aa0b8]"
              />
              <input
                value={tagQuery}
                onChange={(e) => setTagQuery(e.target.value)}
                placeholder="搜索标签…"
                className="h-8 w-full rounded-xl border border-[#e4e6f0] bg-[#f7f8fd] pl-8 pr-3 text-[12px] text-ink outline-none transition placeholder:text-[#b0b5c9] focus:border-[#c7c9ef] focus:bg-white focus:ring-2 focus:ring-[#eef0fb]"
              />
            </div>
          </div>
          {filteredTags.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-3 py-5 text-center">
              <Tags size={16} className="text-[#c5c9de]" />
              <p className="text-[12px] text-[#9aa0b8]">没有匹配的标签</p>
            </div>
          ) : (
            filteredTags.map(([tag, n]) => (
              <OptionRow
                key={tag}
                label={tag}
                hint={String(n)}
                checked={filters.tags.some((t) => t.toLowerCase() === tag.toLowerCase())}
                onToggle={() => onChange({ ...filters, tags: toggleIn(filters.tags, tag) })}
              />
            ))
          )}
        </>
      ) : null}
    </div>
  )
}

export default function ShelfFilterBar({
  items,
  filters,
  onChange,
  showScope = true,
}: {
  items: UploadItem[]
  filters: ShelfFilters
  onChange: (next: ShelfFilters) => void
  showScope?: boolean
}) {
  const [tagQuery, setTagQuery] = useState('')

  const facets = useMemo(() => {
    const tagCounts = new Map<string, number>()
    const yearCounts = new Map<number, number>()
    const venueCounts = new Map<string, number>()

    for (const item of items) {
      const vt = paperVenueType(item)
      const venueKey = vt === 'unknown' ? 'other' : vt
      venueCounts.set(venueKey, (venueCounts.get(venueKey) || 0) + 1)
      const year = paperYear(item)
      if (year != null) yearCounts.set(year, (yearCounts.get(year) || 0) + 1)
      for (const tag of item.tags || []) {
        const name = tag.trim()
        if (!name) continue
        tagCounts.set(name, (tagCounts.get(name) || 0) + 1)
      }
    }

    const tags = [...tagCounts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'),
    )
    const years = [...yearCounts.entries()].sort((a, b) => b[0] - a[0])
    const venueTypes = ['journal', 'conference', 'preprint', 'other']
      .filter((k) => venueCounts.has(k))
      .map((k) => [k, venueCounts.get(k)!] as const)

    return { tags, years, venueTypes }
  }, [items])

  useEffect(() => {
    const nextVenue = filters.venueTypes.filter((vt) => facets.venueTypes.some(([k]) => k === vt))
    const nextYears = filters.years.filter((y) => facets.years.some(([k]) => k === y))
    const nextTags = filters.tags.filter((t) =>
      facets.tags.some(([name]) => name.toLowerCase() === t.toLowerCase()),
    )
    if (
      nextVenue.length === filters.venueTypes.length &&
      nextYears.length === filters.years.length &&
      nextTags.length === filters.tags.length
    ) {
      return
    }
    onChange({
      ...filters,
      venueTypes: nextVenue,
      years: nextYears,
      tags: nextTags,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: facets-driven prune
  }, [facets])

  const filteredTags = useMemo(() => {
    const q = tagQuery.trim().toLowerCase()
    if (!q) return facets.tags
    return facets.tags.filter(([name]) => name.toLowerCase().includes(q))
  }, [facets.tags, tagQuery])

  const count = countShelfFilters(filters)

  return (
    <Popover onOpenChange={(open) => { if (open) setTagQuery('') }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-[#555c71] hover:bg-[#efeff7] data-[state=open]:bg-[#efeff7]',
            count > 0 && 'bg-[#ece9fb] text-[#514bc2]',
          )}
        >
          <Filter size={14} aria-hidden="true" />
          筛选
          {count > 0 ? <span className="text-[11px] tabular-nums">{count}</span> : <ChevronDown size={12} aria-hidden="true" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        aria-label="筛选文献"
        className="z-[200] w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg border-[#e3e4ed] bg-white p-0 shadow-lg"
      >
        <div className="flex h-10 items-center justify-between gap-2 border-b border-[#eef0f6] px-3 text-[12px] text-[#4a5070]">
          <span className="font-semibold">筛选文献</span>
          <button
            type="button"
            disabled={count === 0}
            onClick={() => {
              onChange(EMPTY_SHELF_FILTERS)
              setTagQuery('')
            }}
            className="flex items-center gap-1 rounded px-1.5 py-1 hover:bg-[#f1f1f8] disabled:opacity-40"
          >
            <RotateCcw size={12} aria-hidden="true" />重置筛选
          </button>
        </div>
          <CombinedFilterPanel
          facets={facets}
          filters={filters}
          onChange={onChange}
          tagQuery={tagQuery}
          setTagQuery={setTagQuery}
          filteredTags={filteredTags}
            showScope={showScope}
        />
      </PopoverContent>
    </Popover>
  )
}
