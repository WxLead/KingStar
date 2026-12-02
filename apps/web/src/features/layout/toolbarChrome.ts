/** Shared chrome for page / section / filter toolbars across sidebar pages. */

export const toolbarSurface =
  'relative shrink-0 bg-[#f7f7fa]'

/** Page-level header row (我的文献 / 任务管理 / …) */
export const pageToolbarInner =
  'relative flex h-14 items-center justify-between gap-3 px-5'

/** Section-level header row (最近阅读 / 全部文献) */
export const sectionToolbarInner =
  'relative flex h-10 items-center justify-between gap-3 px-3'

/** Filter strip under section / page headers (single row, never wraps) */
export const filterToolbarInner =
  'relative z-30 flex h-10 items-center gap-2 overflow-x-auto overflow-y-hidden whitespace-nowrap px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'

export const toolbarIconBox =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#eceafb] text-[#5d56d3]'

export const toolbarCountBadge =
  'rounded-md bg-[#4f46e5]/10 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[#4f46e5]'
